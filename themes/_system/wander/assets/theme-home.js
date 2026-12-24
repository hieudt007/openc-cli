// Wander home/footer behaviour (group chrome-home).
(function () {
  if (window.__wanderHome) return;
  window.__wanderHome = true;
  // Hero search: the chosen destination is the route, month and travellers stay as query parameters.
  document.addEventListener('submit', (event) => {
    const form = event.target.closest('[data-booking-search]');
    if (!form) return;
    const destination = form.querySelector('[data-booking-destination]');
    if (destination) form.setAttribute('action', destination.value);
  });
  document.addEventListener('click', (event) => {
    const toggle = event.target.closest('[data-booking-footer-toggle]');
    if (!toggle) return;
    toggle.setAttribute('aria-expanded', String(toggle.getAttribute('aria-expanded') !== 'true'));
  });
})();
