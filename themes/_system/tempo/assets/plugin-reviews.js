/**
 * OpenSale Base Theme — Product Reviews (<product-reviews>)
 * Integrates with /api/reviews/upload and /products/:id/reviews.
 *
 * The write-a-review form is a three-step popup (rating -> comment/photos
 * -> name, then a done step). plugin-ui owns the overlay itself (open via
 * [data-modal-open], backdrop/Escape/close buttons); this file owns step
 * navigation, per-step validation and the submit API.
 */
(function () {
  const TOTAL_STEPS = 3;

  function initProductReviews(root) {
    root.querySelectorAll('product-reviews').forEach((el) => {
      if (el._revBound) return;
      el._revBound = true;

      const productId = el.getAttribute('data-product-id') || '';
      const toggleBtn = el.querySelector('[data-review-toggle]');
      const formWrap = el.querySelector('[data-review-form-wrap]');
      const form = el.querySelector('[data-review-form]');
      const nameEl = el.querySelector('[data-review-name]');
      const commentEl = el.querySelector('[data-review-comment]');
      const filesEl = el.querySelector('[data-review-files]');
      const statusEl = el.querySelector('[data-review-status]');
      const submitBtn = el.querySelector('[data-review-submit]');
      const backBtn = el.querySelector('[data-review-back]');
      const nextBtn = el.querySelector('[data-review-next]');
      const navEl = el.querySelector('[data-review-nav]');
      const stepCountEl = el.querySelector('[data-review-step-count]');
      const progressFillEl = el.querySelector('[data-review-progress-fill]');
      const moodEl = el.querySelector('[data-review-mood]');

      const setStatus = (msg, isErr) => {
        if (!statusEl) return;
        if (!msg) {
          statusEl.textContent = '';
          statusEl.setAttribute('hidden', '');
          return;
        }
        statusEl.textContent = msg;
        statusEl.className = 'tempo-reviews__status ' + (isErr ? 'is-error' : 'is-success');
        statusEl.removeAttribute('hidden');
      };

      const currentStep = () => {
        const raw = form ? form.dataset.step : '1';
        return raw === 'done' ? 'done' : Math.min(TOTAL_STEPS, Math.max(1, Number(raw) || 1));
      };

      const focusStep = (step) => {
        const pane = el.querySelector(`[data-review-step="${step}"]`);
        if (!pane) return;
        const checked = pane.querySelector('input[name="rating"]:checked');
        const target = checked
          || pane.querySelector('textarea, input[type="text"], input[name="rating"], button');
        target?.focus?.({ preventScroll: true });
      };

      const showStep = (step, focus) => {
        if (!form) return;
        setStatus('', false);
        form.dataset.step = String(step);
        const done = step === 'done';
        el.querySelectorAll('[data-review-step]').forEach((pane) => {
          pane.hidden = pane.dataset.reviewStep !== String(step);
        });
        if (progressFillEl) {
          progressFillEl.style.width = `${((done ? TOTAL_STEPS : step) / TOTAL_STEPS) * 100}%`;
        }
        if (stepCountEl) {
          const label = form.dataset.stepLabel || 'Step {current} of {total}';
          stepCountEl.textContent = label
            .replace('{current}', String(done ? TOTAL_STEPS : step))
            .replace('{total}', String(TOTAL_STEPS));
          stepCountEl.hidden = done;
        }
        if (navEl) navEl.hidden = done;
        if (backBtn) backBtn.hidden = done || step === 1;
        if (nextBtn) nextBtn.hidden = done || step === TOTAL_STEPS;
        if (submitBtn) submitBtn.hidden = step !== TOTAL_STEPS;
        if (focus) focusStep(step);
      };

      // A step is complete when every required field in it has a value
      // (radio groups need a checked option); photos are capped at 5.
      const validateStep = (step) => {
        const pane = el.querySelector(`[data-review-step="${step}"]`);
        if (!pane) return true;
        const blank = [...pane.querySelectorAll('[required]')].find((field) => (
          field.type === 'radio'
            ? !pane.querySelector(`[name="${field.name}"]:checked`)
            : !field.value.trim()
        ));
        if (blank) {
          setStatus(pane.dataset.missing || '', true);
          blank.focus({ preventScroll: true });
          return false;
        }
        if (filesEl && pane.contains(filesEl) && filesEl.files && filesEl.files.length > 5) {
          setStatus(form.dataset.tooManyFiles || 'Please choose up to 5 images.', true);
          return false;
        }
        return true;
      };

      const syncMood = (label) => {
        if (moodEl) moodEl.textContent = label ? label.dataset.mood || '' : '';
      };
      el.querySelectorAll('[data-mood]').forEach((label) => {
        label.addEventListener('mouseenter', () => syncMood(label));
        label.addEventListener('mouseleave', () => {
          syncMood(el.querySelector('input[name="rating"]:checked')?.closest('[data-mood]'));
        });
      });
      form?.addEventListener('change', (e) => {
        if (e.target.name === 'rating') syncMood(e.target.closest('[data-mood]'));
      });
      form?.addEventListener('input', () => {
        if (statusEl && !statusEl.hidden && statusEl.classList.contains('is-error')) setStatus('', false);
      });

      if (toggleBtn && formWrap) {
        toggleBtn.addEventListener('click', () => {
          formWrap.removeAttribute('hidden');
          // Reopening after a submitted review starts a fresh flow;
          // reopening mid-flow keeps the step and values.
          if (currentStep() === 'done') showStep(1, false);
          // plugin-ui focuses the first overlay control while opening;
          // land on the current step's field once that settles.
          setTimeout(() => focusStep(currentStep()), 340);
        });
      }

      nextBtn?.addEventListener('click', () => {
        const step = currentStep();
        if (step === 'done' || !validateStep(step)) return;
        showStep(Math.min(TOTAL_STEPS, step + 1), true);
      });
      backBtn?.addEventListener('click', () => {
        const step = currentStep();
        if (step === 'done') return;
        showStep(Math.max(1, step - 1), true);
      });

      showStep(1, false);

      if (!form || !productId) return;

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const step = currentStep();
        if (step === 'done') return;
        // Enter on an earlier step advances instead of submitting.
        if (step < TOTAL_STEPS) {
          if (validateStep(step)) showStep(step + 1, true);
          return;
        }
        // Final step: re-check every step, jumping to the first gap.
        for (let s = 1; s <= TOTAL_STEPS; s += 1) {
          if (!validateStep(s)) {
            if (s !== step) {
              const msg = statusEl ? statusEl.textContent : '';
              showStep(s, true);
              setStatus(msg, true);
            }
            return;
          }
        }

        const customerName = nameEl ? nameEl.value.trim() : '';
        const comment = commentEl ? commentEl.value.trim() : '';
        const ratingEl = el.querySelector('input[name="rating"]:checked');
        const rating = ratingEl ? Number(ratingEl.value) : 5;

        setStatus('', false);
        if (submitBtn) {
          submitBtn.setAttribute('disabled', 'disabled');
          submitBtn.setAttribute('data-loading', 'true');
        }

        try {
          let attachmentUrls = [];
          const files = filesEl?.files ? Array.from(filesEl.files).slice(0, 5) : [];
          if (files.length > 0) {
            const fd = new FormData();
            files.forEach((f) => fd.append('files', f));
            const upRes = await fetch('/api/reviews/upload', { method: 'POST', credentials: 'same-origin', body: fd });
            const upData = await upRes.json().catch(() => ({}));
            if (!upRes.ok) throw new Error(upData.error || 'Could not upload attachments.');
            attachmentUrls = Array.isArray(upData.urls) ? upData.urls : [];
          }

          const res = await fetch(`/products/${encodeURIComponent(productId)}/reviews`, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ customerName, rating, comment: comment || undefined, attachmentUrls }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.error || 'Could not submit review.');

          form.reset();
          syncMood(null);
          showStep('done', true);
        } catch (err) {
          setStatus((err && err.message) || 'Could not submit review.', true);
        } finally {
          if (submitBtn) {
            submitBtn.removeAttribute('disabled');
            submitBtn.removeAttribute('data-loading');
          }
        }
      });
    });
  }

  document.addEventListener('click', (e) => {
    const mediaTrigger = e.target.closest('[data-review-media-trigger]');
    if (!mediaTrigger) return;
    const card = mediaTrigger.closest('[data-review-card]') || mediaTrigger.parentElement;
    const triggers = [...(card ? card.querySelectorAll('[data-review-media-trigger]') : [mediaTrigger])];
    const images = triggers
      .map((btn) => {
        const src = btn.getAttribute('data-zoom-src') || btn.querySelector('img')?.getAttribute('src') || '';
        const thumb = btn.querySelector('img')?.getAttribute('src') || src;
        return src ? { src, thumb, alt: btn.querySelector('img')?.getAttribute('alt') || 'Review photo' } : null;
      })
      .filter(Boolean);
    const activeIdx = Math.max(0, triggers.indexOf(mediaTrigger));
    if (images.length > 0 && window.ThemeZoom?.open) {
      window.ThemeZoom.open(images, activeIdx);
    }
  });

  window.ThemeAutoMount?.register((root) => {
    initProductReviews(root);
  });
})();
