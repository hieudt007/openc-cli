/* Product page: variant gate, sticky-bar sheet and review steps. Loaded before the core plugins run. */
(function () {
  'use strict';
  if (window.SummerProductPage) return;
  window.SummerProductPage = true;
  const qs = (root, sel) => root.querySelector(sel);
  const qsa = (root, sel) => [...root.querySelectorAll(sel)];
  const pdp = () => qs(document, '[data-contract-section="main-product"]');
  const picked = (picker) => qsa(picker, '[data-option-group]').map((g) => qs(g, 'input:checked, select')?.value || '');
  const missingChoice = (root) => {
    const picker = root && qs(root, 'variant-picker');
    return picker && picked(picker).some((v) => !v) ? picker : null;
  };
  const askForChoice = (picker) => {
    const message = qs(picker, '[data-variant-message]');
    if (message) message.hidden = false;
    picker.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    qs(picker, 'input, select')?.focus({ preventScroll: true });
  };

  // The core matches on a partial selection: keep the form id empty until every option is chosen.
  document.addEventListener('change', (e) => {
    const picker = e.target.closest('variant-picker');
    if (!picker) return;
    const done = picked(picker).every(Boolean);
    const root = picker.closest('[data-product-root]');
    const message = qs(picker, '[data-variant-message]');
    if (message && done) message.hidden = true;
    queueMicrotask(() => {
      const id = root && qs(root, 'product-form input[name="id"]');
      if (id && !done) id.value = '';
    });
  });

  // Capture phase: stops the core from adding while a choice is missing.
  document.addEventListener('submit', (e) => {
    const host = e.target.closest('product-form');
    const picker = host && missingChoice(host.closest('[data-product-root]'));
    if (!picker) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    askForChoice(picker);
  }, true);

  // Buy it now: add the chosen variant, then go straight to checkout.
  document.addEventListener('click', async (e) => {
    const button = e.target.closest('[data-buy-now]');
    if (!button) return;
    const root = button.closest('[data-product-root]');
    const picker = missingChoice(root);
    if (picker) return askForChoice(picker);
    const id = root && qs(root, 'product-form input[name="id"]')?.value;
    if (!id) return;
    button.disabled = true;
    try {
      await window.ThemeCart.add(id, qs(root, 'quantity-input input')?.value || 1, {}, { openDrawer: false });
      location.assign('/checkout');
    } catch {
      button.disabled = false;
    }
  });

  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-sticky-add]')) {
      const section = pdp();
      const picker = missingChoice(section);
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
    const picker = pdp() && qs(pdp(), 'variant-picker');
    if (picker) {
      const values = option.dataset.sheetOptions.split('||');
      qsa(picker, '[data-option-group]').forEach((group, i) => {
        const radio = qsa(group, 'input').find((r) => r.value === values[i]);
        if (radio) radio.checked = true;
      });
      qs(picker, 'input:checked')?.dispatchEvent(new Event('change', { bubbles: true }));
    }
    window.ThemeOverlay?.close(option.closest('[data-sticky-sheet-open]').id);
  });

  // Review popup: rating, comment, name, done. plugin-reviews.js keeps upload and submit.
  const showStep = (form, step) => {
    const done = step === 'done';
    form.dataset.step = step;
    qsa(form, '[data-review-step]').forEach((el) => { el.hidden = el.dataset.reviewStep !== String(step); });
    qs(form, '[data-review-progress]').value = done ? 3 : step;
    qs(form, '[data-review-back]').hidden = done || step === 1;
    qs(form, '[data-review-next]').hidden = done || step === 3;
    qs(form, '[data-review-submit]').hidden = step !== 3;
    qs(form, '[data-review-error]').hidden = true;
  };
  const stepValid = (form, step) => {
    const ok = step === 1
      ? Boolean(qs(form, 'input[name="rating"]:checked'))
      : Boolean(qs(form, step === 2 ? '[data-review-comment]' : '[data-review-name]').value.trim());
    qs(form, '[data-review-error]').hidden = ok;
    return ok;
  };
  document.addEventListener('click', (e) => {
    const form = e.target.closest('[data-review-form]');
    if (form) {
      const step = Number(form.dataset.step || 1);
      if (e.target.closest('[data-review-next]') && stepValid(form, step)) showStep(form, step + 1);
      if (e.target.closest('[data-review-back]')) showStep(form, step - 1);
    }
    const root = e.target.closest('[data-review-toggle]')?.closest('product-reviews');
    if (!root) return;
    const reviewForm = qs(root, '[data-review-form]');
    if (reviewForm.dataset.step === 'done') showStep(reviewForm, 1);
    // The core toggles `hidden` on the wrap; the popup owns visibility.
    setTimeout(() => qs(root, '[data-review-form-wrap]').removeAttribute('hidden'), 0);
  });
  document.addEventListener('submit', (e) => {
    const form = e.target.closest('[data-review-form]');
    if (!form) return;
    const step = Number(form.dataset.step || 1);
    if (step !== 3 || !stepValid(form, 3)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (step < 3 && stepValid(form, step)) showStep(form, step + 1);
      return;
    }
    const status = qs(form, '[data-review-status]');
    const watch = new MutationObserver(() => {
      if (status.classList.contains('text-success')) {
        status.hidden = true;
        showStep(form, 'done');
        watch.disconnect();
      } else if (status.classList.contains('text-danger')) watch.disconnect();
    });
    watch.observe(status, { attributes: true, childList: true });
  }, true);
})();
