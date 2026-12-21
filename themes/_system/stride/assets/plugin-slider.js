/**
 * OpenSale Base Theme — Unified Slider Controller (Swiper + Native Scroll-Snap Fallback)
 */
(function () {
  const SCROLL_CLASSES = ['flex', 'overflow-x-auto', 'snap-x', 'snap-mandatory', 'scroll-smooth', 'gap-4', 'gap-5', 'pb-2'];
  const SLIDE_SNAP_CLASSES = ['snap-start', 'w-[72%]', 'sm:w-[44%]', 'lg:w-[23.5%]', 'shrink-0'];

  function mountNativeSlider(slider, track, prev, next) {
    const step = () => Math.max(280, Math.round(track.clientWidth * 0.8));
    prev?.addEventListener('click', () => track.scrollBy({ left: -step(), behavior: 'smooth' }));
    next?.addEventListener('click', () => track.scrollBy({ left: step(), behavior: 'smooth' }));
  }

  function mountSwiperSlider(slider, track, prev, next) {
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

    SCROLL_CLASSES.forEach((cls) => track.classList.remove(cls));
    track.classList.add('swiper-wrapper');

    const slides = [...track.children];
    slides.forEach((slide) => {
      SLIDE_SNAP_CLASSES.forEach((cls) => slide.classList.remove(cls));
      slide.classList.add('swiper-slide');
    });

    const perView = Math.max(1, Number(slider.getAttribute('data-slider-per-view') || 1));
    const gap = Number(slider.getAttribute('data-slider-gap') || 16);
    const loop = slider.getAttribute('data-slider-loop') === 'true' && slides.length > perView;
    const autoplayMs = Number(slider.getAttribute('data-slider-autoplay') || 0);
    const paginationEl = slider.querySelector('[data-slider-pagination]');

    const config = {
      slidesPerView: perView > 1 ? 1.25 : 1,
      spaceBetween: gap,
      loop,
      grabCursor: true,
      watchOverflow: true,
      navigation: prev && next ? { prevEl: prev, nextEl: next } : false,
      pagination: paginationEl ? { el: paginationEl, clickable: true } : false,
    };

    if (perView > 1) {
      config.breakpoints = {
        640: { slidesPerView: Math.min(2, perView), spaceBetween: gap },
        1024: { slidesPerView: perView, spaceBetween: gap },
      };
    }

    if (autoplayMs > 0 && slides.length > 1) {
      config.autoplay = {
        delay: autoplayMs,
        disableOnInteraction: false,
        pauseOnMouseEnter: true,
      };
    }

    if (slider._swiperInstance && typeof slider._swiperInstance.destroy === 'function') {
      slider._swiperInstance.destroy(true, true);
    }
    slider._swiperInstance = new window.Swiper(viewport, config);
    const pauseBtn = slider.querySelector('[data-slider-pause]');
    if (pauseBtn && slider._swiperInstance.autoplay) {
      pauseBtn.addEventListener('click', () => {
        const sw = slider._swiperInstance;
        const paused = pauseBtn.getAttribute('aria-pressed') === 'true';
        if (paused) { sw.autoplay.start(); pauseBtn.setAttribute('aria-pressed', 'false'); pauseBtn.setAttribute('data-paused', 'false'); }
        else { sw.autoplay.stop(); pauseBtn.setAttribute('aria-pressed', 'true'); pauseBtn.setAttribute('data-paused', 'true'); }
      });
    }
  }

  function initSliders(root) {
    root.querySelectorAll('ui-slider').forEach((slider) => {
      if (slider._sliderBound) return;
      slider._sliderBound = true;
      const track = slider.querySelector('[data-slider-track]');
      const prev = slider.querySelector('[data-slider-prev]');
      const next = slider.querySelector('[data-slider-next]');
      if (!track) return;

      const engine = slider.getAttribute('data-slider-engine') || 'native';
      if (engine === 'swiper' && typeof window.Swiper === 'function') {
        mountSwiperSlider(slider, track, prev, next);
      } else {
        mountNativeSlider(slider, track, prev, next);
      }
    });
  }

  window.ThemeAutoMount?.register(initSliders);
})();
