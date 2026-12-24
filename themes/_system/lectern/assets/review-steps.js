// Three-step review form with required fields. plugin-reviews still owns upload and submit.
(() => {
  if (window.__reviewSteps) return;
  window.__reviewSteps = true;
  const TOTAL = 3;
  const current = (form) => Number(form.dataset.step || 1);

  function complain(form, message) {
    const status = form.querySelector('[data-review-status]');
    status.textContent = message;
    status.className = 'form-status reviews__status';
    status.hidden = !message;
  }

  // A step is complete when every required field in it has a non-blank value.
  function complete(form) {
    const step = form.querySelector(`[data-review-step="${current(form)}"]`);
    const blank = [...step.querySelectorAll('[required]')].find((el) => (
      el.type === 'radio' ? !step.querySelector(`[name="${el.name}"]:checked`) : !el.value.trim()
    ));
    complain(form, blank ? step.dataset.missing : '');
    if (blank) blank.focus();
    return !blank;
  }

  function show(form, step) {
    complain(form, '');
    form.dataset.step = step;
    form.querySelectorAll('[data-review-step]').forEach((el) => { el.hidden = el.dataset.reviewStep !== String(step); });
    const done = step === 'done';
    form.querySelector('progress').value = done ? TOTAL : step;
    form.querySelector('[data-review-back]').hidden = done || step === 1;
    form.querySelector('[data-review-next]').hidden = done || step === TOTAL;
    form.querySelector('[data-review-submit]').hidden = step !== TOTAL;
  }

  document.addEventListener('click', (event) => {
    const move = event.target.closest('[data-review-next], [data-review-back]');
    if (move) {
      const form = move.closest('form');
      const by = move.hasAttribute('data-review-next') ? 1 : -1;
      if (by === 1 && !complete(form)) return;
      show(form, Math.min(TOTAL, Math.max(1, current(form) + by)));
      return;
    }
    const open = event.target.closest('[data-review-toggle]');
    if (!open) return;
    // plugin-reviews toggles `hidden` on the wrap (inline forms); inside a popup it stays visible.
    const host = open.closest('product-reviews');
    host.querySelector('[data-review-form-wrap]').removeAttribute('hidden');
    const form = host.querySelector('[data-review-form]');
    if (form.dataset.step === 'done') show(form, 1);
  });

  // Enter on an earlier step moves on; capture runs before the submit handler on the form.
  document.addEventListener('submit', (event) => {
    const form = event.target.closest('[data-review-form]');
    if (!form) return;
    const ok = complete(form);
    if (ok && current(form) >= TOTAL) return;
    event.preventDefault();
    event.stopPropagation();
    if (ok) show(form, current(form) + 1);
  }, true);

  document.addEventListener('input', (event) => {
    const form = event.target.closest('[data-review-form]');
    if (form) complain(form, '');
  });

  // plugin-reviews resets the form only after a successful submit.
  document.addEventListener('reset', (event) => {
    const form = event.target.closest('[data-review-form]');
    if (form) show(form, 'done');
  });
})();
