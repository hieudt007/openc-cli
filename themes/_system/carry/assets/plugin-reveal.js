/**
 * OpenSale Base Theme — Progressive Scroll Reveal & Group Stagger (assets/plugin-reveal.js)
 */
(function () {
  function initReveal(root) {
    const reducedMotion = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    const disabledGlobal =
      reducedMotion ||
      document.body?.dataset.scrollReveal === 'false' ||
      document.body?.dataset.motionPreset === 'minimal' ||
      !('IntersectionObserver' in window);

    if (!reducedMotion) {
      const groups = root.querySelectorAll('[data-reveal-group]');
      groups.forEach((grp) => {
        const stagger = Number(grp.getAttribute('data-stagger') || 50);
        grp.querySelectorAll('[data-reveal]').forEach((child, idx) => {
          if (!child.style.transitionDelay) {
            child.style.transitionDelay = `${Math.min(idx * stagger, 360)}ms`;
          }
        });
      });
    }

    const targets = [...root.querySelectorAll('[data-reveal]')].filter(
      (el) => el.getAttribute('data-reveal') !== 'visible'
    );
    if (!targets.length) return;

    const vh = window.innerHeight || document.documentElement.clientHeight || 800;
    const belowFold = [];

    for (const el of targets) {
      if (disabledGlobal || el.dataset.revealOverride === 'none') {
        el.setAttribute('data-reveal', 'visible');
        continue;
      }
      const rect = el.getBoundingClientRect();
      if (rect.top <= vh * 0.92) {
        el.setAttribute('data-reveal', 'visible');
      } else {
        el.setAttribute('data-reveal', 'pending');
        belowFold.push(el);
      }
    }

    if (!belowFold.length) return;

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.setAttribute('data-reveal', 'visible');
            io.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.01, rootMargin: '40px 0px' }
    );

    belowFold.forEach((el) => io.observe(el));

    setTimeout(() => {
      belowFold.forEach((el) => {
        if (el.getAttribute('data-reveal') === 'pending') {
          const rect = el.getBoundingClientRect();
          if (rect.top < (window.innerHeight || 900) + 120) {
            el.setAttribute('data-reveal', 'visible');
          }
        }
      });
    }, 600);
  }

  window.ThemeAutoMount?.register(initReveal);
})();
