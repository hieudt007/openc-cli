/* Desktop shows the filters inline as a toolbar; below that the core popover owns them. */
(function () {
  'use strict';
  const wide = matchMedia('(min-width: 990px)');
  const sync = () => document.querySelectorAll('.listing__filter [data-filter-panel]').forEach((panel) => {
    panel.hidden = !wide.matches;
  });
  wide.addEventListener('change', sync);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && wide.matches) queueMicrotask(sync); });
  document.addEventListener('click', () => { if (wide.matches) queueMicrotask(sync); });
  sync();
})();
