document.addEventListener("submit", (event) => {
  const form = event.target.closest("[data-tour-search]");
  if (!form) return;
  event.preventDefault();
  window.location.assign(form.querySelector("select").value);
});
document.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-copy-code]");
  if (!button) return;
  await navigator.clipboard.writeText(button.dataset.copyCode);
  button.textContent = button.dataset.copied;
});
document.addEventListener("click", (event) => {
  const toggle = event.target.closest("[data-review-toggle]");
  if (toggle) setTimeout(() => toggle.closest("product-reviews")?.querySelector("[data-review-form-wrap]")?.removeAttribute("hidden"));
  const nav = event.target.closest("[data-review-next], [data-review-back]");
  if (!nav) return;
  event.preventDefault();
  const form = nav.closest("[data-review-form]");
  const current = Number(form.querySelector("[data-review-step]:not([hidden])").dataset.reviewStep);
  const status = form.querySelector("[data-review-status]");
  const forward = nav.hasAttribute("data-review-next");
  const filled = current === 1 ? form.querySelector('[name="rating"]:checked') : form.querySelector("[data-review-comment]").value.trim();
  if (forward && !filled) { status.textContent = status.dataset.required; status.hidden = false; return; }
  status.hidden = true;
  const step = Math.min(3, current + (forward ? 1 : -1));
  form.querySelectorAll("[data-review-step]").forEach((el) => { el.hidden = el.dataset.reviewStep !== String(step); });
  form.querySelector("progress").value = step;
  form.querySelector("[data-review-back]").hidden = step === 1;
  form.querySelector("[data-review-next]").hidden = step === 3;
  form.querySelector("[data-review-submit]").hidden = step !== 3;
}, true);
// plugin-reviews resets the form only after the review was accepted: show the thank-you step then.
document.addEventListener("reset", (event) => {
  const form = event.target.closest("[data-review-form]");
  if (!form) return;
  form.querySelectorAll("[data-review-step]").forEach((el) => { el.hidden = el.dataset.reviewStep !== "done"; });
  form.querySelectorAll("[data-review-back], [data-review-next], [data-review-submit]").forEach((el) => { el.hidden = true; });
}, true);
