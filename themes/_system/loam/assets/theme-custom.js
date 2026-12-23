/* Loam theme script: review form steps only (core JS untouched). */
(function () {
  document.addEventListener("click", function (e) {
    var next = e.target.closest("[data-review-next]");
    var back = e.target.closest("[data-review-back]");
    if (!next && !back) return;
    var form = e.target.closest("[data-review-form]");
    if (!form) return;
    var steps = form.querySelectorAll("[data-review-step]");
    steps.forEach(function (step) {
      var show = next ? step.getAttribute("data-review-step") === "2" : step.getAttribute("data-review-step") === "1";
      step.hidden = !show;
    });
  });
})();
