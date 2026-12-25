/**
 * OpenSale Base Theme — Pure W3C data-attribute UI Overlay Controls (assets/plugin-ui.js)
 */
(function () {
  function shouldLockScroll(el) {
    if (!el) return false;
    if (el.getAttribute('data-panel-style') === 'popover' && el.getAttribute('data-overlay') === 'popover') {
      return window.innerWidth < 640;
    }
    return true;
  }

  function syncBodyLock() {
    const active = [...document.querySelectorAll('[data-overlay][data-open="true"]')];
    const needLock = active.some(shouldLockScroll);
    document.documentElement.toggleAttribute('data-scroll-locked', needLock);
  }

  function isModalOverlay(el) {
    return el && !(el.getAttribute('data-panel-style') === 'popover' && el.getAttribute('data-overlay') === 'popover');
  }

  function getFocusableElements(container) {
    return [...container.querySelectorAll(
      'a[href], button:not(:disabled), input:not([type="hidden"]):not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
    )].filter((node) => !node.hasAttribute('hidden') && !node.closest('[hidden], [inert], [aria-hidden="true"]'));
  }

  function ensureOverlayAria(el) {
    if (!el || !isModalOverlay(el)) return;
    const panel = el.querySelector('[data-overlay-panel]');
    if (panel) {
      if (!panel.hasAttribute('role')) panel.setAttribute('role', 'dialog');
      if (!panel.hasAttribute('aria-modal')) panel.setAttribute('aria-modal', 'true');
    } else if (!el.hasAttribute('role')) {
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-modal', 'true');
    }
  }

  function setOverlayOpen(el, open) {
    if (!el) return;
    if (el._focusTimer) {
      clearTimeout(el._focusTimer);
      el._focusTimer = null;
    }
    if (el._openRaf) {
      cancelAnimationFrame(el._openRaf);
      el._openRaf = null;
    }
    if (el._closeTimer) {
      clearTimeout(el._closeTimer);
      el._closeTimer = null;
    }

    ensureOverlayAria(el);

    if (open) {
      if (!el.hasAttribute('data-open') && document.activeElement && !el.contains(document.activeElement)) {
        el._previousFocus = document.activeElement;
      }
      el.inert = false;
      el.setAttribute('aria-hidden', 'false');
      el.setAttribute('data-opening', 'true');
      const panel = el.querySelector('[data-overlay-panel]') || el;
      void getComputedStyle(panel).transform;
      el._openRaf = requestAnimationFrame(() => {
        el._openRaf = requestAnimationFrame(() => {
          el.setAttribute('data-open', 'true');
          syncBodyLock();
          const focusTarget = getFocusableElements(panel)[0];
          if (focusTarget) {
            el._focusTimer = setTimeout(() => {
              try {
                focusTarget.focus({ preventScroll: true });
              } catch {}
            }, 280);
          }
        });
      });
    } else {
      const wasFocusedInside = el.contains(document.activeElement);
      el.removeAttribute('data-open');
      el.setAttribute('aria-hidden', 'true');
      el.inert = true;
      syncBodyLock();
      el._closeTimer = setTimeout(() => {
        if (el.getAttribute('data-open') !== 'true') {
          el.removeAttribute('data-opening');
        }
      }, 280);
      if (wasFocusedInside && el._previousFocus && typeof el._previousFocus.focus === 'function') {
        try {
          el._previousFocus.focus({ preventScroll: true });
        } catch {}
      }
      el._previousFocus = null;
    }
  }

  function createSvgEl(pathD, extraAttrs = {}) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    Object.entries(extraAttrs).forEach(([k, v]) => svg.setAttribute(k, v));
    const paths = Array.isArray(pathD) ? pathD : [pathD];
    paths.forEach((d) => {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', d);
      svg.appendChild(path);
    });
    return svg;
  }

  function enhanceFileInputs(root) {
    root.querySelectorAll('input[type="file"]').forEach((input) => {
      if (
        input._uiFileBound ||
        input.hasAttribute('data-native-file') ||
        input.hasAttribute('hidden') ||
        input.hasAttribute('data-sr-only') ||
        input.hasAttribute('data-chat-file') ||
        input.closest('[data-file-dropzone]')
      ) {
        return;
      }
      input._uiFileBound = true;

      const wrapper = document.createElement('div');
      wrapper.setAttribute('data-file-dropzone', 'true');
      const parent = input.parentNode;
      if (!parent) return;

      const ctaLabel =
        parent.querySelector('[data-upload-cta]')?.textContent?.trim() || 'Choose files';
      const hintLabel =
        parent.querySelector('[data-upload-hint]')?.textContent?.trim() || 'Click or drag media here';

      parent.insertBefore(wrapper, input);
      input.setAttribute('data-sr-only', '');
      wrapper.appendChild(input);

      const area = document.createElement('div');
      area.setAttribute('data-dropzone-area', '');

      const iconBox = document.createElement('span');
      iconBox.setAttribute('data-dropzone-icon', '');
      iconBox.setAttribute('aria-hidden', 'true');
      const uploadIconTpl = parent.querySelector('template[data-dropzone-icon]') || document.querySelector('template[data-dropzone-icon]');
      if (uploadIconTpl?.content) {
        iconBox.appendChild(uploadIconTpl.content.cloneNode(true));
      } else {
        iconBox.appendChild(
          createSvgEl([
            'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4',
            'M17 8l-5-5-5 5',
            'M12 3v12',
          ], { width: '18', height: '18' }),
        );
      }

      const btnEl = document.createElement('button');
      btnEl.type = 'button';
      btnEl.setAttribute('data-dropzone-cta', '');
      btnEl.textContent = ctaLabel;

      const hintEl = document.createElement('span');
      hintEl.setAttribute('data-dropzone-hint', '');
      hintEl.setAttribute('role', 'status');
      hintEl.setAttribute('aria-live', 'polite');
      hintEl.textContent = hintLabel;

      area.append(iconBox, btnEl, hintEl);

      const previews = document.createElement('div');
      previews.setAttribute('data-dropzone-previews', '');
      previews.hidden = true;

      wrapper.append(area, previews);

      const syncPreviews = () => {
        const files = input.files ? Array.from(input.files).slice(0, 5) : [];
        previews.innerHTML = '';
        if (files.length === 0) {
          previews.hidden = true;
          hintEl.textContent = hintLabel;
          return;
        }
        previews.hidden = false;
        hintEl.textContent = `${files.length} file${files.length > 1 ? 's' : ''} selected`;
        files.forEach((f) => {
          const item = document.createElement('div');
          item.setAttribute('data-dropzone-thumb', '');
          if (f.type && f.type.startsWith('image/')) {
            const img = document.createElement('img');
            img.alt = f.name;
            img.src = URL.createObjectURL(f);
            img.onload = () => URL.revokeObjectURL(img.src);
            item.appendChild(img);
          } else {
            const box = document.createElement('div');
            box.setAttribute('data-dropzone-file-label', '');
            box.textContent = f.name;
            item.appendChild(box);
          }
          previews.appendChild(item);
        });
      };

      area.addEventListener('click', (e) => {
        e.preventDefault();
        input.click();
      });
      area.addEventListener('dragover', (e) => {
        e.preventDefault();
        area.setAttribute('data-dragover', 'true');
      });
      area.addEventListener('dragleave', () => area.removeAttribute('data-dragover'));
      area.addEventListener('drop', (e) => {
        e.preventDefault();
        area.removeAttribute('data-dragover');
        if (e.dataTransfer?.files?.length) {
          try {
            input.files = e.dataTransfer.files;
            input.dispatchEvent(new Event('change', { bubbles: true }));
          } catch {}
        }
      });

      input.addEventListener('change', syncPreviews);
      input.form?.addEventListener('reset', () => setTimeout(syncPreviews, 0));
    });
  }

  function enhanceSelects(root) {
    root.querySelectorAll('select').forEach((select) => {
      if (select._uiSelectBound || select.hasAttribute('data-native-select') || select.closest('ui-select')) return;
      select._uiSelectBound = true;

      const wrapper = document.createElement('ui-select');
      const isCompact = select.hasAttribute('data-ui-select-compact') || select.hasAttribute('data-locale-select') || select.hasAttribute('data-sticky-variant');
      const isAuto = select.hasAttribute('data-ui-select-auto') || select.hasAttribute('data-sort-select') || select.hasAttribute('data-locale-select') || select.hasAttribute('data-sticky-variant');
      if (isCompact) wrapper.setAttribute('data-compact', 'true');
      if (isAuto) wrapper.setAttribute('data-auto', 'true');
      if (select.hasAttribute('data-sort-select') || select.hasAttribute('data-locale-select')) {
        wrapper.setAttribute('data-align', 'end');
      }

      const parent = select.parentNode;
      if (!parent) return;
      parent.insertBefore(wrapper, select);
      select.setAttribute('data-sr-only', '');
      select.tabIndex = -1;
      select.setAttribute('aria-hidden', 'true');
      wrapper.appendChild(select);

      const trigger = document.createElement('button');
      trigger.type = 'button';
      trigger.setAttribute('data-ui-select-trigger', '');
      if (isCompact) trigger.setAttribute('data-compact', 'true');
      trigger.setAttribute('aria-haspopup', 'listbox');
      trigger.setAttribute('aria-expanded', 'false');
      if (select.id) {
        const assocLabel = document.querySelector(`label[for="${select.id}"]`);
        if (assocLabel) {
          if (!assocLabel.id) assocLabel.id = `${select.id}-label`;
          trigger.setAttribute('aria-labelledby', assocLabel.id);
        } else if (select.getAttribute('aria-label')) {
          trigger.setAttribute('aria-label', select.getAttribute('aria-label'));
        }
      } else if (select.getAttribute('aria-label')) {
        trigger.setAttribute('aria-label', select.getAttribute('aria-label'));
      }
      if (select.disabled) trigger.disabled = true;

      const labelSpan = document.createElement('span');
      labelSpan.setAttribute('data-ui-select-label', '');
      const chevronWrap = document.createElement('span');
      chevronWrap.setAttribute('data-ui-select-chevron', '');
      chevronWrap.setAttribute('aria-hidden', 'true');
      const chevTpl = document.querySelector('template[data-ui-select-chevron-tpl]');
      chevronWrap.appendChild(chevTpl?.content ? chevTpl.content.cloneNode(true) : createSvgEl('m6 9 6 6 6-6'));
      trigger.append(labelSpan, chevronWrap);

      const popup = document.createElement('div');
      const popupId = `ui-select-popup-${Math.random().toString(36).slice(2, 9)}`;
      popup.id = popupId;
      popup.setAttribute('data-ui-select-popup', '');
      popup.setAttribute('role', 'listbox');
      popup.hidden = true;
      trigger.setAttribute('aria-controls', popupId);

      wrapper.append(trigger, popup);

      const syncFromSelect = () => {
        const opts = [...select.options];
        const selected = opts[select.selectedIndex] || opts.find((o) => o.selected) || opts[0];
        labelSpan.textContent = selected ? selected.textContent.trim() : '';
        trigger.disabled = Boolean(select.disabled);
        popup.innerHTML = '';

        opts.forEach((opt) => {
          const item = document.createElement('button');
          item.type = 'button';
          item.setAttribute('data-ui-select-option', 'true');
          item.setAttribute('role', 'option');
          const isSel = opt.value === select.value;
          item.setAttribute('aria-selected', isSel ? 'true' : 'false');
          if (opt.disabled) item.disabled = true;

          const textSpan = document.createElement('span');
          textSpan.setAttribute('data-ui-select-option-label', '');
          textSpan.textContent = opt.textContent.trim();
          item.appendChild(textSpan);

          if (isSel) {
            const checkSpan = document.createElement('span');
            checkSpan.setAttribute('data-ui-select-check', '');
            checkSpan.setAttribute('aria-hidden', 'true');
            const chkTpl = document.querySelector('template[data-ui-select-check-tpl]');
            checkSpan.appendChild(chkTpl?.content ? chkTpl.content.cloneNode(true) : createSvgEl('M20 6 9 17l-5-5'));
            item.appendChild(checkSpan);
          }

          item.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (opt.disabled) return;
            const changed = select.value !== opt.value;
            select.value = opt.value;
            setOpen(false);
            trigger.focus();
            if (changed) {
              select.dispatchEvent(new Event('change', { bubbles: true }));
            }
          });
          popup.appendChild(item);
        });
      };

      const setOpen = (open) => {
        if (open) {
          document.querySelectorAll('ui-select[data-open="true"]').forEach((other) => {
            if (other !== wrapper && typeof other._closeUiSelect === 'function') other._closeUiSelect();
          });
          syncFromSelect();
          wrapper.setAttribute('data-open', 'true');
          trigger.setAttribute('aria-expanded', 'true');
          popup.hidden = false;
          // Flip above the trigger when there is not enough room below (e.g. footer language selector).
          wrapper.removeAttribute('data-placement');
          const triggerRect = trigger.getBoundingClientRect();
          const popupHeight = popup.offsetHeight;
          const roomBelow = window.innerHeight - triggerRect.bottom;
          if (popupHeight > roomBelow && triggerRect.top > roomBelow) wrapper.setAttribute('data-placement', 'top');
        } else {
          wrapper.removeAttribute('data-open');
          trigger.setAttribute('aria-expanded', 'false');
          popup.hidden = true;
        }
      };

      wrapper._closeUiSelect = () => setOpen(false);

      trigger.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (trigger.disabled) return;
        setOpen(wrapper.getAttribute('data-open') !== 'true');
      });

      trigger.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
          if (wrapper.getAttribute('data-open') !== 'true') {
            e.preventDefault();
            setOpen(true);
            popup.querySelector('[data-ui-select-option]:not(:disabled)')?.focus();
          }
        }
      });

      popup.addEventListener('keydown', (e) => {
        const items = [...popup.querySelectorAll('[data-ui-select-option]:not(:disabled)')];
        const idx = items.indexOf(document.activeElement);
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          items[(idx + 1) % Math.max(1, items.length)]?.focus();
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          items[(idx - 1 + items.length) % Math.max(1, items.length)]?.focus();
        } else if (e.key === 'Home') {
          e.preventDefault();
          items[0]?.focus();
        } else if (e.key === 'End') {
          e.preventDefault();
          items[items.length - 1]?.focus();
        } else if (e.key === 'Tab') {
          setOpen(false);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          setOpen(false);
          trigger.focus();
        }
      });

      select.addEventListener('change', syncFromSelect);
      new MutationObserver(syncFromSelect).observe(select, { childList: true, subtree: true, attributes: true });
      syncFromSelect();
    });
  }

  function initFilterPopovers(root) {
    root.querySelectorAll('[data-filter-popover]').forEach((wrap) => {
      if (wrap._fpBound) return;
      wrap._fpBound = true;
      const toggle = wrap.querySelector('[data-filter-toggle]');
      const panel = wrap.querySelector('[data-filter-panel]');
      if (!toggle || !panel) return;
      toggle.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const isOpen = !panel.hidden;
        document.querySelectorAll('[data-filter-panel]').forEach((p) => {
          p.hidden = true;
          p.closest('[data-filter-popover]')?.querySelector('[data-filter-toggle]')?.setAttribute('aria-expanded', 'false');
        });
        panel.hidden = isOpen;
        toggle.setAttribute('aria-expanded', isOpen ? 'false' : 'true');
      });
    });
  }

  function initOverlays(root) {
    enhanceSelects(root);
    enhanceFileInputs(root);
    initFilterPopovers(root);
    root.querySelectorAll('[data-overlay]').forEach((overlay) => {
      if (overlay._overlayBound) return;
      overlay._overlayBound = true;
      overlay.addEventListener('click', (e) => {
        if (e.target.closest('[data-close-overlay]')) {
          setOverlayOpen(overlay, false);
        }
      });
    });
  }

  if (!window._osUiGlobalClickBound) {
    window._osUiGlobalClickBound = true;
    document.addEventListener('click', (e) => {
      if (!e.target.closest('ui-select')) {
        document.querySelectorAll('ui-select[data-open="true"]').forEach((el) => el._closeUiSelect?.());
      }
      document.querySelectorAll('[data-filter-panel]:not([hidden])').forEach((p) => {
        const toggle = p.id
          ? document.querySelector(`[data-filter-toggle][aria-controls="${p.id}"]`)
          : p.closest('[data-filter-popover]')?.querySelector('[data-filter-toggle]');
        if (p.contains(e.target) || toggle?.contains(e.target)) return;
        p.hidden = true;
        toggle?.setAttribute('aria-expanded', 'false');
      });
    });
  }

  document.addEventListener('click', (e) => {
    const openDrawer = e.target.closest('[data-drawer-open]');
    if (openDrawer) {
      const targetId = openDrawer.getAttribute('data-drawer-open');
      const target = document.getElementById(targetId);
      if (targetId === 'CartDrawer' && target?.getAttribute('data-cart-type') === 'page' && openDrawer.tagName === 'A') {
        return;
      }
      if (openDrawer.tagName === 'A') e.preventDefault();
      setOverlayOpen(target, true);
      return;
    }

    const openModal = e.target.closest('[data-modal-open]');
    if (openModal) {
      const target = document.getElementById(openModal.getAttribute('data-modal-open'));
      setOverlayOpen(target, true);
    }
  });

  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      const searchModal = document.getElementById('SearchModal');
      if (searchModal) {
        e.preventDefault();
        setOverlayOpen(searchModal, searchModal.getAttribute('data-open') !== 'true');
      }
      return;
    }
    if (e.key !== 'Escape') return;
    document.querySelectorAll('ui-select[data-open="true"]').forEach((el) => el._closeUiSelect?.());
    document.querySelectorAll('[data-filter-panel]:not([hidden])').forEach((p) => {
      const wasFocused = p.contains(document.activeElement);
      p.hidden = true;
      const toggle = p.closest('[data-filter-popover]')?.querySelector('[data-filter-toggle]');
      toggle?.setAttribute('aria-expanded', 'false');
      if (wasFocused) toggle?.focus?.({ preventScroll: true });
    });
    const openOverlays = [...document.querySelectorAll('[data-overlay][data-open="true"]')];
    const topOverlay = openOverlays[openOverlays.length - 1];
    if (topOverlay) setOverlayOpen(topOverlay, false);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const openOverlays = [...document.querySelectorAll('[data-overlay][data-open="true"]')];
    const topOverlay = openOverlays[openOverlays.length - 1];
    if (!topOverlay || !isModalOverlay(topOverlay)) return;
    const panel = topOverlay.querySelector('[data-overlay-panel]') || topOverlay;
    const focusables = getFocusableElements(panel);
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });

  window.ThemeOverlay = {
    open: (id) => setOverlayOpen(document.getElementById(id), true),
    close: (id) => setOverlayOpen(document.getElementById(id), false),
  };

  window.ThemeAutoMount?.register(initOverlays);
})();

/**
 * Accordion motion for every <details>: a click on its <summary> animates the
 * height instead of snapping. Skipped when the theme already transitions
 * ::details-content, when the body floats (dropdown, popover, mega menu)
 * and under reduced motion.
 */
(function () {
  const running = new WeakMap();

  function token(el, name, fallback) {
    return getComputedStyle(el).getPropertyValue(name).trim() || fallback;
  }

  function cssAnimates(details) {
    try {
      const s = getComputedStyle(details, '::details-content');
      return /height|block-size/.test(s.transitionProperty) && parseFloat(s.transitionDuration) > 0;
    } catch {
      return false;
    }
  }

  function floats(details) {
    const body = [...details.children].filter((c) => c.tagName !== 'SUMMARY');
    return body.length > 0 && body.every((c) => /absolute|fixed/.test(getComputedStyle(c).position));
  }

  function slide(details, open) {
    const state = running.get(details);
    const from = details.offsetHeight;
    state?.animation.cancel();
    // Measure the target height; nothing paints between these lines.
    details.open = open;
    const to = details.offsetHeight;
    if (floats(details) && open) return;
    details.open = true;
    const style = details.style;
    const before = [style.overflow, style.boxSizing];
    style.overflow = 'hidden';
    style.boxSizing = 'border-box';
    const ms = parseFloat(token(details, '--motion-panel', '')) || 260;
    const animation = details.animate(
      { height: [`${from}px`, `${to}px`] },
      { duration: ms < 10 ? ms * 1000 : ms, easing: 'cubic-bezier(.32,.72,0,1)' }
    );
    running.set(details, { animation, open });
    const done = () => {
      [style.overflow, style.boxSizing] = before;
    };
    animation.oncancel = done;
    animation.onfinish = () => {
      details.open = open;
      running.delete(details);
      done();
    };
  }

  document.addEventListener('click', (e) => {
    const summary = e.target.closest?.('summary');
    const details = summary?.parentElement;
    if (!details || details.tagName !== 'DETAILS' || e.defaultPrevented) return;
    if (e.target.closest('a, button, input, select, textarea')) return;
    if (!details.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (cssAnimates(details)) return;
    if (details.open && floats(details)) return;
    e.preventDefault();
    const open = running.has(details) ? !running.get(details).open : !details.open;
    const name = details.getAttribute('name');
    if (open && name) {
      document.querySelectorAll(`details[name="${CSS.escape(name)}"][open]`).forEach((other) => {
        if (other !== details) slide(other, false);
      });
    }
    slide(details, open);
  });
})();
