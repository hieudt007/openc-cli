/**
 * OpenSale Base Theme — Customer OTP Login, Dynamic Header Hydration & Logout (assets/plugin-account.js)
 */
(function () {
  const HINT_COOKIE = 'customer_logged_in';
  const RETURN_KEY = 'os_login_return';

  function hasCustomerHintCookie() {
    return document.cookie.split(';').some((part) => part.trim() === `${HINT_COOKIE}=1`);
  }

  function clearCustomerHintCookie() {
    document.cookie = `${HINT_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
  }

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

  function resolveDisplayName(customer) {
    if (!customer || typeof customer !== 'object') return '';
    const full = [
      customer.firstName || customer.first_name || '',
      customer.lastName || customer.last_name || '',
    ]
      .join(' ')
      .trim();
    return String(customer.name || full || customer.email || customer.phone || '').trim();
  }

  function paintSignedOut(root = document) {
    root.querySelectorAll('[data-customer-account-link]').forEach((el) => {
      el.removeAttribute('data-customer-state');
      const loginUrl = el.getAttribute('data-login-url');
      if (loginUrl) el.setAttribute('href', loginUrl);
      el.querySelector('[data-customer-spinner]')?.setAttribute('hidden', '');
      el.querySelector('[data-customer-icon]')?.removeAttribute('hidden');
      const nameEl = el.querySelector('[data-customer-name]');
      if (nameEl) {
        nameEl.textContent = '';
        nameEl.hidden = true;
      }
    });
    window.ThemeWishlist?.apply([]);
  }

  function paintSignedIn(data, root = document) {
    const displayName = resolveDisplayName(data?.customer);
    root.querySelectorAll('[data-customer-account-link]').forEach((el) => {
      el.setAttribute('data-customer-state', 'signed-in');
      const accUrl = el.getAttribute('data-account-url');
      if (accUrl) el.setAttribute('href', accUrl);
      el.querySelector('[data-customer-spinner]')?.setAttribute('hidden', '');
      el.querySelector('[data-customer-icon]')?.removeAttribute('hidden');
      const nameEl = el.querySelector('[data-customer-name]');
      if (nameEl) {
        nameEl.textContent = displayName;
        nameEl.hidden = !displayName;
      }
    });
    const first = String(data?.customer?.firstName || data?.customer?.first_name || displayName.split(' ')[0] || '').trim();
    if (first) {
      root.querySelectorAll('[data-customer-greeting-name]').forEach((el) => {
        el.textContent = first;
      });
    }
    const wishlistIds = Array.isArray(data?.wishlist) ? data.wishlist : [];
    window.ThemeWishlist?.apply(wishlistIds);
  }

  function paintLoading(root = document) {
    root.querySelectorAll('[data-customer-account-link]').forEach((el) => {
      el.setAttribute('data-customer-state', 'loading');
      el.querySelector('[data-customer-icon]')?.setAttribute('hidden', '');
      el.querySelector('[data-customer-name]')?.setAttribute('hidden', '');
      el.querySelector('[data-customer-spinner]')?.removeAttribute('hidden');
    });
  }

  function fetchCustomerMeOnce() {
    if (window._osCustomerFetchPromise) return window._osCustomerFetchPromise;
    window._osCustomerFetchPromise = fetch('/api/customer/me', {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.authenticated || !data?.customer) {
          clearCustomerHintCookie();
          const guest = { authenticated: false, customer: null, wishlist: [] };
          window._osCustomerData = guest;
          return guest;
        }
        window._osCustomerData = data;
        return data;
      })
      .catch(() => null);
    return window._osCustomerFetchPromise;
  }

  function initCustomerHeader(root) {
    const scope = root && root.querySelectorAll ? root : document;
    if (!hasCustomerHintCookie()) {
      window._osCustomerData = { authenticated: false, customer: null, wishlist: [] };
      paintSignedOut(scope);
      return;
    }
    if (window._osCustomerData?.authenticated) {
      paintSignedIn(window._osCustomerData, scope);
      return;
    }
    paintLoading(scope);
    void fetchCustomerMeOnce().then((data) => {
      if (data && data.authenticated) {
        paintSignedIn(data, document);
      } else {
        paintSignedOut(document);
      }
    });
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
          verForm.hidden = false;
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
        reqForm.hidden = false;
        setStatus('', false);
        reqForm.querySelector('input:not([type="hidden"])')?.focus?.();
      });

      const googleEl = el.querySelector('[data-google-signin]');
      const errMsg = googleEl?.getAttribute('data-google-error-msg') || 'Google sign-in failed. Please try again.';
      try {
        if (new URLSearchParams(location.search).get('error') === 'invalid_google_token') {
          setStatus(errMsg, true);
        }
      } catch { /* ignore */ }

      const clientId = String(googleEl?.getAttribute('data-client-id') || '').trim();
      const oneTapMode = String(googleEl?.getAttribute('data-one-tap-mode') || 'login_checkout').trim();
      if (googleEl && clientId && !googleEl._gsiInit) {
        googleEl._gsiInit = true;
        const handleCredential = async (resp) => {
          const credential = resp && typeof resp.credential === 'string' ? resp.credential.trim() : '';
          if (!credential) {
            setStatus(errMsg, true);
            return;
          }
          setStatus('', false);
          try {
            const target = takeReturnPath() || '/account';
            const data = await window.ThemeRequests.requestJson('/account/google-callback', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
              },
              body: JSON.stringify({ credential, return_to: target }),
            });
            window.location.href = (data && data.redirectUrl) || target;
          } catch (err) {
            setStatus((err && err.message) || errMsg, true);
          }
        };

        const mountGsi = () => {
          const gsi = window.google?.accounts?.id;
          if (!gsi || googleEl._gsiMounted) return;
          googleEl._gsiMounted = true;
          gsi.initialize({
            client_id: clientId,
            callback: handleCredential,
            auto_select: false,
            itp_support: true,
          });
          const width = Math.max(
            240,
            Math.min(400, Math.round(googleEl.getBoundingClientRect().width || el.getBoundingClientRect().width || 352)),
          );
          gsi.renderButton(googleEl, {
            type: 'standard',
            theme: 'outline',
            size: 'large',
            text: 'continue_with',
            shape: 'rectangular',
            width,
          });
          if (oneTapMode === 'login_checkout' || oneTapMode === 'all') {
            gsi.prompt();
          }
        };

        if (window.google?.accounts?.id) {
          mountGsi();
        } else {
          let script = document.querySelector('script[src*="accounts.google.com/gsi/client"]');
          if (!script) {
            script = document.createElement('script');
            script.src = 'https://accounts.google.com/gsi/client';
            script.async = true;
            script.defer = true;
            document.head.appendChild(script);
          }
          script.addEventListener('load', mountGsi, { once: true });
        }
      }
    });
  }

  function initCustomerProfileForm(root) {
    root.querySelectorAll('[data-customer-profile-form]').forEach((form) => {
      if (form._profileBound) return;
      form._profileBound = true;
      const status = form.querySelector('[data-customer-profile-status]');
      const cancelBtn = form.querySelector('[data-customer-profile-cancel]');
      const savedValues = {
        firstName: String(form.elements.firstName?.value || ''),
        lastName: String(form.elements.lastName?.value || ''),
        phone: String(form.elements.phone?.value || ''),
      };
      const setStatus = (msg, isError) => {
        if (!status) return;
        status.textContent = msg || '';
        status.hidden = !msg;
        status.setAttribute('role', isError ? 'alert' : 'status');
        status.setAttribute('aria-live', isError ? 'assertive' : 'polite');
        status.setAttribute('data-status-state', msg ? (isError ? 'error' : 'success') : '');
      };

      cancelBtn?.addEventListener('click', () => {
        if (form.elements.firstName) form.elements.firstName.value = savedValues.firstName;
        if (form.elements.lastName) form.elements.lastName.value = savedValues.lastName;
        if (form.elements.phone) form.elements.phone.value = savedValues.phone;
        setStatus('', false);
      });

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const btn = form.querySelector('button[type="submit"]');
        if (btn) {
          btn.setAttribute('disabled', 'disabled');
          btn.setAttribute('data-loading', 'true');
        }
        setStatus('', false);
        try {
          const payload = {
            firstName: String(fd.get('firstName') || '').trim(),
            lastName: String(fd.get('lastName') || '').trim(),
            phone: String(fd.get('phone') || '').trim(),
          };
          const data = await window.ThemeRequests.requestJson('/api/customer/me', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          savedValues.firstName = String(data?.customer?.firstName ?? data?.customer?.first_name ?? payload.firstName);
          savedValues.lastName = String(data?.customer?.lastName ?? data?.customer?.last_name ?? payload.lastName);
          savedValues.phone = String(data?.customer?.phone ?? payload.phone);
          if (form.elements.phone) form.elements.phone.value = savedValues.phone;
          if (data?.customer) {
            window._osCustomerData = {
              ...(window._osCustomerData || { authenticated: true, wishlist: [] }),
              authenticated: true,
              customer: data.customer,
            };
            paintSignedIn(window._osCustomerData, document);
          }
          setStatus(form.dataset.savedMsg || 'Profile updated.', false);
          window.ThemeToast?.show(form.dataset.savedMsg || 'Profile updated.');
        } catch (err) {
          setStatus(err.message || 'Could not update profile.', true);
        } finally {
          if (btn) {
            btn.removeAttribute('disabled');
            btn.removeAttribute('data-loading');
          }
        }
      });
    });
  }

  function escHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function initCustomerAddresses(root) {
    root.querySelectorAll('[data-customer-addresses-root]').forEach((wrap) => {
      if (wrap._addrBound) return;
      wrap._addrBound = true;
      const listEl = wrap.querySelector('[data-customer-addresses-list]');
      const emptyEl = wrap.querySelector('[data-customer-addresses-empty]');
      const addBtn = wrap.querySelector('[data-customer-address-add]');
      const form = wrap.querySelector('[data-customer-address-form]');
      const cancelBtn = form?.querySelector('[data-customer-address-cancel]');
      const statusEl = wrap.querySelector('[data-customer-address-status]');
      const jsonEl = wrap.querySelector('[data-customer-addresses-json]');
      if (!listEl || !form) return;

      let addresses = [];
      try {
        const parsed = JSON.parse(jsonEl?.textContent || '[]');
        if (Array.isArray(parsed)) addresses = parsed;
      } catch {}

      const lblDefault = wrap.dataset.labelDefault || 'Default';
      const lblEdit = wrap.dataset.labelEdit || 'Edit';
      const lblSetDef = wrap.dataset.labelSetDefault || 'Set as default';
      const lblRemove = wrap.dataset.labelRemove || 'Remove';
      const lblSaved = wrap.dataset.savedMsg || 'Address book updated.';

      const setStatus = (msg, isError) => {
        if (!statusEl) return;
        statusEl.textContent = msg || '';
        statusEl.hidden = !msg;
        statusEl.setAttribute('role', isError ? 'alert' : 'status');
        statusEl.setAttribute('data-status-state', msg ? (isError ? 'error' : 'success') : '');
      };

      const renderList = () => {
        if (jsonEl) jsonEl.textContent = JSON.stringify(addresses);
        if (addresses.length === 0) {
          listEl.innerHTML = '';
          listEl.hidden = true;
          emptyEl?.removeAttribute('hidden');
          return;
        }
        emptyEl?.setAttribute('hidden', '');
        listEl.hidden = false;
        listEl.innerHTML = addresses
          .map((addr, idx) => {
            const isDef = Boolean(addr.default) || idx === 0;
            const title = escHtml(addr.name || '');
            const line1 = escHtml(addr.address1 || '');
            const line2 = escHtml(addr.address2 || '');
            const locality = [addr.city, addr.province, addr.zip, addr.country].filter(Boolean).map(escHtml).join(', ');
            const phone = escHtml(addr.phone || '');
            return `
              <article data-customer-address-card="${idx}">
                <div>
                  ${isDef ? `<span data-customer-address-badge>${escHtml(lblDefault)}</span>` : ''}
                  ${title ? `<strong>${title}</strong>` : ''}
                  <p>${line1}${line2 ? `, ${line2}` : ''}</p>
                  ${locality ? `<p>${locality}</p>` : ''}
                  ${phone ? `<p>${phone}</p>` : ''}
                </div>
                <div>
                  <button type="button" data-customer-address-edit="${idx}">${escHtml(lblEdit)}</button>
                  ${isDef ? '' : `<button type="button" data-customer-address-default="${idx}">${escHtml(lblSetDef)}</button>`}
                  <button type="button" data-customer-address-delete="${idx}">${escHtml(lblRemove)}</button>
                </div>
              </article>
            `;
          })
          .join('');
      };

      const openForm = (idx, addr) => {
        form.elements.index.value = String(idx);
        form.elements.name.value = addr?.name || '';
        form.elements.phone.value = addr?.phone || '';
        form.elements.address1.value = addr?.address1 || '';
        if (form.elements.address2) form.elements.address2.value = addr?.address2 || '';
        form.elements.city.value = addr?.city || '';
        form.elements.province.value = addr?.province || '';
        if (form.elements.zip) form.elements.zip.value = addr?.zip || '';
        form.elements.country.value = addr?.country || 'Vietnam';
        if (form.elements.default) form.elements.default.checked = Boolean(addr?.default) || addresses.length === 0;
        form.hidden = false;
        setStatus('', false);
        form.elements.address1.focus?.();
      };

      const persistAddresses = async (nextList) => {
        const data = await window.ThemeRequests.requestJson('/api/customer/me', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ addresses: nextList }),
        });
        const serverAddrs = Array.isArray(data?.customer?.addresses) ? data.customer.addresses : nextList;
        addresses = serverAddrs;
        if (window._osCustomerData?.customer) {
          window._osCustomerData.customer.addresses = serverAddrs;
        }
        renderList();
        form.hidden = true;
        setStatus(lblSaved, false);
        window.ThemeToast?.show(lblSaved);
      };

      addBtn?.addEventListener('click', () => openForm(-1, null));
      cancelBtn?.addEventListener('click', () => {
        form.hidden = true;
        setStatus('', false);
      });

      listEl.addEventListener('click', async (e) => {
        const editBtn = e.target.closest('[data-customer-address-edit]');
        if (editBtn) {
          const idx = Number(editBtn.getAttribute('data-customer-address-edit'));
          if (Number.isInteger(idx) && addresses[idx]) openForm(idx, addresses[idx]);
          return;
        }
        const defBtn = e.target.closest('[data-customer-address-default]');
        if (defBtn) {
          const idx = Number(defBtn.getAttribute('data-customer-address-default'));
          if (!Number.isInteger(idx) || !addresses[idx]) return;
          const next = addresses.map((a, i) => ({ ...a, default: i === idx }));
          try { await persistAddresses(next); } catch (err) { setStatus(err.message || 'Could not update address.', true); }
          return;
        }
        const delBtn = e.target.closest('[data-customer-address-delete]');
        if (delBtn) {
          const idx = Number(delBtn.getAttribute('data-customer-address-delete'));
          if (!Number.isInteger(idx)) return;
          const next = addresses.filter((_, i) => i !== idx);
          try { await persistAddresses(next); } catch (err) { setStatus(err.message || 'Could not remove address.', true); }
        }
      });

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const idx = Number(fd.get('index'));
        const entry = {
          id: idx >= 0 && addresses[idx]?.id ? addresses[idx].id : undefined,
          name: String(fd.get('name') || '').trim(),
          phone: String(fd.get('phone') || '').trim(),
          address1: String(fd.get('address1') || '').trim(),
          address2: String(fd.get('address2') || '').trim(),
          city: String(fd.get('city') || '').trim(),
          province: String(fd.get('province') || '').trim(),
          zip: String(fd.get('zip') || '').trim(),
          country: String(fd.get('country') || '').trim() || 'Vietnam',
          default: Boolean(form.elements.default?.checked),
        };
        if (!entry.address1) return;
        let next = [...addresses];
        if (idx >= 0 && idx < next.length) next[idx] = entry;
        else next.push(entry);
        if (entry.default) {
          const targetIdx = idx >= 0 ? idx : next.length - 1;
          next = next.map((a, i) => ({ ...a, default: i === targetIdx }));
        }
        const btn = form.querySelector('button[type="submit"]');
        if (btn) {
          btn.setAttribute('disabled', 'disabled');
          btn.setAttribute('data-loading', 'true');
        }
        setStatus('', false);
        try {
          await persistAddresses(next);
        } catch (err) {
          setStatus(err.message || 'Could not save address.', true);
        } finally {
          if (btn) {
            btn.removeAttribute('disabled');
            btn.removeAttribute('data-loading');
          }
        }
      });

      renderList();
    });
  }

  function syncAccountTabFromHash() {
    const hash = location.hash.replace(/^#/, '');
    if (!hash) return;
    const trigger = document.querySelector(`[data-customer-account-tabs] [data-tab-trigger="${CSS.escape(hash)}"]`);
    if (trigger && trigger.getAttribute('aria-selected') !== 'true') {
      setTimeout(() => trigger.click(), 0);
    }
  }

  function initLogout(root) {
    root.querySelectorAll('[data-customer-logout]').forEach((btn) => {
      if (btn._bound) return;
      btn._bound = true;
      btn.addEventListener('click', async () => {
        await window.ThemeRequests.requestJson('/api/customer/logout', { method: 'POST' }).catch(() => {});
        clearCustomerHintCookie();
        window.location.href = '/account/login';
      });
    });
  }

  initCustomerHeader(document);
  window.ThemeCustomerAuth = {
    hasSessionHint: hasCustomerHintCookie,
    clearSessionHint: clearCustomerHintCookie,
    fetchMe: fetchCustomerMeOnce,
  };

  window.ThemeAutoMount?.register((root) => {
    initCustomerHeader(root);
    initCustomerLogin(root);
    initCustomerProfileForm(root);
    initCustomerAddresses(root);
    initLogout(root);
    syncAccountTabFromHash();
  });
})();
