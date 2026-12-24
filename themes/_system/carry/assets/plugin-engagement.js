/**
 * OpenSale Base Theme — Engagement & Privacy (<cookie-consent> & <newsletter-popup>)
 */
(function () {
  function writeConsentCookie(accepted) {
    try {
      document.cookie = `os_cookie_consent=${accepted ? '1' : '0'}; path=/; max-age=15552000; SameSite=Lax`;
    } catch {}
  }

  function syncTrackingApis(prefs) {
    try {
      if (typeof window.gtag === 'function') {
        window.gtag('consent', 'update', {
          analytics_storage: prefs.analytics ? 'granted' : 'denied',
          ad_storage: prefs.marketing ? 'granted' : 'denied',
          ad_user_data: prefs.marketing ? 'granted' : 'denied',
          ad_personalization: prefs.marketing ? 'granted' : 'denied',
        });
      }
      if (window.ttq) {
        if (prefs.analytics || prefs.marketing) {
          window.ttq.grantConsent?.();
        } else {
          window.ttq.revokeConsent?.();
        }
      }
    } catch {}
  }

  class CookieConsent extends HTMLElement {
    connectedCallback() {
      if (this._bound) return;
      this._bound = true;
      this.STORAGE_KEY = 'os_cookie_consent_v1';
      this.prefsEl = this.querySelector('[data-cookie-prefs]');
      this.analyticsInput = this.querySelector('[data-cookie-analytics] input[type="checkbox"]');
      this.marketingInput = this.querySelector('[data-cookie-marketing] input[type="checkbox"]');

      this.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-cookie-action]');
        if (!btn) return;
        const action = btn.getAttribute('data-cookie-action');
        if (action === 'accept') {
          this.saveDecision({ status: 'accepted', analytics: true, marketing: true });
        } else if (action === 'decline') {
          this.saveDecision({ status: 'declined', analytics: false, marketing: false });
        } else if (action === 'toggle-prefs') {
          if (this.prefsEl) {
            const willOpen = this.prefsEl.hasAttribute('hidden');
            if (willOpen) this.prefsEl.removeAttribute('hidden');
            else this.prefsEl.setAttribute('hidden', '');
            btn.setAttribute('aria-expanded', String(willOpen));
          }
        } else if (action === 'save-prefs') {
          const analytics = this.analyticsInput ? Boolean(this.analyticsInput.checked) : true;
          const marketing = this.marketingInput ? Boolean(this.marketingInput.checked) : true;
          this.saveDecision({
            status: analytics || marketing ? 'custom' : 'declined',
            analytics,
            marketing,
          });
        }
      });

      this._onDocClick = (e) => {
        const reopen = e.target.closest('[data-cookie-consent-reopen]');
        if (reopen) {
          e.preventDefault();
          this._prevFocus = reopen;
          this.showBanner(true, true);
        }
      };
      this._onEscKey = (e) => {
        if (e.key === 'Escape' && this.getAttribute('data-open') === 'true' && this._reopenedManually) {
          e.preventDefault();
          this.hideBanner();
        }
      };
      document.addEventListener('click', this._onDocClick);
      document.addEventListener('keydown', this._onEscKey);

      const saved = this.readDecision();
      if (saved) {
        syncTrackingApis(saved);
        this.applyPrefs(saved);
      } else if (this.getAttribute('data-disabled') !== 'true' && window.self === window.top) {
        const delayMs = Math.max(0, Number(this.getAttribute('data-delay')) || 1000);
        this._timer = setTimeout(() => {
          if (!this.readDecision()) this.showBanner(false);
        }, delayMs);
      }
    }

    disconnectedCallback() {
      if (this._timer) clearTimeout(this._timer);
      if (this._onDocClick) document.removeEventListener('click', this._onDocClick);
      if (this._onEscKey) document.removeEventListener('keydown', this._onEscKey);
    }

    readDecision() {
      try {
        const raw = localStorage.getItem(this.STORAGE_KEY);
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    }

    applyPrefs(prefs) {
      if (this.analyticsInput) this.analyticsInput.checked = Boolean(prefs.analytics);
      if (this.marketingInput) this.marketingInput.checked = Boolean(prefs.marketing);
    }

    showBanner(openPrefs, manualReopen = false) {
      this._reopenedManually = Boolean(manualReopen);
      if (openPrefs && this.prefsEl) {
        this.prefsEl.removeAttribute('hidden');
        this.querySelector('[data-cookie-action="toggle-prefs"]')?.setAttribute('aria-expanded', 'true');
      }
      this.inert = false;
      this.removeAttribute('hidden');
      this.setAttribute('aria-hidden', 'false');
      requestAnimationFrame(() => {
        this.setAttribute('data-open', 'true');
        if (manualReopen) {
          const target = this.querySelector('button:not(:disabled), input:not(:disabled)');
          try { target?.focus({ preventScroll: true }); } catch {}
        }
      });
    }

    hideBanner() {
      const wasInBanner = this.contains(document.activeElement);
      this.removeAttribute('data-open');
      this.setAttribute('aria-hidden', 'true');
      this.inert = true;
      setTimeout(() => {
        if (!this.hasAttribute('data-open')) this.setAttribute('hidden', '');
      }, 280);
      if (wasInBanner && this._prevFocus && typeof this._prevFocus.focus === 'function') {
        try { this._prevFocus.focus({ preventScroll: true }); } catch {}
      }
      this._prevFocus = null;
      this._reopenedManually = false;
    }

    saveDecision(prefs) {
      const detail = { ...prefs, updatedAt: Date.now() };
      try {
        localStorage.setItem(this.STORAGE_KEY, JSON.stringify(detail));
      } catch {}
      writeConsentCookie(detail.analytics || detail.marketing);
      syncTrackingApis(detail);
      this.hideBanner();
      window.ThemeBus?.emit('consent:changed', detail);
      window.dispatchEvent(new CustomEvent('cookie-consent:change', { detail }));
    }
  }

  class NewsletterPopup extends HTMLElement {
    connectedCallback() {
      if (this._bound) return;
      this._bound = true;
      this.STORAGE_KEY = 'os_newsletter_popup_v1';
      this.modalEl = this.querySelector('[data-newsletter-modal]');
      this.delayMs = Math.max(0, Number(this.getAttribute('data-delay')) || 5000);
      this.cooldownDays = Math.max(1, Number(this.getAttribute('data-cooldown-days')) || 7);

      this.addEventListener('click', (e) => {
        if (e.target.closest('[data-newsletter-dismiss], [data-close-overlay]')) {
          this.saveState({ dismissedAt: Date.now() });
        }
      });

      this._onDocClick = (e) => {
        const trigger = e.target.closest('[data-newsletter-popup-open]');
        if (trigger && this.modalEl?.id) {
          e.preventDefault();
          window.ThemeOverlay?.open(this.modalEl.id);
        }
      };
      document.addEventListener('click', this._onDocClick);

      if (window.ThemeBus) {
        this._unsubLead = window.ThemeBus.on('lead:submitted', ({ payload }) => {
          const tags = payload && String(payload['contact[tags]'] || '');
          if (tags.includes('popup')) {
            this.saveState({ subscribed: true, dismissedAt: Date.now() });
            setTimeout(() => {
              if (this.modalEl?.id) window.ThemeOverlay?.close(this.modalEl.id);
            }, 900);
          }
        });
      }

      if (this.shouldAutoOpen()) {
        this._timer = setTimeout(() => this.tryAutoOpen(), this.delayMs);
      }
    }

    disconnectedCallback() {
      if (this._timer) clearTimeout(this._timer);
      if (this._onDocClick) document.removeEventListener('click', this._onDocClick);
      if (this._unsubLead) this._unsubLead();
    }

    readState() {
      try {
        const raw = localStorage.getItem(this.STORAGE_KEY);
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    }

    saveState(patch) {
      try {
        const prev = this.readState() || {};
        localStorage.setItem(this.STORAGE_KEY, JSON.stringify({ ...prev, ...patch }));
      } catch {}
    }

    shouldAutoOpen() {
      if (!this.modalEl?.id) return false;
      if (this.getAttribute('data-disabled') === 'true') return false;
      if (window.self !== window.top) return false;
      if (/^\/(cart|checkout|order-confirmation|account)/.test(window.location.pathname)) return false;
      const saved = this.readState();
      if (!saved) return true;
      if (saved.subscribed) return false;
      if (saved.dismissedAt) {
        const elapsedDays = (Date.now() - Number(saved.dismissedAt)) / (1000 * 60 * 60 * 24);
        if (elapsedDays < this.cooldownDays) return false;
      }
      return true;
    }

    tryAutoOpen() {
      if (!this.shouldAutoOpen()) return;
      if (document.querySelector('[data-overlay][data-open="true"]')) return;
      window.ThemeOverlay?.open(this.modalEl.id);
    }
  }

  class FloatingContact extends HTMLElement {
    connectedCallback() {
      if (this._bound) return;
      this._bound = true;
      this.toggleBtn = this.querySelector('[data-fab-toggle]');
      this.menuEl = this.querySelector('[data-fab-menu]');
      if (this.menuEl && this.getAttribute('data-fab-open') !== 'true') {
        this.menuEl.inert = true;
      }
      if (!this.toggleBtn) return;

      this.toggleBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = this.getAttribute('data-fab-open') === 'true';
        this.setOpen(!isOpen);
      });

      this.addEventListener('click', (e) => {
        if (e.target.closest('[data-fab-action]')) {
          this.setOpen(false);
        }
      });

      this._onDocClick = (e) => {
        if (this.getAttribute('data-fab-open') === 'true' && !this.contains(e.target)) {
          this.setOpen(false);
        }
      };
      this._onKey = (e) => {
        if (e.key === 'Escape' && this.getAttribute('data-fab-open') === 'true') {
          const returnFocus = this.contains(document.activeElement);
          this.setOpen(false);
          if (returnFocus) this.toggleBtn?.focus?.({ preventScroll: true });
        }
      };
      document.addEventListener('click', this._onDocClick);
      document.addEventListener('keydown', this._onKey);
    }

    disconnectedCallback() {
      if (this._onDocClick) document.removeEventListener('click', this._onDocClick);
      if (this._onKey) document.removeEventListener('keydown', this._onKey);
    }

    setOpen(open) {
      if (open) {
        this.setAttribute('data-fab-open', 'true');
        this.toggleBtn?.setAttribute('aria-expanded', 'true');
        if (this.menuEl) {
          this.menuEl.removeAttribute('hidden');
          this.menuEl.inert = false;
        }
      } else {
        this.removeAttribute('data-fab-open');
        this.toggleBtn?.setAttribute('aria-expanded', 'false');
        if (this.menuEl) {
          this.menuEl.setAttribute('hidden', '');
          this.menuEl.inert = true;
        }
      }
    }
  }

  if (!customElements.get('cookie-consent')) customElements.define('cookie-consent', CookieConsent);
  if (!customElements.get('newsletter-popup')) customElements.define('newsletter-popup', NewsletterPopup);
  if (!customElements.get('floating-contact')) customElements.define('floating-contact', FloatingContact);
})();
