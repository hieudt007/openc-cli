/* Pulse custom storefront interactions (non-core UI helpers) */
(function () {
  function initFooterAccordions(root) {
    (root || document).querySelectorAll("[data-footer-accordion]").forEach(function (btn) {
      if (btn.dataset.bound === "true") return;
      btn.dataset.bound = "true";
      btn.addEventListener("click", function () {
        var col = btn.closest(".pulse-footer__col");
        if (!col) return;
        var open = col.getAttribute("data-open") === "true";
        col.setAttribute("data-open", open ? "false" : "true");
        btn.setAttribute("aria-expanded", open ? "false" : "true");
      });
    });
  }

  function initStickyVariantGuard() {
    var picker = document.querySelector("variant-picker");
    var promptEl = picker ? picker.querySelector("[data-picker-prompt]") : null;
    if (picker) {
      picker.addEventListener("change", function () {
        if (promptEl) promptEl.hidden = true;
      });
    }

    document.addEventListener(
      "click",
      function (e) {
        var btn = e.target.closest("[data-sticky-add]");
        if (!btn) return;
        var bar = btn.closest("[data-sticky-cart]");
        if (!bar || bar.getAttribute("data-multi-variant") !== "true") return;
        if (!picker) return;

        var groups = picker.querySelectorAll("[data-option-group]");
        var allSelected = Array.prototype.every.call(groups, function (grp) {
          return Boolean(grp.querySelector('input[type="radio"]:checked'));
        });
        if (allSelected) return;

        e.preventDefault();
        e.stopPropagation();

        if (window.innerWidth < 750) {
          var sheet = document.querySelector("[data-sticky-sheet-open]");
          if (sheet) {
            sheet.removeAttribute("hidden");
            sheet.setAttribute("data-open", "true");
          }
        } else {
          picker.scrollIntoView({ behavior: "smooth", block: "center" });
          if (promptEl) promptEl.hidden = false;
        }
      },
      true
    );

    document.addEventListener("click", function (e) {
      var pick = e.target.closest("[data-sticky-pick-variant]");
      if (!pick || !picker) return;
      var opts = (pick.getAttribute("data-variant-options") || "").split("||");
      var groups = picker.querySelectorAll("[data-option-group]");
      Array.prototype.forEach.call(groups, function (grp, idx) {
        var val = opts[idx];
        if (!val) return;
        var radio = Array.prototype.find.call(grp.querySelectorAll('input[type="radio"]'), function (r) {
          return r.value === val;
        });
        if (radio) radio.checked = true;
      });
      picker.dispatchEvent(new Event("change", { bubbles: true }));
      var sheet = pick.closest("[data-sticky-sheet-open]");
      if (sheet) {
        sheet.setAttribute("data-open", "false");
        sheet.setAttribute("hidden", "");
      }
    });
  }

  function initReviewSteps(root) {
    (root || document).querySelectorAll("[data-review-form]").forEach(function (form) {
      if (form.dataset.stepsBound === "true") return;
      form.dataset.stepsBound = "true";
      var modal = form.closest("[data-overlay-panel]") || form.parentElement;
      var progress = modal ? modal.querySelector("[data-review-progress]") : null;
      var statusEl = form.querySelector("[data-review-status]");

      function showStep(step) {
        form.setAttribute("data-current-step", String(step));
        if (progress) progress.setAttribute("data-review-progress", String(step));
        form.querySelectorAll("[data-review-step]").forEach(function (panel) {
          if (panel.getAttribute("data-review-step") === String(step)) panel.removeAttribute("hidden");
          else panel.setAttribute("hidden", "");
        });
        if (statusEl) statusEl.setAttribute("hidden", "");
      }

      document.addEventListener("click", function (ev) {
        if (ev.target.closest("[data-review-toggle]")) {
          showStep(1);
        }
      });

      function showErr(msg) {
        if (!statusEl) return;
        statusEl.textContent = msg;
        statusEl.removeAttribute("hidden");
      }

      form.addEventListener("click", function (e) {
        var nextBtn = e.target.closest("[data-review-next]");
        var backBtn = e.target.closest("[data-review-back]");
        var cur = Number(form.getAttribute("data-current-step") || 1);

        if (backBtn) {
          showStep(Math.max(1, cur - 1));
          return;
        }
        if (nextBtn) {
          if (cur === 1 && !form.querySelector('input[name="rating"]:checked')) {
            showErr("Please select a rating.");
            return;
          }
          if (cur === 2) {
            var comment = form.querySelector("[data-review-comment]");
            if (comment && !comment.value.trim()) {
              showErr("Please share a short comment.");
              comment.focus();
              return;
            }
          }
          showStep(Math.min(4, cur + 1));
        }
      });

      form.addEventListener(
        "submit",
        function (e) {
          var cur = form.getAttribute("data-current-step");
          if (cur !== "4") {
            e.preventDefault();
            e.stopPropagation();
            return;
          }
          var nameInput = form.querySelector("[data-review-name]");
          if (nameInput && !nameInput.value.trim()) {
            e.preventDefault();
            e.stopPropagation();
            showErr("Please enter your name.");
            nameInput.focus();
            return;
          }
        },
        true
      );

      if (statusEl && typeof MutationObserver === "function") {
        var obs = new MutationObserver(function () {
          var txt = (statusEl.textContent || "").trim();
          if (txt && !statusEl.hasAttribute("hidden") && !statusEl.className.includes("text-danger") && txt.toLowerCase().indexOf("thank you") !== -1) {
            showStep("done");
          }
        });
        obs.observe(statusEl, { childList: true, characterData: true, subtree: true, attributes: true });
      }
    });
  }

  function initScrollGatedFab() {
    var fab = document.querySelector(".pulse-fab");
    if (!fab) return;
    var footer = document.querySelector("#os-section-footer, footer");

    function updateFab() {
      var chatOpen = Boolean(document.querySelector('[data-chat-drawer][data-open="true"]'));
      if (chatOpen) {
        fab.setAttribute("data-fab-visible", "true");
        return;
      }
      var scrolled = window.scrollY >= 120;
      var overFooter = false;
      if (footer) {
        var r = footer.getBoundingClientRect();
        overFooter = r.top < window.innerHeight - 24;
      }
      if (scrolled && !overFooter) {
        fab.setAttribute("data-fab-visible", "true");
      } else {
        fab.removeAttribute("data-fab-visible");
      }
    }

    window.addEventListener("scroll", updateFab, { passive: true });
    window.addEventListener("resize", updateFab, { passive: true });
    updateFab();
  }

  document.addEventListener("DOMContentLoaded", function () {
    initFooterAccordions(document);
    initStickyVariantGuard();
    initReviewSteps(document);
    initScrollGatedFab();
  });

  document.addEventListener("shopify:section:load", function (e) {
    initFooterAccordions(e.target);
    initReviewSteps(e.target);
  });
})();
