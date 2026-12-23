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
  function init() { headerState(); reviewSteps(); stickySheet(); reviewToggleGuard(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  document.addEventListener('shopify:section:load', init);
})();
