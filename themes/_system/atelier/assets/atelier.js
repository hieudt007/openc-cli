/* Atelier UI: rail scroll indicator, stuck header line, footer accordion. */
(function () {
  function paint(rail) {
    var track = rail.querySelector('[data-slider-track]');
    var bar = rail.querySelector('[data-rail-progress]');
    if (!track || !bar || !track.scrollWidth) return;
    bar.hidden = track.scrollWidth <= track.clientWidth + 1;
    bar.style.setProperty('--rail-size', (track.clientWidth / track.scrollWidth) * 100 + '%');
    bar.style.setProperty('--rail-pos', (track.scrollLeft / track.scrollWidth) * 100 + '%');
  }
  function paintAll() {
    document.querySelectorAll('.a-rail').forEach(paint);
  }
  document.addEventListener('scroll', function (e) {
    var rail = e.target.closest && e.target.closest('.a-rail');
    if (rail) paint(rail);
  }, true);
  window.addEventListener('resize', paintAll);
  window.addEventListener('load', paintAll);
  document.addEventListener('shopify:section:load', paintAll);
  paintAll();
})();

(function () {
  function stuck() {
    var header = document.querySelector('.a-header');
    if (!header) return;
    header.toggleAttribute('data-stuck', window.scrollY > 0 && header.getBoundingClientRect().top <= 0);
  }
  window.addEventListener('scroll', stuck, { passive: true });
  stuck();

  var mobile = window.matchMedia('(max-width: 56.25rem)');
  function sync() {
    document.querySelectorAll('[data-footer-toggle]').forEach(function (btn) {
      btn.closest('[data-footer-col]').setAttribute('data-accordion', '');
      btn.disabled = !mobile.matches;
      if (mobile.matches) btn.setAttribute('aria-expanded', btn.getAttribute('data-open') === 'true' ? 'true' : 'false');
      else btn.removeAttribute('aria-expanded');
    });
  }
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-footer-toggle]');
    if (!btn || !mobile.matches) return;
    var open = btn.getAttribute('aria-expanded') !== 'true';
    btn.setAttribute('aria-expanded', String(open));
    btn.setAttribute('data-open', String(open));
  });
  mobile.addEventListener('change', sync);
  document.addEventListener('shopify:section:load', sync);
  sync();
})();
