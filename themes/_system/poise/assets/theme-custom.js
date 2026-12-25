/**
 * Poise theme extras. Runs after the core plugins.
 */
(function () {
  function bindCounter(slider) {
    const swiper = slider._swiperInstance;
    const out = slider.querySelector('[data-slider-counter]');
    if (!swiper) return;
    const nav = out && out.parentElement;
    const paint = () => {
      const total = swiper.snapGrid.length;
      if (out) out.textContent = `${Math.min(swiper.snapIndex + 1, total)}/${total}`;
      if (nav) nav.hidden = total < 2;
    };
    const phone = () => {
      if (window.matchMedia('(max-width: 639px)').matches && swiper.params.slidesPerView !== 2) {
        swiper.params.slidesPerView = 2;
        if (swiper.originalParams) swiper.originalParams.slidesPerView = 2;
        swiper.update();
      }
      paint();
    };
    swiper.on('slideChange', paint);
    swiper.on('resize', phone);
    swiper.on('breakpoint', phone);
    phone();
  }

  function init(root) {
    root.querySelectorAll('ui-slider[data-poise-counter]').forEach((slider) => {
      if (slider._poiseBound) return;
      slider._poiseBound = true;
      bindCounter(slider);
    });

    root.querySelectorAll('[data-countdown-end]').forEach((el) => {
      if (el._poiseBound) return;
      el._poiseBound = true;
      const end = Date.parse(el.getAttribute('data-countdown-end'));
      if (Number.isNaN(end)) return;
      const timer = setInterval(() => {
        if (Date.now() < end) return;
        clearInterval(timer);
        el.hidden = true;
        const expired = el.parentElement.querySelector('[data-countdown-expired]');
        if (expired) expired.hidden = false;
      }, 1000);
    });

    root.querySelectorAll('[data-video-embed]').forEach((button) => {
      if (button._poiseBound) return;
      button._poiseBound = true;
      button.addEventListener('click', () => {
        const banner = button.closest('[data-banner]');
        const media = banner && banner.querySelector('[data-banner-media]');
        if (!media) return;
        const frame = document.createElement('iframe');
        frame.src = `${button.getAttribute('data-video-embed')}?autoplay=1`;
        frame.allow = 'autoplay; fullscreen';
        frame.title = 'Video';
        media.replaceChildren(frame);
        banner.classList.add('vb--playing');
      });
    });

    root.querySelectorAll('[data-buy-now]').forEach((button) => {
      if (button._poiseBound) return;
      button._poiseBound = true;
      button.addEventListener('click', async () => {
        const form = button.closest('form');
        const id = form && form.querySelector('input[name="id"]').value;
        if (!id || !window.ThemeCart) return;
        const qty = document.querySelector(`input[name="quantity"][form="${form.id}"]`);
        const addButton = form.querySelector('button[type="submit"]');
        if (addButton && addButton.disabled) return;
        button.disabled = true;
        try {
          await window.ThemeCart.add(id, Number(qty ? qty.value : 1), {}, { openDrawer: false });
          window.location.href = '/checkout';
        } catch (err) {
          window.ThemeToast?.show(err.message, 'danger');
          button.disabled = false;
        }
      });
    });
  }

  window.ThemeAutoMount?.register(init);
})();

/* Product page behaviour. */
(function () {
  const all = (root, sel) => Array.from(root.querySelectorAll(sel));
  const mainProduct = () => document.querySelector('[data-section-type="main-product"]');
  const chosen = (picker) => all(picker, '[data-option-group]').map((group) => group.querySelector('input:checked')?.value || '');
  const pending = (root) => {
    const picker = root?.querySelector('variant-picker');
    return picker && chosen(picker).includes('') ? picker : null;
  };
  const prompt = (picker) => {
    picker.querySelector('[data-variant-message]').hidden = false;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    picker.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
    picker.querySelector('input')?.focus({ preventScroll: true });
  };
  const stop = (event) => { event.preventDefault(); event.stopImmediatePropagation(); };

  // Capture phase so the core never adds a product whose options are incomplete.
  document.addEventListener('submit', (event) => {
    const picker = event.target.closest('product-form') && pending(event.target.closest('[data-product-root]'));
    if (picker) { stop(event); prompt(picker); }
  }, true);

  document.addEventListener('click', (event) => {
    const buy = event.target.closest('[data-buy-now]');
    const dock = event.target.closest('[data-sticky-add]');
    if (!buy && !dock) return;
    const picker = pending(buy ? buy.closest('[data-product-root]') : mainProduct());
    if (!picker) return;
    stop(event);
    const sheet = document.querySelector('[data-sticky-sheet-open]');
    if (dock && sheet && matchMedia('(max-width: 749px)').matches) window.ThemeOverlay?.open(sheet.id);
    else prompt(picker);
  }, true);

  document.addEventListener('change', (event) => {
    const picker = event.target.closest('variant-picker');
    if (!picker) return;
    const values = chosen(picker);
    const complete = !values.includes('');
    const group = event.target.closest('[data-option-group]');
    const name = group?.querySelector('[data-choice-name]');
    if (name) name.textContent = `: ${event.target.value}`;
    if (complete) picker.querySelector('[data-variant-message]').hidden = true;
    queueMicrotask(() => {
      const root = picker.closest('[data-product-root]');
      const field = root?.querySelector('product-form input[name="id"]');
      if (field && !complete) field.value = '';
      if (root !== mainProduct()) return;
      all(document, '[data-sticky-add]').forEach((button) => button.setAttribute('data-variant-id', complete ? field.value : ''));
      all(document, '[data-sticky-choice]').forEach((link) => { link.textContent = complete ? values.join(' / ') : link.dataset.emptyLabel; });
    });
  });

  document.addEventListener('click', (event) => {
    const row = event.target.closest('[data-sheet-options]');
    if (!row) return;
    const picker = mainProduct()?.querySelector('variant-picker');
    if (picker) {
      const values = row.dataset.sheetOptions.split('||');
      all(picker, '[data-option-group]').forEach((group, i) => {
        const radio = all(group, 'input').find((input) => input.value === values[i]);
        if (radio) { radio.checked = true; radio.dispatchEvent(new Event('change', { bubbles: true })); }
      });
    }
    window.ThemeOverlay?.close(row.closest('[data-sticky-sheet-open]').id);
  });

  // Review popup steps; plugin-reviews.js keeps upload and submit.
  const LAST = 3;
  const show = (form, step) => {
    form.dataset.step = step;
    all(form, '[data-review-step]').forEach((pane) => { pane.hidden = pane.dataset.reviewStep !== String(step); });
    const done = step === 'done';
    form.querySelector('[data-review-progress]').value = done ? 4 : step;
    form.querySelector('[data-review-back]').hidden = done || step === 1;
    form.querySelector('[data-review-next]').hidden = done || step === LAST;
    form.querySelector('[data-review-submit]').hidden = step !== LAST;
    form.querySelector('[data-review-error]').hidden = true;
  };
  const valid = (form, step) => {
    const ok = step === 1
      ? Boolean(form.querySelector('input[name="rating"]:checked'))
      : Boolean(form.querySelector(step === 2 ? '[data-review-comment]' : '[data-review-name]').value.trim());
    form.querySelector('[data-review-error]').hidden = ok;
    return ok;
  };
  document.addEventListener('click', (event) => {
    const form = event.target.closest('[data-review-form]');
    if (form) {
      const step = Number(form.dataset.step);
      if (event.target.closest('[data-review-next]') && valid(form, step)) show(form, step + 1);
      if (event.target.closest('[data-review-back]')) show(form, step - 1);
    }
    const toggle = event.target.closest('[data-review-toggle]');
    const host = toggle?.closest('product-reviews');
    if (!host) return;
    const own = host.querySelector('[data-review-form]');
    if (own.dataset.step === 'done') show(own, 1);
    // The core toggles `hidden` on the wrapper; the popup must keep it visible.
    setTimeout(() => host.querySelector('[data-review-form-wrap]').removeAttribute('hidden'), 0);
  });
  document.addEventListener('submit', (event) => {
    const form = event.target.closest('[data-review-form]');
    if (!form) return;
    const step = Number(form.dataset.step);
    if (step < LAST) { stop(event); if (valid(form, step)) show(form, step + 1); return; }
    if (!valid(form, LAST)) { stop(event); return; }
    const status = form.querySelector('[data-review-status]');
    const watch = new MutationObserver(() => {
      const state = status.getAttribute('data-status-state');
      if (state === 'success') { status.hidden = true; show(form, 'done'); watch.disconnect(); }
      else if (state === 'error') watch.disconnect();
    });
    watch.observe(status, { attributes: true, attributeFilter: ['data-status-state'], childList: true });
  }, true);

  // Thumbnail arrows: shown only when this script runs.
  const bindArrows = (root) => {
    all(root, '[data-media-step]').forEach((button) => { button.hidden = false; });
  };
  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-media-step]');
    if (!button) return;
    const thumbs = all(button.closest('product-gallery'), '[data-gallery-thumb]');
    const now = thumbs.findIndex((thumb) => thumb.getAttribute('aria-current') === 'true');
    const next = thumbs[(now + Number(button.dataset.mediaStep) + thumbs.length) % thumbs.length];
    next.click();
    next.parentElement.scrollTo({ left: next.offsetLeft - next.parentElement.offsetLeft, behavior: 'smooth' });
  });
  window.ThemeAutoMount?.register(bindArrows);
})();
