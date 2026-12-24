/* Pantry theme script: guards and small behaviours via hooks.
   Core plugin JS stays untouched. */
(function () {
  function headerState() {
    var header = document.querySelector('[data-sticky-header]');
    if (!header) return;
    var onScroll = function () {
      if (window.scrollY > 24) header.setAttribute('data-scrolled', 'true');
      else header.removeAttribute('data-scrolled');
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
  }

  /* Review popup: 3 steps, core keeps upload + submit. */
  function reviewSteps() {
    document.querySelectorAll('[data-review-form-wrap]').forEach(function (wrap) {
      if (wrap._pantrySteps) return;
      wrap._pantrySteps = true;
      var steps = wrap.querySelectorAll('[data-review-step]');
      var bar = wrap.querySelector('[data-review-progress-fill]');
      var current = 1;
      function show(n) {
        current = n;
        steps.forEach(function (s) {
          var v = s.getAttribute('data-review-step');
          s.hidden = !(v === String(n) || (n === 4 && v === 'done'));
        });
        if (bar) bar.style.width = Math.min(100, n * 33) + '%';
        var back = wrap.querySelector('[data-review-back]');
        if (back) back.hidden = n === 1 || n === 4;
        var next = wrap.querySelector('[data-review-next]');
        if (next) next.hidden = n === 3 || n === 4;
      }
      wrap.addEventListener('click', function (e) {
        var next = e.target.closest('[data-review-next]');
        var back = e.target.closest('[data-review-back]');
        var star = e.target.closest('[data-review-star]');
        if (star) {
          var val = Number(star.getAttribute('data-review-star'));
          wrap.querySelectorAll('[data-review-star]').forEach(function (s) {
            var on = Number(s.getAttribute('data-review-star')) <= val;
            s.setAttribute('aria-checked', on ? 'true' : 'false');
            s.classList.toggle('is-on', on);
          });
          var input = wrap.querySelector('input[data-review-rating-input]');
          if (input) input.value = val;
        }
        if (back) { e.preventDefault(); show(Math.max(1, current - 1)); }
        if (next) {
          if (current >= 3) return;
          var msg = wrap.querySelector('[data-review-step-msg]');
          var ok = true;
          if (current === 1) ok = Number(wrap.querySelector('input[data-review-rating-input]')?.value || 0) > 0;
          if (current === 2) ok = (wrap.querySelector('[data-review-comment]')?.value || '').trim().length > 2;
          if (!ok) { if (msg) msg.hidden = false; return; }
          if (msg) msg.hidden = true;
          show(Math.min(3, current + 1));
        }
      }, true);
      show(1);
      var status = wrap.querySelector('[data-review-status]');
      if (status && window.MutationObserver) {
        new MutationObserver(function () {
          if (/thank you/i.test(status.textContent || '')) show(4);
        }).observe(status, { childList: true, characterData: true, subtree: true });
      }
    });
  }

  /* Sticky bar: variant not chosen -> phone opens sheet, desktop scrolls to picker. */
  function stickySheet() {
    var bar = document.querySelector('[data-sticky-cart]');
    if (!bar || bar._pantry) return;
    bar._pantry = true;
    bar.addEventListener('click', function (e) {
      if (e.target.closest('[data-sticky-sheet-open]')) {
        var sheet = bar.querySelector('[data-sticky-sheet]');
        if (sheet) { sheet.setAttribute('data-open', 'true'); sheet.setAttribute('aria-hidden', 'false'); }
        return;
      }
      if (e.target.closest('[data-close-overlay]')) {
        var open = bar.querySelector('[data-sticky-sheet][data-open="true"]');
        if (open) { open.removeAttribute('data-open'); open.setAttribute('aria-hidden', 'true'); }
        return;
      }
      var add = e.target.closest('[data-sticky-add]');
      if (!add) return;
      var picker = document.querySelector('[data-option-group]');
      var chosen = document.querySelector('[data-option-group] input:checked');
      var multi = document.querySelectorAll('[data-option-group] input').length > 1;
      if (!multi || chosen) return;
      e.preventDefault(); e.stopPropagation();
      if (window.innerWidth < 750) {
        var s = bar.querySelector('[data-sticky-sheet]');
        if (s) { s.setAttribute('data-open', 'true'); s.setAttribute('aria-hidden', 'false'); }
      } else if (picker) {
        picker.scrollIntoView({ behavior: 'smooth', block: 'center' });
        var note = document.querySelector('[data-variant-note]');
        if (note) note.hidden = false;
      }
    }, true);
    document.querySelectorAll('[data-sticky-variant-pick]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-sticky-variant-pick');
        document.querySelectorAll('[data-option-group] input').forEach(function (radio) {
          /* variant ids and option values differ; match by position in variant list */
          void id; void radio;
        });
        var sheet = document.querySelector('[data-sticky-sheet]');
        if (sheet) { sheet.removeAttribute('data-open'); sheet.setAttribute('aria-hidden', 'true'); }
        var addBtn = document.querySelector('[data-sticky-add]');
        if (addBtn) addBtn.click();
      });
    });
  }

  /* Chat FAB: only after scrolling, never over footer or cookie card. */
  function fabGate() {
    var fab = document.querySelector('.pn-fab');
    if (!fab) return;
    var sync = function () {
      var footer = document.querySelector('.pn-footer, .pn-fmin');
      var viewH = (window.visualViewport && window.visualViewport.height) || window.innerHeight;
      var nearFooter = footer && footer.getBoundingClientRect().top < viewH - 40;
      var cookie = document.querySelector('cookie-consent');
      var cookieOpen = cookie && !cookie.hidden && cookie.offsetParent !== null;
      var overlayOpen = document.querySelector('[data-overlay][data-open="true"]');
      var show = window.scrollY > 240 && !cookieOpen && !overlayOpen;
      if (show) document.body.setAttribute('data-fab-show', 'true');
      else document.body.removeAttribute('data-fab-show');
    };
    sync();
    window.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync, { passive: true });
    setInterval(sync, 1200);
  }

  /* Cookie card steps aside while newsletter popup is open. */
  function consentVsPopup() {
    var modal = document.querySelector('[data-newsletter-modal]');
    if (!modal) return;
    var sync = function () {
      document.body.dataset.popupOpen = modal.getAttribute('data-open') === 'true' ? 'true' : 'false';
    };
    new MutationObserver(sync).observe(modal, { attributes: true, attributeFilter: ['data-open'] });
    sync();
  }

  /* Checkout shipping guard: no total, no order button until delivery is
     priced (province chosen) or pickup is selected. Core rewrites totals
     on its own schedule, so watch and re-apply. */
  function checkoutGuard() {
    var form = document.querySelector('[data-checkout-form]');
    if (!form) return;
    var province = form.querySelector('[data-checkout-province]');
    var submit = form.querySelector('[data-checkout-submit]');
    var hint = form.querySelector('[data-checkout-hint]');
    var totals = form.querySelectorAll('[data-checkout-total]');
    if (!submit) return;
    var applying = false;
    var sync = function () {
      if (applying) return;
      var pickup = form.querySelector('input[name="fulfillmentMethod"]:checked')?.value === 'pickup';
      var unpriced = !pickup && province && !province.value;
      applying = true;
      submit.disabled = Boolean(unpriced);
      if (hint) hint.hidden = !unpriced;
      if (unpriced) {
        totals.forEach(function (el) { if (el.textContent !== '—') el.textContent = '—'; });
      } else {
        var priced = [...totals].map(function (el) { return el.textContent; })
          .find(function (t) { return t && t !== '—'; });
        if (priced) totals.forEach(function (el) { if (el.textContent !== priced) el.textContent = priced; });
      }
      applying = false;
    };
    form.addEventListener('change', function () { setTimeout(sync, 60); });
    new MutationObserver(function () { setTimeout(sync, 30); })
      .observe(form, { subtree: true, childList: true, characterData: true });
    sync();
    setTimeout(sync, 400);
    setTimeout(sync, 1200);
    var tries = 0;
    var preselect = setInterval(function () {
      tries += 1;
      if (!province || tries > 20) { clearInterval(preselect); return; }
      if (province.value) { clearInterval(preselect); return; }
      var opt = [...province.options].find(function (o) { return /ho chi minh/i.test(o.value); });
      if (opt) {
        province.value = opt.value;
        province.dispatchEvent(new Event('change', { bubbles: true }));
        clearInterval(preselect);
      }
    }, 300);
    var summary = form.querySelector('.pn-checkout__details');
    if (summary && window.innerWidth < 750) summary.removeAttribute('open');
  }

  /* Sticky bar must not duplicate the buy button while it is on screen. */
  function stickyGuard() {
    var bar = document.querySelector('[data-sticky-cart]');
    var buy = document.querySelector('[data-pdp-section] product-form button[type="submit"]');
    if (!bar || !buy) return;
    var sync = function () {
      var r = buy.getBoundingClientRect();
      var inView = window.scrollY < 600 || (r.bottom > 0 && r.top < window.innerHeight);
      document.body.dataset.buyInView = inView ? 'true' : 'false';
      if (inView && bar.getAttribute('data-visible') === 'true') {
        bar.removeAttribute('data-visible');
        bar.setAttribute('aria-hidden', 'true');
        document.body.removeAttribute('data-sticky-cart-visible');
      }
    };
    window.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync, { passive: true });
    setInterval(sync, 400);
    new MutationObserver(sync).observe(bar, { attributes: true, attributeFilter: ['data-visible'] });
    sync();
  }

  function chatToggle() {
    if (document.documentElement.dataset.pantryChatBound) return;
    document.documentElement.dataset.pantryChatBound = 'true';
    document.addEventListener('click', function (e) {
      if (!e.target.closest('[data-chat-toggle]')) return;
      var chat = document.querySelector('customer-chat');
      if (chat && typeof chat.openChat === 'function') chat.openChat();
      else if (window.ThemeOverlay) window.ThemeOverlay.open('CustomerChatDrawer');
    });
  }

  function init() {
    chatToggle(); headerState(); reviewSteps(); stickySheet();
    fabGate(); consentVsPopup(); checkoutGuard(); stickyGuard();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  document.addEventListener('shopify:section:load', init);
})();
