/* Pour theme behaviour on top of the core plugins. */
(function () {
  const picker = () => document.querySelector('[data-pdp-section] variant-picker[data-require-choice]');
  const missingChoice = (el) =>
    Boolean(el) && [...el.querySelectorAll('[data-option-group]')].some((g) => !g.querySelector('input:checked'));

  function askForChoice(el, scroll) {
    const msg = el.querySelector('[data-choose-message]');
    if (msg) msg.hidden = false;
    if (scroll) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  // Capture phase: the core product form must not add an unchosen variant.
  document.addEventListener('submit', (e) => {
    const form = e.target.closest('[data-pdp-section] product-form');
    if (form && missingChoice(picker())) {
      e.preventDefault();
      e.stopImmediatePropagation();
      askForChoice(picker(), false);
    }
    const review = e.target.closest('[data-review-form]');
    if (review && review.dataset.step !== '4') {
      e.preventDefault();
      e.stopImmediatePropagation();
      review.querySelector('[data-review-next]')?.click();
    }
  }, true);

  document.addEventListener('click', (e) => {
    const add = e.target.closest('[data-sticky-add]');
    if (!add || !missingChoice(picker())) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const sheet = document.querySelector('[data-sticky-sheet-open]');
    if (window.matchMedia('(max-width: 749px)').matches && sheet) window.ThemeOverlay?.open(sheet.id);
    else askForChoice(picker(), true);
  }, true);

  document.addEventListener('change', (e) => {
    const el = e.target.closest('variant-picker[data-require-choice]');
    if (el && !missingChoice(el)) el.querySelector('[data-choose-message]').hidden = true;
  });

  document.addEventListener('click', (e) => {
    const option = e.target.closest('[data-sheet-variant]');
    const el = picker();
    if (!option || !el) return;
    const values = option.getAttribute('data-sheet-variant').split('||');
    el.querySelectorAll('[data-option-group]').forEach((group, i) => {
      const radio = [...group.querySelectorAll('input')].find((r) => r.value === values[i]);
      if (radio) radio.checked = true;
    });
    el.dispatchEvent(new Event('change', { bubbles: true }));
    window.ThemeOverlay?.close(option.closest('[data-overlay]').id);
  });

  // Stacked gallery: a tile opens the zoom viewer at its own image.
  document.addEventListener('click', (e) => {
    const tile = e.target.closest('[data-gallery-tile]');
    if (!tile) return;
    const host = tile.closest('product-gallery');
    let images = [];
    try { images = JSON.parse(host.querySelector('[data-gallery-images]').textContent); } catch {}
    window.ThemeZoom?.open(images, Number(tile.getAttribute('data-gallery-tile')));
  });

  document.addEventListener('variant:change', (e) => {
    const image = e.detail?.variant?.featured_image;
    const src = typeof image === 'string' ? image : image?.src || image?.url;
    if (!src) return;
    const name = src.split('?')[0].split('/').pop();
    const tile = [...document.querySelectorAll('[data-gallery-tile]')]
      .find((t) => t.getAttribute('data-src').includes(name));
    tile?.parentElement.prepend(tile);
  });

  // Review dialog: rating, then comment and photos, then name.
  function showStep(host, step) {
    const form = host.querySelector('[data-review-form]');
    form.dataset.step = String(step);
    form.querySelectorAll('[data-review-step]').forEach((el) => { el.hidden = el.dataset.reviewStep !== String(step); });
    form.querySelector('[data-review-back]').hidden = step === 1 || step === 'done';
    form.querySelector('[data-review-next]').hidden = step === 4 || step === 'done';
    form.querySelector('[data-review-submit]').hidden = step !== 4;
    form.querySelector('[data-review-error]').hidden = true;
    const bar = host.querySelector('[data-review-progress]');
    if (bar) bar.value = step === 'done' ? 4 : step;
  }

  document.addEventListener('click', (e) => {
    const host = e.target.closest('product-reviews');
    if (!host) return;
    const form = host.querySelector('[data-review-form]');
    if (e.target.closest('[data-review-toggle]')) {
      host.querySelector('[data-review-form-wrap]').removeAttribute('hidden');
      showStep(host, 1);
    } else if (e.target.closest('[data-review-next]')) {
      const step = Number(form.dataset.step || 1);
      const ok = step === 1 ? form.querySelector('input[name="rating"]:checked') : step === 2 ? form.querySelector('[data-review-comment]').value.trim() : true;
      if (ok) showStep(host, Math.min(step + 1, 4));
      else form.querySelector('[data-review-error]').hidden = false;
    } else if (e.target.closest('[data-review-back]')) {
      showStep(host, Number(form.dataset.step) - 1);
    }
  });

  window.ThemeAutoMount?.register((root) => {
    root.querySelectorAll('[data-review-status]').forEach((status) => {
      if (status._watched) return;
      status._watched = true;
      new MutationObserver(() => {
        if (status.getAttribute('data-status-state') === 'success') showStep(status.closest('product-reviews'), 'done');
      }).observe(status, { attributes: true, attributeFilter: ['data-status-state'] });
    });
  });

  // Long lists get a search field inside the core custom select.
  document.addEventListener('click', (e) => {
    const wrap = e.target.closest('[data-ui-select-trigger]')?.closest('ui-select');
    const select = wrap?.querySelector('select[data-searchable]');
    if (!select) return;
    wrap.setAttribute('data-searchable', '');
    const popup = wrap.querySelector('[data-ui-select-popup]');
    if (!popup || popup.hidden || popup.querySelector('[data-ui-select-search]')) return;
    const input = document.createElement('input');
    input.type = 'search';
    input.setAttribute('data-ui-select-search', '');
    input.placeholder = select.getAttribute('data-searchable') || 'Search';
    input.setAttribute('aria-label', input.placeholder);
    const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase();
    input.addEventListener('input', () => {
      popup.querySelectorAll('[data-ui-select-option]').forEach((o) => { o.hidden = !fold(o.textContent).includes(fold(input.value)); });
    });
    popup.prepend(input);
    input.focus();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') document.querySelectorAll('.video__player[open]').forEach((d) => { d.open = false; });
  });
})();
