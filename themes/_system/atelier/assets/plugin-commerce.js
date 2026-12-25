/**
 * OpenSale Base Theme — Commerce Interactions (assets/plugin-commerce.js)
 */
(function () {
  const CUSTOMER_HINT_COOKIE = 'customer_logged_in';

  function hasCustomerHintCookie() {
    if (window.ThemeCustomerAuth?.hasSessionHint) return window.ThemeCustomerAuth.hasSessionHint();
    return document.cookie.split(';').some((part) => part.trim() === `${CUSTOMER_HINT_COOKIE}=1`);
  }

  function clearCustomerHintCookie() {
    if (window.ThemeCustomerAuth?.clearSessionHint) window.ThemeCustomerAuth.clearSessionHint();
    else document.cookie = `${CUSTOMER_HINT_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
  }

  function resolveLoginRedirectUrl() {
    const link = document.querySelector('[data-customer-account-link][data-login-url]');
    const loginBase = link?.getAttribute('data-login-url') || '/account/login';
    const back = `${location.pathname}${location.search}`;
    return `${loginBase}?return_to=${encodeURIComponent(back)}`;
  }

  function closeAllHeaderMenus(exceptItem = null) {
    document.querySelectorAll('[data-header-menu]').forEach((item) => {
      if (item === exceptItem) return;
      item.removeAttribute('data-open');
      item.querySelector('[data-header-menu-trigger]')?.setAttribute('aria-expanded', 'false');
      const panel = item.querySelector('[data-header-menu-panel]');
      if (panel) panel.hidden = true;
      item.querySelectorAll('[data-header-submenu]').forEach((sub) => {
        sub.removeAttribute('data-open');
        sub.querySelector('[data-header-submenu-trigger]')?.setAttribute('aria-expanded', 'false');
        const subPanel = sub.querySelector('[data-header-submenu-panel]');
        if (subPanel) subPanel.hidden = true;
      });
    });
  }

  function initHeaderMenus(root) {
    if (!window._osHeaderMenusGlobalBound) {
      window._osHeaderMenusGlobalBound = true;
      document.addEventListener('click', (e) => {
        if (!e.target.closest('[data-header-menu]')) {
          closeAllHeaderMenus();
        }
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          const active = document.activeElement;
          const openMenu = active && active.closest?.('[data-header-menu][data-open="true"]');
          closeAllHeaderMenus();
          if (openMenu) {
            openMenu.querySelector('[data-header-menu-trigger]')?.focus?.({ preventScroll: true });
          }
        }
      });
      document.addEventListener('focusout', (e) => {
        const menu = e.target.closest?.('[data-header-menu][data-open="true"]');
        if (menu && e.relatedTarget && !menu.contains(e.relatedTarget)) {
          closeAllHeaderMenus();
        }
      });
    }

    root.querySelectorAll('[data-header-menu]').forEach((item) => {
      if (item._menuBound) return;
      item._menuBound = true;
      const trigger = item.querySelector('[data-header-menu-trigger]');
      const panel = item.querySelector('[data-header-menu-panel]');
      if (!trigger || !panel) return;

      let leaveTimer = null;
      const setOpen = (open) => {
        if (leaveTimer) {
          clearTimeout(leaveTimer);
          leaveTimer = null;
        }
        if (open) {
          closeAllHeaderMenus(item);
          item.setAttribute('data-open', 'true');
          trigger.setAttribute('aria-expanded', 'true');
          panel.hidden = false;
        } else {
          item.removeAttribute('data-open');
          trigger.setAttribute('aria-expanded', 'false');
          panel.hidden = true;
        }
      };

      const isFinePointer = () => window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

      item.addEventListener('mouseenter', () => {
        if (isFinePointer()) setOpen(true);
      });
      item.addEventListener('mouseleave', () => {
        if (isFinePointer()) {
          leaveTimer = setTimeout(() => setOpen(false), 140);
        }
      });

      trigger.addEventListener('click', (e) => {
        const href = (trigger.getAttribute('href') || '').trim();
        const isHashOnly = !href || href === '#';
        const isOpen = item.getAttribute('data-open') === 'true';
        if (isHashOnly || !isOpen) {
          e.preventDefault();
          setOpen(!isOpen);
        }
      });

      item.querySelectorAll('[data-header-submenu]').forEach((sub) => {
        if (sub._subBound) return;
        sub._subBound = true;
        const subTrigger = sub.querySelector('[data-header-submenu-trigger]');
        const subPanel = sub.querySelector('[data-header-submenu-panel]');
        if (!subTrigger || !subPanel) return;

        let subTimer = null;
        const setSubOpen = (open) => {
          if (subTimer) {
            clearTimeout(subTimer);
            subTimer = null;
          }
          if (open) {
            item.querySelectorAll('[data-header-submenu]').forEach((other) => {
              if (other === sub) return;
              other.removeAttribute('data-open');
              other.querySelector('[data-header-submenu-trigger]')?.setAttribute('aria-expanded', 'false');
              const op = other.querySelector('[data-header-submenu-panel]');
              if (op) op.hidden = true;
            });
            sub.setAttribute('data-open', 'true');
            subTrigger.setAttribute('aria-expanded', 'true');
            subPanel.hidden = false;
          } else {
            sub.removeAttribute('data-open');
            subTrigger.setAttribute('aria-expanded', 'false');
            subPanel.hidden = true;
          }
        };

        sub.addEventListener('mouseenter', () => {
          if (isFinePointer()) setSubOpen(true);
        });
        sub.addEventListener('mouseleave', () => {
          if (isFinePointer()) {
            subTimer = setTimeout(() => setSubOpen(false), 120);
          }
        });
        subTrigger.addEventListener('click', (e) => {
          e.preventDefault();
          setSubOpen(sub.getAttribute('data-open') !== 'true');
        });
      });
    });
  }

  function initStickyHeader() {
    const header = document.querySelector('[data-sticky-header]');
    if (!header || header._stickyBound) return;
    header._stickyBound = true;
    const mode = header.getAttribute('data-sticky-header') || 'always';
    let lastScrollY = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      header.toggleAttribute('data-scrolled', y > 12);
      if (mode === 'on-scroll-up') {
        const scrollingDown = y > lastScrollY && y > 120;
        if (scrollingDown) {
          header.setAttribute('data-sticky-hidden', 'true');
          closeAllHeaderMenus();
        } else if (y < lastScrollY || y <= 40) {
          header.removeAttribute('data-sticky-hidden');
        }
      } else {
        header.removeAttribute('data-sticky-hidden');
      }
      lastScrollY = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  function initQuantityInputs(root) {
    root.querySelectorAll('quantity-input').forEach((wrap) => {
      if (wrap._qtyBound) return;
      wrap._qtyBound = true;
      wrap.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-qty-step]');
        if (!btn) return;
        const input = wrap.querySelector('input[type="number"]');
        if (!input) return;
        const step = Number(btn.getAttribute('data-qty-step') || 0);
        const min = Number(input.getAttribute('min') || 1);
        const maxAttr = input.getAttribute('max');
        const max = maxAttr !== null && maxAttr !== '' ? Number(maxAttr) : Infinity;
        const nextVal = Math.min(max, Math.max(min, (Number(input.value) || min) + step));
        if (String(nextVal) !== String(input.value)) {
          input.value = String(nextVal);
          input.dispatchEvent(new Event('change', { bubbles: true }));
        }
      });
    });
  }

  let zoomSwiperInstance = null;

  function openZoomLightboxWithImages(rawImages, activeIdx = 0) {
    const modal = document.getElementById('ProductZoomModal');
    if (!modal) return;
    const images = (Array.isArray(rawImages) ? rawImages : []).filter((item) => item && item.src);
    if (!images.length) return;
    const startIdx = Math.min(images.length - 1, Math.max(0, Number(activeIdx) || 0));

    const wrapperEl = modal.querySelector('[data-zoom-wrapper]');
    const thumbsEl = modal.querySelector('[data-zoom-thumbs]');
    const counterEl = modal.querySelector('[data-zoom-counter]');
    const prevBtn = modal.querySelector('[data-zoom-prev]');
    const nextBtn = modal.querySelector('[data-zoom-next]');
    const zoomToggleBtn = modal.querySelector('[data-zoom-toggle]');
    const zoomInIcon = modal.querySelector('[data-zoom-in-icon]');
    const zoomOutIcon = modal.querySelector('[data-zoom-out-icon]');
    const swiperEl = modal.querySelector('[data-zoom-swiper], [data-zoom-viewport]');
    if (!wrapperEl || !swiperEl) return;

    if (zoomSwiperInstance && typeof zoomSwiperInstance.destroy === 'function') {
      zoomSwiperInstance.destroy(true, true);
      zoomSwiperInstance = null;
    }

    wrapperEl.innerHTML = '';
    images.forEach((item) => {
      const slide = document.createElement('div');
      slide.className = 'swiper-slide';
      const zoomWrap = document.createElement('div');
      zoomWrap.className = 'swiper-zoom-container';
      const img = document.createElement('img');
      img.src = item.src;
      img.alt = item.alt || '';
      zoomWrap.appendChild(img);
      slide.appendChild(zoomWrap);
      wrapperEl.appendChild(slide);
    });

    if (thumbsEl) {
      thumbsEl.innerHTML = '';
      if (images.length > 1) {
        thumbsEl.removeAttribute('hidden');
        images.forEach((item, idx) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.setAttribute('data-zoom-thumb', '');
          btn.setAttribute('aria-current', idx === startIdx ? 'true' : 'false');
          btn.setAttribute('aria-label', item.alt || `Image ${idx + 1}`);
          const tImg = document.createElement('img');
          tImg.src = item.thumb || item.src;
          tImg.alt = '';
          btn.appendChild(tImg);
          btn.addEventListener('click', () => {
            if (zoomSwiperInstance) {
              zoomSwiperInstance.slideTo(idx);
            }
          });
          thumbsEl.appendChild(btn);
        });
      } else {
        thumbsEl.setAttribute('hidden', '');
      }
    }

    const updateNavState = (idx) => {
      if (counterEl) counterEl.textContent = `${idx + 1} / ${images.length}`;
      if (thumbsEl) {
        thumbsEl.querySelectorAll('[data-zoom-thumb]').forEach((btn, i) => {
          btn.setAttribute('aria-current', i === idx ? 'true' : 'false');
        });
      }
    };

    const syncZoomIcon = (scale) => {
      const zoomed = Number(scale) > 1.05;
      if (zoomInIcon) zoomInIcon.hidden = zoomed;
      if (zoomOutIcon) zoomOutIcon.hidden = !zoomed;
      zoomToggleBtn?.setAttribute('aria-pressed', String(zoomed));
    };

    updateNavState(startIdx);
    syncZoomIcon(1);
    if (prevBtn) prevBtn.hidden = images.length <= 1;
    if (nextBtn) nextBtn.hidden = images.length <= 1;

    window.ThemeOverlay?.open('ProductZoomModal');

    if (typeof window.Swiper === 'function') {
      zoomSwiperInstance = new window.Swiper(swiperEl, {
        initialSlide: startIdx,
        slidesPerView: 1,
        spaceBetween: 24,
        grabCursor: true,
        zoom: { maxRatio: 2.5, toggle: true },
        keyboard: { enabled: true },
        navigation: prevBtn && nextBtn ? { prevEl: prevBtn, nextEl: nextBtn } : false,
        on: {
          slideChange(sw) {
            updateNavState(sw.activeIndex);
            syncZoomIcon(1);
          },
          zoomChange(_sw, scale) {
            syncZoomIcon(scale);
          },
        },
      });

      if (zoomToggleBtn && !zoomToggleBtn._zoomBound) {
        zoomToggleBtn._zoomBound = true;
        zoomToggleBtn.addEventListener('click', () => {
          zoomSwiperInstance?.zoom?.toggle();
        });
      }
    }
  }

  window.ThemeZoom = {
    open: openZoomLightboxWithImages,
  };

  function openProductZoomLightbox(gal, currentSrc) {
    let images = [];
    try {
      const jsonEl = gal.querySelector('script[data-gallery-images]');
      if (jsonEl) images = JSON.parse(jsonEl.textContent || '[]');
    } catch {}

    if (!Array.isArray(images) || images.length === 0) {
      const mainImg = gal.querySelector('[data-gallery-main] img');
      const thumbs = [...gal.querySelectorAll('[data-gallery-thumb]')];
      if (thumbs.length > 0) {
        images = thumbs.map((t) => ({
          src: t.getAttribute('data-zoom-src') || t.getAttribute('data-src') || '',
          thumb: t.querySelector('img')?.getAttribute('src') || t.getAttribute('data-src') || '',
          alt: t.querySelector('img')?.getAttribute('alt') || mainImg?.getAttribute('alt') || '',
        }));
      } else if (mainImg?.src) {
        images = [{ src: mainImg.getAttribute('data-zoom-src') || mainImg.src, thumb: mainImg.src, alt: mainImg.alt || '' }];
      }
    }

    images = images.filter((item) => item && item.src);
    if (!images.length) return;

    const cleanPath = (url) => {
      try {
        return new URL(url, window.location.origin).pathname;
      } catch {
        return String(url || '').split('?')[0];
      }
    };
    const activeIdx = Math.max(
      0,
      images.findIndex((item) => item.src === currentSrc || cleanPath(item.src) === cleanPath(currentSrc)),
    );

    openZoomLightboxWithImages(images, activeIdx);
  }

  function initProductGalleries(root) {
    root.querySelectorAll('product-gallery').forEach((gal) => {
      if (gal._galBound) return;
      gal._galBound = true;
      const mainWrap = gal.querySelector('[data-gallery-main]');
      const zoomMode = gal.getAttribute('data-zoom-mode') || 'none';

      gal.addEventListener('click', (e) => {
        const thumb = e.target.closest('[data-gallery-thumb]');
        if (thumb) {
          const src = thumb.getAttribute('data-src');
          const zoomSrc = thumb.getAttribute('data-zoom-src') || src;
          const mainImg = gal.querySelector('[data-gallery-main] img');
          if (src && mainImg) {
            mainImg.src = src;
            mainImg.setAttribute('data-zoom-src', zoomSrc);
          }
          if (mainWrap) {
            mainWrap.removeAttribute('data-zoom-active');
            if (mainImg) mainImg.style.transformOrigin = '';
          }
          gal.querySelectorAll('[data-gallery-thumb]').forEach((btn) => {
            btn.setAttribute('aria-current', btn === thumb ? 'true' : 'false');
          });
          return;
        }

        if (zoomMode !== 'none' && e.target.closest('[data-gallery-main]')) {
          const mainImg = gal.querySelector('[data-gallery-main] img');
          if (!mainImg) return;
          if (zoomMode === 'hover' && window.innerWidth >= 640 && !e.target.closest('[data-gallery-zoom-btn]')) {
            const next = mainWrap.getAttribute('data-zoom-active') !== 'true';
            mainWrap.toggleAttribute('data-zoom-active', next);
            if (!next) mainImg.style.transformOrigin = '';
            return;
          }
          openProductZoomLightbox(gal, mainImg.getAttribute('data-zoom-src') || mainImg.currentSrc || mainImg.src);
        }
      });

      if (zoomMode === 'hover' && mainWrap) {
        mainWrap.addEventListener('mousemove', (e) => {
          if (mainWrap.getAttribute('data-zoom-active') !== 'true') return;
          const mainImg = mainWrap.querySelector('img');
          if (!mainImg) return;
          const rect = mainWrap.getBoundingClientRect();
          const x = Math.min(100, Math.max(0, ((e.clientX - rect.left) / rect.width) * 100));
          const y = Math.min(100, Math.max(0, ((e.clientY - rect.top) / rect.height) * 100));
          mainImg.style.transformOrigin = `${x.toFixed(1)}% ${y.toFixed(1)}%`;
        });
        mainWrap.addEventListener('mouseleave', () => {
          if (mainWrap.getAttribute('data-zoom-active') === 'true') {
            mainWrap.removeAttribute('data-zoom-active');
            const mainImg = mainWrap.querySelector('img');
            if (mainImg) mainImg.style.transformOrigin = '';
          }
        });
      }
    });
  }

  function initVariantPickers(root) {
    root.querySelectorAll('variant-picker').forEach((picker) => {
      if (picker._varBound) return;
      picker._varBound = true;
      let variants = [];
      try {
        variants = JSON.parse(picker.querySelector('script[type="application/json"]')?.textContent || '[]');
      } catch {}

      picker.addEventListener('change', () => {
        const selected = [...picker.querySelectorAll('[data-option-group]')].map((grp) => {
          const checked = grp.querySelector('input[type="radio"]:checked, select');
          return checked ? checked.value : '';
        });

        const matched = variants.find((v) => {
          const opts = v.options || [v.option1, v.option2, v.option3].filter(Boolean);
          return selected.every((val, idx) => !val || opts[idx] === val);
        });
        if (!matched) return;

        const container = picker.closest('[data-product-root]') || picker.parentElement;
        const sectionRoot = picker.closest('[data-pdp-section]') || document;
        const idInput = container?.querySelector('product-form input[name="id"]');
        if (idInput) idInput.value = String(matched.id);

        const flashEntry = container?._flashSale || sectionRoot?._flashSale || null;
        const flashVar = flashEntry && Array.isArray(flashEntry.variants)
          ? flashEntry.variants.find((fv) => String(fv.id) === String(matched.id))
          : null;
        const displayPrice = flashVar ? (flashVar.salePrice ?? matched.price) : matched.price;
        const displayCompare = flashVar ? (flashVar.price ?? matched.compare_at_price) : matched.compare_at_price;

        const priceEl = container?.querySelector('[data-pdp-price]');
        if (priceEl && window.ThemeMoney) {
          priceEl.textContent = window.ThemeMoney.format(displayPrice);
        }

        const compareEl = container?.querySelector('[data-pdp-compare]');
        if (compareEl && window.ThemeMoney) {
          if (displayCompare && Number(displayCompare) > Number(displayPrice)) {
            compareEl.textContent = window.ThemeMoney.format(displayCompare);
            compareEl.hidden = false;
          } else {
            compareEl.hidden = true;
          }
        }

        const skuEl = container?.querySelector('[data-pdp-sku]');
        if (skuEl) {
          skuEl.textContent = matched.sku || '—';
        }

        const stockEl = container?.querySelector('[data-pdp-stock]');
        if (stockEl) {
          if (!stockEl.hasAttribute('aria-live')) stockEl.setAttribute('aria-live', 'polite');
          if (matched.available === false) {
            stockEl.textContent = stockEl.getAttribute('data-soldout-label') || 'Out of stock';
            stockEl.setAttribute('data-stock-state', 'out');
          } else if (
            typeof matched.inventory_quantity === 'number' &&
            matched.inventory_quantity > 0 &&
            matched.inventory_quantity <= Number(stockEl.getAttribute('data-low-threshold') || 5)
          ) {
            stockEl.textContent =
              (stockEl.getAttribute('data-low-label') || 'Low stock:') + ' ' + matched.inventory_quantity;
            stockEl.setAttribute('data-stock-state', 'low');
          } else {
            stockEl.textContent = stockEl.getAttribute('data-instock-label') || 'In stock';
            stockEl.setAttribute('data-stock-state', 'in');
          }
        }

        if (matched.featured_image) {
          const imgSrc =
            typeof matched.featured_image === 'string' ? matched.featured_image : matched.featured_image.src || matched.featured_image.url;
          const mainImg = sectionRoot.querySelector('[data-gallery-main] img');
          if (imgSrc && mainImg) {
            mainImg.src = imgSrc;
            mainImg.setAttribute('data-zoom-src', imgSrc);
          }
        }

        const notifyEl = container?.querySelector('stock-notify');
        if (notifyEl) {
          notifyEl.setAttribute('data-variant-id', String(matched.id));
          notifyEl.hidden = matched.available !== false;
        }

        const addBtn = container?.querySelector('product-form button[type="submit"]');
        if (addBtn) {
          if (!addBtn.dataset.addLabel) addBtn.dataset.addLabel = addBtn.textContent.trim();
          if (matched.available === false) {
            addBtn.setAttribute('disabled', 'disabled');
            addBtn.textContent = addBtn.getAttribute('data-soldout-text') || 'Sold out';
          } else {
            addBtn.removeAttribute('disabled');
            addBtn.textContent = addBtn.dataset.addLabel || addBtn.getAttribute('data-add-text') || 'Add to cart';
          }
        }

        document.dispatchEvent(new CustomEvent('variant:change', { detail: { variant: matched, sectionRoot } }));
      });
    });
  }

  function initProductForms(root) {
    root.querySelectorAll('product-form').forEach((wrap) => {
      if (wrap._pfBound) return;
      wrap._pfBound = true;
      const form = wrap.querySelector('form');
      if (!form) return;
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const formId = form.getAttribute('id');
        const id = form.querySelector('input[name="id"]')?.value;
        const linkedQty = formId ? document.querySelector(`input[name="quantity"][form="${formId}"]`) : null;
        const qtyInput = form.querySelector('input[name="quantity"]') || linkedQty;
        const qty = Number(qtyInput?.value || 1);
        const properties = {};
        const propInputs = [
          ...form.querySelectorAll('input[name^="properties["], select[name^="properties["]'),
          ...(formId ? document.querySelectorAll(`input[name^="properties["][form="${formId}"], select[name^="properties["][form="${formId}"]`) : []),
        ];
        propInputs.forEach((inp) => {
          if ((inp.type === 'radio' || inp.type === 'checkbox') && !inp.checked) return;
          const m = inp.name.match(/^properties\[(.*?)\]$/);
          if (m && inp.value) properties[m[1]] = inp.value;
        });
        const btn = form.querySelector('button[type="submit"]');
        if (!id) return;
        if (btn) {
          btn.setAttribute('disabled', 'disabled');
          btn.setAttribute('data-loading', 'true');
        }
        try {
          await window.ThemeCart.add(id, qty, properties);
          if (wrap.hasAttribute('data-quick-view-form')) {
            window.ThemeOverlay?.close('QuickViewModal');
          }
        } catch (err) {
          window.ThemeToast?.show(err.message, 'danger');
        } finally {
          if (btn) {
            btn.removeAttribute('disabled');
            btn.removeAttribute('data-loading');
          }
        }
      });
    });
  }

  function initCollectionFacets(root) {
    root.querySelectorAll('collection-facets').forEach((el) => {
      if (el._facetBound) return;
      el._facetBound = true;
      const sort = el.querySelector('[data-sort-select]');
      if (sort) {
        sort.addEventListener('change', () => {
          const url = new URL(window.location.href);
          url.searchParams.set('sort_by', sort.value);
          url.searchParams.delete('page');
          window.location.href = url.toString();
        });
      }
      const priceForm = el.querySelector('[data-price-filter-form]');
      if (priceForm) {
        priceForm.addEventListener('submit', (e) => {
          e.preventDefault();
          const url = new URL(window.location.href);
          const minVal = priceForm.querySelector('[data-price-min]')?.value?.trim();
          const maxVal = priceForm.querySelector('[data-price-max]')?.value?.trim();
          if (minVal) url.searchParams.set('filter.v.price.gte', minVal);
          else url.searchParams.delete('filter.v.price.gte');
          if (maxVal) url.searchParams.set('filter.v.price.lte', maxVal);
          else url.searchParams.delete('filter.v.price.lte');
          url.searchParams.delete('page');
          window.location.href = url.toString();
        });
      }
    });
  }

  let flashTimerId = null;
  function paintFlashCountdowns() {
    const els = [...document.querySelectorAll('[data-flash-countdown]')];
    if (els.length === 0) return;
    const now = Date.now();
    els.forEach((el) => {
      const rawEnd = el.getAttribute('data-flash-countdown') || '';
      if (!rawEnd) return;
      const endMs = Date.parse(rawEnd);
      if (Number.isNaN(endMs)) return;
      const diff = Math.max(0, Math.floor((endMs - now) / 1000));
      if (diff === 0) el.setAttribute('data-expired', 'true');
      else el.removeAttribute('data-expired');
      const d = Math.floor(diff / 86400);
      const h = Math.floor((diff % 86400) / 3600);
      const m = Math.floor((diff % 3600) / 60);
      const s = diff % 60;
      const pad = (n) => String(n).padStart(2, '0');
      el.textContent = d > 0 ? `${d}d ${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(h)}:${pad(m)}:${pad(s)}`;
    });
  }

  function initFlashCountdowns() {
    paintFlashCountdowns();
    if (!flashTimerId && document.querySelector('[data-flash-countdown]')) {
      flashTimerId = setInterval(paintFlashCountdowns, 1000);
    }
  }

  const flashCache = new Map();

  function applyFlashSaleToScope(slot, entry) {
    if (!slot || !entry || !entry.isFlashSale || !entry.badge) return;
    const badge = entry.badge;
    const scope =
      slot.closest('[data-pdp-section], [data-product-root], [data-product-card]') ||
      slot.parentElement ||
      document;
    scope._flashSale = entry;

    const flashPrice = Number(badge.flashPrice ?? entry.salePrice);
    const origPrice = Number(badge.originalPrice ?? entry.price);
    const priceEl = scope.querySelector('[data-pdp-price], [data-card-price]');
    const compareEl = scope.querySelector('[data-pdp-compare], [data-card-compare]');
    if (priceEl && Number.isFinite(flashPrice) && window.ThemeMoney) {
      priceEl.textContent = window.ThemeMoney.format(flashPrice);
      priceEl.setAttribute('data-flash-active', 'true');
    }
    if (compareEl && Number.isFinite(origPrice) && origPrice > flashPrice && window.ThemeMoney) {
      compareEl.textContent = window.ThemeMoney.format(origPrice);
      compareEl.hidden = false;
    }

    const badgeEl = slot.querySelector('[data-flash-badge]') || scope.querySelector('[data-flash-badge]');
    if (badgeEl && !badgeEl.textContent.trim()) {
      badgeEl.textContent = badge.campaignName || 'Flash Sale';
    }
    const discEl = slot.querySelector('[data-flash-discount]') || scope.querySelector('[data-flash-discount]');
    if (discEl && Number(badge.discountPercent) > 0) {
      discEl.textContent = `-${Math.round(Number(badge.discountPercent))}%`;
      discEl.hidden = false;
    }

    const cdEl = slot.querySelector('[data-flash-countdown]') || scope.querySelector('[data-flash-countdown]');
    if (cdEl && badge.endsAt) {
      cdEl.setAttribute('data-flash-countdown', String(badge.endsAt));
      cdEl.hidden = false;
    }

    const limit = Number(badge.quantityLimit || 0);
    const sold = Number(badge.soldQuantity || 0);
    const stockEl = slot.querySelector('[data-flash-stock]') || scope.querySelector('[data-flash-stock]');
    const progressEl = slot.querySelector('[data-flash-progress]') || scope.querySelector('[data-flash-progress]');
    if (stockEl) {
      if (limit > 0) {
        stockEl.textContent = `${sold}/${limit}`;
        stockEl.hidden = false;
      } else {
        stockEl.hidden = true;
      }
    }
    if (progressEl) {
      if (limit > 0) {
        const pct = Math.min(100, Math.max(0, Math.round((sold / limit) * 100)));
        progressEl.style.width = `${pct}%`;
        progressEl.hidden = false;
      } else {
        progressEl.hidden = true;
      }
    }

    slot.hidden = false;
    slot.removeAttribute('hidden');
  }

  async function initFlashSales(root) {
    const slots = [...(root.querySelectorAll?.('[data-flash-sale-slot]') || [])];
    if (slots.length === 0) return;

    const missingIds = [];
    for (const slot of slots) {
      const id = (slot.getAttribute('data-flash-sale-slot') || '').trim();
      if (!id) continue;
      if (flashCache.has(id)) {
        const cached = flashCache.get(id);
        if (cached) applyFlashSaleToScope(slot, cached);
      } else if (!missingIds.includes(id)) {
        missingIds.push(id);
      }
    }
    if (missingIds.length === 0) {
      initFlashCountdowns();
      return;
    }

    for (let i = 0; i < missingIds.length; i += 50) {
      const chunk = missingIds.slice(i, i + 50);
      try {
        const res = await fetch(`/api/flash-sale/prices?ids=${encodeURIComponent(chunk.join(','))}`, {
          credentials: 'same-origin',
          cache: 'no-store',
        });
        if (!res.ok) continue;
        const data = await res.json().catch(() => null);
        const prices = (data && data.prices) || {};
        for (const id of chunk) {
          flashCache.set(id, prices[id] || null);
        }
      } catch {
        for (const id of chunk) flashCache.set(id, null);
      }
    }

    let anyActive = false;
    for (const slot of slots) {
      const id = (slot.getAttribute('data-flash-sale-slot') || '').trim();
      const entry = id ? flashCache.get(id) : null;
      if (entry && entry.isFlashSale) {
        applyFlashSaleToScope(slot, entry);
        anyActive = true;
      }
    }
    if (anyActive) initFlashCountdowns();
  }

  function initOfferTiers(root) {
    root.querySelectorAll('[data-offer-tiers]').forEach((wrap) => {
      if (wrap._offerBound) return;
      wrap._offerBound = true;
      const scope = wrap.closest('[data-pdp-section], [data-product-root]') || document;
      const tiers = [...wrap.querySelectorAll('[data-offer-tier]')];
      const syncGiftVisibility = (activeTier) => {
        const activeIdx = activeTier?.getAttribute('data-offer-tier') || '';
        scope.querySelectorAll('[data-gift-select]').forEach((box) => {
          const match = !activeIdx || box.getAttribute('data-gift-select') === activeIdx;
          box.hidden = !match;
          box.querySelectorAll('input, select').forEach((inp) => {
            inp.disabled = !match;
          });
        });
      };
      wrap.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-offer-tier]');
        if (!btn) return;
        tiers.forEach((t) => {
          const on = t === btn;
          t.setAttribute('aria-pressed', on ? 'true' : 'false');
          t.toggleAttribute('data-active', on);
        });
        const qty = Number(btn.getAttribute('data-offer-qty') || 1);
        const price = Number(btn.getAttribute('data-offer-price') || 0);
        const compare = Number(btn.getAttribute('data-offer-compare') || 0);
        const form = scope.querySelector('product-form form');
        const formId = form?.getAttribute('id');
        const qtyInput =
          form?.querySelector('input[name="quantity"]') ||
          (formId ? document.querySelector(`input[name="quantity"][form="${formId}"]`) : null) ||
          scope.querySelector('quantity-input input[name="quantity"]');
        if (qtyInput && Number.isFinite(qty) && qty >= 1) {
          qtyInput.value = String(qty);
          qtyInput.dispatchEvent(new Event('change', { bubbles: true }));
        }
        const priceEl = scope.querySelector('[data-pdp-price]');
        const compareEl = scope.querySelector('[data-pdp-compare]');
        if (priceEl && price > 0 && window.ThemeMoney) {
          priceEl.textContent = window.ThemeMoney.format(price);
        }
        if (compareEl && window.ThemeMoney) {
          if (compare > price) {
            compareEl.textContent = window.ThemeMoney.format(compare);
            compareEl.hidden = false;
          } else {
            compareEl.hidden = true;
          }
        }
        syncGiftVisibility(btn);
      });
      const initial = tiers.find((t) => t.getAttribute('aria-pressed') === 'true') || tiers[0] || null;
      if (initial) syncGiftVisibility(initial);
    });
  }

  function initPredictiveSearch(root) {
    root.querySelectorAll('predictive-search').forEach((el) => {
      if (el._psBound) return;
      el._psBound = true;
      const input = el.querySelector('input[type="search"]');
      const results = el.querySelector('[data-predictive-results]');
      if (!input || !results) return;
      let timer = null;
      input.addEventListener('input', () => {
        clearTimeout(timer);
        const q = input.value.trim();
        if (q.length < 2) {
          results.innerHTML = '';
          return;
        }
        timer = setTimeout(async () => {
          try {
            const res = await fetch(`/search/suggest?q=${encodeURIComponent(q)}&section_id=predictive-search`);
            if (res.ok) results.innerHTML = await res.text();
          } catch {}
        }, 220);
      });
    });
  }

  function initStorefrontForms(root) {
    root.querySelectorAll('storefront-form form').forEach((form) => {
      if (form._sfBound) return;
      form._sfBound = true;
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const status = form.querySelector('[data-form-status]');
        const btn = form.querySelector('button[type="submit"]');
        const action = form.getAttribute('action') || '/contact';
        if (btn) {
          btn.setAttribute('disabled', 'disabled');
          btn.setAttribute('data-loading', 'true');
        }
        try {
          const payload = new URLSearchParams();
          new FormData(form).forEach((val, key) => {
            if (typeof val === 'string') payload.append(key, val);
          });
          const res = await fetch(action, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              Accept: 'application/json',
              'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
            },
            body: payload.toString(),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.error || data.message || 'Submission failed');
          if (status) {
            status.textContent = form.dataset.successMessage || form.dataset.successMsg || 'Submitted successfully.';
            status.setAttribute('role', 'status');
            status.setAttribute('aria-live', 'polite');
            status.setAttribute('data-status-state', 'success');
            status.hidden = false;
          }
          window.ThemeBus?.emit('lead:submitted', { payload: Object.fromEntries(new FormData(form)) });
          form.reset();
        } catch (err) {
          if (status) {
            status.textContent = err.message;
            status.setAttribute('role', 'alert');
            status.setAttribute('aria-live', 'assertive');
            status.setAttribute('data-status-state', 'error');
            status.hidden = false;
          }
        } finally {
          if (btn) {
            btn.removeAttribute('disabled');
            btn.removeAttribute('data-loading');
          }
        }
      });
    });
  }

  function initArticleUnlock(root) {
    root.querySelectorAll('article-unlock').forEach((el) => {
      if (el._unlockBound) return;
      el._unlockBound = true;
      const form = el.querySelector('[data-unlock-form]');
      const input = el.querySelector('[data-unlock-input]');
      const errEl = el.querySelector('[data-unlock-error]');
      const btn = el.querySelector('[data-unlock-submit]');
      const slug = el.getAttribute('data-slug') || '';
      if (!form || !input || !slug) return;
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (errEl) errEl.setAttribute('hidden', '');
        if (btn) {
          btn.setAttribute('disabled', 'disabled');
          btn.setAttribute('data-loading', 'true');
        }
        try {
          const res = await fetch(`/api/posts/${encodeURIComponent(slug)}/unlock`, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ password: input.value }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.error || 'Incorrect password.');
          window.location.reload();
        } catch (err) {
          if (errEl) {
            errEl.textContent = (err && err.message) || 'Incorrect password.';
            errEl.removeAttribute('hidden');
          }
        } finally {
          if (btn) {
            btn.removeAttribute('disabled');
            btn.removeAttribute('data-loading');
          }
        }
      });
    });
  }

  function initStockNotify(root) {
    root.querySelectorAll('stock-notify').forEach((el) => {
      if (el._snBound) return;
      el._snBound = true;
      const form = el.querySelector('[data-stock-notify-form]');
      const emailEl = el.querySelector('[data-stock-email]');
      const statusEl = el.querySelector('[data-stock-status]');
      const btn = el.querySelector('[data-stock-submit]');
      const productId = el.getAttribute('data-product-id') || '';
      if (!form || !emailEl || !productId) return;
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const variantId = el.getAttribute('data-variant-id') || undefined;
        if (statusEl) statusEl.setAttribute('hidden', '');
        if (btn) {
          btn.setAttribute('disabled', 'disabled');
          btn.setAttribute('data-loading', 'true');
        }
        try {
          const res = await fetch('/api/storefront/stock-notification', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ productId, variantId, email: emailEl.value.trim() }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.message || 'Could not subscribe.');
          if (statusEl) {
            statusEl.textContent = data.message || 'We will notify you when back in stock.';
            statusEl.removeAttribute('hidden');
          }
          form.reset();
        } catch (err) {
          if (statusEl) {
            statusEl.textContent = (err && err.message) || 'Could not subscribe.';
            statusEl.removeAttribute('hidden');
          }
        } finally {
          if (btn) {
            btn.removeAttribute('disabled');
            btn.removeAttribute('data-loading');
          }
        }
      });
    });
  }

  function paintWishlistButtons(ids) {
    const normalized = Array.isArray(ids) ? ids.map(String) : [];
    const set = new Set(normalized);
    window._osWishlistIds = [...set];
    document.querySelectorAll('[data-wishlist-toggle]').forEach((btn) => {
      const pid = btn.getAttribute('data-product-id');
      const active = pid ? set.has(String(pid)) : false;
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      btn.setAttribute('data-wishlisted', active ? 'true' : 'false');
    });
    document.querySelectorAll('[data-wishlist-count]').forEach((badge) => {
      badge.textContent = String(set.size);
      badge.hidden = set.size === 0;
    });
  }

  window.ThemeWishlist = {
    apply: paintWishlistButtons,
    getIds: () => window._osWishlistIds || [],
  };

  async function initWishlist() {
    if (!hasCustomerHintCookie()) {
      paintWishlistButtons([]);
      return;
    }
    if (Array.isArray(window._osCustomerData?.wishlist)) {
      paintWishlistButtons(window._osCustomerData.wishlist);
      return;
    }
    if (window._osCustomerFetchPromise) {
      const data = await window._osCustomerFetchPromise.catch(() => null);
      if (data && data.authenticated && Array.isArray(data.wishlist)) {
        paintWishlistButtons(data.wishlist);
      }
      return;
    }
    if (window._osWishlistSynced) {
      paintWishlistButtons(window._osWishlistIds || []);
      return;
    }
    window._osWishlistSynced = true;
    try {
      const res = await fetch('/api/customer/wishlist', { credentials: 'same-origin' });
      const data = await res.json().catch(() => null);
      if (data && data.authenticated && Array.isArray(data.items)) {
        paintWishlistButtons(data.items);
      }
    } catch {}
  }

  function collectProductProperties(mainForm) {
    const props = {};
    if (!mainForm) return props;
    const formId = mainForm.getAttribute('id');
    const propInputs = [
      ...mainForm.querySelectorAll('input[name^="properties["], select[name^="properties["]'),
      ...(formId
        ? document.querySelectorAll(`input[name^="properties["][form="${formId}"], select[name^="properties["][form="${formId}"]`)
        : []),
    ];
    propInputs.forEach((inp) => {
      if ((inp.type === 'radio' || inp.type === 'checkbox') && !inp.checked) return;
      const m = inp.name.match(/^properties\[(.*?)\]$/);
      if (m && inp.value) props[m[1]] = inp.value;
    });
    return props;
  }

  function initStickyCart(root) {
    root.querySelectorAll('[data-sticky-cart]').forEach((bar) => {
      if (bar._stickyCartBound || bar.hasAttribute('hidden')) return;
      bar._stickyCartBound = true;

      const mainSection = document.querySelector('[data-pdp-section]');
      const mainForm = mainSection?.querySelector('product-form form') || document.querySelector('product-form form');
      const mainBuyBtn = mainForm?.querySelector('button[type="submit"]');
      const mainQtyInput = (() => {
        const formId = mainForm?.getAttribute('id');
        return (
          mainForm?.querySelector('input[name="quantity"]') ||
          (formId ? document.querySelector(`input[name="quantity"][form="${formId}"]`) : null) ||
          mainSection?.querySelector('quantity-input input[name="quantity"]')
        );
      })();

      const variantSelect = bar.querySelector('[data-sticky-variant]');
      const stickyQtyInput = bar.querySelector('[data-sticky-qty]');
      const addBtn = bar.querySelector('[data-sticky-add]');
      const addLabel = bar.querySelector('[data-sticky-add-label]');
      const buyBtn = bar.querySelector('[data-sticky-buy-now]');
      const buyLabel = bar.querySelector('[data-sticky-buy-label]');
      const priceEl = bar.querySelector('[data-sticky-price]');
      const compareEl = bar.querySelector('[data-sticky-compare]');
      const imgEl = bar.querySelector('[data-sticky-img]');

      const alwaysVisible = bar.getAttribute('data-always-visible') === 'true';

      const setBarVisible = (visible) => {
        if (visible) {
          bar.setAttribute('data-visible', 'true');
          bar.setAttribute('aria-hidden', 'false');
          bar.inert = false;
        } else {
          bar.removeAttribute('data-visible');
          bar.setAttribute('aria-hidden', 'true');
          bar.inert = true;
        }
        const anyVisible = Boolean(document.querySelector('[data-sticky-cart][data-visible="true"]'));
        if (anyVisible) document.body.setAttribute('data-sticky-cart-visible', 'true');
        else document.body.removeAttribute('data-sticky-cart-visible');
      };

      if (alwaysVisible) {
        setBarVisible(true);
      } else {
        const anchor = mainBuyBtn || mainForm || mainSection;
        const syncScrollVisibility = () => {
          if (!anchor) return;
          const stickyHeader = document.querySelector('[data-sticky-header]');
          const headerVisible =
            stickyHeader &&
            stickyHeader.getAttribute('data-sticky-header') !== 'none' &&
            stickyHeader.getAttribute('data-sticky-hidden') !== 'true';
          const headerBottom = headerVisible ? Math.max(0, stickyHeader.getBoundingClientRect().bottom) : 0;
          const rect = anchor.getBoundingClientRect();
          setBarVisible(rect.bottom <= headerBottom);
        };
        if (anchor && 'IntersectionObserver' in window) {
          const io = new IntersectionObserver(syncScrollVisibility, { threshold: [0, 0.1, 1] });
          io.observe(anchor);
        }
        window.addEventListener('scroll', syncScrollVisibility, { passive: true });
        window.addEventListener('resize', syncScrollVisibility, { passive: true });
        syncScrollVisibility();
      }

      const getQty = () => {
        const raw = stickyQtyInput?.value || mainQtyInput?.value || '1';
        const val = parseInt(raw, 10);
        return Number.isFinite(val) && val > 0 ? val : 1;
      };

      const getActiveVariantId = () =>
        variantSelect?.value ||
        mainForm?.querySelector('input[name="id"]')?.value ||
        addBtn?.getAttribute('data-variant-id') ||
        buyBtn?.getAttribute('data-variant-id') ||
        bar.getAttribute('data-product-id') ||
        '';

      const syncStickyDisplay = (variantData) => {
        if (!variantData) return;
        const available = variantData.available !== false && variantData.available !== 'false';
        if (addBtn) {
          addBtn.disabled = !available;
          addBtn.setAttribute('data-variant-id', String(variantData.id || ''));
          if (addLabel) {
            addLabel.textContent = available
              ? addBtn.getAttribute('data-add-text') || 'Add to cart'
              : addBtn.getAttribute('data-soldout-text') || 'Sold out';
          }
        }
        if (buyBtn) {
          buyBtn.disabled = !available;
          buyBtn.setAttribute('data-variant-id', String(variantData.id || ''));
          if (buyLabel) {
            buyLabel.textContent = available
              ? buyBtn.getAttribute('data-buy-text') || 'Buy now'
              : buyBtn.getAttribute('data-soldout-text') || 'Sold out';
          }
        }
        if (priceEl && variantData.price != null && window.ThemeMoney) {
          priceEl.textContent = window.ThemeMoney.format(variantData.price);
        }
        if (compareEl && window.ThemeMoney) {
          const cmp = Number(variantData.compare_at_price || 0);
          const pr = Number(variantData.price || 0);
          if (cmp > pr) {
            compareEl.textContent = window.ThemeMoney.format(cmp);
            compareEl.hidden = false;
          } else {
            compareEl.hidden = true;
          }
        }
        if (imgEl && variantData.imageSrc) {
          imgEl.src = variantData.imageSrc;
        }
      };

      if (stickyQtyInput && mainQtyInput) {
        stickyQtyInput.addEventListener('change', () => {
          const v = String(getQty());
          stickyQtyInput.value = v;
          if (mainQtyInput.value !== v) {
            mainQtyInput.value = v;
            mainQtyInput.dispatchEvent(new Event('change', { bubbles: true }));
          }
        });
        mainQtyInput.addEventListener('change', () => {
          if (stickyQtyInput.value !== mainQtyInput.value) {
            stickyQtyInput.value = mainQtyInput.value;
          }
        });
      }

      if (variantSelect) {
        variantSelect.addEventListener('change', () => {
          const opt = variantSelect.options[variantSelect.selectedIndex];
          if (!opt) return;
          const optsRaw = opt.getAttribute('data-options') || '';
          const optValues = optsRaw ? optsRaw.split('||') : [];
          const picker = mainSection?.querySelector('variant-picker');
          if (picker && optValues.length > 0) {
            const groups = [...picker.querySelectorAll('[data-option-group]')];
            let matchedRadio = false;
            groups.forEach((grp, idx) => {
              const targetVal = optValues[idx];
              if (!targetVal) return;
              const radio = [...grp.querySelectorAll('input[type="radio"]')].find((r) => r.value === targetVal);
              if (radio && !radio.checked) {
                radio.checked = true;
                matchedRadio = true;
              }
            });
            if (matchedRadio) {
              picker.dispatchEvent(new Event('change', { bubbles: true }));
            }
          }
          const mainIdInput = mainForm?.querySelector('input[name="id"]');
          if (mainIdInput) mainIdInput.value = opt.value;

          syncStickyDisplay({
            id: opt.value,
            available: opt.getAttribute('data-available') !== 'false' && !opt.disabled,
            price: Number(opt.getAttribute('data-price-raw') || 0),
            compare_at_price: Number(opt.getAttribute('data-compare-raw') || 0),
            imageSrc: opt.getAttribute('data-image-src') || '',
          });
        });
      }

      document.addEventListener('variant:change', (e) => {
        const variant = e.detail?.variant;
        if (!variant) return;
        if (variantSelect && String(variantSelect.value) !== String(variant.id)) {
          variantSelect.value = String(variant.id);
        }
        const imgSrc =
          typeof variant.featured_image === 'string'
            ? variant.featured_image
            : variant.featured_image?.src || variant.featured_image?.url || '';
        syncStickyDisplay({
          id: variant.id,
          available: variant.available !== false,
          price: variant.price,
          compare_at_price: variant.compare_at_price,
          imageSrc: imgSrc,
        });
      });

      const handleAction = async (btn, redirectCheckout) => {
        const variantId = getActiveVariantId();
        if (!variantId || !window.ThemeCart) return;
        btn.setAttribute('disabled', 'disabled');
        btn.setAttribute('data-loading', 'true');
        try {
          const props = collectProductProperties(mainForm);
          await window.ThemeCart.add(variantId, getQty(), props, { openDrawer: !redirectCheckout });
          if (redirectCheckout) {
            window.location.href = bar.getAttribute('data-checkout-url') || '/checkout';
          }
        } catch (err) {
          window.ThemeToast?.show(err?.message || 'Could not add item to cart.', 'danger');
        } finally {
          btn.removeAttribute('disabled');
          btn.removeAttribute('data-loading');
        }
      };

      addBtn?.addEventListener('click', () => void handleAction(addBtn, false));
      buyBtn?.addEventListener('click', () => void handleAction(buyBtn, true));
    });
  }

  function initPaginationLoaders(root) {
    root.querySelectorAll('[data-pagination-loader]').forEach((loader) => {
      if (loader._pagBound) return;
      loader._pagBound = true;

      const mode = loader.getAttribute('data-pagination-mode') || 'numbered';
      const maxAutoLoads = Math.max(0, Number(loader.getAttribute('data-lazy-steps') || 0));
      const sectionEl = loader.closest('[data-section-type], section') || loader.parentElement;
      const grid = sectionEl?.querySelector('[data-paginated-grid]') || document.querySelector('[data-paginated-grid]');
      const triggerBtn = loader.querySelector('[data-pagination-trigger]');
      const labelEl = loader.querySelector('[data-pagination-label]');
      const progressEl = loader.querySelector('[data-pagination-progress]');
      const batchTemplate = loader.querySelector('template[data-lazy-batch-items]');
      if (!grid) return;

      let loading = false;
      let autoLoadsDone = 0;
      let observer = null;

      const loadNextPage = async (isAuto = false) => {
        if (loading) return;
        if (isAuto && mode === 'infinite' && maxAutoLoads > 0 && autoLoadsDone >= maxAutoLoads) {
          observer?.disconnect();
          return;
        }

        if (batchTemplate) {
          const batchSize = Math.max(1, Number(loader.getAttribute('data-batch-size') || 4));
          const remaining = [...batchTemplate.content.children];
          if (remaining.length === 0) {
            triggerBtn?.remove();
            observer?.disconnect();
            return;
          }
          remaining.slice(0, batchSize).forEach((child) => {
            child.setAttribute('data-revealed', 'true');
            grid.appendChild(child);
          });
          window.ThemeAutoMount?.mount(grid);
          if (isAuto) autoLoadsDone += 1;

          const totalItems = Number(loader.getAttribute('data-total-items') || 0);
          if (progressEl && totalItems > 0) {
            if (!progressEl.hasAttribute('aria-live')) progressEl.setAttribute('aria-live', 'polite');
            progressEl.textContent = `Showing ${Math.min(grid.children.length, totalItems)} of ${totalItems}`;
          }
          if (batchTemplate.content.children.length === 0) {
            const wasFocused = triggerBtn && document.activeElement === triggerBtn;
            triggerBtn?.remove();
            observer?.disconnect();
            if (wasFocused) {
              const target = grid.children[grid.children.length - Math.min(batchSize, remaining.length)] || progressEl || grid;
              target?.setAttribute?.('tabindex', '-1');
              target?.focus?.({ preventScroll: true });
            }
          } else if (mode === 'infinite' && maxAutoLoads > 0 && autoLoadsDone >= maxAutoLoads) {
            observer?.disconnect();
          }
          return;
        }

        const nextUrl = (loader.getAttribute('data-next-url') || '').trim();
        if (!nextUrl) return;
        loading = true;
        if (triggerBtn) {
          triggerBtn.setAttribute('disabled', 'disabled');
          triggerBtn.setAttribute('data-loading', 'true');
          if (labelEl) labelEl.textContent = triggerBtn.getAttribute('data-loading-label') || 'Loading...';
        }
        try {
          const res = await fetch(nextUrl, { credentials: 'same-origin' });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const html = await res.text();
          const doc = new DOMParser().parseFromString(html, 'text/html');
          const secType = sectionEl?.getAttribute('data-section-type');
          const nextSection = secType ? doc.querySelector(`[data-section-type="${secType}"]`) : null;
          const nextGrid = nextSection?.querySelector('[data-paginated-grid]') || doc.querySelector('[data-paginated-grid]');
          const nextLoader = nextSection?.querySelector('[data-pagination-loader]') || doc.querySelector('[data-pagination-loader]');

          if (nextGrid) {
            const added = [...nextGrid.children];
            added.forEach((child) => {
              child.setAttribute('data-revealed', 'true');
              grid.appendChild(child);
            });
            window.ThemeAutoMount?.mount(grid);
          }

          if (isAuto) autoLoadsDone += 1;

          const upcomingUrl =
            nextLoader?.getAttribute('data-next-url') ||
            nextSection?.querySelector('a[rel="next"]')?.getAttribute('href') ||
            '';
          loader.setAttribute('data-next-url', upcomingUrl);
          const nextPageNum = nextLoader?.getAttribute('data-current-page');
          const totalPages = loader.getAttribute('data-total-pages');
          if (progressEl && nextPageNum && totalPages) {
            progressEl.textContent = `Page ${nextPageNum} of ${totalPages}`;
          }

          if (!upcomingUrl) {
            const wasFocused = triggerBtn && document.activeElement === triggerBtn;
            triggerBtn?.remove();
            observer?.disconnect();
            if (wasFocused) {
              const target = progressEl || grid.lastElementChild || grid;
              target?.setAttribute?.('tabindex', '-1');
              target?.focus?.({ preventScroll: true });
            }
          } else if (mode === 'infinite' && maxAutoLoads > 0 && autoLoadsDone >= maxAutoLoads) {
            observer?.disconnect();
          }
        } catch (err) {
          window.ThemeToast?.show(err?.message || 'Could not load more items.', 'danger');
        } finally {
          loading = false;
          if (triggerBtn && loader.getAttribute('data-next-url')) {
            triggerBtn.removeAttribute('disabled');
            triggerBtn.removeAttribute('data-loading');
            if (labelEl) labelEl.textContent = triggerBtn.getAttribute('data-load-label') || 'Load more';
          }
        }
      };

      triggerBtn?.addEventListener('click', () => void loadNextPage(false));

      if (mode === 'infinite' && 'IntersectionObserver' in window) {
        observer = new IntersectionObserver(
          (entries) => {
            if (entries.some((entry) => entry.isIntersecting)) {
              void loadNextPage(true);
            }
          },
          { rootMargin: '240px 0px' },
        );
        observer.observe(loader);
      }
    });
  }

  window.ThemeAutoMount?.register((root) => {
    initStickyHeader();
    initHeaderMenus(root);
    initQuantityInputs(root);
    initProductGalleries(root);
    initVariantPickers(root);
    initProductForms(root);
    initStickyCart(root);
    initCollectionFacets(root);
    initPaginationLoaders(root);
    initPredictiveSearch(root);
    initStorefrontForms(root);
    initArticleUnlock(root);
    initStockNotify(root);
    initWishlist();
    initFlashCountdowns();
    void initFlashSales(root);
    initOfferTiers(root);
    root.querySelectorAll('[data-locale-select]').forEach((sel) => {
      if (sel._locBound) return;
      sel._locBound = true;
      sel.addEventListener('change', () => sel.form?.submit());
    });
    root.querySelectorAll('[data-tabs-root]').forEach((tabs) => {
      if (tabs._tabsBound) return;
      tabs._tabsBound = true;
      const triggers = [...tabs.querySelectorAll('[data-tab-trigger]')];
      const panels = [...tabs.querySelectorAll('[data-tab-panel]')];
      if (!triggers.length) return;

      const tablist = triggers[0].closest('[role="tablist"]') || triggers[0].parentElement;
      if (tablist && !tablist.hasAttribute('role')) tablist.setAttribute('role', 'tablist');

      const activate = (btn, moveFocus = false) => {
        const targetId = btn.getAttribute('data-tab-trigger');
        triggers.forEach((t) => {
          const active = t === btn;
          t.setAttribute('role', 'tab');
          t.setAttribute('aria-selected', active ? 'true' : 'false');
          t.setAttribute('data-active', active ? 'true' : 'false');
          t.tabIndex = active ? 0 : -1;
        });
        panels.forEach((p) => {
          p.setAttribute('role', 'tabpanel');
          p.hidden = p.getAttribute('data-tab-panel') !== targetId;
        });
        if (moveFocus) btn.focus();
      };

      triggers.forEach((btn, idx) => {
        const targetId = btn.getAttribute('data-tab-trigger');
        const panel = panels.find((p) => p.getAttribute('data-tab-panel') === targetId);
        if (!btn.id) btn.id = `tab-${targetId || idx}-${Math.random().toString(36).slice(2, 6)}`;
        if (panel) {
          if (!panel.id) panel.id = `tabpanel-${targetId || idx}-${Math.random().toString(36).slice(2, 6)}`;
          btn.setAttribute('aria-controls', panel.id);
          panel.setAttribute('aria-labelledby', btn.id);
        }
        const isInitialActive = btn.getAttribute('aria-selected') === 'true' || idx === 0;
        if (isInitialActive && !triggers.some((t, i) => i < idx && t.getAttribute('aria-selected') === 'true')) {
          activate(btn, false);
        }
        btn.addEventListener('click', () => activate(btn, false));
        btn.addEventListener('keydown', (e) => {
          let nextIdx = idx;
          if (e.key === 'ArrowRight') nextIdx = (idx + 1) % triggers.length;
          else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + triggers.length) % triggers.length;
          else if (e.key === 'Home') nextIdx = 0;
          else if (e.key === 'End') nextIdx = triggers.length - 1;
          else return;
          e.preventDefault();
          activate(triggers[nextIdx], true);
        });
      });
    });
  });

  let quickViewController = null;

  async function openQuickView(trigger) {
    const productUrl = trigger.getAttribute('data-quick-view-url');
    const modal = document.getElementById('QuickViewModal');
    if (!productUrl || !modal) return;

    const skeletonEl = modal.querySelector('[data-quick-view-skeleton]');
    const bodyEl = modal.querySelector('[data-quick-view-body]');
    if (!bodyEl) return;

    if (quickViewController) {
      quickViewController.abort();
    }
    quickViewController = new AbortController();
    const signal = quickViewController.signal;

    bodyEl.innerHTML = '';
    bodyEl.setAttribute('hidden', '');
    skeletonEl?.removeAttribute('hidden');
    window.ThemeOverlay?.open('QuickViewModal');

    trigger.setAttribute('data-loading', 'true');
    try {
      const sep = productUrl.includes('?') ? '&' : '?';
      const res = await fetch(`${productUrl}${sep}section_id=quick-view`, {
        credentials: 'same-origin',
        signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const html = await res.text();
      if (!html.trim()) throw new Error('Empty quick view response');
      if (signal.aborted) return;

      bodyEl.innerHTML = html;
      skeletonEl?.setAttribute('hidden', '');
      bodyEl.removeAttribute('hidden');
      window.ThemeAutoMount?.mount(bodyEl);
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      window.ThemeOverlay?.close('QuickViewModal');
      window.ThemeToast?.show('Could not load product preview.', 'danger');
    } finally {
      trigger.removeAttribute('data-loading');
    }
  }

  document.addEventListener('click', async (e) => {
    const qvTrigger = e.target.closest('[data-quick-view-trigger]');
    if (qvTrigger) {
      e.preventDefault();
      e.stopPropagation();
      openQuickView(qvTrigger);
      return;
    }

    const quickBtn = e.target.closest('[data-quick-add]');
    if (quickBtn) {
      const id = quickBtn.getAttribute('data-quick-add');
      if (!id) return;
      quickBtn.setAttribute('disabled', 'disabled');
      quickBtn.setAttribute('data-loading', 'true');
      try {
        await window.ThemeCart.add(id, 1);
      } catch (err) {
        window.ThemeToast?.show(err.message, 'danger');
      } finally {
        quickBtn.removeAttribute('disabled');
        quickBtn.removeAttribute('data-loading');
      }
      return;
    }

    const wishlistBtn = e.target.closest('[data-wishlist-toggle]');
    if (wishlistBtn) {
      e.preventDefault();
      if (!hasCustomerHintCookie()) {
        window.location.href = resolveLoginRedirectUrl();
        return;
      }
      const productId = wishlistBtn.getAttribute('data-product-id');
      if (!productId) return;
      try {
        const res = await fetch('/api/customer/wishlist', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ action: 'toggle', productId }),
        });
        const data = await res.json().catch(() => null);
        if (res.status === 401 || !data || data.authenticated === false) {
          clearCustomerHintCookie();
          window.location.href = resolveLoginRedirectUrl();
          return;
        }
        if (Array.isArray(data.items)) {
          paintWishlistButtons(data.items);
          if (window._osCustomerData) window._osCustomerData.wishlist = data.items;
        }
        if (data.inWishlist === false) {
          const wishRoot = wishlistBtn.closest('[data-account-wishlist]');
          if (wishRoot) {
            wishlistBtn.closest('[data-wishlist-item]')?.remove();
            const listEl = wishRoot.querySelector('[data-account-wishlist-items]');
            const emptyEl = wishRoot.querySelector('[data-account-wishlist-empty]');
            if (listEl && listEl.querySelectorAll('[data-wishlist-item]').length === 0) {
              listEl.hidden = true;
              emptyEl?.removeAttribute('hidden');
            }
          }
        }
        window.ThemeToast?.show(data.inWishlist ? 'Saved to wishlist' : 'Removed from wishlist');
      } catch {}
      return;
    }

    const copyBtn = e.target.closest('[data-copy-text]');
    if (copyBtn) {
      e.preventDefault();
      const txt = copyBtn.getAttribute('data-copy-text');
      if (txt) {
        let copied = false;
        if (navigator.clipboard?.writeText) {
          try {
            await navigator.clipboard.writeText(txt);
            copied = true;
          } catch {}
        }
        if (!copied) {
          try {
            const ta = document.createElement('textarea');
            ta.value = txt;
            ta.setAttribute('readonly', '');
            ta.style.cssText = 'position:fixed;left:-9999px;opacity:0;';
            document.body.appendChild(ta);
            ta.select();
            copied = document.execCommand('copy');
            ta.remove();
          } catch {}
        }
        if (copied) {
          copyBtn.setAttribute('data-copied', 'true');
          setTimeout(() => copyBtn.removeAttribute('data-copied'), 1800);
          window.ThemeToast?.show('Copied to clipboard');
        }
      }
      return;
    }

    const shareBtn = e.target.closest('[data-share-trigger]');
    if (shareBtn) {
      e.preventDefault();
      const shareUrl = shareBtn.getAttribute('data-share-url') || window.location.href;
      const shareTitle = shareBtn.getAttribute('data-share-title') || document.title;
      try {
        if (navigator.share) {
          await navigator.share({ title: shareTitle, url: shareUrl });
        } else if (navigator.clipboard) {
          await navigator.clipboard.writeText(shareUrl);
          window.ThemeToast?.show('Link copied');
        }
      } catch {}
    }
  });
})();
