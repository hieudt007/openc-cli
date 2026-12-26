/**
 * OpenSale Base Theme — Complete Storefront Checkout Controller (assets/plugin-checkout.js)
 * Connects directly with:
 *   GET  /api/cart/fulfillment-methods?country=
 *   GET  /api/provinces?country=
 *   GET  /api/cart/payment-methods
 *   GET  /api/cart/coupons
 *   POST /api/cart/apply-coupon
 *   GET  /api/cart/shipping-preview
 *   GET  /api/address-autocomplete
 *   GET  /api/cart
 *   POST /cart/checkout
 *   POST /api/cart/clear
 *   GET  /api/orders/{id}/payment-status
 */
(function () {
  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmt(amount) {
    if (window.ThemeMoney && typeof window.ThemeMoney.format === 'function') {
      return window.ThemeMoney.format(amount);
    }
    return `${Math.round(Number(amount || 0)).toLocaleString('vi-VN')}\u00a0₫`;
  }

  function parseCartFallbackItems(cart) {
    const raw = Array.isArray(cart?.items) ? cart.items : [];
    return raw
      .filter((it) => !it.is_gift)
      .map((it) => ({
        productId: String(it.product_id || it.id || '').split(':')[0],
        variantId: it.variant_id && it.variant_id !== it.product_id ? String(it.variant_id) : undefined,
        quantity: Math.max(1, Number(it.quantity || 1)),
        selectedGiftHandle: it.properties?._selected_gift || undefined,
      }))
      .filter((it) => it.productId);
  }

  function initCheckout(root) {
    root.querySelectorAll('checkout-flow').forEach((wrap) => {
      if (wrap._bound) return;
      wrap._bound = true;

      const form = wrap.querySelector('[data-checkout-form]');
      const errEl = wrap.querySelector('[data-checkout-error]');
      const submitBtn = wrap.querySelector('[data-checkout-submit]');
      const itemsScript = wrap.querySelector('[data-checkout-items]');
      const deliveryFields = wrap.querySelector('[data-delivery-fields]');
      const pickupFields = wrap.querySelector('[data-pickup-fields]');
      const provinceSelect = wrap.querySelector('[data-checkout-province]');
      const countryInput = wrap.querySelector('[name="shippingCountry"]');
      const storeSelect = wrap.querySelector('[data-checkout-store]');
      const addressInput = wrap.querySelector('[data-checkout-address]');
      const addressClearBtn = wrap.querySelector('[data-address-clear]');
      const addressSuggestions = wrap.querySelector('[data-address-suggestions]');
      const addressPinTpl = wrap.querySelector('[data-address-pin-tpl]');
      const paymentHost = wrap.querySelector('[data-payment-methods]');
      const paymentDetailsEl = wrap.querySelector('[data-payment-details]');
      if (paymentDetailsEl) paymentDetailsEl.hidden = true;
      const couponInput = wrap.querySelector('[data-checkout-coupon-input]');
      const couponApplyBtn = wrap.querySelector('[data-checkout-coupon-apply]');
      const couponStatus = wrap.querySelector('[data-checkout-coupon-status]');
      const couponListEl = wrap.querySelector('[data-checkout-coupon-list]');
      const subtotalEl = wrap.querySelector('[data-checkout-subtotal]');
      const discountRow = wrap.querySelector('[data-checkout-discount-row]');
      const discountEl = wrap.querySelector('[data-checkout-discount]');
      const shippingEl = wrap.querySelector('[data-checkout-shipping]');
      const totalEl = wrap.querySelector('[data-checkout-total]');

      if (!form) return;

      let checkoutItems = [];
      try {
        const parsed = JSON.parse(itemsScript?.textContent || '[]');
        if (Array.isArray(parsed)) {
          checkoutItems = parsed
            .map((it) => ({
              productId: String(it.productId || ''),
              variantId: it.variantId ? String(it.variantId) : undefined,
              quantity: Math.max(1, Number(it.quantity || 1)),
              selectedGiftHandle: it.selectedGiftHandle ? String(it.selectedGiftHandle) : undefined,
            }))
            .filter((it) => it.productId);
        }
      } catch {}

      let subtotal = Number(subtotalEl?.getAttribute('data-raw-subtotal') || 0);
      let discountAmount = Number(discountEl?.getAttribute('data-raw-discount') || 0);
      let appliedCoupon = couponInput?.value?.trim() || '';
      let shippingFee = 0;

      const showError = (msg) => {
        if (!errEl) return;
        errEl.textContent = msg || '';
        errEl.setAttribute('role', 'alert');
        errEl.hidden = !msg;
        if (msg) {
          errEl.setAttribute('tabindex', '-1');
          errEl.focus({ preventScroll: true });
        }
      };

      const renderTotals = () => {
        if (subtotalEl) subtotalEl.textContent = fmt(subtotal);
        if (discountRow && discountEl) {
          const hideDisc = !(discountAmount > 0);
          discountRow.hidden = hideDisc;
          discountEl.textContent = `-${fmt(discountAmount)}`;
        }
        if (shippingEl) {
          const method = form.querySelector('input[name="fulfillmentMethod"]:checked')?.value || 'delivery';
          if (method === 'pickup') {
            shippingEl.textContent = fmt(0);
          } else if (provinceSelect && !provinceSelect.disabled && !provinceSelect.value) {
            shippingEl.textContent = 'Select province';
          } else {
            shippingEl.textContent = shippingFee === 0 ? 'Free' : fmt(shippingFee);
          }
        }
        if (totalEl) {
          const grand = Math.max(0, subtotal - discountAmount) + shippingFee;
          totalEl.textContent = fmt(grand);
        }
      };

      const syncFulfillmentMode = () => {
        const method = form.querySelector('input[name="fulfillmentMethod"]:checked')?.value || 'delivery';
        const isPickup = method === 'pickup';
        if (deliveryFields) deliveryFields.hidden = isPickup;
        if (pickupFields) pickupFields.hidden = !isPickup;
        if (provinceSelect) provinceSelect.required = !isPickup && !provinceSelect.disabled;
        if (addressInput) addressInput.required = !isPickup;
        if (storeSelect) storeSelect.required = isPickup;
        if (isPickup) {
          shippingFee = 0;
          renderTotals();
        } else {
          void refreshShipping();
        }
      };

      const refreshShipping = async () => {
        const method = form.querySelector('input[name="fulfillmentMethod"]:checked')?.value || 'delivery';
        if (method === 'pickup') {
          shippingFee = 0;
          renderTotals();
          return;
        }
        const province = provinceSelect?.value || '';
        if (!province) {
          shippingFee = 0;
          renderTotals();
          return;
        }
        try {
          const data = await window.ThemeRequests.requestJson(
            `/api/cart/shipping-preview?fulfillmentMethod=delivery&province=${encodeURIComponent(province)}&subtotal=${encodeURIComponent(subtotal)}`,
          );
          shippingFee = Number(data?.shippingFee || 0);
        } catch {
          shippingFee = 0;
        }
        renderTotals();
      };

      const applyCoupon = async (rawCode) => {
        const code = String(rawCode || '').trim();
        if (!code) {
          appliedCoupon = '';
          discountAmount = 0;
          if (couponStatus) {
            couponStatus.hidden = true;
          }
          renderTotals();
          return;
        }
        if (couponApplyBtn) couponApplyBtn.setAttribute('disabled', 'disabled');
        try {
          const res = await window.ThemeRequests.requestJson('/api/cart/apply-coupon', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code, subtotal }),
          });
          if (!res?.ok) {
            appliedCoupon = '';
            discountAmount = 0;
            if (couponStatus) {
              couponStatus.textContent = res?.error || 'Invalid coupon code.';
              couponStatus.setAttribute('role', 'alert');
              couponStatus.setAttribute('data-state', 'error');
              couponStatus.hidden = false;
            }
          } else {
            appliedCoupon = code;
            discountAmount = Number(res.discountAmount || 0);
            if (couponStatus) {
              couponStatus.textContent = `Applied ${code} (-${fmt(discountAmount)})`;
              couponStatus.setAttribute('role', 'status');
              couponStatus.setAttribute('data-state', 'success');
              couponStatus.hidden = false;
            }
          }
        } catch (err) {
          appliedCoupon = '';
          discountAmount = 0;
          if (couponStatus) {
            couponStatus.textContent = err.message || 'Could not validate coupon.';
            couponStatus.setAttribute('role', 'alert');
            couponStatus.setAttribute('data-state', 'error');
            couponStatus.hidden = false;
          }
        } finally {
          if (couponApplyBtn) couponApplyBtn.removeAttribute('disabled');
          renderTotals();
        }
      };

      form.querySelectorAll('input[name="fulfillmentMethod"]').forEach((radio) => {
        radio.addEventListener('change', syncFulfillmentMode);
      });
      provinceSelect?.addEventListener('change', () => void refreshShipping());

      couponApplyBtn?.addEventListener('click', () => void applyCoupon(couponInput?.value));
      couponInput?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          void applyCoupon(couponInput.value);
        }
      });

      if (addressInput && addressSuggestions) {
        let addrTimer = null;
        let currentPredictions = [];
        let selectedIndex = -1;
        let activeSeq = 0;

        if (!addressSuggestions.id) {
          addressSuggestions.id = `address-listbox-${Math.random().toString(36).slice(2, 8)}`;
        }
        addressSuggestions.setAttribute('role', 'listbox');
        addressInput.setAttribute('role', 'combobox');
        addressInput.setAttribute('aria-autocomplete', 'list');
        addressInput.setAttribute('aria-controls', addressSuggestions.id);
        addressInput.setAttribute('aria-expanded', 'false');

        const normalizeProvince = (str) =>
          String(str || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/đ/g, 'd')
            .replace(/Đ/g, 'D')
            .toLowerCase()
            .replace(/^(tinh|thanh pho|tp\.?|province|city)\s+/g, '')
            .replace(/[^a-z0-9\s]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();

        const syncClearBtn = () => {
          if (!addressClearBtn) return;
          const empty = addressInput.value.trim().length === 0;
          addressClearBtn.hidden = empty;
        };

        const hideSuggestions = () => {
          addressSuggestions.hidden = true;
          addressSuggestions.innerHTML = '';
          addressInput.setAttribute('aria-expanded', 'false');
          addressInput.removeAttribute('aria-activedescendant');
          currentPredictions = [];
          selectedIndex = -1;
        };

        const highlightOption = (items) => {
          items.forEach((btn, idx) => {
            const active = idx === selectedIndex;
            btn.toggleAttribute('data-selected', active);
            btn.setAttribute('aria-selected', active ? 'true' : 'false');
            if (active) {
              if (btn.id) addressInput.setAttribute('aria-activedescendant', btn.id);
              btn.scrollIntoView({ block: 'nearest' });
            }
          });
          if (selectedIndex < 0) addressInput.removeAttribute('aria-activedescendant');
        };

        const autoSelectProvince = (prediction) => {
          if (!provinceSelect) return;
          const rawProv =
            prediction?.compound?.province ||
            (typeof prediction?.description === 'string'
              ? prediction.description.split(',').slice(-1)[0]
              : '');
          const needle = normalizeProvince(rawProv);
          if (!needle) return;

          for (let i = 0; i < provinceSelect.options.length; i++) {
            const opt = provinceSelect.options[i];
            if (!opt.value) continue;
            const optNorm = normalizeProvince(opt.textContent || opt.value);
            if (!optNorm) continue;
            if (optNorm === needle || optNorm.includes(needle) || needle.includes(optNorm)) {
              if (provinceSelect.selectedIndex !== i) {
                provinceSelect.selectedIndex = i;
                provinceSelect.dispatchEvent(new Event('change', { bubbles: true }));
              }
              break;
            }
          }
        };

        const selectPrediction = (prediction) => {
          if (!prediction) return;
          const desc = typeof prediction === 'string'
            ? prediction
            : (prediction.description || prediction.label || prediction.name || '');
          addressInput.value = desc;
          addressInput.dispatchEvent(new Event('input', { bubbles: true }));
          addressInput.dispatchEvent(new Event('change', { bubbles: true }));
          if (typeof prediction === 'object') {
            autoSelectProvince(prediction);
          }
          syncClearBtn();
          hideSuggestions();
        };

        const renderSuggestions = (predictions) => {
          if (!Array.isArray(predictions) || predictions.length === 0) {
            hideSuggestions();
            return;
          }
          currentPredictions = predictions.slice(0, 6);
          selectedIndex = -1;
          addressSuggestions.innerHTML = '';

          currentPredictions.forEach((p, idx) => {
            const desc = typeof p === 'string' ? p : (p.description || p.label || p.name || '');
            const sf = typeof p === 'object' ? p?.structured_formatting : null;
            const parts = desc.split(',');
            const mainText = (sf?.main_text || parts[0] || desc).trim();
            const secondaryText = (sf?.secondary_text || parts.slice(1).join(',')).trim();

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.id = `${addressSuggestions.id}-opt-${idx}`;
            btn.setAttribute('data-address-option', '');
            btn.setAttribute('data-addr-pick', desc);
            btn.setAttribute('data-addr-index', String(idx));
            btn.setAttribute('role', 'option');
            btn.setAttribute('aria-selected', 'false');

            if (addressPinTpl?.content) {
              btn.appendChild(addressPinTpl.content.cloneNode(true));
            }
            const content = document.createElement('div');
            content.setAttribute('data-address-content', '');
            const mainEl = document.createElement('div');
            mainEl.setAttribute('data-address-main', '');
            mainEl.textContent = mainText;
            content.appendChild(mainEl);
            if (secondaryText) {
              const subEl = document.createElement('div');
              subEl.setAttribute('data-address-sub', '');
              subEl.textContent = secondaryText;
              content.appendChild(subEl);
            }
            btn.appendChild(content);
            addressSuggestions.appendChild(btn);
          });

          addressSuggestions.hidden = false;
          addressInput.setAttribute('aria-expanded', 'true');
        };

        syncClearBtn();

        addressInput.addEventListener('input', () => {
          syncClearBtn();
          clearTimeout(addrTimer);
          const q = addressInput.value.trim();
          if (q.length < 2) {
            activeSeq++;
            hideSuggestions();
            return;
          }
          const mySeq = ++activeSeq;
          addrTimer = setTimeout(async () => {
            try {
              const data = await window.ThemeRequests.requestJson(
                `/api/address-autocomplete?input=${encodeURIComponent(q)}`,
              );
              if (mySeq !== activeSeq) return;
              const preds = Array.isArray(data?.predictions) ? data.predictions : [];
              renderSuggestions(preds);
            } catch {
              if (mySeq === activeSeq) hideSuggestions();
            }
          }, 260);
        });

        addressInput.addEventListener('keydown', (e) => {
          const items = [...addressSuggestions.querySelectorAll('[data-addr-pick]')];
          if (addressSuggestions.hidden || items.length === 0) return;

          if (e.key === 'ArrowDown') {
            e.preventDefault();
            selectedIndex = (selectedIndex + 1) % items.length;
            highlightOption(items);
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            selectedIndex = (selectedIndex - 1 + items.length) % items.length;
            highlightOption(items);
          } else if (e.key === 'Enter' && selectedIndex >= 0 && selectedIndex < currentPredictions.length) {
            e.preventDefault();
            selectPrediction(currentPredictions[selectedIndex]);
          } else if (e.key === 'Escape') {
            hideSuggestions();
          }
        });

        addressSuggestions.addEventListener('click', (e) => {
          const btn = e.target.closest('[data-addr-pick]');
          if (!btn) return;
          const idx = Number(btn.getAttribute('data-addr-index') ?? -1);
          const pred = idx >= 0 && currentPredictions[idx]
            ? currentPredictions[idx]
            : { description: btn.getAttribute('data-addr-pick') || '' };
          selectPrediction(pred);
        });

        addressClearBtn?.addEventListener('click', () => {
          addressInput.value = '';
          syncClearBtn();
          hideSuggestions();
          addressInput.focus();
        });

        document.addEventListener('click', (e) => {
          if (!addressInput.contains(e.target) && !addressSuggestions.contains(e.target) && !addressClearBtn?.contains(e.target)) {
            hideSuggestions();
          }
        });
      }

      // Provinces depend on the country (empty field means Vietnam). A country without a list
      // hides the province field, so it is neither required nor submitted.
      const countryQuery = () => `country=${encodeURIComponent(countryInput?.value.trim() || 'VN')}`;
      const setProvinces = (names) => {
        if (!provinceSelect) return;
        while (provinceSelect.options.length > 1) provinceSelect.remove(1);
        names.forEach((name) => provinceSelect.add(new Option(name, name)));
        provinceSelect.selectedIndex = 0;
        provinceSelect.disabled = names.length === 0;
        const field = provinceSelect.closest('[data-province-field], label, div');
        if (field) field.hidden = names.length === 0;
        syncFulfillmentMode();
        provinceSelect.dispatchEvent(new Event('change', { bubbles: true }));
      };
      countryInput?.addEventListener('change', async () => {
        const query = countryQuery();
        try {
          const data = await window.ThemeRequests.requestJson(`/api/provinces?${query}`);
          // Ignore an answer for a country the customer has already replaced.
          if (query === countryQuery()) setProvinces(Array.isArray(data?.provinces) ? data.provinces : []);
        } catch {
          // Keep the current list when the request fails.
        }
      });

      // Prefer SSR Liquid drops when present; fetch API only as fallback for unhydrated fields.
      void (async () => {
        const fulfillHost = wrap.querySelector('[data-fulfillment-options]');
        const hasSsrFulfillment = Boolean(fulfillHost?.hasAttribute('data-ssr-fulfillment'));
        if (fulfillHost) {
          const initialCount = fulfillHost.querySelectorAll('label:not([hidden]):not(.hidden), [data-fulfillment-option]:not([hidden])').length;
          fulfillHost.setAttribute('data-fulfillment-count', String(initialCount));
        }
        const hasSsrProvinces = Boolean(provinceSelect && provinceSelect.options.length > 1);
        const hasSsrPayment = Boolean(paymentHost?.querySelector('input[name="paymentMethod"]'));
        const [fulfillRes, payRes, couponRes, cartRes] = await Promise.allSettled([
          !hasSsrFulfillment || !hasSsrProvinces ? window.ThemeRequests.requestJson(`/api/cart/fulfillment-methods?${countryQuery()}`) : Promise.resolve(null),
          !hasSsrPayment ? window.ThemeRequests.requestJson('/api/cart/payment-methods') : Promise.resolve(null),
          couponListEl ? window.ThemeRequests.requestJson('/api/cart/coupons') : Promise.resolve(null),
          checkoutItems.length === 0 ? window.ThemeRequests.requestJson('/api/cart') : Promise.resolve(null),
        ]);

        if (cartRes.status === 'fulfilled' && cartRes.value) {
          const fallback = parseCartFallbackItems(cartRes.value);
          if (fallback.length > 0) {
            checkoutItems = fallback;
            subtotal = Number(cartRes.value.items_subtotal_price || cartRes.value.total_price || 0);
            if (!appliedCoupon && cartRes.value.coupon_code) {
              appliedCoupon = cartRes.value.coupon_code;
              if (couponInput) couponInput.value = appliedCoupon;
              discountAmount = Number(cartRes.value.total_discount || 0);
            }
          }
        }

        if (fulfillRes.status === 'fulfilled' && fulfillRes.value) {
          const fData = fulfillRes.value;
          const allowedMethods = Array.isArray(fData.methods) && fData.methods.length > 0 ? fData.methods : ['delivery'];
          const deliveryRadio = form.querySelector('input[name="fulfillmentMethod"][value="delivery"]');
          const pickupRadio = form.querySelector('input[name="fulfillmentMethod"][value="pickup"]');
          if (!hasSsrFulfillment) {
            if (deliveryRadio) {
              const delOk = allowedMethods.includes('delivery');
              const delOpt = deliveryRadio.closest('label, [data-fulfillment-option]');
              if (delOpt) delOpt.hidden = !delOk;
              if (!delOk && pickupRadio && allowedMethods.includes('pickup')) pickupRadio.checked = true;
            }
            if (pickupRadio) {
              const pickOk = allowedMethods.includes('pickup');
              const pickOpt = pickupRadio.closest('label, [data-fulfillment-option]');
              if (pickOpt) pickOpt.hidden = !pickOk;
              if (!pickOk && deliveryRadio && allowedMethods.includes('delivery')) deliveryRadio.checked = true;
            }
          }
          if (fulfillHost) {
            const visibleCount = fulfillHost.querySelectorAll('label:not([hidden]):not(.hidden), [data-fulfillment-option]:not([hidden])').length;
            fulfillHost.setAttribute('data-fulfillment-count', String(visibleCount));
          }

          if (!hasSsrProvinces && Array.isArray(fData.provinces)) setProvinces(fData.provinces);

          if (storeSelect && storeSelect.options.length <= 1 && Array.isArray(fData.stores)) {
            fData.stores.forEach((st) => {
              const opt = document.createElement('option');
              opt.value = st.id;
              opt.textContent = st.address ? `${st.name} — ${st.address}` : st.name;
              storeSelect.appendChild(opt);
            });
          }
        }

        if (!hasSsrPayment && payRes.status === 'fulfilled' && payRes.value && paymentHost) {
          const methods = Array.isArray(payRes.value.methods) ? payRes.value.methods : [];
          if (methods.length > 0) {
            const tpl = paymentHost.querySelector('template[data-payment-option-tpl]');
            if (tpl?.content) {
              paymentHost.innerHTML = '';
              methods.forEach((m, idx) => {
                const node = tpl.content.cloneNode(true);
                const input = node.querySelector('input[type="radio"]');
                const label = node.querySelector('[data-payment-label]');
                const descEl = node.querySelector('[data-payment-description]');
                if (input) {
                  input.name = 'paymentMethod';
                  input.value = String(m.method || '');
                  input.checked = idx === 0;
                }
                if (label) label.textContent = String(m.title || m.method || '');
                if (descEl && m.description) descEl.textContent = String(m.description);
                paymentHost.appendChild(node);
              });
            } else {
              paymentHost.innerHTML = methods
                .map((m, idx) => {
                  const iconHtml = m.icon
                    ? `<img src="${esc(m.icon)}" alt="" data-payment-icon loading="lazy" />`
                    : '';
                  return `
                    <label data-payment-option>
                      <input type="radio" name="paymentMethod" value="${esc(m.method)}" ${idx === 0 ? 'checked' : ''} />
                      ${iconHtml}
                      <span data-payment-label>${esc(m.title || m.method)}</span>
                    </label>
                  `;
                })
                .join('');
            }
          }
        }

        if (couponRes.status === 'fulfilled' && couponRes.value && couponListEl) {
          const coupons = Array.isArray(couponRes.value.coupons) ? couponRes.value.coupons : [];
          if (coupons.length > 0) {
            couponListEl.removeAttribute('hidden');
            couponListEl.innerHTML = coupons
              .slice(0, 6)
              .map(
                (c) =>
                  `<button type="button" data-coupon-pick="${esc(c.code)}">${esc(c.code)}</button>`,
              )
              .join('');
            couponListEl.addEventListener('click', (e) => {
              const pill = e.target.closest('[data-coupon-pick]');
              if (!pill) return;
              const code = pill.getAttribute('data-coupon-pick') || '';
              if (couponInput) couponInput.value = code;
              void applyCoupon(code);
            });
          }
        }

        syncFulfillmentMode();
        renderTotals();
      })();

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (checkoutItems.length === 0) {
          showError('Your cart is empty. Please add products before placing an order.');
          return;
        }

        const fd = new FormData(form);
        const fulfillmentMethod = String(fd.get('fulfillmentMethod') || 'delivery');
        const turnstileInput = wrap.querySelector('[data-checkout-turnstile] [name="cf-turnstile-response"], [name="cf-turnstile-response"]');
        const turnstileToken = turnstileInput ? String(turnstileInput.value || '').trim() : undefined;

        const payload = {
          items: checkoutItems,
          customerName: String(fd.get('customerName') || '').trim(),
          customerPhone: String(fd.get('customerPhone') || '').trim(),
          customerEmail: String(fd.get('customerEmail') || '').trim() || undefined,
          fulfillmentMethod,
          paymentMethod: String(fd.get('paymentMethod') || 'cod'),
          note: String(fd.get('note') || '').trim() || undefined,
          couponCode: appliedCoupon || couponInput?.value?.trim() || undefined,
          turnstileToken: turnstileToken || undefined,
        };

        if (fulfillmentMethod === 'delivery') {
          payload.customerProvince = String(fd.get('customerProvince') || '').trim() || undefined;
          payload.customerAddress = String(fd.get('customerAddress') || '').trim() || undefined;
          payload.shippingAddress1 = payload.customerAddress;
          payload.shippingAddress2 = String(fd.get('shippingAddress2') || '').trim() || undefined;
          payload.shippingCity = String(fd.get('shippingCity') || '').trim() || undefined;
          payload.shippingState = String(fd.get('shippingState') || '').trim() || undefined;
          payload.shippingZipCode = String(fd.get('shippingZipCode') || '').trim() || undefined;
          payload.shippingCountry = String(fd.get('shippingCountry') || '').trim() || undefined;
        } else {
          payload.storeId = String(fd.get('storeId') || '').trim();
        }

        const STANDARD_FORM_KEYS = new Set([
          'items', 'customerName', 'customerPhone', 'customerEmail', 'fulfillmentMethod',
          'paymentMethod', 'note', 'couponCode', 'turnstileToken', 'turnstile_token',
          'cf-turnstile-response', 'customerProvince', 'customerAddress',
          'shippingAddress1', 'shippingAddress2', 'shippingCity', 'shippingState',
          'shippingZipCode', 'shippingCountry', 'storeId',
        ]);
        for (const [key, rawVal] of fd.entries()) {
          if (STANDARD_FORM_KEYS.has(key) || (key in payload)) continue;
          const fieldEl = form.elements.namedItem(key);
          const el = fieldEl && 'closest' in fieldEl ? fieldEl : fieldEl?.[0];
          if (el && typeof el.closest === 'function' && el.closest('[hidden]')) continue;
          const val = String(rawVal || '').trim();
          if (val) payload[key] = val;
        }
        try {
          const tracked = localStorage.getItem('openc_tracking');
          if (tracked) {
            const parsedTrack = JSON.parse(tracked);
            if (parsedTrack && typeof parsedTrack === 'object') {
              payload.trackingData = parsedTrack;
            }
          }
        } catch {}

        if (submitBtn) {
          submitBtn.setAttribute('disabled', 'disabled');
          submitBtn.setAttribute('data-loading', 'true');
        }
        showError('');
        try {
          const data = await window.ThemeRequests.requestJson('/cart/checkout', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          await window.ThemeRequests.requestJson('/api/cart/clear', { method: 'POST' }).catch(() => {});
          try {
            localStorage.removeItem('openc_tracking');
            document.cookie = 'openc_tracking=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; SameSite=Lax';
          } catch {}
          if (data.redirectUrl) {
            window.location.href = data.redirectUrl;
          } else if (data.orderId) {
            window.location.href = `/order-confirmation/${encodeURIComponent(data.orderId)}`;
          } else {
            window.location.href = '/account';
          }
        } catch (err) {
          const msg = typeof err?.message === 'string' ? err.message : 'Checkout failed. Please check your details.';
          showError(msg);
        } finally {
          if (submitBtn) {
            submitBtn.removeAttribute('disabled');
            submitBtn.removeAttribute('data-loading');
          }
        }
      });
    });
  }

  const POLL_INTERVAL_MS = 3000;
  const POLL_TIMEOUT_MS = 10 * 60 * 1000;

  function initOrderConfirmationPolling(root) {
    root.querySelectorAll('[data-order-payment-poll]').forEach((box) => {
      if (box._orderPollInit) return;
      box._orderPollInit = true;

      if (box.getAttribute('data-order-paid') === 'true') return;
      const orderId = String(box.getAttribute('data-order-id') || '').trim();
      const payMethod = String(box.getAttribute('data-payment-method') || '').trim().toLowerCase();
      if (!orderId || payMethod !== 'sepay') return;

      const statusEl = box.querySelector('[data-order-poll-status]');
      const waitingMsg = statusEl?.getAttribute('data-waiting-msg') || '';
      const timeoutMsg = statusEl?.getAttribute('data-timeout-msg') || '';
      const startedAt = Date.now();
      let timerId = null;
      let stopped = false;

      const setStatus = (msg, expired) => {
        if (!statusEl) return;
        statusEl.textContent = msg;
        statusEl.hidden = !msg;
        if (expired) {
          box.setAttribute('data-expired', 'true');
        }
      };

      if (waitingMsg) setStatus(waitingMsg, false);

      const stop = () => {
        stopped = true;
        if (timerId !== null) {
          clearTimeout(timerId);
          timerId = null;
        }
      };

      const expire = () => {
        stop();
        if (timeoutMsg) setStatus(timeoutMsg, true);
      };

      const scheduleNext = () => {
        if (stopped) return;
        const elapsed = Date.now() - startedAt;
        if (elapsed >= POLL_TIMEOUT_MS) {
          expire();
          return;
        }
        timerId = setTimeout(() => {
          void pollOnce();
        }, POLL_INTERVAL_MS);
      };

      const pollOnce = async () => {
        if (stopped) return;
        if (Date.now() - startedAt >= POLL_TIMEOUT_MS) {
          expire();
          return;
        }
        if (document.hidden) {
          scheduleNext();
          return;
        }
        try {
          const data = await window.ThemeRequests.requestJson(
            `/api/orders/${encodeURIComponent(orderId)}/payment-status`,
          );
          if (data?.paid === true) {
            stop();
            window.location.reload();
            return;
          }
          if (data?.expired === true || Number(data?.remainingSecs) <= 0) {
            expire();
            return;
          }
        } catch {
          // Transient network failures keep polling until the 10-minute expiry.
        }
        scheduleNext();
      };

      document.addEventListener('visibilitychange', () => {
        if (!stopped && !document.hidden) {
          if (timerId !== null) {
            clearTimeout(timerId);
            timerId = null;
          }
          void pollOnce();
        }
      });

      scheduleNext();
    });
  }

  window.ThemeAutoMount?.register((root) => {
    initCheckout(root);
    initOrderConfirmationPolling(root);
  });
})();
