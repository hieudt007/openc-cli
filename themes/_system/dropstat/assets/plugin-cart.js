/**
 * OpenSale Base Theme — Cart Drawer, Free Shipping Bar, Recommendations & Coupon (assets/plugin-cart.js)
 */
(function () {
  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  let lastCartSig = '';
  let lastRecIds = '';

  function cartSignature(cart) {
    const items = Array.isArray(cart?.items) ? cart.items : [];
    return `${Number(cart?.item_count || 0)}|${Number(cart?.total_price || 0)}|${Number(cart?.total_discount || 0)}|${String(cart?.coupon_code || '')}|${items
      .map((i) => `${i.variant_id || i.id}:${i.quantity}:${Number(i.line_price || 0)}:${i.is_gift ? 1 : 0}`)
      .join(',')}`;
  }

  function syncShippingBars(cart) {
    const total = Number(cart?.total_price || 0);
    const count = Number(cart?.item_count || 0);
    document.querySelectorAll('[data-cart-shipping-bar]').forEach((bar) => {
      const threshold = Number(bar.getAttribute('data-threshold') || 0);
      if (threshold <= 0) return;
      bar.classList.toggle('hidden', count === 0);
      const msgEl = bar.querySelector('[data-shipping-msg]');
      const fillEl = bar.querySelector('[data-shipping-fill]');
      const pct = Math.min(100, Math.max(0, Math.round((total / threshold) * 100)));
      if (fillEl) fillEl.style.width = `${pct}%`;
      if (msgEl) {
        const rem = threshold - total;
        msgEl.textContent =
          rem <= 0
            ? 'You unlocked free shipping!'
            : `Add ${window.ThemeMoney ? window.ThemeMoney.format(rem) : rem} more for free shipping`;
      }
    });
  }

  async function syncDrawerRecommendations(drawer, cart) {
    const recWrap = drawer?.querySelector('[data-cart-recommendations]');
    const recList = drawer?.querySelector('[data-cart-rec-list]');
    if (!recWrap || !recList) return;
    const ids = (Array.isArray(cart?.items) ? cart.items : [])
      .filter((i) => !i.is_gift)
      .map((i) => String(i.product_id || i.id || '').split(':')[0])
      .filter(Boolean);
    if (ids.length === 0) {
      recWrap.classList.add('hidden');
      recList.innerHTML = '';
      lastRecIds = '';
      return;
    }
    const key = [...new Set(ids)].sort().join(',');
    const embedded = Array.isArray(cart?.cross_sells) && cart.cross_sells.length > 0
      ? cart.cross_sells
      : (Array.isArray(cart?.upsells) ? cart.upsells : []);
    if (key === lastRecIds && recList.children.length > 0) return;
    lastRecIds = key;
    try {
      let prods = embedded;
      if (!prods.length) {
        const data = await window.ThemeRequests.requestJson(`/api/cart/recommendations?ids=${encodeURIComponent(key)}`);
        prods = Array.isArray(data?.products) ? data.products : [];
      }
      if (prods.length === 0) {
        recWrap.classList.add('hidden');
        recList.innerHTML = '';
        return;
      }
      const tpl = drawer.querySelector('template[data-cart-icons]');
      const plusHtml = tpl?.content.querySelector('[data-cart-icon="plus"]')?.outerHTML || '+';
      const imgIconHtml = tpl?.content.querySelector('[data-cart-icon="image"]')?.outerHTML || '';
      recList.innerHTML = prods
        .slice(0, 3)
        .map((p) => {
          const enName = document.documentElement.lang === 'en'
            ? (p.name_en || p.title_en || (p.slug ? p.slug.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ') : ''))
            : '';
          const title = esc(enName || p.title || p.name || 'Product');
          const url = esc(p.url || (p.slug ? `/products/${p.slug}` : '#'));
          const rawImg = p.featured_image || (Array.isArray(p.imageUrls) ? p.imageUrls[0] : '');
          const img = typeof rawImg === 'string' ? rawImg : (rawImg?.src || rawImg?.url || '');
          const variantId = p.selected_or_first_available_variant?.id || p.variants?.find((v) => v.available !== false)?.id || p.variants?.[0]?.id || p.id;
          const price = p.salePrice != null && Number(p.salePrice) > 0 ? Number(p.salePrice) : Number(p.price || 0);
          return `
            <div class="cart-rec__item">
              <a href="${url}" class="cart-rec__media block">
                ${img ? `<img src="${esc(img)}" alt="${title}" loading="lazy" />` : `<div class="w-full h-full flex items-center justify-center text-fg-muted">${imgIconHtml}</div>`}
              </a>
              <div class="min-w-0 flex-1 space-y-0.5">
                <a href="${url}" class="block text-xs font-medium text-fg truncate">${title}</a>
                <div class="price text-xs">${esc(window.ThemeMoney ? window.ThemeMoney.format(price) : String(price))}</div>
              </div>
              <button type="button" class="icon-button icon-button--outline icon-button--sm shrink-0" aria-label="Add to cart" data-quick-add="${esc(variantId)}">${plusHtml}</button>
            </div>
          `;
        })
        .join('');
      recWrap.classList.remove('hidden');
    } catch {
      recWrap.classList.add('hidden');
    }
  }

  function renderCartDrawer(cart) {
    const drawer = document.getElementById('CartDrawer');
    const itemsHost = drawer?.querySelector('[data-cart-items]');
    const subtotalEl = drawer?.querySelector('[data-cart-subtotal]');
    const emptyEl = drawer?.querySelector('[data-cart-empty]');
    const footerEl = drawer?.querySelector('[data-cart-footer]');

    document.querySelectorAll('[data-cart-count]').forEach((badge) => {
      const count = Number(cart?.item_count || 0);
      badge.textContent = String(count);
      badge.classList.toggle('hidden', count === 0);
    });

    syncShippingBars(cart);

    if (!drawer || !itemsHost) return;
    const sig = cartSignature(cart);
    if (sig === lastCartSig) return;
    lastCartSig = sig;
    const items = Array.isArray(cart?.items) ? cart.items : [];

    void syncDrawerRecommendations(drawer, cart);

    if (items.length === 0) {
      itemsHost.innerHTML = '';
      if (emptyEl) emptyEl.classList.remove('hidden');
      if (footerEl) footerEl.classList.add('hidden');
      if (subtotalEl) subtotalEl.textContent = window.ThemeMoney.format(0);
      return;
    }

    if (emptyEl) emptyEl.classList.add('hidden');
    if (footerEl) footerEl.classList.remove('hidden');
    const discountRow = drawer?.querySelector('[data-cart-drawer-discount-row]');
    const discountCouponEl = drawer?.querySelector('[data-cart-drawer-coupon]');
    const discountEl = drawer?.querySelector('[data-cart-drawer-discount]');
    const discountAmt = Number(cart?.total_discount || 0);
    if (discountRow) {
      discountRow.classList.toggle('hidden', discountAmt <= 0);
      if (discountCouponEl) {
        const code = String(cart?.coupon_code || '').trim();
        discountCouponEl.textContent = code ? `(${code})` : '';
        discountCouponEl.classList.toggle('hidden', !code);
      }
      if (discountEl) discountEl.textContent = `-${window.ThemeMoney.format(discountAmt)}`;
    }
    if (subtotalEl) subtotalEl.textContent = window.ThemeMoney.format(cart.total_price || 0);

    const iconTpl = drawer.querySelector('template[data-cart-icons]');
    const removeLabel = iconTpl?.content.querySelector('[data-cart-icon="remove"]')?.textContent?.trim() || 'Remove';
    const minusHtml = iconTpl?.content.querySelector('[data-cart-icon="minus"]')?.outerHTML || '&minus;';
    const plusHtml = iconTpl?.content.querySelector('[data-cart-icon="plus"]')?.outerHTML || '+';
    const imgFallbackHtml = iconTpl?.content.querySelector('[data-cart-icon="image"]')?.outerHTML || '';

    itemsHost.innerHTML = items
      .map((item, idx) => {
        const line = idx + 1;
        const isGift = Boolean(item.is_gift);
        const productTitle = (document.documentElement.lang || '').toLowerCase().startsWith('en') && item.product_title_en ? item.product_title_en : item.product_title;
        const variantTitle = item.variant_title && item.variant_title !== 'Default Title' ? item.variant_title : '';
        const rawImg = item.image || item.featured_image;
        const imgSrc = typeof rawImg === 'string' ? rawImg : (rawImg?.src || rawImg?.url || '');
        const imgHtml = imgSrc
          ? `<img src="${esc(imgSrc)}" alt="${esc(productTitle)}" class="cart-line__img" loading="lazy" />`
          : `<div class="cart-line__img flex items-center justify-center text-fg-muted">${imgFallbackHtml}</div>`;

        const linePrice = Number(item.line_price ?? item.price * item.quantity);
        const origLinePrice = Number(item.original_line_price || 0);
        const priceHtml = origLinePrice > linePrice
          ? `<div class="text-right"><span class="price__compare block text-xs">${esc(window.ThemeMoney.format(origLinePrice))}</span><span class="price">${esc(window.ThemeMoney.format(linePrice))}</span></div>`
          : `<span class="price">${esc(window.ThemeMoney.format(linePrice))}</span>`;

        return `
          <div class="cart-line" data-cart-line="${line}">
            <a href="${esc(item.url || '#')}" class="cart-line__media">${imgHtml}</a>
            <div class="cart-line__body">
              <div class="cart-line__top">
                <div class="min-w-0 flex-1">
                  <a href="${esc(item.url || '#')}" class="cart-line__title">${esc(productTitle)}</a>
                  ${isGift ? '<span class="badge badge--primary mt-1">Gift</span>' : (variantTitle ? `<div class="cart-line__variant">${esc(variantTitle)}</div>` : '')}
                </div>
                ${isGift ? '' : `<button type="button" class="cart-remove" data-cart-remove="${line}">${esc(removeLabel)}</button>`}
              </div>
              <div class="cart-line__bottom">
                ${
                  isGift
                    ? `<span class="text-xs text-fg-muted tabular-nums">Qty: ${Number(item.quantity)}</span>`
                    : `<div class="cart-qty">
                        <button type="button" class="icon-button" aria-label="Decrease quantity" data-cart-qty="${line}:${Math.max(0, Number(item.quantity) - 1)}">${minusHtml}</button>
                        <span class="cart-qty__val">${Number(item.quantity)}</span>
                        <button type="button" class="icon-button" aria-label="Increase quantity" data-cart-qty="${line}:${Number(item.quantity) + 1}">${plusHtml}</button>
                      </div>`
                }
                ${priceHtml}
              </div>
            </div>
          </div>`;
      })
      .join('');
  }

  async function renderCartPage(cart) {
    const pageRoot = document.querySelector('[data-cart-page-root]');
    if (!pageRoot) return;
    let html = cart?.sections?.main;
    if (!html) {
      try {
        const fresh = await window.ThemeCart.get('main');
        html = fresh?.sections?.main;
      } catch {
        return;
      }
    }
    if (!html || typeof html !== 'string') return;
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const nextRoot = doc.querySelector('[data-cart-page-root]');
    if (!nextRoot) return;

    const activeEl = document.activeElement;
    const wasNoteFocused = activeEl && activeEl.matches('[data-cart-note-input]');
    const draftNote = wasNoteFocused ? activeEl.value : null;
    const selStart = wasNoteFocused ? activeEl.selectionStart : null;
    const selEnd = wasNoteFocused ? activeEl.selectionEnd : null;

    pageRoot.innerHTML = nextRoot.innerHTML;
    window.ThemeAutoMount?.mount(pageRoot);
    if (cart && Array.isArray(cart.items)) syncShippingBars(cart);

    if (wasNoteFocused) {
      const nextNote = pageRoot.querySelector('[data-cart-note-input]');
      if (nextNote) {
        if (draftNote !== null) nextNote.value = draftNote;
        nextNote.focus();
        if (selStart !== null && selEnd !== null) {
          try { nextNote.setSelectionRange(selStart, selEnd); } catch {}
        }
      }
    }
  }

  function initCartPageControls(root) {
    root.querySelectorAll('[data-shipping-fill][data-pct]').forEach((fill) => {
      if (!fill.style.width) {
        const pct = Math.min(100, Math.max(0, Number(fill.getAttribute('data-pct') || 0)));
        fill.style.width = `${pct}%`;
      }
    });

    root.querySelectorAll('[data-cart-note-input]').forEach((input) => {
      if (input._noteBound) return;
      input._noteBound = true;
      let noteTimer = null;
      input.addEventListener('input', () => {
        clearTimeout(noteTimer);
        noteTimer = setTimeout(() => {
          void window.ThemeCart?.update({ note: input.value }, { silent: true }).catch(() => {});
        }, 450);
      });
    });

    root.querySelectorAll('[data-cart-coupon-form]').forEach((form) => {
      if (form._cpBound) return;
      form._cpBound = true;
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const input = form.querySelector('[data-cart-coupon-input]');
        const status = form.querySelector('[data-cart-coupon-status]');
        const submitBtn = form.querySelector('button[type="submit"]');
        const code = String(input?.value || '').trim();
        if (submitBtn) submitBtn.setAttribute('disabled', 'disabled');
        try {
          await window.ThemeCart.discount(code);
        } catch (err) {
          if (status) {
            status.textContent = err.message || 'Invalid discount code';
            status.className = 'text-xs text-danger';
          }
        } finally {
          if (submitBtn) submitBtn.removeAttribute('disabled');
        }
      });
    });
  }

  let cartMutationInFlight = false;

  document.addEventListener('click', async (e) => {
    const clearCouponBtn = e.target.closest('[data-cart-coupon-clear]');
    if (clearCouponBtn) {
      e.preventDefault();
      if (cartMutationInFlight) return;
      cartMutationInFlight = true;
      clearCouponBtn.setAttribute('disabled', 'disabled');
      try {
        await window.ThemeCart.discount('');
      } catch (err) {
        window.ThemeToast?.show(err.message, 'danger');
      } finally {
        cartMutationInFlight = false;
        clearCouponBtn.removeAttribute('disabled');
      }
      return;
    }

    const clearCartBtn = e.target.closest('[data-cart-clear]');
    if (clearCartBtn) {
      e.preventDefault();
      if (cartMutationInFlight) return;
      cartMutationInFlight = true;
      clearCartBtn.setAttribute('disabled', 'disabled');
      try {
        await window.ThemeCart.clear();
      } catch (err) {
        window.ThemeToast?.show(err.message, 'danger');
      } finally {
        cartMutationInFlight = false;
        clearCartBtn.removeAttribute('disabled');
      }
      return;
    }

    const removeBtn = e.target.closest('[data-cart-remove]');
    if (removeBtn) {
      if (cartMutationInFlight) return;
      const line = Number(removeBtn.getAttribute('data-cart-remove'));
      if (!line) return;
      cartMutationInFlight = true;
      removeBtn.setAttribute('disabled', 'disabled');
      try {
        await window.ThemeCart.change(line, 0);
      } catch (err) {
        window.ThemeToast?.show(err.message, 'danger');
      } finally {
        cartMutationInFlight = false;
        removeBtn.removeAttribute('disabled');
      }
      return;
    }

    const qtyBtn = e.target.closest('[data-cart-qty]');
    if (qtyBtn) {
      if (cartMutationInFlight) return;
      const [line, qty] = String(qtyBtn.getAttribute('data-cart-qty') || '').split(':').map(Number);
      if (!line || Number.isNaN(qty)) return;
      cartMutationInFlight = true;
      qtyBtn.setAttribute('disabled', 'disabled');
      try {
        await window.ThemeCart.change(line, qty);
      } catch (err) {
        window.ThemeToast?.show(err.message, 'danger');
      } finally {
        cartMutationInFlight = false;
        qtyBtn.removeAttribute('disabled');
      }
    }
  });

  window.ThemeBus?.on('cart:updated', ({ cart, openDrawer }) => {
    if (cart && Array.isArray(cart.items)) {
      renderCartDrawer(cart);
      void renderCartPage(cart);
    } else {
      window.ThemeCart.get().then((fresh) => {
        renderCartDrawer(fresh);
        void renderCartPage(fresh);
      }).catch(() => {});
    }
    if (openDrawer) {
      window.ThemeOverlay?.open('CartDrawer');
    }
  });

  let cartSynced = false;
  window.ThemeAutoMount?.register((root) => {
    initCartPageControls(root);
    if (cartSynced) return;
    cartSynced = true;
    window.ThemeCart?.get('').then(renderCartDrawer).catch(() => {});
  });
})();
