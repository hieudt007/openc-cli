// Three-step review form with required fields. plugin-reviews still owns upload and submit.
(function () {
  const TOTAL = 3;

  function complain(form, message) {
    const status = form.querySelector('[data-review-status]');
    status.textContent = message;
    status.className = 'a-reviews__error';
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
    form.querySelector('.a-reviews__progress span').style.width = `${((done ? TOTAL : step) / TOTAL) * 100}%`;
    form.querySelector('.a-reviews__nav').hidden = done;
    form.querySelector('[data-review-back]').hidden = done || step === 1;
    form.querySelector('[data-review-next]').hidden = done || step === TOTAL;
    form.querySelector('[data-review-submit]').hidden = step !== TOTAL;
    if (done) form.querySelector('[data-review-status]').hidden = true;
  }

  const current = (form) => Number(form.dataset.step || 1);

  document.addEventListener('click', (e) => {
    const move = e.target.closest('[data-review-next], [data-review-back]');
    if (move) {
      const form = move.closest('form');
      const by = move.hasAttribute('data-review-next') ? 1 : -1;
      if (by === 1 && !complete(form)) return;
      show(form, Math.min(TOTAL, Math.max(1, current(form) + by)));
      return;
    }
    const open = e.target.closest('[data-review-toggle]');
    const form = open && open.closest('product-reviews').querySelector('[data-review-form]');
    if (form && form.dataset.step === 'done') show(form, 1);
  });

  // Enter on an earlier step moves on; capture runs before the submit handler on the form.
  document.addEventListener('submit', (e) => {
    const form = e.target.closest('[data-review-form]');
    if (!form) return;
    const ok = complete(form);
    if (ok && current(form) >= TOTAL) return;
    e.preventDefault();
    e.stopPropagation();
    if (ok) show(form, current(form) + 1);
  }, true);

  document.addEventListener('input', (e) => {
    const form = e.target.closest('[data-review-form]');
    if (form) complain(form, '');
  });

  // plugin-reviews resets the form only after a successful submit.
  document.addEventListener('reset', (e) => {
    const form = e.target.closest('[data-review-form]');
    if (form) show(form, 'done');
  });
})();
