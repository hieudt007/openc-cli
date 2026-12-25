/**
 * OpenSale Base Theme — Unified Slider Controller (Swiper + Native Scroll-Snap Fallback)
 * Pure W3C data-* and ARIA hooks (no Tailwind CSS utility dependencies).
 */
(function () {
  function mountNativeSlider(slider, track, prev, next) {
    slider.setAttribute('data-slider-mode', 'native');
    if (!slider.hasAttribute('role')) slider.setAttribute('role', 'region');
    if (!slider.hasAttribute('aria-roledescription')) slider.setAttribute('aria-roledescription', 'carousel');
    if (!track.hasAttribute('tabindex')) track.setAttribute('tabindex', '0');

    const step = () => Math.max(280, Math.round(track.clientWidth * 0.8));
    const syncEdges = () => {
      const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth - 2);
      if (prev) prev.disabled = track.scrollLeft <= 2;
      if (next) next.disabled = track.scrollLeft >= maxScroll;
    };

    prev?.addEventListener('click', () => track.scrollBy({ left: -step(), behavior: 'smooth' }));
    next?.addEventListener('click', () => track.scrollBy({ left: step(), behavior: 'smooth' }));
    track.addEventListener('scroll', syncEdges, { passive: true });
    track.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        track.scrollBy({ left: step(), behavior: 'smooth' });
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        track.scrollBy({ left: -step(), behavior: 'smooth' });
      }
    });
    if (typeof ResizeObserver === 'function') {
      new ResizeObserver(syncEdges).observe(track);
    }
    syncEdges();
  }

  function mountSwiperSlider(slider, track, prev, next) {
    slider.setAttribute('data-slider-mode', 'swiper');
    if (!slider.hasAttribute('role')) slider.setAttribute('role', 'region');
    if (!slider.hasAttribute('aria-roledescription')) slider.setAttribute('aria-roledescription', 'carousel');

    let viewport = slider.querySelector('[data-slider-viewport]');
    if (!viewport) {
      viewport = document.createElement('div');
      viewport.className = 'swiper';
      viewport.setAttribute('data-slider-viewport', '');
      track.parentNode.insertBefore(viewport, track);
      viewport.appendChild(track);
    } else {
      viewport.classList.add('swiper');
    }

    track.classList.add('swiper-wrapper');
    const slides = [...track.children];
    slides.forEach((slide) => slide.classList.add('swiper-slide'));

    const perView = Math.max(1, Number(slider.getAttribute('data-slider-per-view') || 1));
    const gap = Number(slider.getAttribute('data-slider-gap') || 16);
    const loop = slider.getAttribute('data-slider-loop') === 'true' && slides.length > perView;
    const autoplayMs = Number(slider.getAttribute('data-slider-autoplay') || 0);
    const paginationEl = slider.querySelector('[data-slider-pagination]');
    const reducedMotion = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    const config = {
      slidesPerView: perView > 1 ? 1.25 : 1,
      spaceBetween: gap,
      loop,
      grabCursor: true,
      watchOverflow: true,
      navigation: prev && next ? { prevEl: prev, nextEl: next } : false,
      pagination: paginationEl ? { el: paginationEl, clickable: true } : false,
    };

    const customBpRaw = slider.getAttribute('data-slider-breakpoints');
    if (customBpRaw) {
      try {
        const parsedBp = JSON.parse(customBpRaw);
        if (parsedBp && typeof parsedBp === 'object') config.breakpoints = parsedBp;
      } catch {}
    } else if (perView > 1) {
      config.breakpoints = {
        640: { slidesPerView: Math.min(2, perView), spaceBetween: gap },
        1024: { slidesPerView: perView, spaceBetween: gap },
      };
    }

    if (autoplayMs > 0 && slides.length > 1 && !reducedMotion) {
      config.autoplay = {
        delay: autoplayMs,
        disableOnInteraction: false,
        pauseOnMouseEnter: true,
      };
    }

    if (slider._swiperInstance && typeof slider._swiperInstance.destroy === 'function') {
      slider._swiperInstance.destroy(true, true);
    }
    const sw = new window.Swiper(viewport, config);
    slider._swiperInstance = sw;

    if (sw.autoplay) {
      slider.addEventListener('focusin', () => sw.autoplay?.stop?.());
      slider.addEventListener('focusout', (e) => {
        if (!slider.contains(e.relatedTarget) && autoplayMs > 0 && !reducedMotion) {
          sw.autoplay?.start?.();
        }
      });
    }
  }

  function initSliders(root) {
    root.querySelectorAll('ui-slider').forEach((slider) => {
      if (slider._sliderBound) return;
      slider._sliderBound = true;

      const track = slider.querySelector('[data-slider-track]');
      if (!track) return;

      const prev = slider.querySelector('[data-slider-prev]');
      const next = slider.querySelector('[data-slider-next]');
      const engine = (slider.getAttribute('data-slider-engine') || 'swiper').toLowerCase();

      if (engine === 'swiper' && typeof window.Swiper === 'function') {
        mountSwiperSlider(slider, track, prev, next);
      } else {
        mountNativeSlider(slider, track, prev, next);
      }
    });
  }

  window.ThemeAutoMount?.register(initSliders);
})();
