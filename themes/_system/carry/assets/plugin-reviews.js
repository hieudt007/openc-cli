/**
 * OpenSale Base Theme — Product Reviews (<product-reviews>)
 * Integrates with /api/reviews/upload and /products/:id/reviews.
 */
(function () {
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

      if (toggleBtn && formWrap) {
        const isModalToggle = toggleBtn.hasAttribute('data-modal-open') || Boolean(formWrap.closest('[data-overlay]'));
        toggleBtn.addEventListener('click', () => {
          if (isModalToggle) {
            formWrap.hidden = false;
            formWrap.removeAttribute('hidden');
            return;
          }
          const isHidden = formWrap.hasAttribute('hidden');
          if (isHidden) {
            formWrap.hidden = false;
            formWrap.removeAttribute('hidden');
            toggleBtn.setAttribute('aria-expanded', 'true');
            nameEl?.focus?.();
          } else {
            formWrap.hidden = true;
            formWrap.setAttribute('hidden', '');
            toggleBtn.setAttribute('aria-expanded', 'false');
          }
        });
      }

      if (!form || !productId) return;

      const setStatus = (msg, isErr) => {
        if (!statusEl) return;
        if (!msg) {
          statusEl.textContent = '';
          statusEl.setAttribute('hidden', '');
          return;
        }
        statusEl.textContent = msg;
        statusEl.setAttribute('role', isErr ? 'alert' : 'status');
        statusEl.setAttribute('aria-live', isErr ? 'assertive' : 'polite');
        statusEl.setAttribute('data-status-state', isErr ? 'error' : 'success');
        statusEl.removeAttribute('hidden');
      };

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const customerName = nameEl ? nameEl.value.trim() : '';
        const comment = commentEl ? commentEl.value.trim() : '';
        const ratingEl = el.querySelector('input[name="rating"]:checked');
        const rating = ratingEl ? Number(ratingEl.value) : 5;

        if (!customerName) {
          setStatus('Please enter your name.', true);
          return;
        }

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
          if (res.status === 401) return toLogin();
          if (!res.ok) throw new Error(data.error || 'Could not submit review.');

          setStatus('Thank you! Your review has been submitted for approval.', false);
          form.reset();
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

  // `data-require-login`: the shop setting is printed by Liquid (safe to cache), the visitor is asked at click time.
  const toLogin = () => {
    const back = `${location.pathname}${location.search}#ProductReviews`;
    window.location.href = `/account/login?return_to=${encodeURIComponent(back)}`;
  };
  const signedIn = () => fetch('/api/customer/me', { credentials: 'same-origin' }).then((res) => res.ok, () => false);

  // Capture phase: runs before the theme opens its form or modal.
  document.addEventListener('click', (e) => {
    const trigger = e.target.closest('[data-review-toggle]');
    const host = trigger && trigger.closest('product-reviews[data-require-login]');
    if (!host || host._signedIn) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (host._checkingAuth) return;
    host._checkingAuth = true;
    trigger.setAttribute('aria-busy', 'true');
    signedIn()
      .then((ok) => {
        if (!ok) return toLogin();
        host._signedIn = true;
        trigger.click();
      })
      .finally(() => {
        host._checkingAuth = false;
        trigger.removeAttribute('aria-busy');
      });
  }, true);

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
