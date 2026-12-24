/* Listing extras: drawer close, translated load-more progress. */
(() => {
  if (window.__wanderListing) return;
  window.__wanderListing = true;

  const closeMenu = (menu) => {
    const panel = menu.querySelector('[data-filter-panel]');
    if (panel && !panel.hidden) menu.querySelector('[data-filter-toggle]')?.click();
  };

  // Capture phase: the plugin only closes menus for clicks outside them.
  document.addEventListener('click', (e) => {
    const menu = e.target.closest?.('[data-listing-menu]');
    if (!menu) return;
    // e.target is the wrapper itself when the phone backdrop (its ::before) is tapped.
    if (e.target === menu || e.target.closest('[data-listing-close]')) closeMenu(menu);
  }, true);

  const init = () => {
    document.querySelectorAll('[data-listing-chips] [aria-current="true"]').forEach((chip) => {
      const row = chip.parentElement;
      row.scrollLeft = chip.offsetLeft - row.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2;
    });
    document.querySelectorAll('[data-progress-template]').forEach((el) => {
      if (el._progressBound) return;
      el._progressBound = true;
      const observer = new MutationObserver(() => {
        const numbers = el.textContent.match(/\d+/g);
        if (!numbers || numbers.length < 2) return;
        const next = el.getAttribute('data-progress-template').replace('[current]', numbers[0]).replace('[total]', numbers[1]);
        if (next !== el.textContent) el.textContent = next;
      });
      observer.observe(el, { childList: true, characterData: true, subtree: true });
    });
  };
  init();
  document.addEventListener('shopify:section:load', init);
})();
