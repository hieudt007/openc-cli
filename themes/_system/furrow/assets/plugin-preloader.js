/**
 * OpenSale Base Theme — Page Preloader (assets/plugin-preloader.js)
 * Supports top-bar, center-bar, logo-pulse, and none from settings.preloader_style.
 */
(function () {
  function finish(el) {
    if (!el || el.dataset.state === 'done') return;
    el.dataset.state = 'completing';
    setTimeout(() => {
      el.dataset.state = 'done';
      el.setAttribute('aria-hidden', 'true');
    }, 180);
  }

  function initPreloader() {
    const el = document.querySelector('page-preloader');
    if (!el) return;
    if (document.readyState === 'complete' || document.readyState === 'interactive') {
      requestAnimationFrame(() => finish(el));
    } else {
      document.addEventListener('DOMContentLoaded', () => finish(el), { once: true });
      setTimeout(() => finish(el), 650);
    }

    document.addEventListener('click', (e) => {
      const a = e.target.closest('a[href]');
      if (!a || a.target || a.hasAttribute('download')) return;
      const href = a.getAttribute('href') || '';
      if (!href.startsWith('/') || href.startsWith('//')) return;
      el.removeAttribute('aria-hidden');
      el.dataset.state = 'loading';
    });
  }

  initPreloader();
})();
