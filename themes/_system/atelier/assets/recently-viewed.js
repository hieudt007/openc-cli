customElements.define('recently-viewed', class extends HTMLElement {
  async connectedCallback() {
    const { id } = this.dataset;
    const key = 'recently-viewed';
    let ids = [];
    // Older visits stored whole products; keep their ids.
    try { ids = (JSON.parse(localStorage.getItem(key)) || []).map((item) => String(item.id ?? item)); } catch { /* storage blocked or stale: start empty */ }
    const others = ids.filter((item) => item !== id);
    try { localStorage.setItem(key, JSON.stringify([id, ...others].slice(0, 12))); } catch { /* storage blocked */ }
    if (!others.length) return;

    // Placeholders hold the layout; the request waits until the section is near the screen.
    const track = this.querySelector('.a-recent__track');
    const bone = '<div class="a-recent__item a-recent__skeleton" aria-hidden="true"><div class="a-recent__link"><i></i><small></small><strong></strong><span></span><b></b></div></div>';
    track.innerHTML = bone.repeat(others.length);
    this.setAttribute('aria-busy', 'true');
    this.hidden = false;
    await new Promise((near) => {
      const watch = new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting) { watch.disconnect(); near(); }
      }, { rootMargin: '300px 0px' });
      watch.observe(this);
    });

    let products = [];
    try {
      const res = await fetch(`/api/cart/products?ids=${others.map(encodeURIComponent).join(',')}`, { credentials: 'same-origin' });
      if (res.ok) products = (await res.json()).products || [];
    } catch { /* offline: the section is hidden again */ }
    track.replaceChildren();
    this.removeAttribute('aria-busy');
    this.hidden = !products.length;
    if (!products.length) return;

    let saved = [];
    try { saved = (JSON.parse(localStorage.getItem('os_wishlist_v1')) || []).map(String); } catch { /* storage blocked: hearts start empty */ }
    // The API prices in cents.
    const money = (cents) => window.ThemeMoney.format(cents / 100);
    const el = (tag, name, text) => Object.assign(document.createElement(tag), { className: name, textContent: text || '' });
    for (const item of products) {
      const card = el('div', 'a-recent__item');
      const link = el('a', 'a-recent__link');
      link.href = item.url;
      const img = el('img', '');
      Object.assign(img, { src: item.featured_image || '', alt: item.title, loading: 'lazy' });
      const flag = !item.available ? this.dataset.soldOut : item.compare_at_price > item.price ? this.dataset.sale : this.dataset.new;
      link.append(img, el('small', '', flag), el('strong', '', item.vendor), el('span', '', item.title), el('b', '', money(item.price)));
      const wish = el('button', 'a-icon-btn a-card__wish');
      wish.type = 'button';
      wish.setAttribute('data-wishlist-toggle', '');
      wish.setAttribute('data-product-id', item.id);
      wish.setAttribute('aria-label', this.dataset.wishLabel);
      wish.setAttribute('aria-pressed', String(saved.includes(String(item.id))));
      wish.append(this.querySelector('template').content.cloneNode(true));
      card.append(link, wish);
      track.append(card);
    }
  }
});
