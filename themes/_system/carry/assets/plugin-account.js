/**
 * OpenSale Base Theme — Customer OTP Login, Account Wishlist Sync & Logout (assets/plugin-account.js)
 */
(function () {
  const WISHLIST_KEY = 'os_wishlist_v1';
  const RETURN_KEY = 'os_login_return';

  // `?return_to=` is kept for the tab: Google sign-in comes back through /account, not through this page.
  const localPath = (value) => (value && /^\/(?![\/\\])/.test(value) ? value : '');
  function takeReturnPath() {
    try {
      const path = localPath(sessionStorage.getItem(RETURN_KEY));
      sessionStorage.removeItem(RETURN_KEY);
      return path;
    } catch {
      return '';
    }
  }
  try {
    if (location.pathname.endsWith('/account/login')) {
      const wanted = localPath(new URLSearchParams(location.search).get('return_to'));
      if (wanted) sessionStorage.setItem(RETURN_KEY, wanted);
      else sessionStorage.removeItem(RETURN_KEY);
    } else if (location.pathname.endsWith('/account')) {
      const path = takeReturnPath();
      if (path) location.replace(path);
    }
  } catch { /* storage blocked: sign-in lands on the account page */ }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  async function syncWishlistAfterLogin() {
    try {
      const raw = localStorage.getItem(WISHLIST_KEY);
      if (!raw) return;
      const items = JSON.parse(raw);
      if (!Array.isArray(items) || items.length === 0) return;
      await window.ThemeRequests.requestJson('/api/customer/wishlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync', items: items.map(String) }),
      });
    } catch {}
  }

  function initCustomerLogin(root) {
    root.querySelectorAll('customer-login').forEach((el) => {
      if (el._bound) return;
      el._bound = true;
      const reqForm = el.querySelector('[data-otp-request-form]');
      const verForm = el.querySelector('[data-otp-verify-form]');
      const status = el.querySelector('[data-auth-status]');
      const backBtn = el.querySelector('[data-otp-back]');
      if (!reqForm || !verForm) return;

      const setStatus = (msg, isError) => {
        if (!status) return;
        status.textContent = msg || '';
        status.hidden = !msg;
        status.classList.toggle('hidden', !msg);
        status.setAttribute('role', isError ? 'alert' : 'status');
        status.setAttribute('aria-live', isError ? 'assertive' : 'polite');
        status.setAttribute('data-status-state', msg ? (isError ? 'error' : 'success') : '');
      };

      reqForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const identifier = String(new FormData(reqForm).get('identifier') || '').trim();
        if (!identifier) return;
        const turnstileInput = el.querySelector('[data-auth-turnstile] [name="cf-turnstile-response"], [name="cf-turnstile-response"]');
        const turnstileToken = turnstileInput ? String(turnstileInput.value || '').trim() : undefined;

        const btn = reqForm.querySelector('button[type="submit"]');
        if (btn) {
          btn.setAttribute('disabled', 'disabled');
          btn.setAttribute('data-loading', 'true');
        }
        setStatus('', false);
        try {
          await window.ThemeRequests.requestJson('/api/customer/otp/request', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              identifier,
              turnstileToken: turnstileToken || undefined,
            }),
          });
          verForm.querySelector('input[name="identifier"]').value = identifier;
          reqForm.hidden = true;
          reqForm.classList.add('hidden');
          verForm.hidden = false;
          verForm.classList.remove('hidden');
          setStatus(el.dataset.otpSentMsg || 'Verification code sent.', false);
          verForm.querySelector('input[name="code"]')?.focus?.();
        } catch (err) {
          setStatus(err.message || 'Could not send verification code.', true);
        } finally {
          if (btn) {
            btn.removeAttribute('disabled');
            btn.removeAttribute('data-loading');
          }
        }
      });

      verForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(verForm);
        const btn = verForm.querySelector('button[type="submit"]');
        if (btn) {
          btn.setAttribute('disabled', 'disabled');
          btn.setAttribute('data-loading', 'true');
        }
        setStatus('', false);
        try {
          await window.ThemeRequests.requestJson('/api/customer/otp/verify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              identifier: String(fd.get('identifier') || '').trim(),
              code: String(fd.get('code') || '').trim(),
            }),
          });
          await syncWishlistAfterLogin();
          window.location.href = takeReturnPath() || '/account';
        } catch (err) {
          setStatus(err.message || 'Invalid verification code.', true);
        } finally {
          if (btn) {
            btn.removeAttribute('disabled');
            btn.removeAttribute('data-loading');
          }
        }
      });

      backBtn?.addEventListener('click', () => {
        verForm.hidden = true;
        verForm.classList.add('hidden');
        reqForm.hidden = false;
        reqForm.classList.remove('hidden');
        setStatus('', false);
        reqForm.querySelector('input:not([type="hidden"])')?.focus?.();
      });
    });
  }

  async function initAccountWishlist(root) {
    const hosts = [...root.querySelectorAll('[data-account-wishlist]')];
    for (const host of hosts) {
      if (host._wlBound) continue;
      host._wlBound = true;
      const listEl = host.querySelector('[data-account-wishlist-items]');
      const emptyEl = host.querySelector('[data-account-wishlist-empty]');
      if (!listEl) continue;

      try {
        const res = await window.ThemeRequests.requestJson('/api/customer/wishlist');
        const ids = Array.isArray(res?.items) ? res.items.filter(Boolean) : [];
        if (ids.length === 0) {
          emptyEl?.removeAttribute('hidden');
          continue;
        }
        const prodData = await window.ThemeRequests.requestJson(`/api/cart/products?ids=${encodeURIComponent(ids.join(','))}`);
        const products = Array.isArray(prodData?.products) ? prodData.products : [];
        if (products.length === 0) {
          emptyEl?.removeAttribute('hidden');
          continue;
        }
        listEl.innerHTML = products
          .map((p) => {
            const title = esc(p.title || p.name || 'Product');
            const url = esc(p.url || (p.slug ? `/products/${p.slug}` : '#'));
            const rawImg = p.featured_image || (Array.isArray(p.imageUrls) ? p.imageUrls[0] : '');
            const img = typeof rawImg === 'string' ? rawImg : (rawImg?.src || rawImg?.url || '');
            const priceVal = p.salePrice != null && Number(p.salePrice) > 0 ? Number(p.salePrice) : Number(p.price || 0);
            return `
              <a href="${url}" data-wishlist-card>
                ${img ? `<img src="${esc(img)}" alt="${title}" data-wishlist-img loading="lazy" />` : '<div data-wishlist-img-placeholder></div>'}
                <div data-wishlist-body>
                  <div data-wishlist-title>${title}</div>
                  <div data-wishlist-price>${esc(window.ThemeMoney ? window.ThemeMoney.format(priceVal) : String(priceVal))}</div>
                </div>
              </a>
            `;
          })
          .join('');
        listEl.removeAttribute('hidden');
      } catch {
        emptyEl?.removeAttribute('hidden');
      }
    }
  }

  function initLogout(root) {
    root.querySelectorAll('[data-customer-logout]').forEach((btn) => {
      if (btn._bound) return;
      btn._bound = true;
      btn.addEventListener('click', async () => {
        await window.ThemeRequests.requestJson('/api/customer/logout', { method: 'POST' }).catch(() => {});
        window.location.href = '/account/login';
      });
    });
  }

  window.ThemeAutoMount?.register((root) => {
    initCustomerLogin(root);
    initLogout(root);
    void initAccountWishlist(root);
  });
})();
