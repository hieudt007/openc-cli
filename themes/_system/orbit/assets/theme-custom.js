/* Orbit theme script: review wizard steps, sticky-bar variant sheet,
   footer accordion on phones. Core behaviour stays in plugin-*.js. */
(function () {
  'use strict';

  /* Footer link columns: expanded on desktop, accordion on phones. */
  function syncFooterAccordions() {
    var mobile = window.matchMedia('(max-width: 734px)').matches;
    document.querySelectorAll('.orb-footer__col').forEach(function (col) {
      if (mobile) {
        if (!col.dataset.orbTouched) col.removeAttribute('open');
      } else {
        col.setAttribute('open', '');
      }
    });
  }
  document.addEventListener('click', function (e) {
    var summary = e.target.closest('.orb-footer__col > summary');
    if (summary) summary.parentElement.dataset.orbTouched = 'true';
  });
  window.addEventListener('resize', syncFooterAccordions);
  syncFooterAccordions();

  /* Review modal: core toggles the inline form wrap; Orbit opens a modal
     instead, so intercept in capture phase (require-login handler in
     plugin-reviews.js is registered earlier and still wins). */
  document.addEventListener('click', function (e) {
    var toggle = e.target.closest('[data-review-toggle]');
    if (!toggle) return;
    var modalId = toggle.getAttribute('data-modal-open');
    if (!modalId) return;
    e.preventDefault();
    e.stopPropagation();
    if (window.ThemeOverlay) window.ThemeOverlay.open(modalId);
  }, true);

  /* Review wizard: theme owns the steps only. */
  function initReviewWizard(form) {
    if (form._orbWizard) return;
    form._orbWizard = true;
    var steps = Array.prototype.slice.call(form.querySelectorAll('[data-review-step]'));
    var backBtn = form.querySelector('[data-review-back]');
    var nextBtn = form.querySelector('[data-review-next]');
    var submitBtn = form.querySelector('[data-review-submit]');
    var errorEl = form.querySelector('[data-review-error]');
    var statusEl = form.querySelector('[data-review-status]');
    var labelEl = form.querySelector('[data-review-step-label]');
    var fillEl = form.querySelector('[data-review-progress-fill]');
    var current = 0; // index into ['1','2','3','done']

    function show(index) {
      current = index;
      steps.forEach(function (step, i) { step.hidden = i !== index; });
      var isDone = index === steps.length - 1;
      if (backBtn) backBtn.hidden = index === 0 || isDone;
      if (nextBtn) nextBtn.hidden = index >= 2;
      if (submitBtn) submitBtn.hidden = index !== 2;
      if (labelEl) labelEl.hidden = isDone;
      if (labelEl && !isDone) labelEl.textContent = 'Step ' + (index + 1) + ' of 3';
      if (fillEl) fillEl.style.width = isDone ? '100%' : ((index + 1) / 3 * 100) + '%';
      if (errorEl) errorEl.hidden = true;
    }

    function fail(message, focusEl) {
      if (errorEl) {
        errorEl.textContent = message;
        errorEl.hidden = false;
      }
      if (focusEl) focusEl.focus();
      return false;
    }

    function validate(index) {
      if (index === 0) {
        var rating = form.querySelector('input[name="rating"]:checked');
        if (!rating) return fail('Please choose a star rating.', form.querySelector('input[name="rating"]'));
      }
      if (index === 1) {
        var comment = form.querySelector('[data-review-comment]');
        if (!comment || !comment.value.trim()) return fail('Please write your review.', comment);
      }
      if (index === 2) {
        var name = form.querySelector('[data-review-name]');
        if (!name || !name.value.trim()) return fail('Please enter your name.', name);
      }
      return true;
    }

    if (nextBtn) {
      nextBtn.addEventListener('click', function () {
        if (validate(current)) show(Math.min(current + 1, 2));
      });
    }
    if (backBtn) {
      backBtn.addEventListener('click', function () { show(Math.max(current - 1, 0)); });
    }

    /* Block core submit until the final step is valid. */
    form.addEventListener('submit', function (e) {
      if (current !== 2) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (validate(current)) show(Math.min(current + 1, 2));
        return;
      }
      if (!validate(2) || !validate(0) || !validate(1)) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    }, true);

    /* Core reports success through the status element; show the done step. */
    if (statusEl && window.MutationObserver) {
      var doneShown = false;
      var observer = new MutationObserver(function () {
        if (doneShown) return;
        var text = statusEl.textContent || '';
        if (/thank you/i.test(text)) {
          doneShown = true;
          observer.disconnect();
          statusEl.hidden = true;
          show(steps.length - 1);
        }
      });
      observer.observe(statusEl, { childList: true, characterData: true, subtree: true, attributes: true });
    }

    show(0);
  }

  function initWizards(root) {
    (root || document).querySelectorAll('[data-review-form]').forEach(initReviewWizard);
  }
  if (window.ThemeAutoMount && window.ThemeAutoMount.register) {
    window.ThemeAutoMount.register(initWizards);
  } else {
    initWizards(document);
  }

  /* Sticky bar: no variant field in the bar. With no variant chosen yet,
     open a sheet that clones the PDP variant picker; otherwise add. */
  function variantChosen() {
    var picker = document.querySelector('[data-pdp-section] variant-picker');
    if (!picker) return true;
    var groups = picker.querySelectorAll('[data-option-group]');
    if (!groups.length) return true;
    return Array.prototype.every.call(groups, function (group) {
      return Boolean(group.querySelector('input[type="radio"]:checked, select'));
    });
  }

  document.addEventListener('click', function (e) {
    var addBtn = e.target.closest('[data-sticky-add]');
    if (!addBtn) return;
    var bar = addBtn.closest('[data-sticky-cart]');
    if (!bar || addBtn.disabled) return;

    if (!variantChosen()) {
      e.preventDefault();
      e.stopPropagation();
      var sheet = bar.querySelector('[data-overlay]');
      var body = bar.querySelector('[data-sticky-sheet-body]');
      var picker = document.querySelector('[data-pdp-section] variant-picker');
      if (sheet && body && picker) {
        body.innerHTML = '';
        var clone = picker.cloneNode(true);
        clone.removeAttribute('id');
        body.appendChild(clone);
        var confirm = document.createElement('button');
        confirm.type = 'button';
        confirm.className = 'button button--full';
        confirm.textContent = addBtn.getAttribute('data-add-text') || 'Add to Bag';
        confirm.addEventListener('click', function () {
          var groups = clone.querySelectorAll('[data-option-group]');
          var allChosen = Array.prototype.every.call(groups, function (group) {
            return Boolean(group.querySelector('input[type="radio"]:checked'));
          });
          if (!allChosen) return;
          /* Mirror the choice into the real picker so core updates state. */
          clone.querySelectorAll('input[type="radio"]:checked').forEach(function (input) {
            var real = picker.querySelector(
              'input[type="radio"][name="' + input.name + '"][value="' + input.value + '"]'
            );
            if (real) {
              real.checked = true;
              real.dispatchEvent(new Event('change', { bubbles: true }));
            }
          });
          if (window.ThemeOverlay) window.ThemeOverlay.close(sheet.id);
          addBtn.click();
        });
        body.appendChild(confirm);
        if (window.ThemeOverlay) window.ThemeOverlay.open(sheet.id);
      }
      return;
    }

    /* Variant chosen: add directly through the PDP form. */
    var form = document.querySelector('[data-pdp-section] product-form form');
    var qtyInput = bar.querySelector('[data-sticky-qty]');
    if (form) {
      e.preventDefault();
      e.stopPropagation();
      if (qtyInput) {
        var formQty = document.querySelector('input[name="quantity"][form="' + form.id + '"]');
        if (formQty) formQty.value = qtyInput.value;
      }
      form.requestSubmit();
    }
  }, true);
})();

/* Reveal fallback: core IO can miss sections on fast scroll / full-page
   capture; reveal pending sections once they enter the viewport band. */
(function () {
  function sweep() {
    var vh = window.innerHeight || 900;
    document.querySelectorAll('[data-reveal="pending"]').forEach(function (el) {
      var r = el.getBoundingClientRect();
      if (r.top < vh + 240 && r.bottom > -240) el.setAttribute('data-reveal', 'visible');
    });
  }
  window.addEventListener('scroll', sweep, { passive: true });
  window.addEventListener('resize', sweep);
  document.addEventListener('DOMContentLoaded', function () { setTimeout(sweep, 400); });
  setTimeout(sweep, 1200);
  setInterval(sweep, 600);
})();

/* Newsletter popup: a real click anywhere outside it dismisses it (and
   records the dismissal), so it never traps focus over other UI. */
(function () {
  document.addEventListener('click', function (e) {
    var modal = document.querySelector('[data-newsletter-modal][data-open="true"]');
    if (!modal || modal.contains(e.target) && e.target !== modal) return;
    if (e.target !== modal && !modal.contains(e.target)) return;
    /* Click landed on the popup backdrop: dismiss it and any open filter
       panel; the click itself is not delivered underneath. */
    e.preventDefault();
    e.stopPropagation();
    document.querySelectorAll('[data-filter-panel]').forEach(function (panel) { panel.hidden = true; });
  }, true);
})();

/* Floating contact: stay out of the way until the shopper has scrolled
   past the first screen (or reaches the footer), so it never covers
   hero, price, card or accordion content at rest. */
(function () {
  function syncFab() {
    var fab = document.querySelector('.orb-fab');
    if (!fab) return;
    var footer = document.querySelector('footer, .orb-footer');
    /* Never cover footer rows: on phones the button steps aside once the
       footer enters the viewport; on desktop it docks just above the
       footer instead, so it stays reachable without covering a row. */
    var footerTop = footer ? footer.getBoundingClientRect().top : Infinity;
    var nearFooter = footerTop < window.innerHeight - 80;
    var mobile = window.matchMedia('(max-width: 734px)').matches;
    var show = (window.scrollY > window.innerHeight * 0.75 && !(nearFooter && mobile)) || fab.getAttribute('data-fab-open') === 'true';
    fab.setAttribute('data-fab-visible', show ? 'true' : 'false');
    if (show && nearFooter && !mobile) {
      fab.style.bottom = Math.max(16, window.innerHeight - footerTop + 16) + 'px';
    } else {
      fab.style.bottom = '';
    }
  }
  window.addEventListener('scroll', syncFab, { passive: true });
  window.addEventListener('resize', syncFab);
  document.addEventListener('click', function () { setTimeout(syncFab, 50); });
  document.addEventListener('DOMContentLoaded', syncFab);
  syncFab();
})();

/* Search overlay: own clear button (thin icon, matching Close) and
   restore the Popular suggestions when the query is emptied. */
(function () {
  var input = document.getElementById('SearchModalInput');
  if (!input) return;
  var clear = document.querySelector('[data-search-clear]');
  var results = document.querySelector('[data-predictive-results]');
  var idle = results ? results.innerHTML : '';
  function sync() { if (clear) clear.hidden = !input.value; }
  input.addEventListener('input', function () {
    sync();
    if (!input.value.trim() && results) results.innerHTML = idle;
  });
  if (clear) clear.addEventListener('click', function () {
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    if (results) results.innerHTML = idle;
    sync();
    input.focus();
  });
  sync();
})();

