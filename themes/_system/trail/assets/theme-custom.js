/* Trail: booking panel (departure date + adults/children), photo tiles,
   review steps and sticky bar guard. Extends the core through events and data-* only. */
(function () {
  const money = (n) => (window.ThemeMoney ? window.ThemeMoney.format(n) : String(n));

  function state(box) {
    const picker = box.querySelector('variant-picker');
    let variants = [];
    try { variants = JSON.parse(picker?.querySelector('script[type="application/json"]')?.textContent || '[]'); } catch {}
    const adults = Math.max(1, Number(box.querySelector('input[name="quantity"]')?.value) || 1);
    const children = Math.max(0, Number(box.querySelector('[data-child-qty]')?.value) || 0);
    const dateInput = picker?.querySelector('[data-option-group] input[data-seats]:checked');
    const date = dateInput?.value;
    const pick = (who) => variants.find((v) => v.options?.[0] === date && (!who || v.options[1] === who));
    const adult = date ? pick(box.dataset.adult) : null;
    const child = date && box.dataset.child ? pick(box.dataset.child) : null;
    const seats = dateInput ? Number(dateInput.dataset.seats) : null;
    return { hasDates: Boolean(picker), adults, children, date, adult, child, seats };
  }

  function showError(box, key) {
    const el = box.querySelector('[data-booking-error]');
    if (!el) return;
    el.textContent = key ? el.getAttribute(key) || '' : '';
    el.hidden = !key;
  }

  function sync(box) {
    const s = state(box);
    const row = box.querySelector('[data-booking-total-row]');
    if (s.adult && row) {
      const total = s.adults * s.adult.price + (s.child ? s.children * s.child.price : 0);
      box.querySelector('[data-booking-total]').textContent = money(total);
      row.hidden = false;
    }
    const childPrice = box.querySelector('[data-child-price]');
    if (childPrice && s.child) childPrice.textContent = ' · ' + money(s.child.price);
    const stock = box.querySelector('[data-pdp-stock]');
    if (stock && s.date && s.seats != null) {
      const low = s.seats <= Number(stock.dataset.lowThreshold || 6);
      stock.textContent = low ? `${stock.dataset.lowLabel} ${s.seats}` : stock.dataset.instockLabel;
      stock.dataset.stockState = low ? 'low' : 'in';
    }
    showError(box, null);
  }

  async function book(box, button) {
    const s = state(box);
    if (s.hasDates && !s.adult) {
      showError(box, 'data-pick-label');
      box.querySelector('variant-picker')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (s.seats != null && s.adults + s.children > s.seats) return showError(box, 'data-seats-label');
    const fallback = box.querySelector('input[name="id"]')?.value;
    const items = [{ id: s.adult ? s.adult.id : fallback, quantity: s.adults }];
    if (s.child && s.children > 0) items.push({ id: s.child.id, quantity: s.children });
    button?.setAttribute('data-loading', 'true');
    try {
      await window.ThemeRequests.requestJson('/api/cart/add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items }),
      });
      window.location.href = '/checkout';
    } catch (err) {
      button?.removeAttribute('data-loading');
      window.ThemeToast?.show(err?.message || 'Could not book this tour.', 'danger');
    }
  }

  document.addEventListener('change', (e) => {
    const box = e.target.closest?.('[data-booking]');
    if (box) sync(box);
  });
  document.addEventListener('click', (e) => {
    const step = e.target.closest?.('[data-booking] [data-qty-step]');
    if (step) setTimeout(() => sync(step.closest('[data-booking]')), 0);
  });

  // Booking goes straight to checkout with both traveller types.
  document.addEventListener('submit', (e) => {
    const box = e.target.closest?.('[data-booking]');
    if (!box || !e.target.closest('product-form')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    book(box, e.target.querySelector('[type="submit"]'));
  }, true);

  // Sticky bar: without a date, send desktop to the picker and give phones a date sheet.
  document.addEventListener('click', (e) => {
    const btn = e.target.closest?.('[data-sticky-add], [data-sticky-buy-now]');
    const box = document.querySelector('[data-booking]');
    if (!btn || !box) return;
    e.preventDefault();
    e.stopPropagation();
    const s = state(box);
    const sheet = document.querySelector('[data-sticky-sheet]');
    if (s.hasDates && !s.adult && sheet && window.matchMedia('(max-width: 749px)').matches) {
      window.ThemeOverlay?.open(sheet.id);
      return;
    }
    book(box, btn);
  }, true);

  document.addEventListener('click', (e) => {
    const choice = e.target.closest?.('[data-sheet-date]');
    if (!choice) return;
    const radio = document.querySelector(`[data-booking] input[data-seats][value="${CSS.escape(choice.dataset.sheetDate)}"]`);
    if (radio) {
      radio.checked = true;
      radio.dispatchEvent(new Event('change', { bubbles: true }));
    }
    window.ThemeOverlay?.close(choice.closest('[data-overlay]').id);
  });

  // Photo tiles open the core lightbox.
  document.addEventListener('click', (e) => {
    const tile = e.target.closest?.('[data-zoom-tile]');
    if (!tile) return;
    const gallery = tile.closest('product-gallery');
    if (gallery.dataset.zoomMode === 'none') return;
    let images = [];
    try { images = JSON.parse(gallery.querySelector('script[data-gallery-images]').textContent); } catch {}
    window.ThemeZoom?.open(images, Number(tile.dataset.zoomTile));
  });

  // Footer link columns stay open from tablet up.
  const wide = window.matchMedia('(min-width: 750px)');
  const syncFooter = () => document.querySelectorAll('[data-foot-menu]').forEach((d) => { d.open = wide.matches; });
  wide.addEventListener('change', syncFooter);
  syncFooter();
  document.addEventListener('shopify:section:load', syncFooter);

  // Review popup: three steps; plugin-reviews.js keeps upload and submit.
  function goStep(form, step) {
    form.querySelectorAll('[data-review-step]').forEach((el) => { el.hidden = el.dataset.reviewStep !== String(step); });
    const root = form.closest('[data-review-form-wrap]');
    root?.style.setProperty('--review-progress', `${(Math.min(Number(step) || 3, 3) / 3) * 100}%`);
    form.dataset.step = String(step);
  }
  function stepValid(form, step) {
    const box = form.querySelector(`[data-review-step="${step}"]`);
    const fields = [...box.querySelectorAll('[required]')];
    const bad = fields.find((f) => (f.type === 'radio' ? !form.querySelector(`[name="${f.name}"]:checked`) : !f.value.trim()));
    const msg = box.querySelector('[data-step-error]');
    if (msg) msg.hidden = !bad;
    return !bad;
  }
  document.addEventListener('click', (e) => {
    const next = e.target.closest?.('[data-review-next]');
    const back = e.target.closest?.('[data-review-back]');
    if (!next && !back) return;
    const form = e.target.closest('form');
    const step = Number(form.dataset.step || 1);
    if (back) return goStep(form, Math.max(1, step - 1));
    if (stepValid(form, step)) goStep(form, Math.min(3, step + 1));
  });
  document.addEventListener('submit', (e) => {
    const form = e.target.closest?.('[data-review-form]')?.closest('form') || (e.target.matches?.('[data-review-form]') ? e.target : null);
    if (!form) return;
    const step = Number(form.dataset.step || 1);
    if (step < 3) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (stepValid(form, step)) goStep(form, Math.min(3, step + 1));
      return;
    }
    if (!stepValid(form, 3)) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, true);
  // The review form lives in a popup, so the core's inline toggle must not hide it.
  document.addEventListener('click', (e) => {
    if (!e.target.closest?.('[data-review-toggle]')) return;
    setTimeout(() => document.querySelectorAll('[data-review-form-wrap][hidden]').forEach((w) => w.removeAttribute('hidden')), 0);
  });

  // Show the thank-you step once the core reports success.
  new MutationObserver((list) => {
    for (const m of list) {
      const el = m.target.nodeType === 1 ? m.target : m.target.parentElement;
      const status = el?.closest?.('[data-review-status]');
      if (status && status.getAttribute('data-status-state') === 'success') goStep(status.closest('form'), 'done');
    }
  }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-status-state'] });

  // Core checkout writes English fee texts; keep the translated labels.
  document.querySelectorAll('[data-checkout-shipping][data-free-label]').forEach((el) => {
    const sync = () => {
      const next = { Free: el.dataset.freeLabel, 'Select province': el.dataset.provinceLabel }[el.textContent];
      if (next && next !== el.textContent) el.textContent = next;
    };
    new MutationObserver(sync).observe(el, { childList: true, characterData: true, subtree: true });
    sync();
  });

  // Phones open the chat from the header; the button shows only when a chat is configured.
  const chat = document.querySelector('customer-chat');
  document.querySelectorAll('[data-chat-open]').forEach((button) => {
    if (!chat) return;
    button.hidden = false;
    // Only the phone button is the visible chat control, so only there it takes the shared toggle hook.
    if (window.matchMedia('(max-width: 749px)').matches) button.setAttribute('data-chat-toggle', '');
    button.addEventListener('click', () => chat.openChat?.());
  });

  // Payment method names arrive in English from the checkout API.
  document.querySelectorAll('[data-payment-methods][data-label-cod]').forEach((list) => {
    const names = { 'Cash on Delivery': list.dataset.labelCod, 'Bank Transfer': list.dataset.labelBank };
    const translate = () => {
      const walker = document.createTreeWalker(list, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const next = names[node.textContent.trim()];
        if (next && next !== node.textContent.trim()) node.textContent = next;
      }
    };
    new MutationObserver(translate).observe(list, { childList: true, subtree: true });
    translate();
  });

  // Hearts tapped before sign-in live in localStorage; show them when the account list comes back empty.
  document.querySelectorAll('[data-account-wishlist]').forEach((host) => {
    const list = host.querySelector('[data-account-wishlist-items]');
    const empty = host.querySelector('[data-account-wishlist-empty]');
    if (!list || !empty) return;
    const fill = async () => {
      if (empty.hidden || list.childElementCount) return;
      let ids = [];
      try { ids = JSON.parse(localStorage.getItem('os_wishlist_v1') || '[]'); } catch { return; }
      if (!ids.length) return;
      const data = await window.ThemeRequests.requestJson(`/api/cart/products?ids=${encodeURIComponent(ids.join(','))}`).catch(() => null);
      if (!data?.products?.length || list.childElementCount) return;
      list.append(...data.products.map((p) => {
        const link = document.createElement('a');
        link.href = p.url || `/products/${p.slug}`;
        const src = p.featured_image?.src || p.featured_image || p.imageUrls?.[0];
        if (typeof src === 'string') { const img = document.createElement('img'); img.src = src; img.alt = ''; link.append(img); }
        const name = document.createElement('span');
        name.textContent = p.title || p.name;
        link.append(name);
        return link;
      }));
      list.hidden = false;
      empty.hidden = true;
    };
    new MutationObserver(fill).observe(empty, { attributes: true, attributeFilter: ['hidden'] });
    fill();
  });
})();
