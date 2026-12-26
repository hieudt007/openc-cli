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

  function initPickupProvinceFilter(root) {
    (root || document).querySelectorAll('checkout-flow').forEach(function (flow) {
      if (flow._pickupProvInit) return;
      flow._pickupProvInit = true;

      var provSelect = flow.querySelector('[data-checkout-pickup-province]');
      var provField = flow.querySelector('[data-pickup-province-field]') || (provSelect && provSelect.closest('label, div'));
      var storeSelect = flow.querySelector('[data-checkout-store]');
      var countryInput = flow.querySelector('[name="shippingCountry"]');
      if (!provSelect || !storeSelect) return;

      var allStores = [];
      var obs = null;

      function normProv(str) {
        return String(str || '')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/đ/g, 'd')
          .replace(/Đ/g, 'D')
          .toLowerCase()
          .replace(/^(tinh|thanh pho|tp\.?|province|city)\s+/g, '')
          .replace(/[^a-z0-9\s]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
      }

      function getStoreProvince(st) {
        return String((st && (st.province || st.city)) || '').trim();
      }

      function renderStores() {
        if (!allStores.length) return;
        // Disconnect before mutating options: MutationObserver delivers records asynchronously after `finally`.
        if (obs) {
          obs.disconnect();
          obs.takeRecords();
        }
        try {
          var prevVal = storeSelect.value;
          var needle = normProv(provSelect.value);
          var filtered = needle
            ? allStores.filter(function (st) { return normProv(getStoreProvince(st)) === needle; })
            : allStores;
          while (storeSelect.options.length > 1) storeSelect.remove(1);
          var restored = false;
          filtered.forEach(function (st) {
            var label = st.address ? st.name + ' \u2014 ' + st.address : st.name;
            storeSelect.appendChild(new Option(label, st.id));
            if (prevVal && st.id === prevVal) restored = true;
          });
          storeSelect.value = restored ? prevVal : '';
          storeSelect.dispatchEvent(new Event('change', { bubbles: true }));
        } finally {
          if (obs) {
            obs.takeRecords();
            obs.observe(storeSelect, { childList: true });
          }
        }
      }

      provSelect.addEventListener('change', renderStores);

      if (typeof MutationObserver === 'function') {
        obs = new MutationObserver(function () {
          if (allStores.length > 0) renderStores();
        });
        obs.observe(storeSelect, { childList: true });
      }

      var c = (countryInput && countryInput.value ? countryInput.value.trim() : '') || 'VN';
      if (window.ThemeRequests && typeof window.ThemeRequests.requestJson === 'function') {
        window.ThemeRequests.requestJson('/api/cart/fulfillment-methods?country=' + encodeURIComponent(c))
          .then(function (fData) {
            allStores = Array.isArray(fData && fData.stores) ? fData.stores : [];
            var rawProvs = Array.isArray(fData && fData.storeProvinces) && fData.storeProvinces.length > 0
              ? fData.storeProvinces
              : allStores.map(getStoreProvince);
            var uniqueProvs = [];
            var seen = {};
            rawProvs.forEach(function (raw) {
              var label = String(raw || '').trim();
              if (!label) return;
              var key = normProv(label);
              if (!key || seen[key]) return;
              seen[key] = true;
              uniqueProvs.push(label);
            });
            while (provSelect.options.length > 1) provSelect.remove(1);
            uniqueProvs.forEach(function (p) { provSelect.appendChild(new Option(p, p)); });
            provSelect.selectedIndex = 0;
            if (provField) provField.hidden = uniqueProvs.length === 0;
            if (allStores.length > 0) renderStores();
          })
          .catch(function () {});
      }
    });
  }

  function initWishlistQuickAdd(root) {
    var scope = root || document;
    scope.querySelectorAll('[data-wishlist-quick]').forEach(function (box) {
      if (box.dataset.wishlistQuickBound) return;
      box.dataset.wishlistQuickBound = 'true';
      var select = box.querySelector('[data-wishlist-variant]');
      var btn = box.querySelector('[data-wishlist-add]');
      if (!btn) return;

      function syncSelection() {
        if (!select) return;
        if (select.value) {
          btn.setAttribute('data-quick-add', select.value);
          box.setAttribute('data-selected', 'true');
        } else {
          btn.removeAttribute('data-quick-add');
          box.removeAttribute('data-selected');
        }
      }

      if (select) {
        syncSelection();
        select.addEventListener('change', syncSelection);
      }

      btn.addEventListener('click', function (e) {
        if (btn.disabled || btn.hasAttribute('data-quick-add')) return;
        e.preventDefault();
        e.stopPropagation();
        var msg = btn.getAttribute('data-wishlist-select-msg') || 'Select size';
        if (window.ThemeToast && typeof window.ThemeToast.show === 'function') {
          window.ThemeToast.show(msg, 'warning');
        }
        var trigger = box.querySelector('[data-ui-select-trigger]');
        if (trigger) {
          trigger.click();
          trigger.focus();
        } else if (select) {
          select.focus();
        }
      });
    });
  }

  function mountAll(root) {
    initShopTheLook(root);
    initPickupProvinceFilter(root);
    initWishlistQuickAdd(root);
  }

  if (window.ThemeAutoMount && typeof window.ThemeAutoMount.register === 'function') {
    window.ThemeAutoMount.register(mountAll);
  } else {
    document.addEventListener('DOMContentLoaded', function () { mountAll(document); });
  }
})();
