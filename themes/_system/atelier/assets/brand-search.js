/* Collections index: filter the A-Z name list as the visitor types. */
(function () {
  function fold(text) {
    return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().trim();
  }

  function init(root) {
    root.querySelectorAll('[data-brand-index]').forEach((index) => {
      const search = index.querySelector('[data-brand-search]');
      if (!search || !search.hidden) return;
      const input = search.querySelector('input');
      const none = index.querySelector('[data-brand-none]');

      function filter() {
        const query = fold(input.value);
        let total = 0;
        index.querySelectorAll('[data-brand-group]').forEach((group) => {
          let shown = 0;
          group.querySelectorAll('[data-brand-item]').forEach((item) => {
            item.hidden = !fold(item.textContent).includes(query);
            if (!item.hidden) shown += 1;
          });
          group.hidden = !shown;
          total += shown;
        });
        none.hidden = total > 0;
      }

      search.hidden = false;
      input.addEventListener('input', filter);
      /* A letter link always lands on a visible group. */
      index.querySelector('nav').addEventListener('click', (event) => {
        if (!event.target.closest('a') || !input.value) return;
        input.value = '';
        filter();
      });
      filter();
    });
  }

  init(document);
  document.addEventListener('shopify:section:load', (event) => init(event.target));
})();
