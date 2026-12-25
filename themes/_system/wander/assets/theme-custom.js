// Wander booking behaviour. Core JS stays untouched; hooks are data-booking-*.
(function () {
  const money = (n) => (window.ThemeMoney ? window.ThemeMoney.format(n) : String(n));
  const optionsOf = (v) => (Array.isArray(v.options) && v.options.length ? v.options : [v.option1, v.option2]);
  const stockOf = (v) => {
    const s = v.inventory_quantity ?? v.stock;
    return s == null || Number(s) <= 0 ? (v.available === false ? 0 : 99) : Number(s);
  };

  function readVariants(box) {
    try {
      return JSON.parse(box.querySelector('script[data-booking-data]').textContent) || [];
    } catch {
      return [];
    }
  }

  function chosenDate(box) {
    return box.querySelector('[data-booking-date]:checked')?.value || '';
  }

  const dateMissing = (box) => box.dataset.needsDate === 'true' && !chosenDate(box);

  function variantFor(box, type) {
    const hasDates = Boolean(box.querySelector('[data-booking-date]'));
    const date = chosenDate(box);
    const list = box._variants.filter((v) => {
      const o = optionsOf(v);
      if (hasDates && date && String(o[0]) !== date) return false;
      return !type || String(o[1]) === type;
    });
    if (!hasDates) return list.find((v) => v.available !== false) || list[0];
    if (date) return list[0];
    return list.filter((v) => v.available !== false).sort((a, b) => a.price - b.price)[0] || list[0];
  }

  function showError(box, message) {
    const el = box.querySelector('[data-booking-error]');
    if (!el) return window.ThemeToast?.show(message, 'danger');
    el.textContent = message || '';
    el.hidden = !message;
  }

  function refresh(box) {
    const missing = dateMissing(box);
    let total = 0;
    box.querySelectorAll('[data-booking-row]').forEach((row, index) => {
      const variant = variantFor(box, row.dataset.bookingRow);
      const input = row.querySelector('[data-booking-qty]');
      const open = Boolean(variant) && variant.available !== false;
      const max = open ? stockOf(variant) : 0;
      const min = open && index === 0 ? 1 : 0;
      input.min = String(min);
      input.max = String(max);
      const value = Math.min(max, Math.max(min, parseInt(input.value, 10) || 0));
      input.value = String(value);
      row.querySelector('[data-qty-step="-1"]').disabled = value <= min;
      row.querySelector('[data-qty-step="1"]').disabled = value >= max;
      const price = row.querySelector('[data-booking-row-price]');
      if (variant && price) price.textContent = money(variant.price);
      if (variant) total += variant.price * value;
    });
    if (!box.querySelector('[data-booking-row]')) total = variantFor(box, '')?.price || 0;
    const totalEl = box.querySelector('[data-booking-total]');
    if (totalEl) totalEl.textContent = missing ? totalEl.dataset.empty : money(total);
  }

  function initBooking(root) {
    const boxes = [...root.querySelectorAll('[data-booking]')];
    if (root.matches?.('[data-booking]')) boxes.push(root);
    boxes.forEach((box) => {
      if (box._bookingBound) return;
      box._bookingBound = true;
      box._variants = readVariants(box);
      box.addEventListener('change', (e) => {
        if (e.target.matches('[data-booking-date], [data-booking-qty]')) {
          showError(box, '');
          refresh(box);
        }
        if (e.target.matches('[data-booking-gone]')) syncNotify(box);
      });
      // Runs after quantity-input (a descendant) has stepped the value.
      box.addEventListener('click', (e) => {
        if (e.target.closest('[data-qty-step]')) refresh(box);
      });
      refresh(box);
      syncNotify(box);
    });
  }

  // The core hides <stock-notify> when the picked date has seats; keep it for sold-out dates.
  function syncNotify(box) {
    const select = box.querySelector('[data-booking-gone]');
    const notify = box.querySelector('stock-notify');
    if (!notify) return;
    notify.hidden = false;
    if (select) notify.setAttribute('data-variant-id', select.value);
  }

  document.addEventListener('variant:change', (e) => {
    const box = e.detail?.sectionRoot?.querySelector?.('[data-booking]');
    if (box) syncNotify(box);
    const image = e.detail?.variant?.featured_image;
    const src = typeof image === 'string' ? image : image?.src || image?.url;
    const track = e.detail?.sectionRoot?.querySelector?.('[data-booking-track]');
    if (!src || !track) return;
    const path = (u) => new URL(u, location.origin).pathname;
    const tile = [...track.children].find((t) => t.dataset.src && path(t.dataset.src) === path(src));
    if (tile && tile !== track.firstElementChild) track.prepend(tile);
  });

  async function book(box, form) {
    const button = form.querySelector('[data-booking-submit]');
    if (dateMissing(box)) {
      showError(box, box.dataset.msgDate);
      const dates = box.querySelector('[data-booking-dates]');
      dates?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      dates?.querySelector('input:not(:disabled)')?.focus({ preventScroll: true });
      return;
    }
    refresh(box);
    const items = [];
    const rows = [...box.querySelectorAll('[data-booking-row]')];
    rows.forEach((row) => {
      const variant = variantFor(box, row.dataset.bookingRow);
      const quantity = parseInt(row.querySelector('[data-booking-qty]').value, 10) || 0;
      if (variant && quantity > 0) items.push({ id: variant.id, quantity });
    });
    if (!rows.length) {
      const variant = variantFor(box, '');
      if (variant) items.push({ id: variant.id, quantity: 1 });
    }
    if (!items.length) return showError(box, box.dataset.msgTravellers);
    showError(box, '');
    button.disabled = true;
    button.setAttribute('data-loading', 'true');
    try {
      await window.ThemeRequests.requestJson('/cart/add.js', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items }),
      });
      window.location.href = box.dataset.checkoutUrl || '/checkout';
    } catch (err) {
      const message = err?.message || box.dataset.msgError;
      showError(box, message);
      window.ThemeToast?.show(message, 'danger');
      button.disabled = false;
      button.removeAttribute('data-loading');
    }
  }

  // Capture phase: the core product-form listener must not add a second time.
  document.addEventListener('submit', (e) => {
    const form = e.target.closest?.('[data-booking-form]');
    const box = form?.closest('[data-booking]');
    if (!box) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    initBooking(box);
    book(box, form);
  }, true);

  // Coming back with the browser button must not leave the button spinning.
  window.addEventListener('pageshow', (e) => {
    if (!e.persisted) return;
    document.querySelectorAll('[data-booking-submit][data-loading]').forEach((b) => {
      b.disabled = false;
      b.removeAttribute('data-loading');
    });
  });

  /* gallery */
  document.addEventListener('click', (e) => {
    const tile = e.target.closest('[data-booking-tile]');
    if (!tile) return;
    const gallery = tile.closest('product-gallery');
    if (!gallery || gallery.dataset.zoomMode === 'none') return;
    let images = [];
    try {
      images = JSON.parse(gallery.querySelector('script[data-gallery-images]').textContent);
    } catch {}
    window.ThemeZoom?.open(images, Number(tile.dataset.bookingTile));
  });

  document.addEventListener('pointermove', (e) => {
    const tile = e.target.closest?.('.tour-gallery--zoom-hover [data-booking-tile]');
    const img = tile?.querySelector('img');
    if (!img) return;
    const r = tile.getBoundingClientRect();
    img.style.transformOrigin = `${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`;
  });

  function initGallery(root) {
    root.querySelectorAll('[data-booking-track]').forEach((track) => {
      const counter = track.parentElement.querySelector('[data-booking-counter]');
      if (track._bound || !counter) return;
      track._bound = true;
      track.addEventListener('scroll', () => {
        counter.textContent = String(Math.round(track.scrollLeft / track.clientWidth) + 1);
      }, { passive: true });
    });
  }

  /* anchor tabs */
  function initTabs(root) {
    root.querySelectorAll('[data-booking-tabs]').forEach((nav) => {
      if (nav._bound) return;
      nav._bound = true;
      const links = [...nav.querySelectorAll('a')].filter((a) => {
        if (document.querySelector(a.getAttribute('href'))) return true;
        a.remove();
        return false;
      });
      const sync = () => {
        const line = nav.getBoundingClientRect().bottom + 48;
        let active = links[0];
        links.forEach((a) => {
          if (document.querySelector(a.getAttribute('href')).getBoundingClientRect().top <= line) active = a;
        });
        links.forEach((a) => {
          if (a === active) a.setAttribute('aria-current', 'true');
          else a.removeAttribute('aria-current');
        });
      };
      window.addEventListener('scroll', sync, { passive: true });
    });
  }

  /* sticky bar */
  const mainBox = () => document.querySelector('[data-pdp-section] [data-booking]');

  function openSheet(sheet, open) {
    if (!sheet) return;
    if (window.ThemeOverlay) window.ThemeOverlay[open ? 'open' : 'close'](sheet.id);
  }

  document.addEventListener('click', (e) => {
    const trigger = e.target.closest('[data-sticky-add], [data-booking-sticky-date]');
    if (trigger) {
      const box = mainBox();
      if (!box) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      initBooking(box);
      const form = box.querySelector('[data-booking-form]');
      if (trigger.matches('[data-sticky-add]') && !dateMissing(box) && form) return form.requestSubmit();
      const sheet = document.querySelector('[data-sticky-sheet]');
      if (sheet && window.matchMedia('(max-width: 749px)').matches) return openSheet(sheet, true);
      if (dateMissing(box)) showError(box, box.dataset.msgDate);
      (box.querySelector('[data-booking-dates]') || box).scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    const pick = e.target.closest('[data-booking-pick]');
    if (!pick) return;
    const box = mainBox();
    const radio = [...box.querySelectorAll('[data-booking-date]')].find((r) => r.value === pick.dataset.bookingPick);
    openSheet(pick.closest('[data-sticky-sheet]'), false);
    if (!radio) return;
    radio.checked = true;
    radio.dispatchEvent(new Event('change', { bubbles: true }));
    box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, true);

  function initSticky(root) {
    root.querySelectorAll('[data-sticky-cart]').forEach((bar) => {
      if (bar._bookingBound) return;
      bar._bookingBound = true;
      const label = bar.querySelector('[data-booking-sticky-label]');
      if (label) {
        document.addEventListener('change', (e) => {
          if (e.target.matches('[data-pdp-section] [data-booking-date]')) label.textContent = e.target.value;
        });
        const box = mainBox();
        if (box && chosenDate(box)) label.textContent = chosenDate(box);
      }
      const submit = mainBox()?.querySelector('[data-booking-submit]');
      if (submit && 'IntersectionObserver' in window) {
        new IntersectionObserver(([entry]) => bar.toggleAttribute('data-booking-inview', entry.isIntersecting)).observe(submit);
      }
    });
  }

  /* review popup: three steps */
  function reviewStep(host, step) {
    host.dataset.step = step;
    host.querySelectorAll('[data-review-step]').forEach((el) => {
      el.hidden = el.dataset.reviewStep !== String(step);
    });
    const back = host.querySelector('[data-review-back]');
    const next = host.querySelector('[data-review-next]');
    const send = host.querySelector('[data-review-submit]');
    if (back) back.hidden = step === 1 || step === 'done';
    if (next) next.hidden = step === 3 || step === 'done';
    if (send) send.hidden = step !== 3;
    const bar = host.querySelector('[data-booking-progress]');
    if (bar) bar.value = step === 'done' ? 3 : step;
  }

  function reviewStepValid(host, step) {
    const current = host.querySelector(`[data-review-step="${step}"]`);
    const fields = [...current.querySelectorAll('input[required], textarea[required]')];
    const ok = fields.every((f) => (f.type === 'radio' ? current.querySelector(`[name="${f.name}"]:checked`) : f.value.trim()));
    current.querySelector('[data-booking-step-error]').hidden = Boolean(ok);
    return Boolean(ok);
  }

  function reviewAdvance(host) {
    const step = Number(host.dataset.step || 1);
    if (reviewStepValid(host, step)) reviewStep(host, step + 1);
  }

  document.addEventListener('click', (e) => {
    const toggle = e.target.closest('product-reviews [data-review-toggle]');
    if (toggle) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const host = toggle.closest('product-reviews');
      if (host.dataset.step === 'done' || !host.dataset.step) reviewStep(host, 1);
      window.ThemeOverlay?.open(toggle.dataset.modalOpen);
      return;
    }
    const nav = e.target.closest('[data-review-next], [data-review-back]');
    if (!nav) return;
    const host = nav.closest('product-reviews');
    if (nav.matches('[data-review-next]')) reviewAdvance(host);
    else reviewStep(host, Math.max(1, Number(host.dataset.step) - 1));
  }, true);

  document.addEventListener('submit', (e) => {
    const form = e.target.closest?.('[data-review-form]');
    if (!form) return;
    const host = form.closest('product-reviews');
    const step = Number(host.dataset.step || 1);
    if (step >= 3 && reviewStepValid(host, 3)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (step < 3) reviewAdvance(host);
  }, true);

  function initReviews(root) {
    root.querySelectorAll('product-reviews').forEach((host) => {
      if (host._bookingBound) return;
      host._bookingBound = true;
      const status = host.querySelector('[data-review-status]');
      if (!status) return;
      new MutationObserver(() => {
        if (status.getAttribute('data-status-state') === 'success') reviewStep(host, 'done');
      }).observe(status, { attributes: true, attributeFilter: ['data-status-state'], childList: true });
    });
  }

  // Product content tabs: a row marked "open by default" starts selected.
  function initOpenTab(root) {
    root.querySelectorAll('[data-booking-open]').forEach((panel) => {
      if (panel._bound) return;
      panel._bound = true;
      panel.closest('[data-tabs-root]')?.querySelector(`[data-tab-trigger="${panel.dataset.tabPanel}"]`)?.click();
    });
  }

  function init(root) {
    initOpenTab(root);
    initBooking(root);
    initGallery(root);
    initTabs(root);
    initSticky(root);
    initReviews(root);
  }
  if (window.ThemeAutoMount) window.ThemeAutoMount.register(init);
  else document.addEventListener('DOMContentLoaded', () => init(document));
})();

/* Hide the sticky bar while the booking box itself is on screen. */
(() => {
  const box = document.querySelector('[data-booking]');
  const bar = document.querySelector('[data-sticky-cart]');
  if (!box || !bar || !('IntersectionObserver' in window)) return;
  new IntersectionObserver(([entry]) => bar.toggleAttribute('data-booking-visible', entry.isIntersecting)).observe(box);
})();
