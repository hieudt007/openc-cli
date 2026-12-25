/**
 * OpenSale Base Theme — Cart Drawer, Free Shipping Bar, Recommendations & Coupon (assets/plugin-cart.js)
 */
(function () {
  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  let lastCartSig = '';
  let lastRecIds = '';

  function cartSignature(cart) {
    const items = Array.isArray(cart?.items) ? cart.items : [];
    return `${Number(cart?.item_count || 0)}|${Number(cart?.total_price || 0)}|${Number(cart?.total_discount || 0)}|${String(cart?.coupon_code || '')}|${items
      .map((i) => `${i.variant_id || i.id}:${i.quantity}:${Number(i.line_price || 0)}:${i.is_gift ? 1 : 0}`)
      .join(',')}`;
  }

  function syncShippingBars(cart) {
    const total = Number(cart?.total_price || 0);
    const count = Number(cart?.item_count || 0);
    document.querySelectorAll('[data-cart-shipping-bar]').forEach((bar) => {
      const threshold = Number(bar.getAttribute('data-threshold') || 0);
      if (threshold <= 0) return;
      bar.hidden = count === 0;
      const msgEl = bar.querySelector('[data-shipping-msg]');
      const fillEl = bar.querySelector('[data-shipping-fill]');
      const pct = Math.min(100, Math.max(0, Math.round((total / threshold) * 100)));
      if (fillEl) fillEl.style.width = `${pct}%`;
      if (msgEl) {
        const rem = threshold - total;
        msgEl.textContent =
          rem <= 0
            ? 'You unlocked free shipping!'
            : `Add ${window.ThemeMoney ? window.ThemeMoney.format(rem) : rem} more for free shipping`;
      }
    });
  }

  async function syncDrawerRecommendations(drawer, cart) {
    const recWrap = drawer?.querySelector('[data-cart-recommendations]');
    const recList = drawer?.querySelector('[data-cart-rec-list]');
    if (!recWrap || !recList) return;
    const ids = (Array.isArray(cart?.items) ? cart.items : [])
      .filter((i) => !i.is_gift)
      .map((i) => String(i.product_id || i.id || '').split(':')[0])
      .filter(Boolean);
    if (ids.length === 0) {
      recWrap.hidden = true;
      recList.innerHTML = '';
      lastRecIds = '';
      return;
    }
    const key = [...new Set(ids)].sort().join(',');
    const embedded = Array.isArray(cart?.cross_sells) && cart.cross_sells.length > 0
      ? cart.cross_sells
      : (Array.isArray(cart?.upsells) ? cart.upsells : []);
    if (key === lastRecIds && recList.children.length > 0) return;
    lastRecIds = key;
    try {
      let prods = embedded;
      if (!prods.length) {
        const data = await window.ThemeRequests.requestJson(`/api/cart/recommendations?ids=${encodeURIComponent(key)}`);
        prods = Array.isArray(data?.products) ? data.products : [];
      }
      if (prods.length === 0) {
        recWrap.hidden = true;
        recList.innerHTML = '';
        return;
      }
      const tpl = drawer.querySelector('template[data-cart-icons]');
      const plusHtml = tpl?.content.querySelector('[data-cart-icon="plus"]')?.outerHTML || '+';
      const imgIconHtml = tpl?.content.querySelector('[data-cart-icon="image"]')?.outerHTML || '';
      recList.innerHTML = prods
        .slice(0, 3)
        .map((p) => {
          const rawTitle = (document.documentElement.lang !== 'vi' && p.name_en) || p.title || p.name || 'Product';
          const title = esc(rawTitle);
          const url = esc(p.url || (p.slug ? `/products/${p.slug}` : '#'));
          const rawImg = p.featured_image || (Array.isArray(p.imageUrls) ? p.imageUrls[0] : '');
          const img = typeof rawImg === 'string' ? rawImg : (rawImg?.src || rawImg?.url || '');
          const variantId = p.selected_or_first_available_variant?.id || p.variants?.find((v) => v.available !== false)?.id || p.variants?.[0]?.id || p.id;
          const price = p.salePrice != null && Number(p.salePrice) > 0 ? Number(p.salePrice) : Number(p.price || 0);
          return `
            <div data-cart-rec-item>
              <a href="${url}" data-cart-rec-media tabindex="-1" aria-hidden="true">
                ${img ? `<img src="${esc(img)}" alt="" data-cart-rec-img loading="lazy" />` : `<div data-cart-rec-placeholder>${imgIconHtml}</div>`}
              </a>
              <div data-cart-rec-body>
                <a href="${url}" data-cart-rec-title>${title}</a>
                <div data-cart-rec-price>${esc(window.ThemeMoney ? window.ThemeMoney.format(price) : String(price))}</div>
              </div>
              <button type="button" aria-label="Add ${title} to cart" data-cart-rec-add data-quick-add="${esc(variantId)}">${plusHtml}</button>
            </div>
          `;
        })
        .join('');
      recWrap.hidden = false;
    } catch {
      recWrap.hidden = true;
    }
  }

  function renderEligibleGifts(container, cart) {
    if (!container) return;
    const gifts = Array.isArray(cart?.eligible_gifts) ? cart.eligible_gifts : [];
    const listEl = container.querySelector('[data-cart-eligible-gift-list]') || container;
    if (gifts.length === 0) {
      listEl.innerHTML = '';
      container.hidden = true;
      return;
    }
    listEl.innerHTML = gifts
      .map((g) => {
        const handle = String(g.gift_product_handle || g.gift_product_id || '');
        const label = String(g.gift_product_title || handle || g.rule_name || 'Gift');
        const qty = Math.max(1, Number(g.quantity || 1));
        return `<div data-cart-eligible-gift-item><span data-cart-eligible-gift-name>${esc(label)} &times; ${qty}</span>${handle ? `<button type="button" data-claim-gift="${esc(handle)}" data-claim-qty="${qty}">Add gift</button>` : ''}</div>`;
      })
      .join('');
    container.hidden = false;
  }

  function renderCartDrawer(cart) {
    const drawer = document.getElementById('CartDrawer');
    const itemsHost = drawer?.querySelector('[data-cart-items]');
    const subtotalEl = drawer?.querySelector('[data-cart-subtotal]');
    const emptyEl = drawer?.querySelector('[data-cart-empty]');
    const footerEl = drawer?.querySelector('[data-cart-footer]');

    document.querySelectorAll('[data-cart-count]').forEach((badge) => {
      const count = Number(cart?.item_count || 0);
      badge.textContent = String(count);
      badge.hidden = count === 0;
    });

    syncShippingBars(cart);
    renderEligibleGifts(drawer?.querySelector('[data-cart-eligible-gifts]'), cart);
    renderEligibleGifts(document.querySelector('[data-cart-page-root] [data-cart-eligible-gifts]'), cart);

    if (!drawer || !itemsHost) return;
    const sig = cartSignature(cart);
    if (sig === lastCartSig) return;
    lastCartSig = sig;
    const items = Array.isArray(cart?.items) ? cart.items : [];

    void syncDrawerRecommendations(drawer, cart);

    if (items.length === 0) {
      itemsHost.innerHTML = '';
      if (emptyEl) emptyEl.hidden = false;
      if (footerEl) footerEl.hidden = true;
      if (subtotalEl) subtotalEl.textContent = window.ThemeMoney.format(0);
      return;
    }

    if (emptyEl) emptyEl.hidden = true;
    if (footerEl) footerEl.hidden = false;
    const discountRow = drawer?.querySelector('[data-cart-drawer-discount-row]');
    const discountCouponEl = drawer?.querySelector('[data-cart-drawer-coupon]');
    const discountEl = drawer?.querySelector('[data-cart-drawer-discount]');
    const discountAmt = Number(cart?.total_discount || 0);
    if (discountRow) {
      discountRow.hidden = discountAmt <= 0;
      if (discountCouponEl) {
        const code = String(cart?.coupon_code || '').trim();
        discountCouponEl.textContent = code ? `(${code})` : '';
        discountCouponEl.hidden = !code;
      }
      if (discountEl) discountEl.textContent = `-${window.ThemeMoney.format(discountAmt)}`;
    }
    if (subtotalEl) subtotalEl.textContent = window.ThemeMoney.format(cart.total_price || 0);

    const iconTpl = drawer.querySelector('template[data-cart-icons]');
    const removeLabel = iconTpl?.content.querySelector('[data-cart-icon="remove"]')?.textContent?.trim() || 'Remove';
    const minusHtml = iconTpl?.content.querySelector('[data-cart-icon="minus"]')?.outerHTML || '&minus;';
    const plusHtml = iconTpl?.content.querySelector('[data-cart-icon="plus"]')?.outerHTML || '+';
    const imgFallbackHtml = iconTpl?.content.querySelector('[data-cart-icon="image"]')?.outerHTML || '';

    itemsHost.innerHTML = items
      .map((item, idx) => {
        const line = idx + 1;
        const isGift = Boolean(item.is_gift);
        const rawTitle = (document.documentElement.lang !== 'vi' && (item.product_title_en || item.name_en)) || item.product_title || item.title || 'Item';
        const title = esc(rawTitle);
        const variantTitle = item.variant_title && item.variant_title !== 'Default Title' ? item.variant_title : '';
        const rawImg = item.image || item.featured_image;
        const imgSrc = typeof rawImg === 'string' ? rawImg : (rawImg?.src || rawImg?.url || '');
        const imgHtml = imgSrc
          ? `<img src="${esc(imgSrc)}" alt="" data-cart-img loading="lazy" />`
          : `<div data-cart-line-placeholder>${imgFallbackHtml}</div>`;

        const linePrice = Number(item.line_price ?? item.price * item.quantity);
        const origLinePrice = Number(item.original_line_price || 0);
        const priceHtml = origLinePrice > linePrice
          ? `<div data-cart-line-prices><span data-cart-compare>${esc(window.ThemeMoney.format(origLinePrice))}</span><span data-cart-price>${esc(window.ThemeMoney.format(linePrice))}</span></div>`
          : `<span data-cart-price>${esc(window.ThemeMoney.format(linePrice))}</span>`;

        return `
          <div data-cart-line="${line}">
            <a href="${esc(item.url || '#')}" data-cart-media tabindex="-1" aria-hidden="true">${imgHtml}</a>
            <div data-cart-line-body>
              <div data-cart-line-top>
                <div data-cart-line-info>
                  <a href="${esc(item.url || '#')}" data-cart-line-title>${title}</a>
                  ${isGift ? '<span data-cart-gift-badge>Gift</span>' : (variantTitle ? `<div data-cart-line-variant>${esc(variantTitle)}</div>` : '')}
                </div>
                ${isGift ? '' : `<button type="button" aria-label="${esc(removeLabel)} ${title}" data-cart-remove="${line}">${esc(removeLabel)}</button>`}
              </div>
              <div data-cart-line-bottom>
                ${
                  isGift
                    ? `<span data-cart-qty-readonly>Qty: ${Number(item.quantity)}</span>`
                    : `<div data-cart-qty-wrap>
                        <button type="button" aria-label="Decrease quantity for ${title}" data-cart-qty="${line}:${Math.max(0, Number(item.quantity) - 1)}">${minusHtml}</button>
                        <span data-cart-qty-val>${Number(item.quantity)}</span>
                        <button type="button" aria-label="Increase quantity for ${title}" data-cart-qty="${line}:${Number(item.quantity) + 1}">${plusHtml}</button>
                      </div>`
                }
                ${priceHtml}
              </div>
            </div>
          </div>`;
      })
      .join('');
  }

  async function renderCartPage(cart) {
    const pageRoot = document.querySelector('[data-cart-page-root]');
    if (!pageRoot) return;
    let html = cart?.sections?.main;
    if (!html) {
      try {
        const fresh = await window.ThemeCart.get('main');
        html = fresh?.sections?.main;
      } catch {
        return;
      }
    }
    if (!html || typeof html !== 'string') return;
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const nextRoot = doc.querySelector('[data-cart-page-root]');
    if (!nextRoot) return;

    const activeEl = document.activeElement;
    const wasNoteFocused = activeEl && activeEl.matches('[data-cart-note-input]');
    const draftNote = wasNoteFocused ? activeEl.value : null;
    const selStart = wasNoteFocused ? activeEl.selectionStart : null;
    const selEnd = wasNoteFocused ? activeEl.selectionEnd : null;

    pageRoot.innerHTML = nextRoot.innerHTML;
    window.ThemeAutoMount?.mount(pageRoot);
    if (cart && Array.isArray(cart.items)) syncShippingBars(cart);

    if (wasNoteFocused) {
      const nextNote = pageRoot.querySelector('[data-cart-note-input]');
      if (nextNote) {
        if (draftNote !== null) nextNote.value = draftNote;
        nextNote.focus();
        if (selStart !== null && selEnd !== null) {
          try { nextNote.setSelectionRange(selStart, selEnd); } catch {}
        }
      }
    }
  }

  function initCartPageControls(root) {
    root.querySelectorAll('[data-shipping-fill][data-pct]').forEach((fill) => {
      if (!fill.style.width) {
        const pct = Math.min(100, Math.max(0, Number(fill.getAttribute('data-pct') || 0)));
        fill.style.width = `${pct}%`;
      }
    });

    root.querySelectorAll('[data-cart-note-input]').forEach((input) => {
      if (input._noteBound) return;
      input._noteBound = true;
      let noteTimer = null;
      input.addEventListener('input', () => {
        clearTimeout(noteTimer);
        noteTimer = setTimeout(() => {
          void window.ThemeCart?.update({ note: input.value }, { silent: true }).catch(() => {});
        }, 450);
      });
    });

    root.querySelectorAll('[data-cart-coupon-form]').forEach((form) => {
      if (form._cpBound) return;
      form._cpBound = true;
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const input = form.querySelector('[data-cart-coupon-input]');
        const status = form.querySelector('[data-cart-coupon-status]');
        const submitBtn = form.querySelector('button[type="submit"]');
        const code = String(input?.value || '').trim();
        if (submitBtn) submitBtn.setAttribute('disabled', 'disabled');
        try {
          await window.ThemeCart.discount(code);
        } catch (err) {
          if (status) {
            status.textContent = err.message || 'Invalid discount code';
            status.setAttribute('role', 'alert');
            status.setAttribute('aria-live', 'assertive');
            status.setAttribute('data-status-state', 'error');
            status.hidden = false;
          }
        } finally {
          if (submitBtn) submitBtn.removeAttribute('disabled');
        }
      });
    });
  }

  let cartMutationInFlight = false;

  document.addEventListener('click', async (e) => {
    const clearCouponBtn = e.target.closest('[data-cart-coupon-clear]');
    if (clearCouponBtn) {
      e.preventDefault();
      if (cartMutationInFlight) return;
      cartMutationInFlight = true;
      clearCouponBtn.setAttribute('disabled', 'disabled');
      try {
        await window.ThemeCart.discount('');
      } catch (err) {
        window.ThemeToast?.show(err.message, 'danger');
      } finally {
        cartMutationInFlight = false;
        clearCouponBtn.removeAttribute('disabled');
      }
      return;
    }

    const clearCartBtn = e.target.closest('[data-cart-clear]');
    if (clearCartBtn) {
      e.preventDefault();
      if (cartMutationInFlight) return;
      cartMutationInFlight = true;
      clearCartBtn.setAttribute('disabled', 'disabled');
      try {
        await window.ThemeCart.clear();
      } catch (err) {
        window.ThemeToast?.show(err.message, 'danger');
      } finally {
        cartMutationInFlight = false;
        clearCartBtn.removeAttribute('disabled');
      }
      return;
    }

    const removeBtn = e.target.closest('[data-cart-remove]');
    if (removeBtn) {
      if (cartMutationInFlight) return;
      const line = Number(removeBtn.getAttribute('data-cart-remove'));
      if (!line) return;
      cartMutationInFlight = true;
      removeBtn.setAttribute('disabled', 'disabled');
      try {
        await window.ThemeCart.change(line, 0);
      } catch (err) {
        window.ThemeToast?.show(err.message, 'danger');
      } finally {
        cartMutationInFlight = false;
        removeBtn.removeAttribute('disabled');
      }
      return;
    }

    const claimBtn = e.target.closest('[data-claim-gift]');
    if (claimBtn) {
      e.preventDefault();
      if (cartMutationInFlight) return;
      const giftId = claimBtn.getAttribute('data-claim-gift');
      const qty = Math.max(1, Number(claimBtn.getAttribute('data-claim-qty') || 1));
      if (!giftId) return;
      cartMutationInFlight = true;
      claimBtn.setAttribute('disabled', 'disabled');
      try {
        await window.ThemeCart.add(giftId, qty, { _is_gift: 'true' }, { openDrawer: false });
      } catch (err) {
        window.ThemeToast?.show(err.message, 'danger');
      } finally {
        cartMutationInFlight = false;
        claimBtn.removeAttribute('disabled');
      }
      return;
    }

    const qtyBtn = e.target.closest('[data-cart-qty]');
    if (qtyBtn) {
      if (cartMutationInFlight) return;
      const [line, qty] = String(qtyBtn.getAttribute('data-cart-qty') || '').split(':').map(Number);
      if (!line || Number.isNaN(qty)) return;
      cartMutationInFlight = true;
      qtyBtn.setAttribute('disabled', 'disabled');
      try {
        await window.ThemeCart.change(line, qty);
      } catch (err) {
        window.ThemeToast?.show(err.message, 'danger');
      } finally {
        cartMutationInFlight = false;
        qtyBtn.removeAttribute('disabled');
      }
    }
  });

  window.ThemeBus?.on('cart:updated', ({ cart, openDrawer }) => {
    if (cart && Array.isArray(cart.items)) {
      renderCartDrawer(cart);
      void renderCartPage(cart);
    } else {
      window.ThemeCart.get().then((fresh) => {
        renderCartDrawer(fresh);
        void renderCartPage(fresh);
      }).catch(() => {});
    }
    if (openDrawer) {
      window.ThemeOverlay?.open('CartDrawer');
    }
  });

  async function syncInitialCart() {
    try {
      const cart = await window.ThemeCart?.get();
      if (!cart) return;
      renderCartDrawer(cart);
      if (document.querySelector('[data-cart-page-root]') && cart.sections?.main) {
        await renderCartPage(cart);
      }
    } catch {}
  }

  let cartSynced = false;
  window.ThemeAutoMount?.register((root) => {
    initCartPageControls(root);
    if (cartSynced) return;
    cartSynced = true;
    void syncInitialCart();
  });

  window.addEventListener('pageshow', (e) => {
    if (e.persisted) {
      lastCartSig = '';
      void syncInitialCart();
    }
  });
})();
