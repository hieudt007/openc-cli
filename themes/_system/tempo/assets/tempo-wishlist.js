/**
 * Tempo theme — wishlist hearts + wishlist page (assets/tempo-wishlist.js)
 * Loaded sitewide by sections/cart-drawer.liquid (overlay group) and by
 * sections/main-wishlist.liquid. Plugin core is untouched:
 *  - Product cards have no heart in their markup, so one is injected
 *    here (44px target, works on mobile) using [data-tempo-wishlist]
 *    to avoid double-toggling with plugin-commerce's
 *    [data-wishlist-toggle] handler.
 *  - Existing PDP/quick-view [data-wishlist-toggle] buttons keep the
 *    plugin handler; this script only records product meta for them
 *    and repaints pressed state (CSS fills the heart).
 * Storage: ids in os_wishlist_v1 (same key the plugins use), product
 * meta (title/url/image/price) in tempo_wishlist_items_v1 so the
 * wishlist page renders without an account/API.
 */
(function () {
  if (window._tempoWishlistBound) return;
  window._tempoWishlistBound = true;

  var IDS_KEY = 'os_wishlist_v1';
  var META_KEY = 'tempo_wishlist_items_v1';
  var HEART =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
    '<path d="M12 20.5C6 16.5 3 13.3 3 9.6 3 6.8 5.1 4.8 7.7 4.8c1.7 0 3.3.9 4.3 2.3' +
    ' 1-1.4 2.6-2.3 4.3-2.3 2.6 0 4.7 2 4.7 4.8 0 3.7-3 6.9-9 10.9Z"/></svg>';

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  function readIds() {
    try {
      var parsed = JSON.parse(localStorage.getItem(IDS_KEY) || '[]');
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch (e) { return []; }
  }
  function readMeta() {
    try {
      var parsed = JSON.parse(localStorage.getItem(META_KEY) || '{}');
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (e) { return {}; }
  }
  function write(ids, meta) {
    try {
      localStorage.setItem(IDS_KEY, JSON.stringify(ids));
      localStorage.setItem(META_KEY, JSON.stringify(meta));
    } catch (e) {}
  }

  function paint() {
    var ids = readIds();
    var set = {};
    ids.forEach(function (id) { set[id] = true; });
    /* Header wishlist link (sections/header.liquid): badge count +
       filled heart when anything is saved. */
    document.querySelectorAll('.tempo-header__wishlist').forEach(function (link) {
      link.setAttribute('data-wishlisted', ids.length ? 'true' : 'false');
      link.setAttribute('aria-label',
        ids.length ? 'Wishlist, ' + ids.length + ' saved' : 'Wishlist');
      var badge = link.querySelector('.tempo-header__count--wishlist');
      if (badge) {
        badge.textContent = String(ids.length);
        badge.hidden = ids.length === 0;
      }
    });
    document.querySelectorAll('[data-tempo-wishlist], [data-wishlist-toggle]').forEach(function (btn) {
      var id = btn.getAttribute('data-tempo-wishlist') || btn.getAttribute('data-product-id');
      var active = Boolean(id && set[String(id)]);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      btn.setAttribute('data-wishlisted', active ? 'true' : 'false');
      btn.setAttribute('aria-label', active ? 'Remove from wishlist' : 'Add to wishlist');
    });
  }

  function syncApi(productId) {
    try {
      fetch('/api/customer/wishlist', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ action: 'toggle', productId: productId }),
      }).then(function (res) { return res.json().catch(function () { return null; }); })
        .then(function (data) {
          if (data && data.authenticated && Array.isArray(data.items)) paint();
        }).catch(function () {});
    } catch (e) {}
  }

  function toggle(id, meta) {
    var ids = readIds();
    var allMeta = readMeta();
    var exists = ids.indexOf(id) !== -1;
    if (exists) {
      ids = ids.filter(function (x) { return x !== id; });
      delete allMeta[id];
    } else {
      ids.push(id);
      if (meta) allMeta[id] = meta;
    }
    write(ids, allMeta);
    paint();
    renderPage();
    syncApi(id);
    if (window.ThemeToast) {
      window.ThemeToast.show(exists ? 'Removed from wishlist' : 'Saved to wishlist');
    }
    return !exists;
  }

  function cardMeta(card, id) {
    var titleEl = card.querySelector('.tempo-card__title a, .tempo-card__title');
    var img = card.querySelector('.tempo-card__media img');
    var priceEl = card.querySelector('.tempo-card__price .price--sale, .tempo-card__price .price, .price');
    return {
      title: titleEl ? titleEl.textContent.trim() : id,
      url: '/products/' + id,
      img: img ? (img.getAttribute('src') || '') : '',
      price: priceEl ? priceEl.textContent.trim() : '',
    };
  }

  function injectHearts(root) {
    (root || document).querySelectorAll('.tempo-card').forEach(function (card) {
      if (card.querySelector('[data-tempo-wishlist]')) return;
      var link = card.querySelector('a[href*="/products/"]');
      var media = card.querySelector('.tempo-card__info') || card.querySelector('.tempo-card__media');
      if (!link || !media) return;
      var match = (link.getAttribute('href') || '').match(/\/products\/([^/?#]+)/);
      if (!match) return;
      var id = decodeURIComponent(match[1]);
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tempo-wishlist-btn';
      btn.setAttribute('data-tempo-wishlist', id);
      btn.setAttribute('aria-pressed', 'false');
      btn.setAttribute('aria-label', 'Add to wishlist');
      btn.innerHTML = HEART;
      media.appendChild(btn);
    });
    paint();
  }

  function renderPage() {
    var page = document.querySelector('[data-wishlist-page]');
    if (!page) return;
    var ids = readIds();
    var meta = readMeta();
    var grid = page.querySelector('[data-wishlist-items]');
    var empty = page.querySelector('[data-wishlist-empty]');
    var count = page.querySelector('[data-wishlist-count]');
    if (count) count.textContent = ids.length ? '(' + ids.length + ')' : '';
    if (!grid || !empty) return;
    if (!ids.length) {
      grid.innerHTML = '';
      grid.hidden = true;
      empty.hidden = false;
      return;
    }
    grid.innerHTML = ids.map(function (id) {
      var m = meta[id] || {};
      var title = m.title || id;
      var url = m.url || ('/products/' + id);
      return '<article class="tempo-wishlist__item">' +
        '<a class="tempo-wishlist__media" href="' + esc(url) + '">' +
        (m.img ? '<img src="' + esc(m.img) + '" alt="' + esc(title) + '" loading="lazy">' : '') +
        '</a>' +
        '<a class="tempo-wishlist__title" href="' + esc(url) + '">' + esc(title) + '</a>' +
        (m.price ? '<p class="tempo-wishlist__price price">' + esc(m.price) + '</p>' : '') +
        '<button type="button" class="tempo-wishlist__remove" data-tempo-wishlist-remove="' +
        esc(id) + '">Remove</button></article>';
    }).join('');
    grid.hidden = false;
    empty.hidden = true;
    // Fill in meta for ids saved without it (e.g. PDP before this
    // script existed) from the products API, then re-render once.
    var missing = ids.filter(function (id) { return !meta[id]; });
    if (missing.length && !page._tempoWlFetched) {
      page._tempoWlFetched = true;
      fetch('/api/cart/products?ids=' + encodeURIComponent(missing.join(',')),
        { credentials: 'same-origin' })
        .then(function (res) { return res.json().catch(function () { return null; }); })
        .then(function (data) {
          var products = data && Array.isArray(data.products) ? data.products : [];
          if (!products.length) return;
          var allMeta = readMeta();
          products.forEach(function (p) {
            var pid = String(p.id || p.slug || '');
            if (!pid) return;
            var rawImg = p.featured_image || (Array.isArray(p.imageUrls) ? p.imageUrls[0] : '');
            allMeta[pid] = {
              title: p.title || p.name || pid,
              url: p.url || ('/products/' + (p.slug || pid)),
              img: typeof rawImg === 'string' ? rawImg : ((rawImg && (rawImg.src || rawImg.url)) || ''),
              price: window.ThemeMoney && p.price != null ? window.ThemeMoney.format(p.price) : '',
            };
          });
          write(readIds(), allMeta);
          renderPage();
        }).catch(function () {});
    }
  }

  document.addEventListener('click', function (e) {
    var removeBtn = e.target.closest ? e.target.closest('[data-tempo-wishlist-remove]') : null;
    if (removeBtn) {
      e.preventDefault();
      toggle(removeBtn.getAttribute('data-tempo-wishlist-remove'), null);
      return;
    }
    var btn = e.target.closest ? e.target.closest('[data-tempo-wishlist]') : null;
    if (btn) {
      e.preventDefault();
      e.stopPropagation();
      var card = btn.closest('.tempo-card');
      var id = btn.getAttribute('data-tempo-wishlist');
      toggle(id, card ? cardMeta(card, id) : null);
      return;
    }
    // PDP / quick-view hearts: plugin-commerce toggles storage; after
    // it runs, record meta (or drop it) and repaint from storage.
    var pluginBtn = e.target.closest ? e.target.closest('[data-wishlist-toggle]') : null;
    if (pluginBtn) {
      var pid = pluginBtn.getAttribute('data-product-id');
      if (!pid) return;
      window.setTimeout(function () {
        var ids = readIds();
        var meta = readMeta();
        if (ids.indexOf(String(pid)) !== -1 && !meta[pid]) {
          var titleEl = document.querySelector('[data-pdp-section] h1, h1');
          var img = document.querySelector('[data-gallery-main] img, [data-pdp-section] img');
          var priceEl = document.querySelector('[data-pdp-price]');
          meta[pid] = {
            title: titleEl ? titleEl.textContent.trim() : String(pid),
            url: '/products/' + pid,
            img: img ? (img.getAttribute('src') || '') : '',
            price: priceEl ? priceEl.textContent.trim() : '',
          };
          write(ids, meta);
        } else if (ids.indexOf(String(pid)) === -1 && meta[pid]) {
          delete meta[pid];
          write(ids, meta);
        }
        paint();
        renderPage();
      }, 0);
    }
  });

  var scheduled = false;
  function scheduleInject() {
    if (scheduled) return;
    scheduled = true;
    window.setTimeout(function () {
      scheduled = false;
      injectHearts(document);
    }, 60);
  }

  function init() {
    injectHearts(document);
    renderPage();
    paint();
    if (window.MutationObserver && document.body) {
      new MutationObserver(function (mutations) {
        for (var i = 0; i < mutations.length; i++) {
          if (mutations[i].addedNodes.length) { scheduleInject(); break; }
        }
      }).observe(document.body, { childList: true, subtree: true });
    }
  }

  window.addEventListener('storage', function (e) {
    if (e.key === IDS_KEY || e.key === META_KEY) { paint(); renderPage(); }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
