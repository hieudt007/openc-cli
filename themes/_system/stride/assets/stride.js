/* Stride — storefront behaviour framework.
   Provenance: inherited from drift's hand-written assets/drift.js (the first
   theme-create-free theme, written from a blank page, no openc code) and
   renamed for stride by scripts/create-free-theme.mjs. Implements the
   behaviour hooks only: cart, variant, quantity, overlays/drawers,
   predictive search, quick view, zoom, reviews, wishlist, cookie,
   newsletter/contact, mock checkout. Presentation is not in here. */
(function () {
  'use strict';

  var doc = document;
  var rootEl = doc.documentElement;
  rootEl.classList.add('js');

  /* ---------------------------------------------------------- helpers */
  function $(sel, ctx) { return (ctx || doc).querySelector(sel); }
  function $$(sel, ctx) { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); }
  function closest(el, sel) { return el && el.closest ? el.closest(sel) : null; }
  function debounce(fn, ms) {
    var t = null;
    return function () {
      var args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, ms);
    };
  }
  function parseNum(v) {
    if (v == null || v === '') return NaN;
    if (typeof v === 'number') return v;
    var s = String(v).trim().replace(/[₫\s]/g, '');
    if (/^-?\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, '');
    else s = s.replace(/,/g, '.');
    return parseFloat(s);
  }
  function money(v) {
    var n = parseNum(v);
    if (!isFinite(n)) n = 0;
    try { return new Intl.NumberFormat('vi-VN').format(Math.round(n)) + ' ₫'; }
    catch (e) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' ₫'; }
  }
  function el(tag, cls, text) {
    var n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function storageGet(key) {
    try { var v = window.localStorage.getItem(key); return v ? JSON.parse(v) : null; }
    catch (e) { return null; }
  }
  function storageSet(key, val) {
    try { window.localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* private mode */ }
  }
  /* fetch that never throws and never logs: { ok, status, data, text } */
  function request(url, opts) {
    opts = opts || {};
    var init = { method: opts.method || 'GET', headers: {}, credentials: 'same-origin' };
    if (opts.json !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.headers.Accept = 'application/json';
      init.body = JSON.stringify(opts.json);
    }
    if (opts.body !== undefined) init.body = opts.body;
    if (opts.headers) Object.keys(opts.headers).forEach(function (k) { init.headers[k] = opts.headers[k]; });
    return fetch(url, init).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        if (text) { try { data = JSON.parse(text); } catch (e) { data = null; } }
        return { ok: res.ok, status: res.status, data: data, text: text };
      });
    }).catch(function () { return { ok: false, status: 0, data: null, text: '' }; });
  }
  function isOk(r) { return r && r.ok && !(r.data && r.data.ok === false); }
  function firstVal(obj, keys) {
    if (!obj) return undefined;
    for (var i = 0; i < keys.length; i++) {
      if (obj[keys[i]] !== undefined && obj[keys[i]] !== null && obj[keys[i]] !== '') return obj[keys[i]];
    }
    return undefined;
  }
  function asArray(v) {
    if (Array.isArray(v)) return v;
    if (v && typeof v === 'object') {
      var keys = ['items', 'products', 'results', 'data', 'recommendations', 'collections', 'articles'];
      for (var i = 0; i < keys.length; i++) if (Array.isArray(v[keys[i]])) return v[keys[i]];
    }
    return [];
  }
  /* depth-first search for an array stored under any of `keys` */
  function findArray(obj, keys, depth) {
    if (!obj || typeof obj !== 'object' || depth > 4) return null;
    if (Array.isArray(obj)) {
      for (var i = 0; i < obj.length; i++) {
        var hit = findArray(obj[i], keys, depth + 1);
        if (hit) return hit;
      }
      return null;
    }
    for (var k = 0; k < keys.length; k++) {
      if (Array.isArray(obj[keys[k]]) && obj[keys[k]].length) return obj[keys[k]];
    }
    var names = Object.keys(obj);
    for (var j = 0; j < names.length; j++) {
      var found = findArray(obj[names[j]], keys, depth + 1);
      if (found) return found;
    }
    return null;
  }
  function itemTitle(it) { return String(firstVal(it, ['title', 'name', 'product_title', 'label']) || ''); }
  function itemImage(it) {
    var img = firstVal(it, ['image', 'featured_image', 'thumbnail', 'img', 'image_url', 'src']);
    if (img && typeof img === 'object') img = firstVal(img, ['src', 'url']);
    if (!img && Array.isArray(it.images) && it.images.length) {
      img = typeof it.images[0] === 'object' ? firstVal(it.images[0], ['src', 'url']) : it.images[0];
    }
    return img ? String(img) : '';
  }
  function itemUrl(it, kind) {
    var url = firstVal(it, ['url', 'href', 'link', 'permalink']);
    if (url) return String(url);
    var handle = firstVal(it, ['handle', 'slug']);
    if (!handle) return '#';
    if (kind === 'collection') return '/collections/' + handle;
    if (kind === 'article') return '/blogs/news/' + handle;
    return '/products/' + handle;
  }

  /* ---------------------------------------------------------- preloader */
  var preloaderDone = false;
  function finishPreloader() {
    preloaderDone = true;
    $$('page-preloader, [data-preloader]').forEach(function (p) {
      p.dataset.state = 'done';
      p.classList.add('is-done');
    });
  }
  if (doc.readyState === 'complete') setTimeout(finishPreloader, 60);
  else window.addEventListener('load', function () { setTimeout(finishPreloader, 60); });
  setTimeout(finishPreloader, 600);

  /* ---------------------------------------------------------- reveal */
  var revealIO = null;
  function revealNow(node) {
    node.classList.add('is-revealed');
    node.style.opacity = '1';
    if (revealIO) revealIO.unobserve(node);
  }
  if ('IntersectionObserver' in window) {
    revealIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) revealNow(entry.target);
      });
    }, { threshold: [0, 0.05], rootMargin: '0px 0px 8% 0px' });
  }
  function mountReveal(scope) {
    var nodes = $$('[data-reveal]:not(.is-revealed)', scope);
    if (scope.nodeType === 1 && scope.matches('[data-reveal]') && !scope.classList.contains('is-revealed')) nodes.unshift(scope);
    nodes.forEach(function (node) {
      if (node.dataset.revealBound) return;
      node.dataset.revealBound = '1';
      if (revealIO) revealIO.observe(node); else revealNow(node);
    });
  }
  /* fallback: only elements already inside the viewport, never below the fold */
  setTimeout(function () {
    $$('[data-reveal]:not(.is-revealed)').forEach(function (node) {
      var r = node.getBoundingClientRect();
      if (r.top < window.innerHeight && r.bottom > 0) revealNow(node);
    });
  }, 2500);

  /* ---------------------------------------------------------- overlays */
  var closeTimers = new WeakMap();
  function openOverlay(node) {
    if (!node) return;
    var t = closeTimers.get(node);
    if (t) { clearTimeout(t); closeTimers.delete(node); }
    node.hidden = false;
    node.removeAttribute('hidden');
    /* next frame so the CSS transition from the hidden state can run */
    requestAnimationFrame(function () { node.dataset.open = 'true'; node.classList.add('is-open'); });
    node.dataset.open = 'true';
    node.classList.add('is-open');
    rootEl.classList.add('overflow-hidden');
    var focusable = $('[autofocus], input:not([type="hidden"]), select, textarea, button, a[href]', node);
    if (focusable) { try { focusable.focus({ preventScroll: true }); } catch (e) { focusable.focus(); } }
  }
  function isOverlayNode(n) {
    if (n.matches('[data-header-menu], .ui-select, ui-select, [data-predictive-results], [data-filter-popover], cookie-consent, [data-cookie-consent]')) return false;
    return !!(n.id || n.matches('[data-drawer], [data-modal], [data-chat-drawer], [data-overlay]'));
  }
  function anyOverlayOpen(except) {
    return $$('[data-open="true"]').some(function (n) {
      return n !== except && isOverlayNode(n);
    });
  }
  function closeOverlay(node) {
    if (!node) return;
    node.dataset.open = 'false';
    node.classList.remove('is-open');
    var t = setTimeout(function () { node.hidden = true; }, 240);
    closeTimers.set(node, t);
    if (!anyOverlayOpen(node)) rootEl.classList.remove('overflow-hidden');
  }
  function overlayById(id) {
    if (!id) return null;
    return doc.getElementById(id) || $('[data-overlay="' + id + '"]');
  }
  function closeAllOverlays() {
    $$('[data-open="true"]').forEach(function (n) {
      if (isOverlayNode(n)) closeOverlay(n);
    });
    rootEl.classList.remove('overflow-hidden');
  }

  /* ---------------------------------------------------------- header menu */
  function closeMenus(except) {
    $$('[data-header-menu][data-open="true"]').forEach(function (item) {
      if (item === except) return;
      item.dataset.open = 'false';
      var panel = $('[data-header-menu-panel]', item);
      if (panel) panel.hidden = true;
      var trigger = $('[data-header-menu-trigger]', item);
      if (trigger) trigger.setAttribute('aria-expanded', 'false');
    });
  }
  function toggleMenu(item) {
    var panel = $('[data-header-menu-panel]', item);
    var trigger = $('[data-header-menu-trigger]', item);
    var willOpen = item.dataset.open !== 'true';
    closeMenus(item);
    item.dataset.open = willOpen ? 'true' : 'false';
    if (panel) panel.hidden = !willOpen;
    if (trigger) trigger.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
  }

  /* ---------------------------------------------------------- scroll state */
  var scrollTicking = false;
  function onScroll() {
    var y = window.scrollY || window.pageYOffset || 0;
    $$('[data-header-root]').forEach(function (h) {
      if (y > 24) h.setAttribute('data-scrolled', 'true');
      else h.removeAttribute('data-scrolled');
    });
    var pastBuyBar = false;
    var buyBar = $('[data-buy-bar]');
    if (buyBar) pastBuyBar = buyBar.getBoundingClientRect().bottom < 0;
    $$('[data-sticky-cart]').forEach(function (bar) {
      bar.dataset.visible = (y > 900 || pastBuyBar) ? 'true' : 'false';
    });
    scrollTicking = false;
  }
  window.addEventListener('scroll', function () {
    if (!scrollTicking) { scrollTicking = true; requestAnimationFrame(onScroll); }
  }, { passive: true });

  /* ---------------------------------------------------------- slider */
  var sliderState = new WeakMap();
  function mountSlider(slider) {
    var track = $('[data-slider-track]', slider);
    if (!track) return null;
    var state = sliderState.get(slider);
    if (state && state.track === track) { updateSlider(slider); return state; }
    var viewport = $('[data-slider-viewport]', slider);
    if (!viewport) {
      viewport = el('div', 'ui-slider__viewport');
      viewport.setAttribute('data-slider-viewport', '');
      track.parentNode.insertBefore(viewport, track);
      viewport.appendChild(track);
    }
    viewport.style.overflow = 'hidden';
    track.style.transition = 'transform .5s cubic-bezier(.22,1,.36,1)';
    track.style.willChange = 'transform';
    slider.classList.add('is-mounted');
    var perView = parseNum(slider.getAttribute('per-view') || slider.getAttribute('data-per-view') ||
      slider.getAttribute('data-slides-per-view') || slider.dataset.perView);
    if (!isFinite(perView) || perView < 1) perView = 1;
    state = { track: track, viewport: viewport, index: 0, perView: perView, timer: null };
    sliderState.set(slider, state);
    slider.dataset.bound = '1';
    buildDots(slider, state);
    updateSlider(slider);
    var autoplay = parseNum(slider.getAttribute('data-autoplay'));
    if (isFinite(autoplay) && autoplay > 0) {
      var delay = autoplay < 100 ? autoplay * 1000 : autoplay;
      var start = function () {
        stop();
        state.timer = setInterval(function () { stepSlider(slider, 1); }, delay);
      };
      var stop = function () { if (state.timer) clearInterval(state.timer); state.timer = null; };
      slider.addEventListener('mouseenter', stop);
      slider.addEventListener('mouseleave', start);
      slider.addEventListener('focusin', stop);
      slider.addEventListener('focusout', start);
      start();
    }
    return state;
  }
  function sliderSlides(state) {
    var marked = $$('[data-slider-slide]', state.track);
    return marked.length ? marked : Array.prototype.slice.call(state.track.children);
  }
  function sliderMax(state) {
    return Math.max(0, sliderSlides(state).length - Math.ceil(state.perView));
  }
  function buildDots(slider, state) {
    var box = $('[data-slider-pagination]', slider);
    if (!box) return;
    box.innerHTML = '';
    var count = sliderMax(state) + 1;
    for (var i = 0; i < count; i++) {
      var dot = el('button', 'ui-slider__dot');
      dot.type = 'button';
      dot.setAttribute('data-slider-dot', String(i));
      dot.setAttribute('aria-label', 'Slide ' + (i + 1));
      box.appendChild(dot);
    }
  }
  function updateSlider(slider) {
    var state = sliderState.get(slider);
    if (!state) return;
    var max = sliderMax(state);
    if (state.index > max) state.index = max;
    if (state.index < 0) state.index = 0;
    var pct = state.index * (100 / state.perView);
    state.track.style.transform = 'translateX(' + (-pct) + '%)';
    slider.dataset.sliderIndex = String(state.index);
    $$('[data-slider-dot]', slider).forEach(function (dot, i) {
      dot.classList.toggle('is-active', i === state.index);
      if (i === state.index) dot.setAttribute('aria-current', 'true');
      else dot.removeAttribute('aria-current');
    });
  }
  function stepSlider(slider, dir) {
    var state = mountSlider(slider);
    if (!state) return;
    var max = sliderMax(state);
    state.index += dir;
    if (state.index > max) state.index = 0;
    if (state.index < 0) state.index = max;
    updateSlider(slider);
  }
  function goSlider(slider, index) {
    var state = mountSlider(slider);
    if (!state) return;
    state.index = index;
    updateSlider(slider);
  }

  /* ---------------------------------------------------------- predictive search */
  var searchTimers = new WeakMap();
  var searchSeq = new WeakMap();
  function renderSearchResults(box, data) {
    box.innerHTML = '';
    var groups = [];
    var src = (data && data.resources && (data.resources.results || data.resources)) || data || {};
    groups.push({ kind: 'product', list: asArray(src.products || src.product) });
    groups.push({ kind: 'collection', list: asArray(src.collections || src.collection) });
    groups.push({ kind: 'article', list: asArray(src.articles || src.article || src.pages || src.posts) });
    if (!groups.some(function (g) { return g.list.length; })) {
      groups = [{ kind: 'product', list: asArray(data) }];
    }
    var total = 0;
    groups.forEach(function (group) {
      group.list.forEach(function (it) {
        if (!it || typeof it !== 'object') return;
        total++;
        var a = el('a', 'predictive-search__item');
        a.href = itemUrl(it, group.kind);
        var img = itemImage(it);
        if (img) {
          var im = el('img', 'predictive-search__img');
          im.src = img; im.alt = itemTitle(it); im.loading = 'lazy';
          a.appendChild(im);
        }
        var label = el('span', 'predictive-search__title', itemTitle(it));
        a.appendChild(label);
        var price = firstVal(it, ['price', 'price_min']);
        if (price !== undefined) a.appendChild(el('span', 'predictive-search__price', money(price)));
        box.appendChild(a);
      });
    });
    box.hidden = total === 0;
    if (total) box.removeAttribute('hidden');
    box.dataset.open = total ? 'true' : 'false';
  }
  function onSearchInput(input) {
    var scope = closest(input, 'predictive-search, [data-predictive-search], form, [data-search-root]') || doc;
    var box = $('[data-predictive-results]', scope) || $('[data-predictive-results]');
    if (!box) return;
    var q = input.value.trim();
    var seq = (searchSeq.get(input) || 0) + 1;
    searchSeq.set(input, seq);
    clearTimeout(searchTimers.get(input));
    if (!q) { box.innerHTML = ''; box.hidden = true; box.dataset.open = 'false'; return; }
    searchTimers.set(input, setTimeout(function () {
      request('/search/suggest?q=' + encodeURIComponent(q)).then(function (r) {
        if (searchSeq.get(input) !== seq) return;
        if (isOk(r) && r.data) renderSearchResults(box, r.data);
        else { box.innerHTML = ''; box.hidden = true; }
      });
    }, 180));
  }

  /* ---------------------------------------------------------- ui-select (sort) */
  function mountSelect(select) {
    if (select.dataset.uiSelectBound) { syncSelect(select); return; }
    select.dataset.uiSelectBound = '1';
    var wrap = closest(select, '.ui-select, ui-select');
    if (!wrap) {
      wrap = el('div', 'ui-select');
      select.parentNode.insertBefore(wrap, select);
      wrap.appendChild(select);
    } else {
      wrap.classList.add('ui-select');
    }
    select.classList.add('ui-select__native');
    var trigger = $('[data-ui-select-trigger], .ui-select__trigger', wrap);
    if (!trigger) {
      trigger = el('button', 'ui-select__trigger');
      trigger.type = 'button';
      trigger.setAttribute('data-ui-select-trigger', '');
      trigger.setAttribute('aria-haspopup', 'listbox');
      trigger.setAttribute('aria-expanded', 'false');
      wrap.insertBefore(trigger, select);
    }
    var panel = $('[data-ui-select-panel], .ui-select__panel', wrap);
    if (!panel) {
      panel = el('div', 'ui-select__panel');
      panel.setAttribute('data-ui-select-panel', '');
      panel.setAttribute('role', 'listbox');
      panel.hidden = true;
      wrap.appendChild(panel);
    }
    panel.innerHTML = '';
    $$('option', select).forEach(function (opt) {
      var b = el('button', 'ui-select__option', opt.textContent.trim());
      b.type = 'button';
      b.setAttribute('data-ui-select-option', '');
      b.setAttribute('value', opt.value);
      b.dataset.value = opt.value;
      b.setAttribute('role', 'option');
      panel.appendChild(b);
    });
    wrap.dataset.open = 'false';
    syncSelect(select);
  }
  function syncSelect(select) {
    var wrap = closest(select, '.ui-select, ui-select');
    if (!wrap) return;
    var chosen = select.options[select.selectedIndex];
    var trigger = $('[data-ui-select-trigger], .ui-select__trigger', wrap);
    if (trigger && chosen) {
      var label = $('[data-ui-select-label]', trigger);
      if (label) label.textContent = chosen.textContent.trim();
      else trigger.textContent = chosen.textContent.trim();
    }
    $$('[data-ui-select-option]', wrap).forEach(function (b) {
      var active = b.dataset.value === select.value;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-selected', active ? 'true' : 'false');
    });
  }
  function closeSelects(except) {
    $$('.ui-select[data-open="true"], ui-select[data-open="true"]').forEach(function (wrap) {
      if (wrap === except) return;
      wrap.dataset.open = 'false';
      var panel = $('[data-ui-select-panel], .ui-select__panel', wrap);
      if (panel) panel.hidden = true;
      var trigger = $('[data-ui-select-trigger], .ui-select__trigger', wrap);
      if (trigger) trigger.setAttribute('aria-expanded', 'false');
    });
  }
  function navigateWithParams(mutator) {
    var url = new URL(window.location.href);
    mutator(url.searchParams);
    window.location.href = url.toString();
  }

  /* ---------------------------------------------------------- pagination loader */
  var paginationState = new WeakMap();
  function paginationProgress(loader) {
    var box = $('[data-pagination-progress]', loader);
    if (box) {
      box.textContent = 'Page ' + (loader.dataset.currentPage || '1') +
        ' of ' + (loader.dataset.totalPages || '1');
    }
  }
  function mountPagination(loader) {
    if (paginationState.has(loader)) { paginationProgress(loader); return; }
    var state = { loading: false, autoUsed: 0, intersecting: false };
    paginationState.set(loader, state);
    loader.dataset.bound = '1';
    paginationProgress(loader);
    if (!loader.dataset.nextUrl &&
        (parseNum(loader.dataset.currentPage) || 1) >= (parseNum(loader.dataset.totalPages) || 1)) {
      var doneTrigger = $('[data-pagination-trigger]', loader);
      if (doneTrigger) doneTrigger.remove();
      loader.dataset.done = 'true';
    }
    if ('IntersectionObserver' in window) {
      state.io = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          state.intersecting = entry.isIntersecting;
          if (entry.isIntersecting) maybeAutoLoad(loader);
        });
      }, { rootMargin: '240px 0px' });
      state.io.observe(loader);
    }
  }
  function lazySteps(loader) {
    var n = parseNum(loader.dataset.lazySteps);
    return isFinite(n) ? Math.max(0, Math.floor(n)) : Infinity;
  }
  function maybeAutoLoad(loader) {
    var state = paginationState.get(loader);
    if (!state || state.loading) return;
    if ((loader.dataset.paginationMode || 'infinite') !== 'infinite') return;
    if (!loader.dataset.nextUrl) return;
    if (state.autoUsed >= lazySteps(loader)) return;
    state.autoUsed++;
    loadNextPage(loader, true);
  }
  function loadNextPage(loader, isAuto) {
    var state = paginationState.get(loader);
    if (!state) { mountPagination(loader); state = paginationState.get(loader); }
    if (state.loading || !loader.dataset.nextUrl) return Promise.resolve(false);
    state.loading = true;
    loader.dataset.loading = 'true';
    var url = loader.dataset.nextUrl;
    return request(url, { headers: { Accept: 'text/html' } }).then(function (r) {
      state.loading = false;
      loader.removeAttribute('data-loading');
      if (!r.ok || !r.text) return false;
      var parsed = new DOMParser().parseFromString(r.text, 'text/html');
      var incomingGrid = $('[data-paginated-grid]', parsed);
      var grid = $('[data-paginated-grid]');
      if (incomingGrid && grid) {
        Array.prototype.slice.call(incomingGrid.children).forEach(function (child) {
          grid.appendChild(doc.importNode(child, true));
        });
        mount(grid);
      }
      var incomingLoader = $('[data-pagination-loader], pagination-loader', parsed);
      var current = parseNum(loader.dataset.currentPage) || 1;
      var total = parseNum(loader.dataset.totalPages) || current;
      if (incomingLoader) {
        if (incomingLoader.dataset.currentPage) current = parseNum(incomingLoader.dataset.currentPage) || current;
        if (incomingLoader.dataset.totalPages) total = parseNum(incomingLoader.dataset.totalPages) || total;
        loader.dataset.nextUrl = incomingLoader.dataset.nextUrl || '';
      } else {
        current = Math.min(total, current + 1);
        if (current < total) {
          try {
            var next = new URL(url, window.location.href);
            next.searchParams.set('page', String(current + 1));
            loader.dataset.nextUrl = next.pathname + next.search;
          } catch (e) { loader.dataset.nextUrl = ''; }
        } else loader.dataset.nextUrl = '';
      }
      loader.dataset.currentPage = String(current);
      loader.dataset.totalPages = String(total);
      if (current >= total) loader.dataset.nextUrl = '';
      paginationProgress(loader);
      if (!loader.dataset.nextUrl) {
        var trigger = $('[data-pagination-trigger]', loader);
        if (trigger) trigger.remove();
        loader.dataset.done = 'true';
        if (state.io) state.io.disconnect();
      } else if (isAuto && state.intersecting) {
        /* still in view and auto steps remain: chain the next step */
        setTimeout(function () { maybeAutoLoad(loader); }, 60);
      }
      return true;
    });
  }

  /* ---------------------------------------------------------- cart */
  var cartCache = null;
  function cartItems(cart) {
    if (!cart) return [];
    if (Array.isArray(cart.items)) return cart.items;
    if (cart.cart && Array.isArray(cart.cart.items)) return cart.cart.items;
    return asArray(cart);
  }
  function cartSubtotal(cart, items) {
    var v = firstVal(cart || {}, ['subtotal', 'total_price', 'total', 'subtotal_price']);
    if (v === undefined && cart && cart.cart) v = firstVal(cart.cart, ['subtotal', 'total_price', 'total']);
    if (v !== undefined) return parseNum(v) || 0;
    return items.reduce(function (sum, it) {
      var line = firstVal(it, ['line_price', 'final_line_price', 'total']);
      if (line !== undefined) return sum + (parseNum(line) || 0);
      return sum + (parseNum(firstVal(it, ['price', 'unit_price'])) || 0) * (parseNum(it.quantity) || 1);
    }, 0);
  }
  function renderCart(cart) {
    cartCache = cart;
    var items = cartItems(cart);
    var subtotal = cartSubtotal(cart, items);
    var count = items.reduce(function (s, it) { return s + (parseNum(it.quantity) || 0); }, 0);
    $$('[data-cart-count]').forEach(function (n) {
      n.textContent = String(count);
      n.dataset.count = String(count);
      n.classList.toggle('is-empty', count === 0);
    });
    $$('[data-cart-lines]').forEach(function (box) {
      box.innerHTML = '';
      if (!items.length) {
        box.appendChild(el('p', 'cart-empty', 'Giỏ hàng của bạn đang trống.'));
        return;
      }
      items.forEach(function (it, i) {
        var qty = parseNum(it.quantity) || 1;
        var linePrice = firstVal(it, ['line_price', 'final_line_price', 'total']);
        if (linePrice === undefined) linePrice = (parseNum(firstVal(it, ['price', 'unit_price'])) || 0) * qty;
        var line = el('div', 'cart-line');
        line.setAttribute('data-cart-line', '');
        line.dataset.index = String(i + 1);
        var img = itemImage(it);
        if (img) {
          var im = el('img', 'cart-line__img');
          im.src = img; im.alt = itemTitle(it); im.loading = 'lazy';
          line.appendChild(im);
        }
        var body = el('div', 'cart-line__body');
        var title = itemTitle(it) || String(firstVal(it, ['product_title', 'variant_title']) || 'Sản phẩm');
        var url = itemUrl(it, 'product');
        if (url && url !== '#') {
          var a = el('a', 'cart-line__title', title);
          a.href = url;
          body.appendChild(a);
        } else body.appendChild(el('span', 'cart-line__title', title));
        var variant = firstVal(it, ['variant_title', 'variant', 'option', 'options']);
        if (variant && String(variant) !== title) {
          body.appendChild(el('span', 'cart-line__variant',
            Array.isArray(variant) ? variant.join(' / ') : String(variant)));
        }
        var controls = el('div', 'cart-line__controls');
        var minus = el('button', 'cart-line__qty-btn', '−');
        minus.type = 'button';
        minus.setAttribute('data-cart-qty', (i + 1) + ':' + Math.max(0, qty - 1));
        minus.setAttribute('aria-label', 'Giảm số lượng');
        var qtyLabel = el('span', 'cart-line__qty', String(qty));
        qtyLabel.setAttribute('data-cart-line-qty', '');
        var plus = el('button', 'cart-line__qty-btn', '+');
        plus.type = 'button';
        plus.setAttribute('data-cart-qty', (i + 1) + ':' + (qty + 1));
        plus.setAttribute('aria-label', 'Tăng số lượng');
        var remove = el('button', 'cart-line__remove', 'Xoá');
        remove.type = 'button';
        remove.setAttribute('data-cart-remove', String(i + 1));
        controls.appendChild(minus);
        controls.appendChild(qtyLabel);
        controls.appendChild(plus);
        controls.appendChild(remove);
        body.appendChild(controls);
        body.appendChild(el('span', 'cart-line__price', money(linePrice)));
        line.appendChild(body);
        box.appendChild(line);
      });
    });
    $$('[data-cart-empty]').forEach(function (n) { n.hidden = items.length > 0; });
    $$('[data-cart-subtotal]').forEach(function (n) { n.textContent = money(subtotal); });
    $$('[data-cart-total]').forEach(function (n) {
      var total = firstVal(cart || {}, ['total', 'total_price']);
      n.textContent = money(total !== undefined ? total : subtotal);
    });
    var pct = Math.min(100, subtotal / 2000000 * 100);
    $$('[data-shipping-fill]').forEach(function (n) { n.style.width = pct + '%'; });
    $$('[data-shipping-message], [data-shipping-text]').forEach(function (n) {
      n.textContent = subtotal >= 2000000
        ? 'Bạn được miễn phí vận chuyển.'
        : 'Mua thêm ' + money(2000000 - subtotal) + ' để được miễn phí vận chuyển.';
    });
    renderRecommendations(items);
    return cart;
  }
  function renderRecommendations(items) {
    var boxes = $$('[data-cart-rec-list]');
    if (!boxes.length) return;
    var slugs = items.map(function (it) {
      return firstVal(it, ['slug', 'handle', 'product_handle', 'product_slug']);
    }).filter(Boolean);
    if (!slugs.length) { boxes.forEach(function (b) { b.innerHTML = ''; }); return; }
    request('/api/cart/recommendations?ids=' + encodeURIComponent(slugs.join(','))).then(function (r) {
      if (!isOk(r)) return;
      var list = asArray(r.data);
      boxes.forEach(function (box) {
        box.innerHTML = '';
        list.forEach(function (it) {
          if (!it || typeof it !== 'object') return;
          var a = el('a', 'cart-rec');
          a.href = itemUrl(it, 'product');
          var img = itemImage(it);
          if (img) {
            var im = el('img', 'cart-rec__img');
            im.src = img; im.alt = itemTitle(it); im.loading = 'lazy';
            a.appendChild(im);
          }
          a.appendChild(el('span', 'cart-rec__title', itemTitle(it)));
          var price = firstVal(it, ['price', 'price_min']);
          if (price !== undefined) a.appendChild(el('span', 'cart-rec__price', money(price)));
          box.appendChild(a);
        });
      });
    });
  }
  function refreshCart() {
    return request('/api/cart').then(function (r) {
      if (r.data) renderCart(r.data);
      return r.data;
    });
  }
  function addToCart(id, quantity, openDrawer) {
    return request('/api/cart/add', {
      method: 'POST',
      json: { id: String(id), quantity: parseNum(quantity) || 1 }
    }).then(function (r) {
      return refreshCart().then(function () {
        if (openDrawer && isOk(r)) openOverlay(overlayById('CartDrawer') || $('[data-cart-drawer]'));
        return r;
      });
    });
  }
  function changeCartLine(line, quantity) {
    return request('/api/cart/change', {
      method: 'POST',
      json: { line: parseNum(line), quantity: parseNum(quantity) || 0 }
    }).then(function () { return refreshCart(); });
  }
  window.ThemeCart = {
    add: function (id, qty) { return addToCart(id, qty == null ? 1 : qty, false); },
    refresh: refreshCart,
    clear: function () {
      return request('/api/cart/clear', { method: 'POST', json: {} }).then(function (r) {
        return refreshCart().then(function () { return r.data; });
      });
    }
  };

  /* ---------------------------------------------------------- variant / quantity */
  function productScope(node) {
    /* widest meaningful scope first: price/stock usually sit outside the form */
    return closest(node, '[data-pdp-section]') || closest(node, '[data-quick-view-body]') ||
      closest(node, 'section') || closest(node, 'product-form') || closest(node, 'form') || doc;
  }
  function syncVariant(radio) {
    var scope = productScope(radio);
    var variantId = radio.dataset.variantId || radio.value;
    var form = closest(radio, 'form') || $('form[data-product-form], product-form form, form[action*="/cart/add"]', scope);
    var idInput = form ? $('input[name="id"]', form) : $('input[name="id"]', scope);
    if (idInput && variantId) idInput.value = variantId;
    var section = closest(radio, '[data-pdp-section]') || $('[data-pdp-section]', scope);
    if (section && variantId) section.dataset.variantId = variantId;
    var price = radio.dataset.variantPrice;
    if (price !== undefined && price !== '') {
      $$('[data-pdp-price]', scope).forEach(function (n) { n.textContent = money(price); });
    }
    var compare = radio.dataset.variantCompare;
    $$('[data-pdp-compare]', scope).forEach(function (n) {
      var c = parseNum(compare), p = parseNum(price);
      if (isFinite(c) && c > 0 && (!isFinite(p) || c > p)) {
        n.textContent = money(c);
        n.hidden = false;
        n.classList.remove('hidden');
      } else {
        n.textContent = '';
        n.hidden = true;
      }
    });
    if (radio.dataset.variantAvailable !== undefined) {
      var available = radio.dataset.variantAvailable !== 'false' && radio.dataset.variantAvailable !== '0';
      $$('[data-pdp-stock], [data-stock-status], [data-variant-stock]', scope).forEach(function (n) {
        n.textContent = available ? 'Còn hàng' : 'Hết hàng';
        n.dataset.available = available ? 'true' : 'false';
      });
      if (form) {
        $$('[type="submit"], [data-add-to-cart], [data-buy-now]', form).forEach(function (b) {
          b.disabled = !available;
        });
      }
    }
    var picker = closest(radio, 'variant-picker, [data-variant-picker]');
    if (picker) {
      $$('input[type="radio"]', picker).forEach(function (r) {
        var label = closest(r, 'label');
        if (label) label.classList.toggle('is-selected', r === radio);
      });
    }
  }

  /* ---------------------------------------------------------- gallery / zoom */
  function zoomModal() { return overlayById('ProductZoomModal') || $('[data-zoom-modal]'); }
  function resetZoom(modal) {
    if (!modal) return;
    modal.classList.remove('is-zoomed');
    $$('img', modal).forEach(function (img) {
      img.classList.remove('is-zoomed'); img.classList.remove('swiper-slide-zoomed');
      img.style.transform = '';
    });
    $$('[data-zoom-in-icon]', modal).forEach(function (n) { n.hidden = false; n.classList.remove('hidden'); });
    $$('[data-zoom-out-icon]', modal).forEach(function (n) { n.hidden = true; });
  }
  function openZoom(src, counterText) {
    var modal = zoomModal();
    if (!modal) return;
    var img = $('[data-zoom-img], [data-gallery-zoom-img], img', modal);
    if (img && src) img.src = src;
    var counter = $('[data-zoom-counter]', modal);
    if (counter && counterText) counter.textContent = counterText;
    resetZoom(modal);
    openOverlay(modal);
  }
  function galleryMainImg(scope) {
    var main = $('[data-gallery-main]', scope) || $('[data-gallery-main]');
    if (!main) return null;
    return main.tagName === 'IMG' ? main : ($('img', main) || main);
  }

  /* ---------------------------------------------------------- reviews */
  var reviewRating = 0;
  var reviewSteps = ['rating', 'comment', 'files', 'name', 'done'];
  function showReviewStep(form, name) {
    $$('[data-review-step]', form).forEach(function (step) {
      step.hidden = step.dataset.reviewStep !== name;
    });
  }
  function extractUrls(data) {
    var urls = [];
    (function walk(v, depth) {
      if (depth > 4 || v == null) return;
      if (typeof v === 'string') { if (/^(https?:|\/)/.test(v)) urls.push(v); return; }
      if (Array.isArray(v)) { v.forEach(function (x) { walk(x, depth + 1); }); return; }
      if (typeof v === 'object') {
        ['url', 'src', 'href', 'path'].forEach(function (k) {
          if (typeof v[k] === 'string') urls.push(v[k]);
        });
        ['urls', 'attachments', 'attachmentUrls', 'files', 'images', 'data'].forEach(function (k) {
          if (v[k]) walk(v[k], depth + 1);
        });
      }
    })(data, 0);
    return urls.filter(function (u, i) { return urls.indexOf(u) === i; });
  }
  function submitReview(form) {
    var wrap = closest(form, '[data-review-form-wrap]') || form;
    var handle = form.dataset.productHandle || wrap.dataset.productHandle ||
      (closest(form, '[data-product-handle]') || {}).dataset && closest(form, '[data-product-handle]').dataset.productHandle;
    if (!handle) {
      var m = window.location.pathname.match(/\/products\/([^/]+)/);
      handle = m ? m[1] : '';
    }
    var nameInput = $('[data-review-name], input[name="customerName"], input[name="name"], input[name="author"]', form);
    var commentInput = $('[data-review-comment], textarea[name="comment"], textarea[name="body"], textarea', form);
    var fileInput = $('[data-review-files], input[type="file"]', form);
    var files = fileInput && fileInput.files ? Array.prototype.slice.call(fileInput.files) : [];
    var upload = Promise.resolve([]);
    if (files.length) {
      var fd = new FormData();
      var field = (fileInput && fileInput.name) || 'files';
      files.forEach(function (f) { fd.append(field, f); });
      upload = request('/api/reviews/upload', { method: 'POST', body: fd }).then(function (r) {
        return extractUrls(r.data);
      });
    }
    return upload.then(function (urls) {
      return request('/products/' + encodeURIComponent(handle) + '/reviews', {
        method: 'POST',
        json: {
          customerName: nameInput ? nameInput.value.trim() : '',
          rating: reviewRating || 5,
          comment: commentInput ? commentInput.value.trim() : '',
          attachmentUrls: urls
        }
      });
    }).then(function () {
      showReviewStep(form, 'done');
      var status = $('[data-review-status]', form);
      if (status) { status.hidden = false; status.textContent = 'Cảm ơn bạn đã đánh giá!'; }
    });
  }

  /* ---------------------------------------------------------- checkout */
  var checkoutState = { inited: false, submitting: false, subtotal: 0 };
  function fieldValue(selectors, scope) {
    for (var i = 0; i < selectors.length; i++) {
      var node = $(selectors[i], scope || doc);
      if (node && node.value !== undefined && String(node.value).trim() !== '') return String(node.value).trim();
    }
    return '';
  }
  function populateSelect(select, items, valueOf, labelOf) {
    if (!select || !items || !items.length) return;
    var placeholder = select.options.length && !select.options[0].value ? select.options[0] : null;
    select.innerHTML = '';
    if (placeholder) select.appendChild(placeholder);
    items.forEach(function (it) {
      var opt = el('option', '', labelOf(it));
      opt.value = valueOf(it);
      select.appendChild(opt);
    });
  }
  function nameOf(it) {
    return typeof it === 'string' ? it : String(firstVal(it, ['name', 'label', 'title', 'province', 'code']) || '');
  }
  function idOf(it) {
    return typeof it === 'string' ? it : String(firstVal(it, ['id', 'code', 'value', 'method', 'name']) || '');
  }
  function updateCheckoutTotals(shippingFee, total) {
    $$('[data-checkout-shipping]').forEach(function (n) {
      n.textContent = shippingFee == null ? n.textContent : money(shippingFee);
    });
    $$('[data-checkout-subtotal]').forEach(function (n) { n.textContent = money(checkoutState.subtotal); });
    $$('[data-checkout-total]').forEach(function (n) {
      var t = total != null ? total : checkoutState.subtotal + (shippingFee || 0);
      n.textContent = money(t);
    });
  }
  function shippingPreview() {
    var province = fieldValue(['[data-checkout-province]', 'select[name="customerProvince"]', 'select[name="province"]']);
    var fulfillment = fieldValue(['input[name="fulfillmentMethod"]:checked', '[data-fulfillment-method]:checked']) || 'delivery';
    var storeId = fieldValue(['[data-pickup-store]', 'select[name="storeId"]', 'input[name="storeId"]:checked']);
    var qs = '?province=' + encodeURIComponent(province) +
      '&fulfillmentMethod=' + encodeURIComponent(fulfillment) +
      '&storeId=' + encodeURIComponent(storeId);
    return request('/api/cart/shipping-preview' + qs).then(function (r) {
      if (!isOk(r)) {
        return request('/api/cart/shipping-preview', {
          method: 'POST',
          json: { province: province, customerProvince: province, fulfillmentMethod: fulfillment, storeId: storeId || null }
        });
      }
      return r;
    }).then(function (r) {
      if (!r || !r.data) return;
      var d = r.data.data || r.data;
      var fee = firstVal(d, ['shipping_fee', 'shippingFee', 'fee', 'shipping', 'amount']);
      var total = firstVal(d, ['total', 'grand_total', 'total_price']);
      if (fee !== undefined) updateCheckoutTotals(parseNum(fee) || 0, total !== undefined ? parseNum(total) : null);
    });
  }
  function toggleFulfillment() {
    var method = fieldValue(['input[name="fulfillmentMethod"]:checked']) || 'delivery';
    $$('[data-pickup-fields]').forEach(function (n) { n.hidden = method !== 'pickup'; });
    $$('[data-delivery-fields]').forEach(function (n) { n.hidden = method === 'pickup'; });
  }
  function initCheckout() {
    if (checkoutState.inited) return;
    if (!$('checkout-flow, [data-checkout-form], [data-checkout-submit]')) return;
    checkoutState.inited = true;
    refreshCart().then(function (cart) {
      var items = cartItems(cart);
      checkoutState.subtotal = cartSubtotal(cart, items);
      updateCheckoutTotals(null, null);
      $$('[data-checkout-lines], [data-checkout-items]').forEach(function (box) {
        box.innerHTML = '';
        items.forEach(function (it) {
          var row = el('div', 'checkout-line');
          row.setAttribute('data-checkout-line', '');
          var img = itemImage(it);
          if (img) { var im = el('img', 'checkout-line__img'); im.src = img; im.alt = itemTitle(it); row.appendChild(im); }
          row.appendChild(el('span', 'checkout-line__title', itemTitle(it)));
          row.appendChild(el('span', 'checkout-line__qty', '× ' + (parseNum(it.quantity) || 1)));
          var line = firstVal(it, ['line_price', 'total']);
          if (line === undefined) line = (parseNum(it.price) || 0) * (parseNum(it.quantity) || 1);
          row.appendChild(el('span', 'checkout-line__price', money(line)));
          box.appendChild(row);
        });
      });
    });
    request('/api/cart/fulfillment-methods').then(function (r) {
      if (!r.data) return;
      var provinces = findArray(r.data, ['provinces', 'province', 'cities', 'regions'], 0);
      if (provinces) {
        populateSelect($('[data-checkout-province]'), provinces, nameOf, nameOf);
      }
      var stores = findArray(r.data, ['stores', 'pickupStores', 'pickup_stores', 'locations', 'branches'], 0);
      var storeBox = $('[data-pickup-store]');
      if (stores && storeBox) {
        if (storeBox.tagName === 'SELECT') {
          populateSelect(storeBox, stores, idOf, function (s) {
            var addr = typeof s === 'object' ? firstVal(s, ['address', 'district']) : '';
            return nameOf(s) + (addr ? ' — ' + addr : '');
          });
        } else {
          storeBox.innerHTML = '';
          stores.forEach(function (s, i) {
            var label = el('label', 'pickup-store');
            var radio = el('input');
            radio.type = 'radio'; radio.name = 'storeId'; radio.value = idOf(s);
            if (i === 0) radio.checked = true;
            label.appendChild(radio);
            label.appendChild(el('span', '', nameOf(s)));
            storeBox.appendChild(label);
          });
        }
      }
      toggleFulfillment();
      shippingPreview();
    });
    request('/api/cart/payment-methods').then(function (r) {
      if (!r.data) return;
      var methods = findArray(r.data, ['paymentMethods', 'payment_methods', 'methods', 'payments'], 0) || asArray(r.data);
      var box = $('[data-payment-methods]');
      if (!box || !methods.length) return;
      if (box.tagName === 'SELECT') { populateSelect(box, methods, idOf, nameOf); return; }
      box.innerHTML = '';
      methods.forEach(function (m, i) {
        var label = el('label', 'payment-method');
        var radio = el('input');
        radio.type = 'radio'; radio.name = 'paymentMethod'; radio.value = idOf(m);
        if (i === 0) radio.checked = true;
        label.appendChild(radio);
        label.appendChild(el('span', '', nameOf(m)));
        var desc = typeof m === 'object' ? firstVal(m, ['description', 'desc']) : '';
        if (desc) label.appendChild(el('span', 'payment-method__desc', String(desc)));
        box.appendChild(label);
      });
    });
    toggleFulfillment();
  }
  function submitCheckout() {
    if (checkoutState.submitting) return;
    checkoutState.submitting = true;
    var status = $('[data-checkout-error], [data-checkout-status]');
    var payloadBase = {
      customerName: fieldValue(['[data-checkout-name]', 'input[name="customerName"]', 'input[name="name"]', 'input[name="fullName"]', '#checkout-name']),
      customerPhone: fieldValue(['[data-checkout-phone]', 'input[name="customerPhone"]', 'input[name="phone"]', 'input[type="tel"]', '#checkout-phone']),
      customerEmail: fieldValue(['[data-checkout-email]', 'input[name="customerEmail"]', 'input[name="email"]', 'input[type="email"]', '#checkout-email']),
      customerProvince: fieldValue(['[data-checkout-province]', 'select[name="customerProvince"]', 'select[name="province"]']),
      customerAddress: fieldValue(['[data-checkout-address]', 'input[name="customerAddress"]', 'input[name="address"]', 'textarea[name="address"]', '#checkout-address']),
      fulfillmentMethod: fieldValue(['input[name="fulfillmentMethod"]:checked']) || 'delivery',
      storeId: fieldValue(['select[data-pickup-store]', 'select[name="storeId"]', 'input[name="storeId"]:checked']) || null,
      paymentMethod: fieldValue(['input[name="paymentMethod"]:checked', 'select[data-payment-methods]', 'select[name="paymentMethod"]']) || 'cod'
    };
    request('/api/cart').then(function (cartRes) {
      var items = cartItems(cartRes.data).map(function (it) {
        return { id: firstVal(it, ['key', 'id', 'variant_id', 'variantId']), quantity: parseNum(it.quantity) || 1 };
      });
      var payload = Object.assign({ items: items }, payloadBase);
      return request('/cart/checkout', { method: 'POST', json: payload });
    }).then(function (r) {
      checkoutState.submitting = false;
      var d = (r && r.data) || {};
      var redirect = firstVal(d, ['redirectUrl', 'redirect_url', 'url', 'redirect']);
      if (redirect) { window.location.href = String(redirect); return; }
      if (status) {
        status.hidden = false;
        status.classList.remove('hidden');
        status.textContent = String(firstVal(d, ['message', 'error']) ||
          'Không thể hoàn tất đơn hàng, vui lòng kiểm tra lại thông tin.');
      }
    });
  }

  /* ---------------------------------------------------------- wishlist / cookie */
  function wishlist() {
    var list = storageGet('os_wishlist_v1');
    return Array.isArray(list) ? list.map(String) : [];
  }
  function syncWishlist(scope) {
    var list = wishlist();
    $$('[data-wishlist-toggle]', scope).forEach(function (btn) {
      var id = btn.dataset.wishlistToggle || btn.dataset.productId ||
        (closest(btn, '[data-product-id]') || {}).dataset && closest(btn, '[data-product-id]').dataset.productId;
      if (id) {
        var active = list.indexOf(String(id)) !== -1;
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        btn.classList.toggle('is-active', active);
      }
    });
    $$('[data-wishlist-count]').forEach(function (n) { n.textContent = String(list.length); });
  }
  var cookieTimer = null;
  function showCookie() {
    var box = $('cookie-consent, [data-cookie-consent]');
    if (!box) return;
    box.hidden = false;
    box.removeAttribute('hidden');
    box.dataset.open = 'true';
    box.classList.add('is-open');
  }
  function hideCookie() {
    var box = $('cookie-consent, [data-cookie-consent]');
    if (!box) return;
    box.dataset.open = 'false';
    box.classList.remove('is-open');
    box.hidden = true;
  }
  function mountCookie() {
    var box = $('cookie-consent, [data-cookie-consent]');
    if (!box || box.dataset.bound) return;
    box.dataset.bound = '1';
    if (storageGet('os_cookie_consent_v1')) { hideCookie(); return; }
    cookieTimer = setTimeout(showCookie, 4000);
  }

  /* ---------------------------------------------------------- chat */
  var chatSessionId = null;
  var chatInitPromise = null;
  function initChat() {
    if (chatSessionId) return Promise.resolve(chatSessionId);
    if (chatInitPromise) return chatInitPromise;
    chatInitPromise = request('/api/customer-chat/init', { method: 'POST', json: {} }).then(function (r) {
      var d = (r && r.data) || {};
      chatSessionId = firstVal(d, ['sessionId', 'session_id', 'id']) || null;
      return chatSessionId;
    });
    return chatInitPromise;
  }
  function appendChat(text, role) {
    var box = $('[data-chat-messages]');
    if (!box || !text) return null;
    var bubble = el('div', 'chat-bubble chat-bubble--' + role, text);
    bubble.setAttribute('data-chat-message', '');
    bubble.dataset.role = role;
    box.appendChild(bubble);
    box.scrollTop = box.scrollHeight;
    return bubble;
  }
  function parseChatReply(text, data) {
    if (data) {
      var direct = firstVal(data, ['reply', 'message', 'content', 'text', 'answer']);
      if (direct) return String(direct);
    }
    if (!text) return '';
    var out = '';
    text.split(/\r?\n/).forEach(function (line) {
      var trimmed = line.trim();
      if (!trimmed) return;
      var payload = trimmed.indexOf('data:') === 0 ? trimmed.slice(5).trim() : trimmed;
      if (payload === '[DONE]') return;
      try {
        var json = JSON.parse(payload);
        var piece = firstVal(json, ['delta', 'content', 'text', 'message', 'reply']);
        if (piece && typeof piece === 'object') piece = firstVal(piece, ['content', 'text']);
        if (!piece && json.choices && json.choices[0]) {
          var choice = json.choices[0];
          piece = (choice.delta && choice.delta.content) || (choice.message && choice.message.content) || choice.text;
        }
        if (piece) out += String(piece);
      } catch (e) {
        if (trimmed.indexOf('data:') !== 0 && trimmed.indexOf('event:') !== 0) out += trimmed;
      }
    });
    return out;
  }

  /* ---------------------------------------------------------- mount */
  function mount(scope) {
    scope = scope && scope.nodeType ? scope : doc;
    if (preloaderDone) finishPreloader();
    mountReveal(scope);
    var sliders = $$('ui-slider, [data-slider]', scope);
    if (scope.nodeType === 1 && scope.matches('ui-slider, [data-slider]')) sliders.unshift(scope);
    sliders.forEach(mountSlider);
    var loaders = $$('[data-pagination-loader], pagination-loader', scope);
    if (scope.nodeType === 1 && scope.matches('[data-pagination-loader], pagination-loader')) loaders.unshift(scope);
    loaders.forEach(mountPagination);
    $$('select[data-sort-select]', scope).forEach(mountSelect);
    if (scope.nodeType === 1 && scope.matches('select[data-sort-select]')) mountSelect(scope);
    $$('variant-picker input[type="radio"]:checked, [data-variant-picker] input[type="radio"]:checked', scope)
      .forEach(syncVariant);
    syncWishlist(scope);
    mountCookie();
    initCheckout();
    onScroll();
  }
  window.ThemeAutoMount = { mount: mount };

  /* custom elements: upgrade hooks only, behaviour stays in mount/delegation */
  ['ui-slider', 'pagination-loader', 'predictive-search', 'quantity-input', 'variant-picker',
   'product-form', 'cookie-consent', 'checkout-flow', 'storefront-form', 'page-preloader',
   'ui-select'].forEach(function (tag) {
    if (!window.customElements || customElements.get(tag)) return;
    try {
      customElements.define(tag, class extends HTMLElement {
        connectedCallback() {
          var self = this;
          setTimeout(function () { mount(self); }, 0);
        }
      });
    } catch (e) { /* already defined elsewhere */ }
  });

  /* ---------------------------------------------------------- click delegation */
  doc.addEventListener('click', function (event) {
    var t = event.target;
    if (!t || !t.closest) return;

    var menuTrigger = closest(t, '[data-header-menu-trigger]');
    if (menuTrigger) {
      event.preventDefault();
      var item = closest(menuTrigger, '[data-header-menu]');
      if (item) toggleMenu(item);
      return;
    }
    if (!closest(t, '[data-header-menu]')) closeMenus(null);

    var drawerOpen = closest(t, '[data-drawer-open]');
    var modalOpen = closest(t, '[data-modal-open]');
    if (drawerOpen || modalOpen) {
      event.preventDefault();
      var opener = drawerOpen || modalOpen;
      openOverlay(overlayById(opener.dataset.drawerOpen || opener.dataset.modalOpen));
      return;
    }
    var backdrop = closest(t, '[data-overlay-backdrop]');
    if (backdrop && t === backdrop) {
      closeOverlay(closest(backdrop, '[data-open], [data-drawer], [data-modal]') || backdrop);
      return;
    }
    var closer = closest(t, '[data-close-overlay], [data-drawer-close], [data-modal-close], [data-chat-close]');
    if (closer) {
      event.preventDefault();
      closeOverlay(closest(closer, '[data-chat-drawer], [data-drawer], [data-modal], [data-overlay], [id][data-open]') ||
        closest(closer, '[data-open]'));
      return;
    }

    var sliderNext = closest(t, '[data-slider-next], [data-slider-button="next"], .swiper-button-next');
    var sliderPrev = closest(t, '[data-slider-prev], [data-slider-button="prev"], .swiper-button-prev');
    var sliderDot = closest(t, '[data-slider-dot]');
    if (sliderNext || sliderPrev || sliderDot) {
      var slider = closest(sliderNext || sliderPrev || sliderDot, 'ui-slider, [data-slider]') || $('ui-slider, [data-slider]');
      if (slider) {
        event.preventDefault();
        if (sliderDot) goSlider(slider, parseNum(sliderDot.dataset.sliderDot) || 0);
        else stepSlider(slider, sliderNext ? 1 : -1);
        return;
      }
    }

    var selectTrigger = closest(t, '[data-ui-select-trigger], .ui-select__trigger');
    if (selectTrigger) {
      event.preventDefault();
      var wrap = closest(selectTrigger, '.ui-select, ui-select');
      var panel = wrap && $('[data-ui-select-panel], .ui-select__panel', wrap);
      var willOpen = wrap && wrap.dataset.open !== 'true';
      closeSelects(wrap);
      if (wrap) {
        wrap.dataset.open = willOpen ? 'true' : 'false';
        if (panel) panel.hidden = !willOpen;
        selectTrigger.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
      }
      return;
    }
    var selectOption = closest(t, '[data-ui-select-option]');
    if (selectOption) {
      event.preventDefault();
      var optWrap = closest(selectOption, '.ui-select, ui-select');
      var native = optWrap && $('select', optWrap);
      closeSelects(null);
      if (native) {
        native.value = selectOption.dataset.value != null ? selectOption.dataset.value : selectOption.getAttribute('value');
        syncSelect(native);
        native.dispatchEvent(new Event('change', { bubbles: true }));
      }
      return;
    }
    if (!closest(t, '.ui-select, ui-select')) closeSelects(null);

    var filterToggle = closest(t, '[data-filter-toggle]');
    if (filterToggle) {
      event.preventDefault();
      var popover = closest(filterToggle, '[data-filter-popover]');
      var filterPanel = (popover && $('[data-filter-panel]', popover)) ||
        (filterToggle.getAttribute('aria-controls') && doc.getElementById(filterToggle.getAttribute('aria-controls'))) ||
        $('[data-filter-panel]');
      if (filterPanel) {
        filterPanel.hidden = !filterPanel.hidden;
        filterToggle.setAttribute('aria-expanded', filterPanel.hidden ? 'false' : 'true');
      }
      return;
    }
    if (!closest(t, '[data-filter-popover]')) {
      $$('[data-filter-popover] [data-filter-panel]').forEach(function (p) { p.hidden = true; });
    }

    var paginationTrigger = closest(t, '[data-pagination-trigger]');
    if (paginationTrigger) {
      event.preventDefault();
      var loader = closest(paginationTrigger, '[data-pagination-loader], pagination-loader');
      if (loader) { mountPagination(loader); loadNextPage(loader, false); }
      return;
    }

    var quickView = closest(t, '[data-quick-view-trigger]');
    if (quickView) {
      event.preventDefault();
      var qvUrl = quickView.dataset.quickViewUrl || quickView.getAttribute('href');
      var modal = overlayById('QuickViewModal') || $('[data-quick-view-modal]');
      var body = $('[data-quick-view-body]');
      if (qvUrl && body) {
        request(qvUrl, { headers: { Accept: 'text/html' } }).then(function (r) {
          if (r.text) {
            body.innerHTML = r.text;
            mount(body);
            $$('[data-reveal]', body).forEach(revealNow);
          }
          openOverlay(modal);
        });
      } else openOverlay(modal);
      return;
    }

    var qtyStep = closest(t, '[data-qty-step]');
    if (qtyStep) {
      event.preventDefault();
      var qtyScope = closest(qtyStep, 'quantity-input, [data-quantity-input], form, [data-cart-line]') || doc;
      var qtyInput = $('input[name="quantity"]', qtyScope);
      if (qtyInput) {
        var raw = String(qtyStep.dataset.qtyStep || '').toLowerCase();
        var delta = /minus|down|decrease/.test(raw) ? -1 :
          (/plus|up|increase/.test(raw) ? 1 : (parseNum(raw) || 1));
        var min = parseNum(qtyInput.min);
        if (!isFinite(min)) min = 1;
        var max = parseNum(qtyInput.max);
        var nextQty = (parseNum(qtyInput.value) || min) + delta;
        if (nextQty < min) nextQty = min;
        if (isFinite(max) && max > 0 && nextQty > max) nextQty = max;
        qtyInput.value = String(nextQty);
        qtyInput.dispatchEvent(new Event('input', { bubbles: true }));
        qtyInput.dispatchEvent(new Event('change', { bubbles: true }));
      }
      return;
    }

    var buyNow = closest(t, '[data-buy-now]');
    if (buyNow) {
      event.preventDefault();
      var buyForm = closest(buyNow, 'form') || $('form[data-product-form], product-form form');
      var buyId = buyNow.dataset.variantId ||
        (buyForm && $('input[name="id"]', buyForm) && $('input[name="id"]', buyForm).value);
      var buyQty = buyForm && $('input[name="quantity"]', buyForm)
        ? $('input[name="quantity"]', buyForm).value : 1;
      if (buyId) {
        addToCart(buyId, buyQty, false).then(function (r) {
          if (isOk(r)) window.location.href = '/checkout';
        });
      }
      return;
    }
    var quickAdd = closest(t, '[data-quick-add]');
    if (quickAdd) {
      event.preventDefault();
      var qaId = quickAdd.dataset.variantId || quickAdd.dataset.id || quickAdd.dataset.quickAdd;
      if (qaId) addToCart(qaId, quickAdd.dataset.quantity || 1, true);
      return;
    }
    var addBtn = closest(t, '[data-add-to-cart]');
    if (addBtn && !closest(addBtn, 'form') && (addBtn.dataset.variantId || addBtn.dataset.id)) {
      event.preventDefault();
      addToCart(addBtn.dataset.variantId || addBtn.dataset.id, 1, true);
      return;
    }

    var cartQty = closest(t, '[data-cart-qty]');
    if (cartQty) {
      event.preventDefault();
      var parts = String(cartQty.dataset.cartQty).split(':');
      if (parts.length === 2) changeCartLine(parts[0], parts[1]);
      return;
    }
    var cartRemove = closest(t, '[data-cart-remove]');
    if (cartRemove) {
      event.preventDefault();
      var lineNo = parseNum(cartRemove.dataset.cartRemove);
      if (!isFinite(lineNo)) {
        var lineEl = closest(cartRemove, '[data-cart-line]');
        lineNo = lineEl ? parseNum(lineEl.dataset.index) : NaN;
      }
      if (isFinite(lineNo)) changeCartLine(lineNo, 0);
      return;
    }

    var stickyAdd = closest(t, '[data-sticky-add]');
    if (stickyAdd) {
      event.preventDefault();
      var pdpForm = $('[data-pdp-section] form[data-product-form], [data-pdp-section] product-form form, form[data-product-form], product-form form');
      if (pdpForm) pdpForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      return;
    }

    var thumb = closest(t, '[data-gallery-thumb]');
    if (thumb) {
      event.preventDefault();
      var gScope = closest(thumb, '[data-gallery], section') || doc;
      var mainImg = galleryMainImg(gScope);
      var thumbImg = $('img', thumb);
      var src = thumb.dataset.src || thumb.getAttribute('href') || (thumbImg && (thumbImg.dataset.src || thumbImg.src));
      if (mainImg && src) mainImg.src = src;
      var thumbs = $$('[data-gallery-thumb]', gScope);
      thumbs.forEach(function (n) { n.classList.toggle('is-active', n === thumb); });
      $$('[data-gallery-counter]', gScope).forEach(function (c) {
        c.textContent = (thumbs.indexOf(thumb) + 1) + ' / ' + thumbs.length;
      });
      return;
    }
    var zoomBtn = closest(t, '[data-gallery-zoom-btn]');
    if (zoomBtn) {
      event.preventDefault();
      var zScope = closest(zoomBtn, '[data-gallery], section') || doc;
      var current = galleryMainImg(zScope);
      var counterEl = $('[data-gallery-counter]', zScope);
      openZoom(current && current.src, counterEl ? counterEl.textContent.trim() : undefined);
      return;
    }
    var reviewMedia = closest(t, '[data-review-media-trigger]');
    if (reviewMedia) {
      event.preventDefault();
      var mediaImg = $('img', reviewMedia);
      openZoom(reviewMedia.dataset.src || reviewMedia.getAttribute('href') || (mediaImg && mediaImg.src), '1 / 1');
      return;
    }
    var zoomToggle = closest(t, '[data-zoom-toggle]');
    if (zoomToggle) {
      event.preventDefault();
      var zModal = closest(zoomToggle, '[data-zoom-modal], #ProductZoomModal') || zoomModal();
      if (zModal) {
        var zImg = $('[data-zoom-img], [data-gallery-zoom-img], img', zModal);
        var zoomed = !(zImg && zImg.classList.contains('is-zoomed'));
        if (zImg) {
          zImg.classList.toggle('is-zoomed', zoomed); zImg.classList.toggle('swiper-slide-zoomed', zoomed);
          zImg.style.transform = zoomed ? 'scale(2.2)' : '';
        }
        zModal.classList.toggle('is-zoomed', zoomed);
        $$('[data-zoom-in-icon]', zModal).forEach(function (n) { n.hidden = zoomed; n.classList.toggle('hidden', zoomed); });
        $$('[data-zoom-out-icon]', zModal).forEach(function (n) { n.hidden = !zoomed; if (zoomed) n.classList.remove('hidden'); });
      }
      return;
    }

    var reviewToggle = closest(t, '[data-review-toggle]');
    if (reviewToggle) {
      event.preventDefault();
      var reviewWrap = $('[data-review-form-wrap]');
      if (reviewWrap) {
        reviewWrap.hidden = false;
        reviewWrap.removeAttribute('hidden');
        reviewWrap.classList.add('is-open');
        var firstStep = $('[data-review-step]', reviewWrap);
        if (firstStep && $$('[data-review-step]:not([hidden])', reviewWrap).length === 0) {
          showReviewStep(reviewWrap, reviewSteps[0]);
        }
      }
      return;
    }
    var star = closest(t, '[data-review-star]');
    if (star) {
      event.preventDefault();
      var starScope = closest(star, '[data-review-form], form, [data-review-form-wrap]') || doc;
      var stars = $$('[data-review-star]', starScope);
      var value = parseNum(star.dataset.reviewStar) || parseNum(star.dataset.value) ||
        parseNum(star.dataset.rating) || (stars.indexOf(star) + 1);
      reviewRating = value;
      stars.forEach(function (s, i) {
        var v = parseNum(s.dataset.reviewStar) || parseNum(s.dataset.value) || (i + 1);
        s.classList.toggle('is-active', v <= value);
        s.setAttribute('aria-pressed', v <= value ? 'true' : 'false');
      });
      var ratingInput = $('input[name="rating"], [data-review-rating]', starScope);
      if (ratingInput) ratingInput.value = String(value);
      return;
    }
    var reviewNext = closest(t, '[data-review-next]');
    var reviewBack = closest(t, '[data-review-back], [data-review-prev]');
    if (reviewNext || reviewBack) {
      event.preventDefault();
      var btn = reviewNext || reviewBack;
      var rForm = closest(btn, '[data-review-form], form, [data-review-form-wrap]') || doc;
      var currentStep = closest(btn, '[data-review-step]');
      if (!currentStep || currentStep.hidden) {
        currentStep = $$('[data-review-step]', rForm).filter(function (s) { return !s.hidden; })[0] || currentStep;
      }
      var currentName = currentStep ? currentStep.dataset.reviewStep : reviewSteps[0];
      var idx = reviewSteps.indexOf(currentName);
      var nextIdx = idx + (reviewNext ? 1 : -1);
      /* done is only reached after submit, never via next */
      if (reviewSteps[nextIdx] === 'done') nextIdx = reviewSteps.indexOf('name');
      if (nextIdx >= 0 && nextIdx < reviewSteps.length) showReviewStep(rForm, reviewSteps[nextIdx]);
      return;
    }

    var wishlistBtn = closest(t, '[data-wishlist-toggle]');
    if (wishlistBtn) {
      event.preventDefault();
      var wishId = wishlistBtn.dataset.wishlistToggle || wishlistBtn.dataset.productId ||
        (closest(wishlistBtn, '[data-product-id]') || { dataset: {} }).dataset.productId;
      if (wishId) {
        var list = wishlist();
        var pos = list.indexOf(String(wishId));
        if (pos === -1) list.push(String(wishId)); else list.splice(pos, 1);
        storageSet('os_wishlist_v1', list);
        syncWishlist(doc);
      }
      return;
    }

    var cookieReopen = closest(t, '[data-cookie-consent-reopen]');
    if (cookieReopen) { event.preventDefault(); showCookie(); return; }
    var cookieAction = closest(t, '[data-cookie-action]');
    if (cookieAction) {
      event.preventDefault();
      var action = String(cookieAction.dataset.cookieAction || '').toLowerCase();
      var status = action.indexOf('accept') === 0 ? 'accepted' : 'rejected';
      storageSet('os_cookie_consent_v1', { status: status });
      if (cookieTimer) clearTimeout(cookieTimer);
      hideCookie();
      return;
    }

    var chatToggle = closest(t, '[data-chat-toggle]');
    if (chatToggle) {
      event.preventDefault();
      var drawer = $('[data-chat-drawer]');
      if (drawer && drawer.dataset.open === 'true') { closeOverlay(drawer); return; }
      initChat();
      if (drawer) openOverlay(drawer);
      return;
    }

    var logout = closest(t, '[data-logout]');
    if (logout) {
      event.preventDefault();
      request('/api/customer/logout', { method: 'POST', json: {} }).then(function () {
        window.location.href = '/';
      });
      return;
    }

    var checkoutSubmit = closest(t, '[data-checkout-submit]');
    if (checkoutSubmit) {
      event.preventDefault();
      submitCheckout();
    }
  });

  /* ---------------------------------------------------------- change / input */
  doc.addEventListener('change', function (event) {
    var t = event.target;
    if (!t || !t.closest) return;
    if (t.matches && t.matches('input[type="radio"]') &&
        (closest(t, 'variant-picker, [data-variant-picker]') || t.dataset.variantId || t.name === 'id')) {
      syncVariant(t);
      return;
    }
    if (t.matches && t.matches('select[data-sort-select]')) {
      syncSelect(t);
      var value = t.value;
      navigateWithParams(function (params) {
        if (value) params.set('sort_by', value); else params.delete('sort_by');
        params.delete('page');
      });
      return;
    }
    if (t.name === 'fulfillmentMethod') { toggleFulfillment(); shippingPreview(); return; }
    if (t.matches && t.matches('[data-checkout-province], [data-pickup-store], select[name="storeId"]')) {
      shippingPreview();
      return;
    }
    if (t.matches && t.matches('[data-review-files], input[type="file"]') &&
        closest(t, '[data-review-form], [data-review-form-wrap], form')) {
      var dropzone = $('[data-file-dropzone]', closest(t, 'form') || doc) || $('[data-file-dropzone]');
      if (dropzone && t.files) {
        $$('.file-dropzone__thumb', dropzone).forEach(function (n) { n.remove(); });
        Array.prototype.slice.call(t.files).forEach(function (file) {
          var thumbBox = el('div', 'file-dropzone__thumb');
          var im = el('img');
          im.alt = file.name || '';
          try { im.src = URL.createObjectURL(file); } catch (e) { /* unsupported */ }
          thumbBox.appendChild(im);
          dropzone.appendChild(thumbBox);
        });
      }
    }
  });

  var noteTimer = null;
  doc.addEventListener('input', function (event) {
    var t = event.target;
    if (!t || !t.matches) return;
    if (t.matches('input[type="search"]') &&
        (closest(t, 'predictive-search, [data-predictive-search]') || $('[data-predictive-results]'))) {
      onSearchInput(t);
      return;
    }
    if (t.matches('[data-cart-note-input]')) {
      clearTimeout(noteTimer);
      var note = t.value;
      noteTimer = setTimeout(function () {
        request('/api/cart/update', { method: 'POST', json: { note: note } });
      }, 500);
    }
  });

  /* ---------------------------------------------------------- submit delegation */
  doc.addEventListener('submit', function (event) {
    var form = event.target;
    if (!form || form.tagName !== 'FORM') return;

    if (form.matches('[data-review-form]') || closest(form, '[data-review-form-wrap]') && $('[data-review-step]', form)) {
      event.preventDefault();
      submitReview(form);
      return;
    }
    if (form.matches('[data-price-filter-form]')) {
      event.preventDefault();
      var min = fieldValue(['input[name="price_min"]', '[data-price-min]'], form);
      var max = fieldValue(['input[name="price_max"]', '[data-price-max]'], form);
      navigateWithParams(function (params) {
        if (min) params.set('price_min', min); else params.delete('price_min');
        if (max) params.set('price_max', max); else params.delete('price_max');
        params.delete('page');
      });
      return;
    }
    if (form.matches('[data-coupon-form]') || $('[data-coupon-code], input[name="coupon"], input[name="couponCode"]', form)) {
      event.preventDefault();
      submitCoupon(form);
      return;
    }
    if (form.matches('[data-chat-form]') || closest(form, '[data-chat-drawer]')) {
      event.preventDefault();
      submitChat(form);
      return;
    }
    if (form.matches('[data-checkout-form]') || closest(form, 'checkout-flow')) {
      event.preventDefault();
      submitCheckout();
      return;
    }
    var isProductForm = form.matches('[data-product-form]') || closest(form, 'product-form') ||
      (form.getAttribute('action') || '').indexOf('/cart/add') !== -1;
    if (isProductForm) {
      event.preventDefault();
      var idInput = $('input[name="id"]', form);
      var qtyInput = $('input[name="quantity"]', form);
      if (idInput && idInput.value) addToCart(idInput.value, qtyInput ? qtyInput.value : 1, true);
      return;
    }
    var storefrontForm = closest(form, 'storefront-form');
    if (storefrontForm || form.matches('[data-newsletter-form]') ||
        (form.getAttribute('action') || '') === '/contact') {
      event.preventDefault();
      submitContact(form, storefrontForm);
      return;
    }
    /* search and account forms keep their native GET/POST navigation */
  });

  function submitCoupon(form) {
    var code = fieldValue(['[data-coupon-code]', 'input[name="code"]', 'input[name="coupon"]', 'input[type="text"]'], form);
    var status = $('[data-coupon-status]', form) || $('[data-coupon-status]');
    request('/api/cart/apply-coupon', { method: 'POST', json: { code: code } }).then(function (r) {
      var d = (r && r.data) || {};
      if (status) {
        status.hidden = false;
        status.classList.remove('hidden');
        status.textContent = String(firstVal(d, ['message', 'error']) ||
          (isOk(r) ? 'Đã áp dụng mã giảm giá.' : 'Mã giảm giá không hợp lệ.'));
      }
      if (isOk(r)) refreshCart();
    });
  }
  function submitChat(form) {
    var input = $('[data-chat-input], input[name="message"], textarea[name="message"], input[type="text"], textarea', form);
    var message = input ? input.value.trim() : '';
    if (!message) return;
    appendChat(message, 'user');
    if (input) input.value = '';
    initChat().then(function (sessionId) {
      return request('/api/customer-chat', {
        method: 'POST',
        json: { sessionId: sessionId, message: message }
      });
    }).then(function (r) {
      var reply = parseChatReply(r && r.text, r && r.data);
      appendChat(reply || 'Cảm ơn bạn, chúng tôi sẽ phản hồi sớm nhất.', 'assistant');
    });
  }
  function submitContact(form, wrap) {
    var data = {};
    try {
      new FormData(form).forEach(function (v, k) { if (typeof v === 'string') data[k] = v; });
    } catch (e) { /* older engines */ }
    var emailInput = $('input[type="email"], input[name="email"]', form);
    if (emailInput) data.email = emailInput.value.trim();
    request('/contact', {
      method: 'POST',
      json: data,
      headers: { Accept: 'application/json' }
    }).then(function (r) {
      var scope = wrap || form;
      var status = $('[data-form-status]', scope) || $('[data-form-status]', form) || $('[data-form-status]');
      if (status) {
        status.hidden = false;
        status.classList.remove('hidden');
        var d = (r && r.data) || {};
        status.textContent = String(firstVal(d, ['message']) ||
          'Cảm ơn bạn đã đăng ký! Hãy kiểm tra hộp thư để nhận tin mới nhất.');
      }
      form.reset();
    });
  }

  /* ---------------------------------------------------------- keyboard */
  doc.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' || event.key === 'Esc') {
      closeAllOverlays();
      closeMenus(null);
      closeSelects(null);
      $$('[data-filter-popover] [data-filter-panel]').forEach(function (p) { p.hidden = true; });
      var chat = $('[data-chat-drawer]');
      if (chat && chat.dataset.open === 'true') closeOverlay(chat);
      return;
    }
    if (event.key === 'Tab') {
      var open = $$('[data-open="true"]').filter(isOverlayNode)[0];
      if (!open) return;
      var focusables = $$('a[href], button:not([disabled]), input:not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"])', open)
        .filter(function (n) { return !n.hidden && n.offsetParent !== null; });
      if (!focusables.length) return;
      var first = focusables[0], last = focusables[focusables.length - 1];
      if (event.shiftKey && doc.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && doc.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  });

  /* ---------------------------------------------------------- boot */
  function boot() {
    mount(doc);
    refreshCart();
    onScroll();
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
