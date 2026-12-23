/* Loam theme script: review steps, sticky variant guard, checkout total sync.
   Core JS untouched; hooks only. */
(function () {
  /* Review form: three steps + done, progress, required-field gating.
     Core toggle flips formWrap hidden; the modal owns visibility, so
     unhide the wrap after core handles the click. */
  document.addEventListener("click", function (e) {
    var toggle = e.target.closest("[data-review-toggle]");
    if (toggle) {
      var host = toggle.closest("product-reviews");
      var wrap = host && host.querySelector("[data-review-form-wrap]");
      if (wrap) wrap.removeAttribute("hidden");
    }
    var next = e.target.closest("[data-review-next]");
    var back = e.target.closest("[data-review-back]");
    if (!next && !back) return;
    var form = e.target.closest("[data-review-form]");
    if (!form) return;
    var current = form.querySelector("[data-review-step]:not([hidden])") || e.target.closest("[data-review-step]");
    var cur = current ? current.getAttribute("data-review-step") : "1";
    if (next) {
      var valid = true;
      if (cur === "1") valid = Boolean(form.querySelector('input[name="rating"]:checked'));
      if (cur === "2") {
        var comment = form.querySelector("[data-review-comment]");
        valid = Boolean(comment && comment.value.trim());
      }
      var err = current && current.querySelector("[data-review-step-error]");
      if (!valid) { if (err) err.hidden = false; return; }
      if (err) err.hidden = true;
    }
    var target = String(Math.min(3, Math.max(1, Number(cur) + (next ? 1 : -1))));
    showReviewStep(form, target);
  });
  function showReviewStep(form, target) {
    form.querySelectorAll("[data-review-step]").forEach(function (step) {
      step.hidden = step.getAttribute("data-review-step") !== target;
    });
    var bar = form.querySelector("[data-review-progress]");
    if (bar) bar.style.width = target === "done" ? "100%" : String(Number(target) * 33) + "%";
  }
  document.querySelectorAll("[data-review-form]").forEach(function (form) {
    var status = form.querySelector("[data-review-status]");
    if (!status) return;
    new MutationObserver(function () {
      if (/thank you/i.test(status.textContent)) showReviewStep(form, "done");
    }).observe(status, { childList: true, characterData: true, subtree: true });
  });

  /* Footer link columns: accordion closed by default on phones. */
  if (window.innerWidth <= 800) {
    document.querySelectorAll("[data-footer-accordion]").forEach(function (d) {
      d.removeAttribute("open");
    });
  }

  /* Sticky bar: no variant field in the bar. With no variant chosen in the
     product picker, intercept Add (capture phase, before core): phone opens
     the variant sheet, desktop scrolls to the picker with a message. */
  document.addEventListener("click", function (e) {
    var add = e.target.closest("[data-sticky-add]");
    if (!add) return;
    var picker = document.querySelector("variant-picker");
    if (!picker) return;
    var groups = picker.querySelectorAll("[data-option-group]");
    if (!groups.length) return;
    var chosen = Array.prototype.every.call(groups, function (grp) {
      return grp.querySelector('input[type="radio"]:checked, select');
    });
    if (chosen) return;
    e.preventDefault();
    e.stopPropagation();
    if (window.innerWidth < 750) {
      var sheet = document.querySelector("[data-sticky-sheet-open]");
      if (sheet && window.ThemeOverlay) window.ThemeOverlay.open(sheet.id);
    } else {
      picker.scrollIntoView({ behavior: "smooth", block: "center" });
      var msg = picker.querySelector("[data-variant-message]");
      if (msg) msg.hidden = false;
    }
  }, true);

  /* Sheet pick: check matching picker radios, dispatch change, close. */
  document.addEventListener("click", function (e) {
    var opt = e.target.closest("[data-sheet-variant]");
    if (!opt || opt.disabled) return;
    var picker = document.querySelector("variant-picker");
    var values = (opt.getAttribute("data-options") || "").split("||");
    if (picker) {
      var groups = picker.querySelectorAll("[data-option-group]");
      groups.forEach(function (grp, idx) {
        var target = values[idx];
        if (!target) return;
        grp.querySelectorAll('input[type="radio"]').forEach(function (radio) {
          if (radio.value === target && !radio.checked) {
            radio.checked = true;
            radio.dispatchEvent(new Event("change", { bubbles: true }));
          }
        });
      });
      var msg = picker.querySelector("[data-variant-message]");
      if (msg) msg.hidden = true;
    }
    var sheet = opt.closest("[data-sticky-sheet-open]");
    if (sheet && window.ThemeOverlay) window.ThemeOverlay.close(sheet.id);
  });

  /* Checkout: core updates only the first [data-checkout-total]; mirror it
     to the summary/pay-button copies so they never go stale. */
  var totals = document.querySelectorAll("[data-checkout-total]");
  if (totals.length > 1) {
    var sync = function () {
      var text = totals[0].textContent;
      totals.forEach(function (el, i) { if (i > 0) el.textContent = text; });
    };
    new MutationObserver(sync).observe(totals[0], { childList: true, characterData: true, subtree: true });
  }
})();

/* Rail arrows live in the section head, outside <ui-slider>; wire them to the slider in the same section. */
(function () {
  document.querySelectorAll('[data-slider-prev], [data-slider-next]').forEach(function (btn) {
    if (btn.closest('ui-slider')) return;
    btn.addEventListener('click', function () {
      var section = btn.closest('section, .shopify-section') || document;
      var slider = section.querySelector('ui-slider');
      if (!slider) return;
      var next = btn.hasAttribute('data-slider-next');
      if (slider._swiperInstance) {
        if (next) slider._swiperInstance.slideNext(); else slider._swiperInstance.slidePrev();
        return;
      }
      var track = slider.querySelector('[data-slider-track]');
      if (track) track.scrollBy({ left: (next ? 1 : -1) * Math.max(280, Math.round(track.clientWidth * 0.8)), behavior: 'smooth' });
    });
  });
})();
