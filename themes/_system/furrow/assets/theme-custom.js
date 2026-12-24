/* Furrow theme script: header scroll state, review steps, sticky variant sheet.
   Core plugin JS stays untouched; this only adds behaviour via hooks. */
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
      if (wrap._furrowSteps) return;
      wrap._furrowSteps = true;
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
      }
      wrap.addEventListener('click', function (e) {
        var next = e.target.closest('[data-review-next]');
        var back = e.target.closest('[data-review-back]');
        var star = e.target.closest('[data-review-star]');
        if (star) {
          var val = Number(star.getAttribute('data-review-star'));
          wrap.querySelectorAll('[data-review-star]').forEach(function (s) {
            s.setAttribute('aria-checked', Number(s.getAttribute('data-review-star')) <= val ? 'true' : 'false');
            s.classList.toggle('is-on', Number(s.getAttribute('data-review-star')) <= val);
          });
          var input = wrap.querySelector('input[type="hidden"][data-review-rating-input]');
          if (input) input.value = val;
          var radio = wrap.querySelector('input[name="rating"][value="' + val + '"]');
          if (radio) radio.checked = true;
        }
        if (back) { e.preventDefault(); show(Math.max(1, current - 1)); }
        if (next) {
          var msg = wrap.querySelector('[data-review-step-msg]');
          var ok = true;
          if (current === 1) ok = Number(wrap.querySelector('input[type="hidden"][data-review-rating-input]')?.value || 0) > 0;
          if (current === 2) ok = (wrap.querySelector('[data-review-comment]')?.value || '').trim().length > 2;
          if (!ok) { if (msg) msg.hidden = false; return; }
          if (msg) msg.hidden = true;
          show(Math.min(3, current + 1));
        }
      }, true);
      show(1);
    });
  }

  /* Sticky bar: no variant chosen -> desktop scrolls to picker, phone opens sheet. */
  function stickySheet() {
    var bar = document.querySelector('[data-sticky-cart]');
    if (!bar || bar._furrow) return;
    bar._furrow = true;
    bar.addEventListener('click', function (e) {
      var add = e.target.closest('[data-sticky-add]');
      if (!add) return;
      var picker = document.querySelector('[data-option-group]');
      var chosen = document.querySelector('[data-option-group] input:checked');
      var multi = document.querySelectorAll('[data-option-group] input').length > 1;
      if (!multi || chosen) return;
      e.preventDefault(); e.stopPropagation();
      if (window.innerWidth < 750) {
        var sheet = document.querySelector('[data-sticky-sheet]');
        if (sheet) { sheet.setAttribute('data-opening', 'true'); requestAnimationFrame(function(){ sheet.setAttribute('data-open', 'true'); }); }
      } else if (picker) {
        picker.scrollIntoView({ behavior: 'smooth', block: 'center' });
        var note = document.querySelector('[data-variant-note]');
        if (note) note.hidden = false;
      }
    }, true);
    document.querySelectorAll('[data-sticky-variant-pick]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-sticky-variant-pick');
        var radio = document.querySelector('[data-option-group] input[value="' + id + '"]');
        if (radio) { radio.checked = true; radio.dispatchEvent(new Event('change', { bubbles: true })); }
        var sheet = document.querySelector('[data-sticky-sheet]');
        if (sheet) sheet.removeAttribute('data-open');
      });
    });
  }

  function reviewToggleGuard() {
    document.addEventListener('click', function (e) {
      var t = e.target.closest('[data-review-toggle]');
      if (!t) return;
      var wrap = t.closest('product-reviews')?.querySelector('[data-review-form-wrap]');
      if (wrap) wrap.setAttribute('hidden', '');
    }, true);
  }

  /* Chat FAB: only after the shopper scrolls, and never over the footer,
     so it cannot cover hero actions, labels or footer text. */
  function fabGate() {
    var fab = document.querySelector('.fab');
    if (!fab) return;
    var sync = function () {
      var footer = document.querySelector('.site-footer, .fmin');
      var viewH = (window.visualViewport && window.visualViewport.height) || window.innerHeight;
      var nearFooter = footer && footer.getBoundingClientRect().top < viewH - 40;
      var show = window.scrollY > 600 && !nearFooter;
      if (show) document.body.setAttribute('data-fab-show', 'true');
      else document.body.removeAttribute('data-fab-show');
    };
    sync();
    window.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync, { passive: true });
  }

  /* Cookie card and newsletter popup never stack: the card steps aside
     while the popup is open and returns after it closes. */
  function consentVsPopup() {
    var cookie = document.querySelector('cookie-consent');
    var modal = document.querySelector('[data-newsletter-modal]');
    if (!cookie || !modal) return;
    var sync = function () {
      var open = modal.getAttribute('data-open') === 'true';
      cookie.style.visibility = open ? 'hidden' : '';
      document.body.dataset.popupOpen = open ? 'true' : 'false';
    };
    new MutationObserver(sync).observe(modal, { attributes: true, attributeFilter: ['data-open'] });
    sync();
  }

  /* Checkout: no total and no order button until delivery is priced.
     Core rewrites totals on its own schedule, so watch and re-apply. */
  function checkoutGuard() {
    var form = document.querySelector('[data-checkout-form]');
    if (!form) return;
    var province = form.querySelector('[data-checkout-province]');
    var submit = form.querySelector('[data-checkout-submit]');
    var hint = form.querySelector('[data-checkout-hint]');
    var totals = form.querySelectorAll('[data-checkout-total]');
    if (!province || !submit) return;
    var applying = false;
    var sync = function () {
      if (applying) return;
      var pickup = form.querySelector('input[name="fulfillmentMethod"]:checked')?.value === 'pickup';
      var unpriced = !pickup && !province.value;
      applying = true;
      submit.disabled = unpriced;
      if (hint) hint.hidden = !unpriced;
      if (unpriced) totals.forEach(function (el) { if (el.textContent !== '—') el.textContent = '—'; });
      else {
        var priced = [...totals].map(function (el) { return el.textContent; }).find(function (t) { return t && t !== '—'; });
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
  }

  /* Sticky bar must not duplicate the buy button while it is on screen
     (full-page captures and slow scrolls included). */
  function stickyGuard() {
    var bar = document.querySelector('[data-sticky-cart]');
    var buy = document.querySelector('[data-pdp-section] product-form button[type="submit"]');
    if (!bar || !buy) return;
    var sync = function () {
      var r = buy.getBoundingClientRect();
      var inView = r.bottom > 0 && r.top < window.innerHeight;
      document.body.dataset.buyInView = inView ? 'true' : 'false';
      if (inView && bar.getAttribute('data-visible') === 'true') {
        bar.removeAttribute('data-visible');
        bar.setAttribute('aria-hidden', 'true');
        document.body.removeAttribute('data-sticky-cart-visible');
      }
    };
    window.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync, { passive: true });
    new MutationObserver(sync).observe(bar, { attributes: true, attributeFilter: ['data-visible'] });
    sync();
  }

  function chatToggle() {
    if (document.documentElement.dataset.furrowChatBound) return;
    document.documentElement.dataset.furrowChatBound = 'true';
    document.addEventListener('click', function (e) {
      if (!e.target.closest('[data-chat-toggle]')) return;
      var chat = document.querySelector('customer-chat');
      if (chat && typeof chat.openChat === 'function') chat.openChat();
      else if (window.ThemeOverlay) window.ThemeOverlay.open('CustomerChatDrawer');
    });
  }

  function init() { chatToggle(); headerState(); reviewSteps(); stickySheet(); reviewToggleGuard(); fabGate(); consentVsPopup(); checkoutGuard(); stickyGuard(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  document.addEventListener('shopify:section:load', init);
})();
