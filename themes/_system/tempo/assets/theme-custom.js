/* Tempo custom sticky-cart pill dropdown & mobile size bottom sheet */
(function () {
  function initTempoSticky(root) {
    const bar = root.querySelector?.('[data-sticky-cart]') || (root.matches?.('[data-sticky-cart]') ? root : null);
    if (!bar || bar._tempoStickyBound) return;
    bar._tempoStickyBound = true;

    const mainSection = document.querySelector('[data-pdp-section]');
    const variantSelect = bar.querySelector('[data-sticky-variant]');
    const variantBtn = bar.querySelector('[data-sticky-variant-btn]');
    const variantLabel = bar.querySelector('[data-sticky-variant-label]');
    const variantDropdown = bar.querySelector('[data-sticky-dropdown]');
    const variantPills = [...bar.querySelectorAll('[data-sticky-pill]')];
    const errorEl = bar.querySelector('[data-sticky-error]');

    const setDropdownOpen = (open) => {
      if (!variantDropdown || !variantBtn) return;
      variantDropdown.hidden = !open;
      variantBtn.setAttribute('aria-expanded', String(open));
    };

    const markPillSelected = (id) => {
      variantPills.forEach((p) => {
        const selected = String(p.getAttribute('data-sticky-pill')) === String(id);
        p.setAttribute('aria-selected', String(selected));
      });
    };

    const clearSizeError = () => {
      if (errorEl) {
        errorEl.removeAttribute('data-show');
        errorEl.textContent = '';
      }
      variantBtn?.removeAttribute('aria-invalid');
    };

    const applyVariantPick = (sourceEl) => {
      const id = sourceEl.getAttribute('data-sticky-pill') || sourceEl.getAttribute('data-sheet-size');
      if (!id) return;
      if (variantSelect) {
        variantSelect.value = id;
        variantSelect.dispatchEvent(new Event('change', { bubbles: true }));
      }
      const label = sourceEl.getAttribute('data-pill-label') || sourceEl.textContent.trim();
      if (variantLabel && label) variantLabel.textContent = `Size: ${label}`;
      markPillSelected(id);
      clearSizeError();
    };

    variantBtn?.addEventListener('click', () => {
      setDropdownOpen(variantDropdown?.hidden !== false);
    });

    document.addEventListener('click', (e) => {
      if (
        variantDropdown &&
        !variantDropdown.hidden &&
        !bar.querySelector('[data-sticky-variant-wrap]')?.contains(e.target) &&
        !e.target.closest('[data-sticky-add], [data-sticky-buy-now]')
      ) {
        setDropdownOpen(false);
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') setDropdownOpen(false);
    });

    variantPills.forEach((pill) => {
      pill.addEventListener('click', () => {
        applyVariantPick(pill);
        setDropdownOpen(false);
        variantBtn?.focus();
      });
    });

    document.addEventListener('variant:change', (e) => {
      const variant = e.detail?.variant;
      if (!variant) return;
      const pill = variantPills.find((p) => p.getAttribute('data-sticky-pill') === String(variant.id));
      if (pill && variantLabel) variantLabel.textContent = `Size: ${pill.getAttribute('data-pill-label') || ''}`;
      markPillSelected(variant.id);
    });

    const requireSizeGuard = (e) => {
      if (!variantSelect || variantSelect.value) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const sheet = document.querySelector('[data-sticky-sheet]');
      if (sheet && window.matchMedia('(max-width: 46.8125rem)').matches) {
        sheet.setAttribute('data-open', 'true');
        sheet.setAttribute('aria-hidden', 'false');
        sheet.querySelector('[data-sheet-size]:not([disabled])')?.focus();
        return;
      }
      const group = [...(mainSection?.querySelectorAll('[data-size-required]') || [])].find(
        (g) => !g.querySelector('input[type="radio"]:checked'),
      );
      const pdpError = mainSection?.querySelector('[data-size-error]');
      if (pdpError) pdpError.hidden = false;
      if (group) {
        group.setAttribute('aria-invalid', 'true');
        group.scrollIntoView({ block: 'center', behavior: 'smooth' });
        group.querySelector('input[type="radio"]:not(:disabled)')?.focus({ preventScroll: true });
      } else if (errorEl) {
        errorEl.textContent = 'Please select a size first.';
        errorEl.setAttribute('data-show', 'true');
      }
    };

    bar.querySelector('[data-sticky-add]')?.addEventListener('click', requireSizeGuard, true);
    bar.querySelector('[data-sticky-buy-now]')?.addEventListener('click', requireSizeGuard, true);

    const sheet = document.querySelector('[data-sticky-sheet]');
    if (sheet && !sheet._tempoSheetBound) {
      sheet._tempoSheetBound = true;
      const sheetAdd = sheet.querySelector('[data-sheet-add]');
      const closeSheet = () => {
        sheet.removeAttribute('data-open');
        sheet.setAttribute('aria-hidden', 'true');
      };
      sheet.querySelectorAll('[data-sheet-close]').forEach((el) => el.addEventListener('click', closeSheet));
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && sheet.getAttribute('data-open') === 'true') closeSheet();
      });
      sheet.querySelectorAll('[data-sheet-size]').forEach((row) => {
        row.addEventListener('click', () => {
          const match = variantPills.find(
            (p) => p.getAttribute('data-sticky-pill') === row.getAttribute('data-sheet-size'),
          );
          applyVariantPick(match || row);
          if (sheetAdd) sheetAdd.disabled = false;
        });
      });
      sheetAdd?.addEventListener('click', () => {
        closeSheet();
        bar.querySelector('[data-sticky-add]')?.click();
      });
    }
  }

  window.ThemeAutoMount?.register((root) => initTempoSticky(root));
})();
