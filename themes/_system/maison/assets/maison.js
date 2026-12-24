/* Maison theme behaviour layered on the skeleton plugin core:
   sticky add size gate (desktop scroll-to-picker, mobile pill sheet),
   full-screen stepped review popup, localization dropdown submit. */
(function () {
  'use strict';
  var picker = function () { return document.querySelector('[data-pdp-section] variant-picker'); };
  var needsChoice = function () {
    var p = picker(); if (!p) return false;
    var groups = p.querySelectorAll('[data-option-group]');
    if (!groups.length) return false;
    return Array.prototype.some.call(groups, function (g) {
      return g.querySelectorAll('input[type="radio"]').length > 1 && !g.querySelector('input[type="radio"]:checked');
    });
  };
  var showSizeError = function () {
    var err = document.querySelector('[data-size-error]');
    if (err) { err.hidden = false; }
    var p = picker();
    if (p) p.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  var clearSizeError = function () {
    var err = document.querySelector('[data-size-error]');
    if (err) err.hidden = true;
  };
  document.addEventListener('change', function (e) {
    if (e.target.closest && e.target.closest('variant-picker')) clearSizeError();
  });

  /* Main PDP form: block submit until a size is chosen (red text only). */
  document.addEventListener('submit', function (e) {
    var form = e.target.closest && e.target.closest('[data-pdp-section] product-form form');
    if (form && needsChoice()) { e.preventDefault(); e.stopImmediatePropagation(); showSizeError(); }
  }, true);

  /* Sticky bar: desktop has no variant picker; mobile opens the pill sheet. */
  document.addEventListener('click', function (e) {
    var add = e.target.closest && e.target.closest('[data-sticky-add],[data-sticky-buy-now]');
    if (!add || !needsChoice()) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (window.innerWidth < 768 && window.ThemeOverlay) {
      window.ThemeOverlay.open('StickySizeSheet');
    } else {
      showSizeError();
    }
  }, true);

  /* Mobile sheet pills mirror the PDP picker, then add. */
  document.addEventListener('click', function (e) {
    var pill = e.target.closest && e.target.closest('[data-sheet-option]');
    if (!pill) return;
    var value = pill.getAttribute('data-sheet-option');
    var p = picker();
    if (p) {
      var radio = Array.prototype.find.call(p.querySelectorAll('input[type="radio"]'), function (r) { return r.value === value; });
      if (radio) { radio.checked = true; p.dispatchEvent(new Event('change', { bubbles: true })); }
    }
    clearSizeError();
    if (window.ThemeOverlay) window.ThemeOverlay.close('StickySizeSheet');
    var add = document.querySelector('[data-sticky-add]');
    if (add) setTimeout(function () { add.click(); }, 60);
  });

  /* Stepped review popup: stars -> review+photos -> name -> thanks. */
  var reviewRoot = document.querySelector('product-reviews');
  if (reviewRoot) {
    var steps = Array.prototype.slice.call(reviewRoot.querySelectorAll('[data-review-step]'));
    var status = reviewRoot.querySelector('[data-review-status]');
    var go = function (n) {
      steps.forEach(function (s, i) { s.hidden = i !== n; });
      var bar = reviewRoot.querySelector('[data-review-progress]');
      if (bar) bar.style.width = ((n + 1) / steps.length * 100) + '%';
      var first = steps[n] && steps[n].querySelector('input,textarea,button');
      if (first) setTimeout(function () { try { first.focus({ preventScroll: true }); } catch (err) {} }, 80);
    };
    reviewRoot.addEventListener('click', function (e) {
      var next = e.target.closest('[data-review-next]');
      var back = e.target.closest('[data-review-back]');
      var cur = steps.findIndex(function (s) { return !s.hidden; });
      if (next) {
        var msg = steps[cur].querySelector('[data-step-error]');
        var valid = true;
        if (cur === 0 && !reviewRoot.querySelector('input[name="rating"]:checked')) valid = false;
        if (cur === 1) {
          var c = reviewRoot.querySelector('[data-review-comment]');
          if (c && !c.value.trim()) valid = false;
        }
        if (!valid) { if (msg) msg.hidden = false; return; }
        if (msg) msg.hidden = true;
        go(Math.min(cur + 1, steps.length - 2));
      }
      if (back) go(Math.max(cur - 1, 0));
      if (e.target.closest('[data-review-close]')) {
        var wrap = reviewRoot.querySelector('[data-review-form-wrap]');
        if (wrap) wrap.hidden = true;
        go(0);
      }
    });
    if (status) {
      new MutationObserver(function () {
        if (!status.hidden && status.textContent.trim() && !/please|could not/i.test(status.textContent)) go(steps.length - 1);
      }).observe(status, { attributes: true, childList: true, characterData: true, subtree: true });
    }
  }

  /* Collection sort (select lives in toolbar, outside facets element). */
  document.addEventListener('change', function (e) {
    var sel = e.target.closest && e.target.closest('[data-sort-select]');
    if (!sel) return;
    var url = new URL(window.location.href);
    url.searchParams.set('sort_by', sel.value);
    url.searchParams.delete('page');
    window.location.href = url.toString();
  });

  /* Localization: one switch (language + currency), form posts on choice. */
  document.addEventListener('click', function (e) {
    var item = e.target.closest && e.target.closest('[data-locale-value]');
    if (!item) return;
    var form = item.closest('form');
    if (!form) return;
    var input = form.querySelector('input[name="locale_code"]');
    if (input) input.value = item.getAttribute('data-locale-value');
    form.submit();
  });

  /* Close details dropdowns on outside click. */
  document.addEventListener('click', function (e) {
    document.querySelectorAll('details.dd[open]').forEach(function (d) {
      if (!d.contains(e.target)) d.removeAttribute('open');
    });
  });
})();

/* Footer columns: expanded on desktop, collapsed accordions on mobile. */
(function () {
  var cols = document.querySelectorAll('.ftr__col');
  if (!cols.length) return;
  var mq = window.matchMedia('(max-width: 767px)');
  var sync = function () { cols.forEach(function (c) { if (mq.matches) c.removeAttribute('open'); else c.setAttribute('open', ''); }); };
  sync();
  if (mq.addEventListener) mq.addEventListener('change', sync);
})();
