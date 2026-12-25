/* Stride custom storefront extensions (filter checkboxes, predictive search state, slider pause ring) */
(function () {
  function initStrideFilters(root) {
    root.querySelectorAll('collection-facets').forEach((el) => {
      if (el._strideFilterBound) return;
      el._strideFilterBound = true;
      const filterBoxes = [...el.querySelectorAll('[data-filter-checkbox]')];
      if (!filterBoxes.length) return;
      const params = new URL(window.location.href).searchParams;
      const active = new Set((params.get('filter.p.tag') || '').split(',').filter(Boolean));
      const applyCards = () => {
        const genders = filterBoxes.filter((b) => b.checked && b.dataset.filterGroup === 'gender').map((b) => b.value);
        const saleOnly = filterBoxes.some((b) => b.checked && b.dataset.filterGroup === 'sale');
        el.querySelectorAll('[data-product-card]').forEach((card) => {
          const genderOk = !genders.length || genders.includes(card.dataset.gender || '');
          const saleOk = !saleOnly || card.dataset.onSale === 'true';
          card.hidden = !(genderOk && saleOk);
        });
      };
      filterBoxes.forEach((box) => {
        box.checked = active.has(box.value);
        box.addEventListener('change', () => {
          const url = new URL(window.location.href);
          const values = filterBoxes.filter((b) => b.checked).map((b) => b.value);
          if (values.length) url.searchParams.set('filter.p.tag', values.join(','));
          else url.searchParams.delete('filter.p.tag');
          url.searchParams.delete('page');
          window.history.replaceState(null, '', url.toString());
          applyCards();
        });
      });
      applyCards();
    });
  }

  function initStrideSearch(root) {
    root.querySelectorAll('predictive-search').forEach((el) => {
      if (el._strideSearchBound) return;
      el._strideSearchBound = true;
      const input = el.querySelector('input[type="search"], input[name="q"]');
      const popular = el.querySelector('[data-popular-terms]');
      const suggestions = el.querySelector('[data-search-suggestions]');
      if (!input || (!popular && !suggestions)) return;
      const syncState = () => {
        const hasQ = Boolean(input.value.trim());
        el.setAttribute('data-search-state', hasQ ? 'results' : 'idle');
        if (popular) popular.hidden = hasQ;
        if (suggestions) suggestions.hidden = !hasQ;
      };
      syncState();
      input.addEventListener('input', syncState);
    });
  }

  function initStrideSliderPause(root) {
    root.querySelectorAll('ui-slider').forEach((slider) => {
      if (slider._stridePauseBound) return;
      const pauseBtn = slider.querySelector('[data-slider-pause]');
      const sw = slider._swiperInstance;
      if (!pauseBtn || !sw || !sw.autoplay) return;
      slider._stridePauseBound = true;
      const ringWrap = pauseBtn.querySelector('[data-slider-progress-ring]');
      const ring = ringWrap?.querySelector('svg')?.children[1];
      let userPaused = false;
      const setProgress = (elapsed) => {
        const value = Math.min(1, Math.max(0, elapsed));
        pauseBtn.setAttribute('data-slider-progress', value.toFixed(4));
        if (ring) {
          const length = ring.getTotalLength();
          ring.style.strokeDasharray = String(length);
          ring.style.strokeDashoffset = String(length * (1 - value));
        }
      };
      setProgress(0);
      sw.on('autoplayTimeLeft', (_swiper, _timeLeft, ratioLeft) => setProgress(1 - ratioLeft));
      sw.on('slideChange', () => setProgress(0));
      sw.on('autoplayResume', () => {
        if (userPaused) sw.autoplay.pause();
      });
      pauseBtn.addEventListener('click', () => {
        const paused = pauseBtn.getAttribute('aria-pressed') === 'true';
        if (paused) {
          userPaused = false;
          sw.autoplay.resume();
          pauseBtn.setAttribute('aria-pressed', 'false');
          pauseBtn.setAttribute('data-paused', 'false');
        } else {
          userPaused = true;
          sw.autoplay.pause();
          pauseBtn.setAttribute('aria-pressed', 'true');
          pauseBtn.setAttribute('data-paused', 'true');
        }
      });
    });
  }

  window.ThemeAutoMount?.register((root) => {
    initStrideFilters(root);
    initStrideSearch(root);
    initStrideSliderPause(root);
  });
})();
