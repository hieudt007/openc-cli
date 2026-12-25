/**
 * OpenSale Base Theme — Core Runtime (assets/base-core.js)
 * ThemeBus, ThemeRequests, ThemeCart, ThemeMoney, ThemeToast, ThemeAutoMount.
 */
(function () {
  const listeners = new Map();

  window.ThemeBus = {
    on(event, fn) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(fn);
      return () => listeners.get(event)?.delete(fn);
    },
    emit(event, detail) {
      listeners.get(event)?.forEach((fn) => {
        try {
          fn(detail);
        } catch (err) {
          console.error('[ThemeBus]', err);
        }
      });
    },
  };

  window.ThemeRequests = {
    async requestJson(url, options = {}) {
      const res = await fetch(url, {
        credentials: 'same-origin',
        cache: options.cache || 'no-store',
        headers: {
          Accept: 'application/json',
          ...(options.headers || {}),
        },
        ...options,
      });
      const text = await res.text();
      let data = {};
      try {
        data = text ? JSON.parse(text) : {};
      } catch {
        data = { message: text };
      }
      if (!res.ok) {
        throw new Error(data.message || data.error || `Request failed (${res.status})`);
      }
      return data;
    },
  };

  window.ThemeMoney = {
    format(amount) {
      const num = Number(amount);
      if (Number.isNaN(num)) return String(amount || '');
      const shopCur = window.Shopify?.currency;
      const body = document.body?.dataset || {};
      const code = (shopCur?.active || body.currencyCode || 'VND').toUpperCase();
      const rate = Number((code !== 'VND' && shopCur?.rate) ? shopCur.rate : (body.currencyRate || shopCur?.rate || 1)) || 1;
      const symbol = body.currencySymbol || (code === 'VND' ? '₫' : (code === 'USD' ? '$' : code));

      if (code === 'VND') {
        return `${Math.round(num).toLocaleString('vi-VN')}\u00a0₫`;
      }
      const converted = (num * rate).toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
      return `${symbol}${converted}`;
    },
  };

  function getCartPageSections() {
    return document.querySelector('[data-cart-page-root]') ? 'main' : '';
  }

  window.ThemeCart = {
    async get(sections = getCartPageSections()) {
      const qs = sections ? `?sections=${encodeURIComponent(sections)}` : '';
      return window.ThemeRequests.requestJson(`/api/cart${qs}`);
    },
    async add(id, quantity = 1, properties = {}, options = {}) {
      await window.ThemeRequests.requestJson('/api/cart/add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: [{ id, quantity: Number(quantity) || 1, properties }] }),
      });
      const cart = await this.get();
      const onCartPage = Boolean(document.querySelector('[data-cart-page-root]'));
      const drawerEl = document.getElementById('CartDrawer') || document.querySelector('[data-cart-drawer]');
      const cartType = drawerEl?.getAttribute('data-cart-type') || document.body?.dataset.cartType || 'drawer';
      const openDrawer = options && options.openDrawer !== undefined
        ? Boolean(options.openDrawer)
        : (!onCartPage && cartType !== 'page');
      window.ThemeBus.emit('cart:updated', { cart, openDrawer });
      return cart;
    },
    async change(line, quantity) {
      const sections = getCartPageSections();
      const cart = await window.ThemeRequests.requestJson('/api/cart/change', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ line, quantity: Number(quantity), ...(sections ? { sections } : {}) }),
      });
      window.ThemeBus.emit('cart:updated', { cart });
      return cart;
    },
    async update(payload = {}, opts = {}) {
      const sections = opts.silent ? '' : getCartPageSections();
      const cart = await window.ThemeRequests.requestJson('/api/cart/update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, ...(sections ? { sections } : {}) }),
      });
      if (!opts.silent) {
        window.ThemeBus.emit('cart:updated', { cart });
      }
      return cart;
    },
    async clear() {
      const sections = getCartPageSections();
      const cart = await window.ThemeRequests.requestJson('/api/cart/clear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sections ? { sections } : {}),
      });
      window.ThemeBus.emit('cart:updated', { cart });
      return cart;
    },
    async discount(code = '') {
      const sections = getCartPageSections();
      const cart = await window.ThemeRequests.requestJson('/api/cart/discount', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ discount: String(code || '').trim(), ...(sections ? { sections } : {}) }),
      });
      window.ThemeBus.emit('cart:updated', { cart });
      return cart;
    },
  };

  window.ThemeToast = {
    show(message, tone = 'neutral') {
      if (!message) return;
      let host = document.getElementById('ThemeToastHost') || document.querySelector('[data-toast-host]');
      if (!host) {
        host = document.createElement('div');
        host.id = 'ThemeToastHost';
        host.setAttribute('data-toast-host', '');
        host.setAttribute('aria-live', 'polite');
        host.setAttribute('aria-atomic', 'true');
        document.body.appendChild(host);
      }
      const el = document.createElement('div');
      el.setAttribute('data-toast', '');
      el.setAttribute('data-tone', tone === 'danger' ? 'danger' : 'neutral');
      el.setAttribute('role', tone === 'danger' ? 'alert' : 'status');
      el.textContent = String(message);
      host.appendChild(el);
      setTimeout(() => el.remove(), 3200);
    },
  };

  const mountFns = [];
  let mounted = false;

  window.ThemeAutoMount = {
    register(fn) {
      if (typeof fn !== 'function') return;
      mountFns.push(fn);
      if (mounted || document.readyState !== 'loading') {
        fn(document);
      }
    },
    mount(root = document) {
      mountFns.forEach((fn) => fn(root));
    },
  };

  document.addEventListener('DOMContentLoaded', () => {
    mounted = true;
    window.ThemeAutoMount.mount(document);
    new MutationObserver((mutations) => {
      for (const m of mutations) {
        m.addedNodes.forEach((n) => {
          if (n.nodeType === 1) window.ThemeAutoMount.mount(n);
        });
      }
    }).observe(document.body, { childList: true, subtree: true });
  });
})();
