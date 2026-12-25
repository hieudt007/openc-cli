/* Atelier UI: rail scroll indicator, stuck header line, footer accordion. */
(function () {
  function paint(rail) {
    var track = rail.querySelector('[data-slider-track]');
    var bar = rail.querySelector('[data-rail-progress]');
    if (!track || !bar || !track.scrollWidth) return;
    bar.hidden = track.scrollWidth <= track.clientWidth + 1;
    bar.style.setProperty('--rail-size', (track.clientWidth / track.scrollWidth) * 100 + '%');
    bar.style.setProperty('--rail-pos', (track.scrollLeft / track.scrollWidth) * 100 + '%');
  }
  function paintAll() {
    document.querySelectorAll('.a-rail').forEach(paint);
  }
  document.addEventListener('scroll', function (e) {
    var rail = e.target.closest && e.target.closest('.a-rail');
    if (rail) paint(rail);
  }, true);
  window.addEventListener('resize', paintAll);
  window.addEventListener('load', paintAll);
  document.addEventListener('shopify:section:load', paintAll);
  paintAll();
})();

(function () {
  function stuck() {
    var header = document.querySelector('.a-header');
    if (!header) return;
    header.toggleAttribute('data-stuck', window.scrollY > 0 && header.getBoundingClientRect().top <= 0);
  }
  window.addEventListener('scroll', stuck, { passive: true });
  stuck();

  var mobile = window.matchMedia('(max-width: 56.25rem)');
  function sync() {
    document.querySelectorAll('[data-footer-toggle]').forEach(function (btn) {
      btn.closest('[data-footer-col]').setAttribute('data-accordion', '');
      btn.disabled = !mobile.matches;
      if (mobile.matches) btn.setAttribute('aria-expanded', btn.getAttribute('data-open') === 'true' ? 'true' : 'false');
      else btn.removeAttribute('aria-expanded');
    });
  }
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-footer-toggle]');
    if (!btn || !mobile.matches) return;
    var open = btn.getAttribute('aria-expanded') !== 'true';
    btn.setAttribute('aria-expanded', String(open));
    btn.setAttribute('data-open', String(open));
  });
  mobile.addEventListener('change', sync);
  document.addEventListener('shopify:section:load', sync);
  sync();
})();

(function () {
  function fmtMoney(v) {
    if (window.ThemeMoney && typeof window.ThemeMoney.format === 'function') {
      return window.ThemeMoney.format(v);
    }
    return Math.round(Number(v || 0)).toLocaleString('vi-VN') + '\u00a0₫';
  }

  function initShopTheLook(root) {
    (root || document).querySelectorAll('[data-shop-the-look]').forEach(function (sec) {
      if (sec._lookBound) return;
      sec._lookBound = true;

      var comboId = (sec.getAttribute('data-combo-id') || '').trim();
      var discountType = (sec.getAttribute('data-discount-type') || 'percent').trim();
      var discountVal = Number(sec.getAttribute('data-discount-value') || 0);
      var minItems = Math.max(2, Number(sec.getAttribute('data-min-items') || 2));
      var checks = Array.from(sec.querySelectorAll('[data-look-check]'));
      var totalEl = sec.querySelector('[data-look-total]');
      var savingsEl = sec.querySelector('[data-look-savings]');
      var statusEl = sec.querySelector('[data-look-status]');
      var submitBtn = sec.querySelector('[data-look-submit]');

      function setSpotActive(idx) {
        sec.querySelectorAll('[data-look-spot]').forEach(function (d) {
          var isMatch = d.getAttribute('data-look-spot') === idx;
          var btn = d.querySelector('.a-look__dot') || d;
          btn.setAttribute('aria-pressed', isMatch ? 'true' : 'false');
        });
        sec.querySelectorAll('[data-look-item]').forEach(function (li) {
          var match = li.getAttribute('data-look-item') === idx;
          li.setAttribute('data-active', match ? 'true' : 'false');
        });
      }

      sec.querySelectorAll('[data-look-spot]').forEach(function (dot) {
        var x = Math.min(92, Math.max(8, Number(dot.getAttribute('data-spot-x') || 50)));
        var y = Math.min(92, Math.max(8, Number(dot.getAttribute('data-spot-y') || 50)));
        dot.style.left = x + '%';
        dot.style.top = y + '%';
        if (x > 60) dot.setAttribute('data-flip-x', 'true');
        else if (x < 35) dot.setAttribute('data-flip-x', 'left');
        if (y < 32) dot.setAttribute('data-flip-y', 'true');

        var trigger = dot.querySelector('.a-look__dot') || dot;
        dot.addEventListener('mouseenter', function () {
          setSpotActive(dot.getAttribute('data-look-spot'));
        });
        trigger.addEventListener('click', function () {
          setSpotActive(dot.getAttribute('data-look-spot'));
        });
      });

      sec.querySelectorAll('[data-look-item]').forEach(function (li) {
        li.addEventListener('mouseenter', function () {
          setSpotActive(li.getAttribute('data-look-item'));
        });
      });

      function updatePricing() {
        var checked = checks.filter(function (c) { return c.checked && !c.disabled; });
        var rawTotal = checked.reduce(function (sum, c) { return sum + (Number(c.getAttribute('data-price')) || 0); }, 0);
        var savings = 0;
        if (checked.length >= minItems && discountVal > 0 && rawTotal > 0) {
          savings = discountType === 'fixed_amount'
            ? Math.min(rawTotal, Math.round(discountVal))
            : Math.min(rawTotal, Math.round(rawTotal * (Math.min(100, discountVal) / 100)));
        }
        var finalTotal = Math.max(0, rawTotal - savings);
        if (totalEl) totalEl.textContent = fmtMoney(finalTotal);
        if (savingsEl) {
          savingsEl.textContent = savings > 0 ? '-' + fmtMoney(savings) : '';
          if (savingsEl.parentElement) savingsEl.parentElement.hidden = savings <= 0;
        }
        if (submitBtn) submitBtn.disabled = checked.length === 0;
      }

      checks.forEach(function (cb) { cb.addEventListener('change', updatePricing); });
      updatePricing();

      if (submitBtn) {
        submitBtn.addEventListener('click', async function () {
          var checked = checks.filter(function (c) { return c.checked && !c.disabled; });
          if (!checked.length || submitBtn.hasAttribute('data-loading')) return;
          submitBtn.disabled = true;
          submitBtn.setAttribute('data-loading', 'true');
          if (statusEl) { statusEl.hidden = true; statusEl.textContent = ''; }
          try {
            var props = comboId ? { _combo_id: comboId } : {};
            var items = checked.map(function (c) {
              return { id: c.getAttribute('data-variant-id'), quantity: 1, properties: props };
            });
            await window.ThemeRequests.requestJson('/api/cart/add', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ items: items }),
            });
            var cart = await window.ThemeCart.get();
            window.ThemeBus?.emit('cart:updated', { cart: cart, openDrawer: true });
            var addedMsg = sec.getAttribute('data-added-msg');
            if (addedMsg && window.ThemeToast) window.ThemeToast.show(addedMsg);
          } catch (err) {
            if (statusEl) {
              statusEl.textContent = (err && err.message) || sec.getAttribute('data-error-msg') || 'Failed to add items.';
              statusEl.hidden = false;
            }
          } finally {
            submitBtn.removeAttribute('data-loading');
            updatePricing();
          }
        });
      }
    });
  }

  if (window.ThemeAutoMount && typeof window.ThemeAutoMount.register === 'function') {
    window.ThemeAutoMount.register(initShopTheLook);
  } else {
    document.addEventListener('DOMContentLoaded', function () { initShopTheLook(document); });
  }
})();
