customElements.define('recently-viewed', class extends HTMLElement {
  async connectedCallback() {
    const { id, handle, root } = this.dataset;
    const rootPrefix = (root && root !== '/') ? root.replace(/\/+$/, '') : '';
    const key = 'recently-viewed';
    let entries = [];
    try {
      const raw = JSON.parse(localStorage.getItem(key)) || [];
      entries = raw
        .map((item) => {
          if (item && typeof item === 'object') {
            return { id: item.id != null ? String(item.id) : '', handle: item.handle ? String(item.handle) : '' };
          }
          return { id: String(item ?? ''), handle: '' };
        })
        .filter((entry) => entry.id || entry.handle);
    } catch { /* storage blocked or stale: start empty */ }

    const others = entries.filter((entry) => {
      if (id && entry.id === id) return false;
      if (handle && entry.handle === handle) return false;
      return true;
    });
    const current = { id: id || '', handle: handle || '' };
    const nextList = (current.id || current.handle) ? [current, ...others].slice(0, 12) : others.slice(0, 12);
    try { localStorage.setItem(key, JSON.stringify(nextList)); } catch { /* storage blocked */ }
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

    // Resolve legacy ID-only entries to handles via /api/cart/products.
    const missingHandles = others.filter((e) => !e.handle && e.id).map((e) => e.id);
    if (missingHandles.length) {
      try {
        const res = await fetch(`/api/cart/products?ids=${missingHandles.map(encodeURIComponent).join(',')}`, { credentials: 'same-origin' });
        if (res.ok) {
          const lookup = new Map();
          for (const p of (await res.json()).products || []) {
            const h = p.handle || p.slug || '';
            if (p.id && h) lookup.set(String(p.id), String(h));
          }
          for (const entry of others) {
            if (!entry.handle && entry.id && lookup.has(entry.id)) {
              entry.handle = lookup.get(entry.id);
            }
          }
        }
      } catch { /* ignore lookup failure */ }
    }

    const handles = [...new Set(others.map((e) => e.handle).filter(Boolean))];
    let products = [];
    if (handles.length) {
      const fetched = await Promise.all(handles.map(async (h) => {
        try {
          const res = await fetch(`${rootPrefix}/products/${encodeURIComponent(h)}.js`, { credentials: 'same-origin' });
          return res.ok ? await res.json() : null;
        } catch {
          return null;
        }
      }));
      products = fetched.filter(Boolean);
    }

    track.replaceChildren();
    this.removeAttribute('aria-busy');
    this.hidden = !products.length;
    if (!products.length) return;

    let saved = [];
    try { saved = (JSON.parse(localStorage.getItem('os_wishlist_v1')) || []).map(String); } catch { /* storage blocked: hearts start empty */ }
    const el = (tag, name, text) => Object.assign(document.createElement(tag), { className: name, textContent: text || '' });
    for (const item of products) {
      const isCents = typeof item.featured_image === 'string' && !item.metafields;
      const scale = isCents ? 100 : 1;
      const price = Number(item.price || 0) / scale;
      const compareAt = Number(item.compare_at_price || 0) / scale;
      const imgSrc = typeof item.featured_image === 'string'
        ? item.featured_image
        : (item.featured_image?.url || item.featured_image?.src || '');
      const title = item.title || item.name || '';
      const vendor = item.vendor || item.metafields?.custom?.vendor || '';
      const rawUrl = item.url || `/products/${encodeURIComponent(item.handle || '')}`;
      const href = (rootPrefix && rawUrl.startsWith('/products/')) ? `${rootPrefix}${rawUrl}` : rawUrl;
      const available = item.available !== false;

      const card = el('div', 'a-recent__item');
      const link = el('a', 'a-recent__link');
      link.href = href;
      const img = el('img', '');
      Object.assign(img, { src: imgSrc, alt: title, loading: 'lazy' });
      const flag = !available ? this.dataset.soldOut : compareAt > price ? this.dataset.sale : this.dataset.new;
      link.append(img, el('small', '', flag), el('strong', '', vendor), el('span', '', title), el('b', '', window.ThemeMoney.format(price)));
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
