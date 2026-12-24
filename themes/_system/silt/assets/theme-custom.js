/* Silt theme script: review steps, sticky variant guard, checkout total sync.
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
     to the summary/pay-button copies so they never go stale. Until a
     province is chosen (delivery), shipping is unknown, so no copy may
     present the subtotal as the final total or a pay amount: totals show
     the amount due so far plus "+ shipping", the shipping row says it is
     pending, and the pay button asks for the province instead of showing
     an amount. Core still owns validation on submit. */
  var totals = document.querySelectorAll("[data-checkout-total]");
  if (totals.length) {
    var province = document.querySelector("[data-checkout-province]");
    var payBtn = document.querySelector("[data-checkout-submit]");
    var payLabel = payBtn && payBtn.querySelector("[data-pay-label]");
    var paySep = payBtn && payBtn.querySelector("[data-pay-sep]");
    var totalLabel = document.querySelector("[data-checkout-total-label]");
    var shippingEl = document.querySelector("[data-checkout-shipping]");
    var pending = function () {
      if (!province || province.disabled || province.value) return false;
      var method = document.querySelector('input[name="fulfillmentMethod"]:checked');
      return !method || method.value !== "pickup";
    };
    var applying = false;
    var sync = function () {
      if (applying) return;
      applying = true;
      var isPending = pending();
      var base = totals[0].textContent.replace(/\s*\+ shipping$/, "");
      var text = isPending ? base + " + shipping" : base;
      totals.forEach(function (el) { if (el.textContent !== text) el.textContent = text; });
      if (shippingEl && isPending && shippingEl.textContent !== "Pending — select province") {
        shippingEl.textContent = "Pending — select province";
      }
      if (payBtn) payBtn.setAttribute("data-total-pending", isPending ? "true" : "false");
      if (payLabel) payLabel.textContent = isPending ? "Select province to pay" : "Pay now";
      if (paySep) paySep.hidden = isPending;
      var payTotal = payBtn && payBtn.querySelector("[data-checkout-total]");
      if (payTotal) payTotal.hidden = isPending;
      if (totalLabel) totalLabel.textContent = isPending ? "Total before shipping" : "Total";
      applying = false;
    };
    new MutationObserver(sync).observe(totals[0], { childList: true, characterData: true, subtree: true });
    document.addEventListener("change", function (e) {
      if (e.target === province || e.target.name === "fulfillmentMethod") sync();
    });
    sync();
  }

  /* Search overlay: themed clear button replaces the native blue cancel. */
  document.querySelectorAll("[data-search-clear]").forEach(function (btn) {
    var input = btn.closest("form") && btn.closest("form").querySelector('input[type="search"]');
    if (!input) return;
    var toggle = function () { btn.hidden = !input.value; };
    input.addEventListener("input", toggle);
    btn.addEventListener("click", function () {
      input.value = "";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      toggle();
      input.focus();
    });
    toggle();
  });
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

/* Judge fixes: sticky chrome, scroll-gated chat launcher, sticky-cart arm,
   filter sheet close. Hooks only; core JS untouched. */
(function () {
  /* Announcement height drives the sticky header offset. */
  var announce = document.querySelector(".announce");
  function setAnnounceHeight() {
    document.documentElement.style.setProperty(
      "--announce-height",
      announce ? announce.offsetHeight + "px" : "0px"
    );
  }
  setAnnounceHeight();
  window.addEventListener("resize", setAnnounceHeight, { passive: true });

  /* Chat launcher: appears after the first viewport, hides over the footer.
     A short sustain delay keeps transient scroll positions from flashing it. */
  var fab = document.querySelector(".floating-contact");
  if (fab) {
    var fabTimer = null;
    var footer = document.querySelector(".site-footer");
    var overFooter = false;
    function syncFab() {
      var want = window.scrollY > 420 && !overFooter;
      if (want && fab.getAttribute("data-fab-visible") !== "true" && !fabTimer) {
        fabTimer = setTimeout(function () {
          fabTimer = null;
          if (window.scrollY > 420 && !overFooter) fab.setAttribute("data-fab-visible", "true");
        }, 450);
      }
      if (!want) {
        if (fabTimer) { clearTimeout(fabTimer); fabTimer = null; }
        fab.removeAttribute("data-fab-visible");
      }
      if (overFooter) fab.setAttribute("data-over-footer", "true");
      else fab.removeAttribute("data-over-footer");
    }
    if (footer && "IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        overFooter = entries.some(function (e) { return e.isIntersecting; });
        syncFab();
      }, { rootMargin: "0px 0px -15% 0px" }).observe(footer);
    }
    window.addEventListener("scroll", syncFab, { passive: true });
    syncFab();
  }

  /* Sticky cart: core flips data-visible the moment the buy button leaves;
     arm the slide-in only after that state is sustained, and disarm over
     the footer, so it never sits on top of the gallery/quantity row. */
  var userScrolled = false;
  ["wheel", "touchmove", "keydown", "pointerdown"].forEach(function (evt) {
    window.addEventListener(evt, function () { userScrolled = true; }, { passive: true, once: true });
  });
  document.querySelectorAll("[data-sticky-cart]").forEach(function (bar) {
    var armTimer = null;
    var footerEl = document.querySelector(".site-footer");
    var overFooterBar = false;
    function syncArm() {
      var visible = userScrolled && bar.getAttribute("data-visible") === "true" && !overFooterBar;
      if (visible && bar.getAttribute("data-armed") !== "true" && !armTimer) {
        armTimer = setTimeout(function () {
          armTimer = null;
          if (userScrolled && bar.getAttribute("data-visible") === "true" && !overFooterBar) {
            bar.setAttribute("data-armed", "true");
          }
        }, 650);
      }
      if (!visible) {
        if (armTimer) { clearTimeout(armTimer); armTimer = null; }
        bar.removeAttribute("data-armed");
      }
    }
    new MutationObserver(syncArm).observe(bar, { attributes: true, attributeFilter: ["data-visible"] });
    ["wheel", "touchmove", "keydown", "pointerdown"].forEach(function (evt) {
      window.addEventListener(evt, syncArm, { passive: true });
    });
    if (footerEl && "IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        overFooterBar = entries.some(function (e) { return e.isIntersecting; });
        syncArm();
      }).observe(footerEl);
    }
    syncArm();
  });

  /* Filter sheet close button (panel markup is theme-owned). */
  document.addEventListener("click", function (e) {
    var close = e.target.closest("[data-filter-close]");
    if (!close) return;
    var popover = close.closest("[data-filter-popover]");
    var panel = popover && popover.querySelector("[data-filter-panel]");
    var toggle = popover && popover.querySelector("[data-filter-toggle]");
    if (panel) panel.hidden = true;
    if (toggle) toggle.setAttribute("aria-expanded", "false");
  });
})();
