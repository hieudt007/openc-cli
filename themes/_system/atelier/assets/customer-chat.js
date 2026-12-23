/**
 * OpenSale Base Theme — AI Customer Chat (<customer-chat>)
 * Connects with /api/customer-chat/*, supports Markdown + ```products carousels.
 */
(function () {
  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmtMoney(amount) {
    if (window.ThemeMoney && typeof window.ThemeMoney.format === 'function') {
      return window.ThemeMoney.format(amount);
    }
    const n = Number(amount);
    if (Number.isNaN(n)) return String(amount || '');
    return `${Math.round(n).toLocaleString('vi-VN')}\u00a0₫`;
  }

  class CustomerChat extends HTMLElement {
    connectedCallback() {
      if (this._bound) return;
      this._bound = true;

      this.STORAGE_KEY = 'os_customer_chat_session_v1';
      this.LEAD_STORAGE_KEY = 'os_customer_chat_lead_v1';
      this.sessionId = null;
      this.hmacToken = null;
      this.pendingImageUrl = null;
      this.initialized = false;
      this.hasConversation = false;
      this.isSending = false;
      this.isSubmittingLead = false;
      this.nextCursor = null;
      this.isLoadingHistory = false;

      this.toggleBtn = this.querySelector('[data-chat-toggle]');
      this.drawerEl = this.querySelector('[data-chat-drawer]');
      this.scrollEl = this.querySelector('[data-chat-scroll]');
      this.heroEl = this.querySelector('[data-chat-hero]');
      this.messagesEl = this.querySelector('[data-chat-messages]');
      this.footerEl = this.querySelector('[data-chat-footer]');
      this.turnstileWrapEl = this.querySelector('[data-chat-turnstile]');
      this.leadGateEl = this.querySelector('[data-chat-lead-gate]');
      this.leadFormEl = this.querySelector('[data-chat-lead-form]');
      this.leadNameInput = this.querySelector('[data-chat-lead-name]');
      this.leadPhoneInput = this.querySelector('[data-chat-lead-phone]');
      this.leadEmailInput = this.querySelector('[data-chat-lead-email]');
      this.leadErrorEl = this.querySelector('[data-chat-lead-error]');
      this.leadSubmitBtn = this.querySelector('[data-chat-lead-submit]');
      this.leadSkipBtn = this.querySelector('[data-chat-lead-skip]');

      this.form = this.querySelector('[data-chat-form]');
      this.input = this.querySelector('[data-chat-input]');
      this.submitBtn = this.querySelector('[data-chat-submit]');
      this.attachBtn = this.querySelector('[data-chat-attach]');
      this.fileInput = this.querySelector('[data-chat-file]');
      this.previewWrap = this.querySelector('[data-chat-preview]');
      this.previewImg = this.querySelector('[data-chat-preview-img]');
      this.previewRemove = this.querySelector('[data-chat-preview-remove]');
      this.cartData = null;

      this.restoreSession();
      this.syncComposerState();
      if (typeof window.ThemeBus?.on === 'function') {
        this._unsubCart = window.ThemeBus.on('cart:updated', ({ cart }) => {
          if (cart) this.syncCartState(cart);
        });
      }
      void this.refreshCartState();

      if (this.toggleBtn) {
        this.toggleBtn.addEventListener('click', () => this.openChat());
      }
      if (this.leadFormEl) {
        this.leadFormEl.addEventListener('submit', (e) => this.handleLeadSubmit(e));
      }
      if (this.leadSkipBtn) {
        this.leadSkipBtn.addEventListener('click', () => this.handleLeadSkip());
      }
      if (this.form) {
        this.form.addEventListener('submit', (e) => this.handleSubmit(e));
      }
      if (this.input) {
        this.input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            this.form?.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
          }
        });
        this.input.addEventListener('input', () => {
          this.syncInputHeight();
          this.syncComposerState();
        });
      }
      if (this.attachBtn && this.fileInput) {
        this.attachBtn.addEventListener('click', () => this.fileInput.click());
        this.fileInput.addEventListener('change', (e) => this.handleFileSelected(e));
      }
      if (this.previewRemove) {
        this.previewRemove.addEventListener('click', () => this.clearPreview());
      }
      if (this.scrollEl) {
        this.scrollEl.addEventListener(
          'scroll',
          () => {
            if (this.scrollEl.scrollTop <= 48 && this.nextCursor && !this.isLoadingHistory && this.hasConversation) {
              void this.loadOlderHistory();
            }
          },
          { passive: true },
        );
      }

      this.addEventListener('click', (e) => {
        const quickBtn = e.target.closest('[data-chat-quick-btn]');
        if (quickBtn && this.input) {
          const q = quickBtn.getAttribute('data-question') || quickBtn.textContent.trim();
          if (q) {
            this.input.value = q;
            this.form?.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
          }
          return;
        }

        const addBtn = e.target.closest('[data-chat-add-to-cart], [data-chat-add]');
        if (addBtn) {
          this.handleAddToCart(addBtn);
          return;
        }

        const actionBtn = e.target.closest('[data-chat-action]');
        if (actionBtn) {
          void this.handleMessageAction(actionBtn);
        }
      });
    }

    disconnectedCallback() {
      if (typeof this._unsubCart === 'function') {
        this._unsubCart();
        this._unsubCart = null;
      }
    }

    restoreSession() {
      try {
        const raw = localStorage.getItem(this.STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed?.sessionId) {
            this.sessionId = parsed.sessionId;
            this.hmacToken = parsed.hmacToken || null;
          }
        }
      } catch {}
    }

    saveSession(sessionId, hmacToken) {
      this.sessionId = sessionId;
      this.hmacToken = hmacToken || null;
      try {
        localStorage.setItem(this.STORAGE_KEY, JSON.stringify({ sessionId, hmacToken }));
      } catch {}
    }

    async initSession(force = false) {
      if (!force && this.sessionId && this.hmacToken) return true;
      try {
        const res = await fetch('/api/customer-chat/init', { method: 'POST', credentials: 'same-origin' });
        if (res.ok) {
          const data = await res.json();
          if (data?.sessionId && data?.hmacToken) {
            this.saveSession(data.sessionId, data.hmacToken);
            return true;
          }
        }
      } catch {}
      return false;
    }

    async fetchWithHmac(requestFn) {
      if (!(await this.initSession())) {
        throw new Error('Could not initialize chat session. Please try again.');
      }
      let res = await requestFn();
      if (res.status === 403 && (await this.initSession(true))) {
        res = await requestFn();
      }
      return res;
    }

    ensureMarkedLoaded() {
      if (window.marked) return Promise.resolve(window.marked);
      if (this._markedPromise) return this._markedPromise;
      const url = this.getAttribute('data-marked-url');
      if (!url) return Promise.resolve(null);
      this._markedPromise = new Promise((resolve) => {
        const s = document.createElement('script');
        s.src = url;
        s.async = true;
        s.onload = () => resolve(window.marked || null);
        s.onerror = () => resolve(null);
        document.head.appendChild(s);
      });
      return this._markedPromise;
    }

    syncInputHeight() {
      if (!this.input) return;
      this.input.style.height = 'auto';
      const next = Math.min(this.input.scrollHeight, 120);
      this.input.style.height = `${next}px`;
      this.input.style.overflowY = this.input.scrollHeight > 120 ? 'auto' : 'hidden';
    }

    syncComposerState() {
      if (!this.submitBtn) return;
      const hasText = Boolean(this.input?.value?.trim());
      const hasImage = Boolean(this.pendingImageUrl || (this.previewImg && !this.previewWrap?.hasAttribute('hidden')));
      const canSend = (hasText || hasImage) && !this.isSending;
      if (canSend) {
        this.submitBtn.removeAttribute('disabled');
      } else {
        this.submitBtn.setAttribute('disabled', 'disabled');
      }
    }

    getRequireContact() {
      return this.getAttribute('data-require-contact') || 'none';
    }

    getLeadModes() {
      const req = this.getRequireContact();
      const nameMode = this.getAttribute('data-lead-name-mode') || 'optional';
      const phoneMode =
        this.getAttribute('data-lead-phone-mode') ||
        (req === 'phone' || req === 'both' ? 'required' : req === 'email' ? 'hidden' : 'required');
      const emailMode =
        this.getAttribute('data-lead-email-mode') ||
        (req === 'email' || req === 'both' ? 'required' : req === 'phone' ? 'hidden' : 'optional');
      const allowSkip = this.getAttribute('data-lead-allow-skip') === 'true';
      return { nameMode, phoneMode, emailMode, allowSkip };
    }

    isLeadRequired() {
      return this.getRequireContact() !== 'none' && Boolean(this.leadGateEl);
    }

    hasSubmittedLead() {
      try {
        const raw = localStorage.getItem(this.LEAD_STORAGE_KEY);
        if (!raw) return false;
        const saved = JSON.parse(raw);
        if (!saved || typeof saved !== 'object') return false;
        const { nameMode, phoneMode, emailMode, allowSkip } = this.getLeadModes();
        if (saved.skipped && allowSkip) return true;
        if (nameMode === 'required' && !String(saved.name || '').trim()) return false;
        if (phoneMode === 'required' && !String(saved.phone || '').trim()) return false;
        if (emailMode === 'required' && !String(saved.email || '').trim()) return false;
        return Boolean(
          String(saved.name || '').trim() ||
            String(saved.phone || '').trim() ||
            String(saved.email || '').trim() ||
            saved.submittedAt,
        );
      } catch {
        return false;
      }
    }

    handleLeadSkip() {
      try {
        localStorage.setItem(this.LEAD_STORAGE_KEY, JSON.stringify({ skipped: true, skippedAt: Date.now() }));
      } catch {}
      this.setLeadError('');
      this.hideLeadGate();
      this.input?.focus?.();
    }

    showLeadGate() {
      this.leadGateEl?.removeAttribute('hidden');
      this.heroEl?.setAttribute('hidden', '');
      this.messagesEl?.setAttribute('hidden', '');
      this.footerEl?.setAttribute('hidden', '');
      this.turnstileWrapEl?.setAttribute('hidden', '');
      const firstInput = this.leadNameInput || this.leadPhoneInput || this.leadEmailInput;
      firstInput?.focus?.();
    }

    hideLeadGate() {
      this.leadGateEl?.setAttribute('hidden', '');
      this.footerEl?.removeAttribute('hidden');
      this.turnstileWrapEl?.removeAttribute('hidden');
      if (this.hasConversation) {
        this.heroEl?.setAttribute('hidden', '');
        this.messagesEl?.removeAttribute('hidden');
      } else {
        this.heroEl?.removeAttribute('hidden');
        this.messagesEl?.setAttribute('hidden', '');
      }
    }

    setLeadError(msg) {
      if (!this.leadErrorEl) return;
      if (msg) {
        this.leadErrorEl.textContent = msg;
        this.leadErrorEl.removeAttribute('hidden');
      } else {
        this.leadErrorEl.textContent = '';
        this.leadErrorEl.setAttribute('hidden', '');
      }
    }

    async handleLeadSubmit(e) {
      e.preventDefault();
      if (this.isSubmittingLead) return;

      const { nameMode, phoneMode, emailMode } = this.getLeadModes();
      const name = this.leadNameInput ? this.leadNameInput.value.trim() : '';
      const phone = this.leadPhoneInput ? this.leadPhoneInput.value.trim() : '';
      const email = this.leadEmailInput ? this.leadEmailInput.value.trim() : '';

      if (this.leadNameInput && nameMode === 'required' && !name) {
        this.setLeadError('Please enter your full name.');
        this.leadNameInput.focus();
        return;
      }
      if (this.leadPhoneInput && (phoneMode === 'required' || phone !== '') && phone.replace(/\D/g, '').length < 7) {
        this.setLeadError('Please enter a valid phone number.');
        this.leadPhoneInput.focus();
        return;
      }
      if (this.leadEmailInput && (emailMode === 'required' || email !== '') && (!email || !this.leadEmailInput.checkValidity())) {
        this.setLeadError('Please enter a valid email address.');
        this.leadEmailInput.focus();
        return;
      }
      if (!name && !phone && !email) {
        this.setLeadError('Please enter your contact details.');
        (this.leadPhoneInput || this.leadEmailInput || this.leadNameInput)?.focus?.();
        return;
      }

      this.setLeadError('');
      this.isSubmittingLead = true;
      this.leadSubmitBtn?.setAttribute('data-loading', 'true');
      this.leadSubmitBtn?.setAttribute('disabled', 'disabled');

      try {
        const res = await this.fetchWithHmac(() =>
          fetch('/api/customer-chat/lead', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
            body: JSON.stringify({
              sessionId: this.sessionId,
              hmacToken: this.hmacToken,
              name: name || undefined,
              phone: phone || undefined,
              email: email || undefined,
              url: window.location.href,
              title: document.title,
            }),
          }),
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          const msg = typeof data.error === 'string' ? data.error : 'Could not save your contact details.';
          throw new Error(msg);
        }
        try {
          localStorage.setItem(this.LEAD_STORAGE_KEY, JSON.stringify({ name, phone, email, submittedAt: Date.now() }));
        } catch {}
        this.hideLeadGate();
        this.input?.focus?.();
      } catch (err) {
        this.setLeadError((err && err.message) || 'Something went wrong. Please try again.');
      } finally {
        this.isSubmittingLead = false;
        this.leadSubmitBtn?.removeAttribute('data-loading');
        this.leadSubmitBtn?.removeAttribute('disabled');
      }
    }

    async openChat() {
      if (this.drawerEl?.id) {
        if (this.drawerEl.getAttribute('data-open') === 'true') {
          window.ThemeOverlay?.close(this.drawerEl.id);
          this.toggleBtn?.setAttribute('aria-expanded', 'false');
          return;
        }
        window.ThemeOverlay?.close('CartDrawer');
        window.ThemeOverlay?.open(this.drawerEl.id);
        this.toggleBtn?.setAttribute('aria-expanded', 'true');
      }
      void this.ensureMarkedLoaded();
      if (!this.initialized) {
        this.initialized = true;
        await this.initSession();
        await this.loadHistory();
      } else if (!this.hasConversation && this.isLeadRequired() && !this.hasSubmittedLead()) {
        this.showLeadGate();
      } else {
        this.hideLeadGate();
      }
      this.refreshRelativeTimes();
      this.scrollToBottom();
      void this.refreshCartState();
    }

    async loadHistory() {
      if (!this.messagesEl) {
        if (this.isLeadRequired() && !this.hasSubmittedLead()) this.showLeadGate();
        return;
      }
      try {
        const res = await this.fetchWithHmac(() =>
          fetch(
            `/api/customer-chat?sessionId=${encodeURIComponent(this.sessionId)}&hmacToken=${encodeURIComponent(this.hmacToken)}&limit=20`,
            { credentials: 'same-origin', cache: 'no-store' },
          ),
        );
        if (!res.ok) {
          if (this.isLeadRequired() && !this.hasSubmittedLead()) this.showLeadGate();
          return;
        }
        const data = await res.json();
        this.nextCursor = data?.nextCursor ? String(data.nextCursor) : null;
        const history = Array.isArray(data?.history) ? data.history : [];
        if (history.length > 0) {
          this.showStream();
          this.messagesEl.innerHTML = '';
          const frag = document.createDocumentFragment();
          history.forEach((m) =>
            frag.appendChild(
              this.createMessageNode(m.role, m.content, m.images, {
                id: m.id,
                feedback: m.feedback,
                createdAt: m.createdAt,
              }),
            ),
          );
          this.messagesEl.appendChild(frag);
          this.refreshRelativeTimes();
          this.syncProductCardsWithCart();
          this.scrollToBottom();
        } else if (this.isLeadRequired() && !this.hasSubmittedLead()) {
          this.showLeadGate();
        } else {
          this.hideLeadGate();
        }
      } catch {
        if (this.isLeadRequired() && !this.hasSubmittedLead()) this.showLeadGate();
      }
    }

    async loadOlderHistory() {
      if (!this.nextCursor || this.isLoadingHistory || !this.messagesEl || !this.scrollEl) return;
      this.isLoadingHistory = true;
      const cursor = this.nextCursor;
      const loader = document.createElement('div');
      loader.className = 'text-center text-xs text-fg-muted py-1.5';
      loader.textContent = 'Đang tải tin nhắn cũ...';
      this.messagesEl.prepend(loader);
      try {
        const res = await this.fetchWithHmac(() =>
          fetch(
            `/api/customer-chat?sessionId=${encodeURIComponent(this.sessionId)}&hmacToken=${encodeURIComponent(this.hmacToken)}&limit=20&cursor=${encodeURIComponent(cursor)}`,
            { credentials: 'same-origin', cache: 'no-store' },
          ),
        );
        if (!res.ok) return;
        const data = await res.json();
        this.nextCursor = data?.nextCursor ? String(data.nextCursor) : null;
        const history = Array.isArray(data?.history) ? data.history : [];
        loader.remove();
        if (history.length === 0) return;

        const prevHeight = this.scrollEl.scrollHeight;
        const prevTop = this.scrollEl.scrollTop;
        const frag = document.createDocumentFragment();
        history.forEach((m) => {
          frag.appendChild(
            this.createMessageNode(m.role, m.content, m.images, {
              id: m.id,
              feedback: m.feedback,
              createdAt: m.createdAt,
            }),
          );
        });
        this.messagesEl.prepend(frag);
        this.refreshRelativeTimes();
        this.syncProductCardsWithCart();
        this.scrollEl.scrollTop = Math.max(0, (this.scrollEl.scrollHeight - prevHeight) + prevTop);
      } catch {
        // Ignore transient network errors; keep cursor so user can retry scrolling up.
      } finally {
        if (loader.parentNode) loader.remove();
        this.isLoadingHistory = false;
      }
    }

    showStream() {
      this.hasConversation = true;
      this.heroEl?.setAttribute('hidden', '');
      this.leadGateEl?.setAttribute('hidden', '');
      this.messagesEl?.removeAttribute('hidden');
      this.footerEl?.removeAttribute('hidden');
    }

    scrollToBottom() {
      if (!this.scrollEl) return;
      const run = () => {
        this.scrollEl.scrollTop = this.scrollEl.scrollHeight;
      };
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(run);
      } else {
        run();
      }
    }

    clearPreview() {
      this.pendingImageUrl = null;
      if (this.fileInput) this.fileInput.value = '';
      if (this.previewImg) this.previewImg.src = '';
      this.previewWrap?.setAttribute('hidden', '');
      this.syncComposerState();
    }

    async handleFileSelected(e) {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        if (this.previewImg) this.previewImg.src = String(reader.result || '');
        this.previewWrap?.removeAttribute('hidden');
        this.syncComposerState();
      };
      reader.readAsDataURL(file);

      try {
        const res = await this.fetchWithHmac(() => {
          const fd = new FormData();
          fd.append('sessionId', this.sessionId);
          fd.append('hmacToken', this.hmacToken);
          fd.append('file', file);
          return fetch('/api/customer-chat/upload', { method: 'POST', credentials: 'same-origin', body: fd });
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.url) throw new Error('Upload failed');
        this.pendingImageUrl = data.url;
        this.syncComposerState();
      } catch {
        window.ThemeToast?.show('Image upload failed. Please try again.', 'danger');
        this.clearPreview();
      }
    }

    findCartQuantity(productId, variantId) {
      const items = Array.isArray(this.cartData?.items) ? this.cartData.items : [];
      if (!items.length || (!productId && !variantId)) return 0;
      const pid = String(productId || '');
      const vid = String(variantId || '');
      const hasSpecificVariant = Boolean(vid && vid !== pid);
      let total = 0;
      for (const it of items) {
        if (it.is_gift) continue;
        const itPid = String(it.product_id || it.product?.id || '');
        const itVid = String(it.variant_id || it.variant?.id || it.id || '');
        if (hasSpecificVariant ? itVid === vid : (pid && itPid === pid) || (vid && itVid === vid)) {
          total += Number(it.quantity || 0);
        }
      }
      return total;
    }

    async refreshCartState() {
      if (!window.ThemeCart?.get) return;
      try {
        const cart = await window.ThemeCart.get('');
        if (cart) this.syncCartState(cart);
      } catch {}
    }

    syncCartState(cart) {
      this.cartData = cart && typeof cart === 'object' ? cart : { items: [], item_count: 0, total_price: 0 };
      this.syncProductCardsWithCart();
    }

    renderCardActionHtml(productId, variantId, inCart) {
      if (inCart) {
        return '<div class="customer-chat__card-in-cart" data-chat-in-cart-line>Đã có trong giỏ hàng</div>';
      }
      return `<button type="button" class="button button--outline button--sm button--full" data-chat-add-to-cart data-product-id="${esc(productId)}" data-variant-id="${esc(variantId)}">Thêm vào giỏ</button>`;
    }

    syncProductCardsWithCart() {
      const root = this.messagesEl || this;
      root.querySelectorAll('[data-chat-card][data-can-add="true"]').forEach((card) => {
        const actionEl = card.querySelector('[data-chat-card-action]');
        if (!actionEl) return;
        const pid = card.getAttribute('data-product-id') || '';
        const vid = card.getAttribute('data-variant-id') || '';
        const inCart = this.findCartQuantity(pid, vid) > 0;
        const hasLine = Boolean(actionEl.querySelector('[data-chat-in-cart-line]'));
        if (inCart !== hasLine) {
          actionEl.innerHTML = this.renderCardActionHtml(pid, vid, inCart);
        }
      });
    }

    renderProductCards(jsonStr) {
      try {
        const cleaned = String(jsonStr || '').replace(/,\s*([\]}])/g, '$1');
        const raw = JSON.parse(cleaned);
        const items = Array.isArray(raw) ? raw : [raw];
        if (!items.length) return '';

        const cards = items
          .map((p) => {
            const productId = p.id || p.productId || p.product_id || '';
            const variantId = p.variantId || p.variant_id || productId;
            const title = esc(p.title || p.name || 'Product');
            const numPrice = Number(p.price || 0);
            const numOrig = Number(p.originalPrice || p.compare_at_price || 0);
            const rawImage =
              p.image ||
              p.coverImage ||
              p.cover_image ||
              p.imageUrl ||
              p.image_url ||
              p.featuredImage ||
              p.featured_image ||
              p.thumbnail ||
              p.thumb ||
              (Array.isArray(p.images) ? p.images[0] : '') ||
              (Array.isArray(p.imageUrls) ? p.imageUrls[0] : '');
            const image =
              typeof rawImage === 'string'
                ? rawImage.trim()
                : rawImage && typeof rawImage === 'object'
                  ? String(rawImage.url || rawImage.src || '').trim()
                  : '';
            const slug = p.slug || p.handle || '';
            const url = esc(p.url || (slug ? (slug.startsWith('/') ? slug : `/products/${slug}`) : '#'));

            const priceHtml =
              numPrice > 0
                ? `<div class="customer-chat__card-price"><span>${esc(fmtMoney(numPrice))}</span>${
                    numOrig > numPrice ? `<span class="price__compare">${esc(fmtMoney(numOrig))}</span>` : ''
                  }</div>`
                : `<div class="customer-chat__card-price">Liên hệ</div>`;

            const canAdd = Boolean(numPrice > 0 && variantId);
            const inCart = canAdd && this.findCartQuantity(productId, variantId) > 0;
            const actionHtml = canAdd
              ? this.renderCardActionHtml(productId, variantId, inCart)
              : `<a href="${url}" class="button button--outline button--sm button--full">Xem chi tiết</a>`;

            const mediaHtml = image
              ? `<a href="${url}" class="customer-chat__card-media"><img src="${esc(image)}" alt="${title}" loading="lazy" /></a>`
              : '<div class="customer-chat__card-media"></div>';
            return `<div class="customer-chat__product-card" data-chat-card data-product-id="${esc(productId)}" data-variant-id="${esc(variantId)}" data-can-add="${canAdd ? 'true' : 'false'}">${mediaHtml}<div class="customer-chat__card-body"><a href="${url}" class="customer-chat__card-title">${title}</a>${priceHtml}<div class="customer-chat__card-action" data-chat-card-action>${actionHtml}</div></div></div>`;
          })
          .join('');

        return items.length > 1 ? `<div class="customer-chat__products-carousel">${cards}</div>` : cards;
      } catch {
        return '';
      }
    }

    renderAssistantContent(el, text) {
      if (!el) return;
      let raw = String(text || '');
      if (raw.trim().startsWith('{') && (raw.includes('"messages"') || raw.includes('"message"'))) {
        try {
          const parsed = JSON.parse(raw.trim());
          if (Array.isArray(parsed.messages)) raw = parsed.messages.join('\n\n');
          else if (typeof parsed.message === 'string') raw = parsed.message;
        } catch {}
      }

      raw = raw.replace(/`{2,4}(?:products?|product)\s*([\s\S]*?)`{2,4}/gi, (m, json) => this.renderProductCards(json) || m);
      raw = raw.replace(/`{2,4}json\s*(\[\s*\{[\s\S]*?"title"[\s\S]*?\}\s*\])\s*`{2,4}/gi, (m, json) => this.renderProductCards(json) || m);

      const markedLib = window.marked || (typeof globalThis !== 'undefined' && globalThis.marked);
      if (markedLib && typeof markedLib.parse === 'function') {
        try {
          el.innerHTML = markedLib.parse(raw);
          return;
        } catch {}
      }

      el.innerHTML = esc(raw).replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>');
    }

    getActionIconHtml(name) {
      const tpl = this.querySelector('template[data-chat-action-icons]');
      const slot = tpl?.content?.querySelector(`[data-chat-icon="${name}"]`);
      if (slot && slot.innerHTML.trim()) return slot.innerHTML;
      const labels = { copy: 'Copy', check: 'Copied', like: 'Like', dislike: 'Dislike' };
      return esc(labels[name] || name);
    }

    extractCopyableText(rawText, bubbleEl) {
      let clean = String(rawText || '');
      if (clean.trim().startsWith('{') && (clean.includes('"messages"') || clean.includes('"message"'))) {
        try {
          const parsed = JSON.parse(clean.trim());
          if (Array.isArray(parsed.messages)) clean = parsed.messages.join('\n\n');
          else if (typeof parsed.message === 'string') clean = parsed.message;
        } catch {}
      }
      clean = clean
        .replace(/`{2,4}(?:products?|product)\s*[\s\S]*?`{2,4}/gi, '')
        .replace(/`{2,4}json\s*\[\s*\{[\s\S]*?"(?:title|name)"[\s\S]*?\}\s*\]\s*`{2,4}/gi, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
      return clean || bubbleEl?.textContent?.trim() || '';
    }

    async copyTextToClipboard(text) {
      if (!text) return false;
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(text);
          return true;
        }
      } catch {}
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        return ok;
      } catch {
        return false;
      }
    }

    formatRelativeTime(dateInput) {
      if (!dateInput) return '';
      const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
      const ts = date.getTime();
      if (Number.isNaN(ts)) return '';
      const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
      if (diffSec < 60) return 'Just now';
      const diffMin = Math.floor(diffSec / 60);
      if (diffMin < 60) return `${diffMin}m ago`;
      const diffHr = Math.floor(diffMin / 60);
      if (diffHr < 24) return `${diffHr}h ago`;
      const diffDay = Math.floor(diffHr / 24);
      if (diffDay < 7) return `${diffDay}d ago`;
      return date.toLocaleDateString();
    }

    refreshRelativeTimes() {
      if (!this.messagesEl) return;
      this.messagesEl.querySelectorAll('[data-chat-time-iso]').forEach((el) => {
        const iso = el.getAttribute('data-chat-time-iso');
        const label = this.formatRelativeTime(iso);
        if (label) el.textContent = label;
      });
    }

    buildAssistantActions(rawText, meta = {}) {
      const bar = document.createElement('div');
      bar.className = 'customer-chat__actions';
      bar.setAttribute('data-chat-actions', '');

      const feedback = meta.feedback === 'like' || meta.feedback === 'dislike' ? meta.feedback : null;

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'customer-chat__action-btn';
      copyBtn.setAttribute('data-chat-action', 'copy');
      copyBtn.setAttribute('aria-label', 'Copy response');
      copyBtn.setAttribute('title', 'Copy');
      copyBtn.innerHTML = this.getActionIconHtml('copy');
      copyBtn._rawText = rawText;

      const likeBtn = document.createElement('button');
      likeBtn.type = 'button';
      likeBtn.className = 'customer-chat__action-btn';
      likeBtn.setAttribute('data-chat-action', 'like');
      likeBtn.setAttribute('aria-label', feedback === 'like' ? 'Unlike' : 'Good response');
      likeBtn.setAttribute('title', feedback === 'like' ? 'Unlike' : 'Like');
      likeBtn.setAttribute('aria-pressed', feedback === 'like' ? 'true' : 'false');
      if (feedback === 'like') likeBtn.setAttribute('data-active', 'true');
      likeBtn.innerHTML = this.getActionIconHtml('like');

      const dislikeBtn = document.createElement('button');
      dislikeBtn.type = 'button';
      dislikeBtn.className = 'customer-chat__action-btn';
      dislikeBtn.setAttribute('data-chat-action', 'dislike');
      dislikeBtn.setAttribute('aria-label', feedback === 'dislike' ? 'Remove dislike' : 'Bad response');
      dislikeBtn.setAttribute('title', feedback === 'dislike' ? 'Remove dislike' : 'Dislike');
      dislikeBtn.setAttribute('aria-pressed', feedback === 'dislike' ? 'true' : 'false');
      if (feedback === 'dislike') dislikeBtn.setAttribute('data-active', 'true');
      dislikeBtn.innerHTML = this.getActionIconHtml('dislike');

      bar.appendChild(copyBtn);
      bar.appendChild(likeBtn);
      bar.appendChild(dislikeBtn);

      const createdIso = meta.createdAt || new Date().toISOString();
      const relLabel = this.formatRelativeTime(createdIso);
      if (relLabel) {
        const timeEl = document.createElement('span');
        timeEl.className = 'customer-chat__action-time';
        timeEl.setAttribute('data-chat-time-iso', String(createdIso));
        try {
          timeEl.setAttribute('title', new Date(createdIso).toLocaleString());
        } catch {}
        timeEl.textContent = relLabel;
        bar.appendChild(timeEl);
      }

      return bar;
    }

    syncFeedbackButtons(row, nextFeedback) {
      if (!row) return;
      row.setAttribute('data-feedback', nextFeedback || '');
      const likeBtn = row.querySelector('[data-chat-action="like"]');
      const dislikeBtn = row.querySelector('[data-chat-action="dislike"]');
      if (likeBtn) {
        const isLiked = nextFeedback === 'like';
        likeBtn.setAttribute('aria-pressed', isLiked ? 'true' : 'false');
        likeBtn.setAttribute('aria-label', isLiked ? 'Unlike' : 'Good response');
        likeBtn.setAttribute('title', isLiked ? 'Unlike' : 'Like');
        if (isLiked) likeBtn.setAttribute('data-active', 'true');
        else likeBtn.removeAttribute('data-active');
      }
      if (dislikeBtn) {
        const isDisliked = nextFeedback === 'dislike';
        dislikeBtn.setAttribute('aria-pressed', isDisliked ? 'true' : 'false');
        dislikeBtn.setAttribute('aria-label', isDisliked ? 'Remove dislike' : 'Bad response');
        dislikeBtn.setAttribute('title', isDisliked ? 'Remove dislike' : 'Dislike');
        if (isDisliked) dislikeBtn.setAttribute('data-active', 'true');
        else dislikeBtn.removeAttribute('data-active');
      }
    }

    async handleMessageAction(btn) {
      const action = btn.getAttribute('data-chat-action');
      const row = btn.closest('[data-chat-msg]');
      if (!row || !action) return;

      if (action === 'copy') {
        const bubbleEl = row.querySelector('[data-chat-bubble]');
        const textToCopy = this.extractCopyableText(btn._rawText, bubbleEl);
        const copied = await this.copyTextToClipboard(textToCopy);
        if (copied) {
          btn.setAttribute('data-copied', 'true');
          btn.setAttribute('aria-label', 'Copied');
          btn.innerHTML = this.getActionIconHtml('check');
          window.clearTimeout(btn._copyTimer);
          btn._copyTimer = window.setTimeout(() => {
            btn.removeAttribute('data-copied');
            btn.setAttribute('aria-label', 'Copy response');
            btn.innerHTML = this.getActionIconHtml('copy');
          }, 1800);
        }
        return;
      }

      if (action === 'like' || action === 'dislike') {
        const current = row.getAttribute('data-feedback') || null;
        const nextFeedback = current === action ? null : action;
        this.syncFeedbackButtons(row, nextFeedback);

        const messageId = row.getAttribute('data-chat-msg-id');
        if (messageId && this.sessionId && this.hmacToken) {
          try {
            const res = await this.fetchWithHmac(() =>
              fetch('/api/customer-chat/reaction', {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  sessionId: this.sessionId,
                  hmacToken: this.hmacToken,
                  messageId,
                  feedback: nextFeedback,
                }),
              }),
            );
            if (!res.ok) {
              this.syncFeedbackButtons(row, current);
            }
          } catch {
            this.syncFeedbackButtons(row, current);
          }
        }
      }
    }

    createMessageNode(role, text, images, meta = {}) {
      const normalizedRole = role === 'user' ? 'user' : 'assistant';
      const row = document.createElement('div');
      row.className = `customer-chat__msg customer-chat__msg--${normalizedRole}`;
      row.setAttribute('data-chat-msg', normalizedRole);
      if (meta && meta.id) {
        row.setAttribute('data-chat-msg-id', String(meta.id));
      }
      if (meta && (meta.feedback === 'like' || meta.feedback === 'dislike')) {
        row.setAttribute('data-feedback', meta.feedback);
      }

      if (Array.isArray(images) && images.length > 0) {
        const imgs = document.createElement('div');
        imgs.className = 'customer-chat__images';
        imgs.innerHTML = images.map((src) => `<img src="${esc(src)}" alt="Attachment" loading="lazy" />`).join('');
        row.appendChild(imgs);
      }

      const body = document.createElement('div');
      body.className = 'customer-chat__bubble';
      body.setAttribute('data-chat-bubble', '');
      if (normalizedRole === 'user') {
        body.textContent = text || '';
      } else {
        this.renderAssistantContent(body, text);
      }
      row.appendChild(body);
      if (normalizedRole === 'assistant' && String(text || '').trim()) {
        row.appendChild(this.buildAssistantActions(text, meta));
      }
      return row;
    }

    appendMessage(role, text, images, meta = {}) {
      if (!this.messagesEl) return null;
      this.showStream();
      const row = this.createMessageNode(role, text, images, meta);
      this.messagesEl.appendChild(row);
      this.scrollToBottom();
      return row;
    }

    async handleAddToCart(btn) {
      const id = btn.getAttribute('data-variant-id') || btn.getAttribute('data-product-id');
      if (!id || !window.ThemeCart) return;
      btn.setAttribute('disabled', 'disabled');
      btn.setAttribute('data-loading', 'true');
      try {
        const cart = await window.ThemeCart.add(id, 1, {}, { openDrawer: false });
        if (cart) {
          this.syncCartState(cart);
        } else {
          const actionEl = btn.closest('[data-chat-card-action]');
          if (actionEl) {
            actionEl.innerHTML = '<div class="customer-chat__card-in-cart" data-chat-in-cart-line>Đã có trong giỏ hàng</div>';
          }
        }
        window.ThemeToast?.show('Đã thêm vào giỏ');
      } catch (err) {
        btn.removeAttribute('disabled');
        btn.removeAttribute('data-loading');
        window.ThemeToast?.show((err && err.message) || 'Không thể thêm vào giỏ', 'danger');
      }
    }

    async handleSubmit(e) {
      e.preventDefault();
      if (this.isSending || !this.input) return;
      if (!this.hasConversation && this.isLeadRequired() && !this.hasSubmittedLead()) {
        this.showLeadGate();
        return;
      }
      const message = this.input.value.trim();
      const images = this.pendingImageUrl ? [this.pendingImageUrl] : [];
      if (!message && images.length === 0) return;

      if (!(await this.initSession())) {
        window.ThemeToast?.show('Could not initialize chat session. Please try again.', 'danger');
        return;
      }
      this.isSending = true;
      this.input.value = '';
      this.syncInputHeight();
      this.clearPreview();
      this.submitBtn?.setAttribute('disabled', 'disabled');
      this.submitBtn?.setAttribute('data-loading', 'true');

      this.appendMessage('user', message, images);

      const pendingRow = document.createElement('div');
      pendingRow.className = 'customer-chat__msg customer-chat__msg--assistant';
      pendingRow.innerHTML = '<div class="customer-chat__bubble" data-chat-bubble><span class="text-xs text-fg-muted">Thinking...</span></div>';
      this.messagesEl?.appendChild(pendingRow);
      this.scrollToBottom();
      const bubbleEl = pendingRow.querySelector('[data-chat-bubble]');

      const productEl = document.querySelector('[data-product-id], [name="product-id"]');
      const productId = productEl ? (productEl.getAttribute('data-product-id') || productEl.value) : undefined;
      const turnstileEl = this.querySelector('[data-chat-turnstile] [name="cf-turnstile-response"], [name="cf-turnstile-response"]');
      const turnstileToken = turnstileEl ? turnstileEl.value : undefined;

      try {
        const res = await fetch('/api/customer-chat', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            agentKey: 'customer',
            sessionId: this.sessionId,
            hmacToken: this.hmacToken || undefined,
            message: message || 'Attached image',
            images,
            url: window.location.href,
            title: document.title,
            productId: productId || undefined,
            turnstileToken: turnstileToken || undefined,
          }),
        });
        if (!res.ok) {
          const errObj = await res.json().catch(() => ({}));
          throw new Error(errObj.error || 'Chat request failed');
        }

        const reader = res.body?.getReader ? res.body.getReader() : null;
        if (!reader) {
          const fallbackJson = await res.json().catch(() => ({}));
          pendingRow.remove();
          this.appendMessage('assistant', fallbackJson.message || 'Done.', [], {
            id: fallbackJson.messageId,
            createdAt: fallbackJson.createdAt,
          });
          return;
        }

        const decoder = new TextDecoder('utf-8');
        let buffer = '';
        let acc = '';
        let receivedDone = false;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const chunks = buffer.split('\n\n');
          buffer = chunks.pop() || '';
          for (const chunk of chunks) {
            for (const line of chunk.split('\n')) {
              if (!line.startsWith('data: ')) continue;
              try {
                const ev = JSON.parse(line.slice(6).trim());
                if (ev.step === 'message_delta' && ev.text) {
                  acc += ev.text;
                  this.renderAssistantContent(bubbleEl, acc);
                  this.scrollToBottom();
                } else if (ev.step === 'done') {
                  receivedDone = true;
                  const finalMsgs = ev.payload?.messages?.length ? ev.payload.messages : [acc || 'Thank you for reaching out.'];
                  pendingRow.remove();
                  finalMsgs.forEach((m, idx) =>
                    this.appendMessage(
                      'assistant',
                      m,
                      [],
                      idx === finalMsgs.length - 1
                        ? { id: ev.payload?.messageId, createdAt: ev.payload?.createdAt }
                        : { createdAt: ev.payload?.createdAt },
                    ),
                  );
                } else if (ev.step === 'error') {
                  if (bubbleEl) bubbleEl.textContent = 'Assistant is temporarily unavailable. Please try again.';
                }
              } catch {}
            }
          }
        }
        if (!receivedDone && acc) {
          this.renderAssistantContent(bubbleEl, acc);
        }
      } catch (err) {
        if (bubbleEl) bubbleEl.textContent = (err && err.message) || 'Could not reach support assistant.';
      } finally {
        this.isSending = false;
        this.submitBtn?.removeAttribute('data-loading');
        this.syncComposerState();
        this.scrollToBottom();
      }
    }
  }

  if (!customElements.get('customer-chat')) {
    customElements.define('customer-chat', CustomerChat);
  }
})();
