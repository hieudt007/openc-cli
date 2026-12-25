// Phone screens: a `select[data-sheet-select]` opens as a searchable bottom sheet instead of the ui-select popup.
(function () {
  const phone = window.matchMedia('(max-width: 56.25rem)');
  // Accent-insensitive: "da nang" finds "Đà Nẵng".
  const plain = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().trim();
  let select = null;

  const sheet = () => document.getElementById('SelectSheet');
  const part = (name) => sheet().querySelector(`[data-picksheet-${name}]`);

  function filter() {
    const query = plain(part('search').value);
    let shown = 0;
    part('list').querySelectorAll('.a-sheet__row').forEach((row) => {
      row.hidden = !plain(row.textContent).includes(query);
      if (!row.hidden) shown += 1;
    });
    part('empty').hidden = shown > 0;
  }

  // Capture phase: runs before ui-select opens its own popup.
  document.addEventListener('click', (e) => {
    const trigger = e.target.closest('[data-ui-select-trigger]');
    const wanted = trigger && trigger.closest('ui-select').querySelector('select[data-sheet-select]');
    if (!wanted || !phone.matches || !sheet() || !window.ThemeOverlay) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    select = wanted;
    part('title').textContent = select.closest('.a-co__field')?.querySelector('span')?.textContent || '';
    part('search').value = '';
    // The empty option is the placeholder, not a choice.
    part('list').replaceChildren(...[...select.options].filter((option) => option.value).map((option) => {
      const row = Object.assign(document.createElement('button'), { type: 'button', className: 'a-sheet__row', textContent: option.textContent.trim(), disabled: option.disabled });
      row.dataset.value = option.value;
      row.setAttribute('aria-pressed', String(option.value === select.value));
      return row;
    }));
    filter();
    window.ThemeOverlay.open('SelectSheet');
  }, true);

  document.addEventListener('input', (e) => {
    if (e.target.matches('[data-picksheet-search]')) filter();
  });

  document.addEventListener('click', (e) => {
    const row = e.target.closest('[data-picksheet-list] .a-sheet__row');
    if (!row || !select) return;
    select.value = row.dataset.value;
    // ui-select prints the label on the next open; update it now.
    const label = select.closest('ui-select')?.querySelector('[data-ui-select-trigger] > span');
    if (label) label.textContent = row.textContent;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    window.ThemeOverlay.close('SelectSheet');
  });
})();
