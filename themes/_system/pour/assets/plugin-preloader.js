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
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      const a = e.target.closest('a[href]');
      if (!a || a.target || a.hasAttribute('download')) return;
      if (a.hasAttribute('data-drawer-open') || a.hasAttribute('data-modal-open')) return;
      const href = a.getAttribute('href') || '';
      if (!href.startsWith('/') || href.startsWith('//') || href.startsWith('/#')) return;
      try {
        const nextUrl = new URL(href, window.location.origin);
        if (nextUrl.pathname === window.location.pathname && nextUrl.search === window.location.search && nextUrl.hash) return;
      } catch {}
      el.removeAttribute('aria-hidden');
      el.dataset.state = 'loading';
    });
  }

  initPreloader();
})();
