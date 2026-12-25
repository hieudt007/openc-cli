document.querySelectorAll('[data-drag-scroll]').forEach((el) => {
  let x = 0, left = 0, down = false, moved = false;
  el.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' || e.button) return; down = true; moved = false; x = e.clientX; left = el.scrollLeft; });
  window.addEventListener('pointermove', (e) => { if (!down) return; if (Math.abs(e.clientX - x) > 5) { moved = true; el.setAttribute('data-dragging', ''); } if (moved) el.scrollLeft = left - (e.clientX - x); });
  window.addEventListener('pointerup', () => { down = false; el.removeAttribute('data-dragging'); });
  el.addEventListener('click', (e) => { if (moved) { e.preventDefault(); moved = false; } }, true);
});
/* rail catalogue group: merge into assets/theme-custom.js, load with defer AFTER plugin-commerce.js and plugin-reviews.js. */
(function () {
  'use strict';
  const qs = (root, sel) => root.querySelector(sel);
  const qsa = (root, sel) => [...root.querySelectorAll(sel)];
  const picked = (picker) => qsa(picker, '[data-option-group]').map((g) => qs(g, 'input:checked')?.value || '');
  const pdp = () => qs(document, '[data-section-type="main-product"]');

  // Root of the product that owns a buy control, and whether a variant is still missing.
  const missingChoice = (root) => {
    const picker = root && qs(root, 'variant-picker');
    return picker && picked(picker).some((v) => !v) ? picker : null;
  };

  const askForChoice = (picker) => {
    const msg = qs(picker, '[data-variant-message]');
    if (msg) msg.hidden = false;
    picker.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    qs(picker, 'input')?.focus({ preventScroll: true });
  };

  // Core matches a variant on a partial selection; keep the form id empty until every option is chosen.
  document.addEventListener('change', (e) => {
    const picker = e.target.closest('variant-picker');
    if (!picker) return;
    const values = picked(picker);
    const root = picker.closest('[data-product-root]');
    const done = values.every(Boolean);
    const msg = qs(picker, '[data-variant-message]');
    if (msg && done) msg.hidden = true;
    queueMicrotask(() => {
      const id = root && qs(root, 'product-form input[name="id"]');
      if (id && !done) id.value = '';
      if (root !== pdp()) return;
      qsa(document, '[data-sticky-add]').forEach((b) => b.setAttribute('data-variant-id', done ? id?.value || '' : ''));
      qsa(document, '[data-sticky-choice]').forEach((a) => {
        a.textContent = done ? values.join(' / ') : a.dataset.emptyLabel;
      });
    });
  });

  const pickOptions = (picker, values) => {
    qsa(picker, '[data-option-group]').forEach((group, i) => {
      const radio = qsa(group, 'input').find((r) => r.value === values[i]);
      if (radio) radio.checked = true;
    });
    qs(picker, 'input:checked')?.dispatchEvent(new Event('change', { bubbles: true }));
  };

  // Capture phase: stops the core from adding when no variant is chosen.
  document.addEventListener('submit', (e) => {
    const host = e.target.closest('product-form');
    if (!host) return;
    const picker = missingChoice(host.closest('[data-product-root]'));
    if (!picker) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    askForChoice(picker);
  }, true);

  document.addEventListener('click', (e) => {
    const sticky = e.target.closest('[data-sticky-add]');
    if (sticky) {
      const picker = missingChoice(pdp());
      if (!picker) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const sheet = qs(document, '[data-sticky-sheet-open]');
      if (sheet && matchMedia('(max-width: 749px)').matches) window.ThemeOverlay?.open(sheet.id);
      else askForChoice(picker);
    }
  }, true);

  document.addEventListener('click', (e) => {
    const option = e.target.closest('[data-sheet-options]');
    if (!option) return;
    const picker = qs(pdp() || document, 'variant-picker');
    if (picker) pickOptions(picker, option.dataset.sheetOptions.split('||'));
    window.ThemeOverlay?.close(option.closest('[data-sticky-sheet-open]').id);
  });

  // Buy it now.
  document.addEventListener('click', async (e) => {
    const buy = e.target.closest('[data-buy-now]');
    if (!buy) return;
    const root = buy.closest('[data-product-root]');
    const picker = missingChoice(root);
    if (picker) return askForChoice(picker);
    const form = document.getElementById(buy.dataset.buyNow);
    const id = form && qs(form, 'input[name="id"]')?.value;
    if (!id || !window.ThemeCart) return;
    buy.disabled = true;
    try {
      const qty = qs(document, `input[name="quantity"][form="${form.id}"]`)?.value || 1;
      await window.ThemeCart.add(id, qty, {}, { openDrawer: false });
      location.href = '/checkout';
    } catch (err) {
      window.ThemeToast?.show(err.message, 'danger');
      buy.disabled = false;
    }
  });

  // Stacked gallery: open the zoom viewer (or magnify inline), and bring the variant image forward.
  document.addEventListener('click', (e) => {
    const tile = e.target.closest('[data-zoom-tile]');
    if (!tile) return;
    const gallery = tile.closest('product-gallery');
    if (gallery.dataset.zoomMode === 'hover' && matchMedia('(min-width: 750px) and (hover: hover)').matches) {
      if (tile.dataset.zoomActive) delete tile.dataset.zoomActive;
      else tile.dataset.zoomActive = 'true';
      return;
    }
    let images = [];
    try {
      images = JSON.parse(qs(gallery, '[data-gallery-images]').textContent);
    } catch {}
    window.ThemeZoom?.open(images, Number(tile.dataset.zoomTile));
  });
  document.addEventListener('mousemove', (e) => {
    const tile = e.target.closest?.('[data-zoom-tile][data-zoom-active="true"]');
    if (!tile) return;
    const r = tile.getBoundingClientRect();
    tile.querySelector('img').style.transformOrigin = `${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`;
  });
  document.addEventListener('variant:change', (e) => {
    const image = e.detail?.variant?.featured_image;
    const src = typeof image === 'string' ? image : image?.src || image?.url;
    if (!src) return;
    const path = (url) => new URL(url, location.origin).pathname;
    const gallery = qs(e.detail.sectionRoot, '.pdp-gallery');
    const tile = gallery && qsa(gallery, '[data-src]').find((t) => path(t.dataset.src) === path(src));
    if (tile) gallery.prepend(tile.closest('figure'));
  });

  // Review popup: four steps; plugin-reviews.js keeps upload and submit.
  const showStep = (form, step) => {
    form.dataset.step = step;
    qsa(form, '[data-review-step]').forEach((el) => { el.hidden = el.dataset.reviewStep !== String(step); });
    const done = step === 'done';
    qs(form, '[data-review-progress]').value = done ? 4 : step;
    qs(form, '[data-review-back]').hidden = done || step === 1;
    qs(form, '[data-review-next]').hidden = done || step === 4;
    qs(form, '[data-review-submit]').hidden = step !== 4;
    qs(form, '[data-review-error]').hidden = true;
  };
  const stepValid = (form, step) => {
    const field = { 2: '[data-review-comment]', 4: '[data-review-name]' }[step];
    const ok = step === 1
      ? Boolean(qs(form, 'input[name="rating"]:checked'))
      : !field || Boolean(qs(form, field).value.trim());
    qs(form, '[data-review-error]').hidden = ok;
    return ok;
  };
  document.addEventListener('click', (e) => {
    const form = e.target.closest('[data-review-form]');
    if (form) {
      const step = Number(form.dataset.step || 1);
      if (e.target.closest('[data-review-next]') && stepValid(form, step)) showStep(form, Math.min(step + 1, 4));
      if (e.target.closest('[data-review-back]')) showStep(form, step - 1);
    }
    const toggle = e.target.closest('[data-review-toggle]');
    if (toggle) {
      const root = toggle.closest('product-reviews');
      const reviewForm = root && qs(root, '[data-review-form]');
      if (!reviewForm) return;
      if (reviewForm.dataset.step === 'done') showStep(reviewForm, 1);
      setTimeout(() => qs(root, '[data-review-form-wrap]').removeAttribute('hidden'), 0);
    }
  });
  document.addEventListener('submit', (e) => {
    const form = e.target.closest('[data-review-form]');
    if (!form) return;
    const step = Number(form.dataset.step || 1);
    if (step < 4 || !stepValid(form, 4)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (step < 4 && stepValid(form, step)) showStep(form, step + 1);
      return;
    }
    const status = qs(form, '[data-review-status]');
    const watch = new MutationObserver(() => {
      const state = status.getAttribute('data-status-state');
      if (state === 'success') {
        status.hidden = true;
        showStep(form, 'done');
        watch.disconnect();
      } else if (state === 'error') watch.disconnect();
    });
    watch.observe(status, { attributes: true, attributeFilter: ['data-status-state'], childList: true });
  }, true);
})();
