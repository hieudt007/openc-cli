/* Wander booking layer over plugin-cart / plugin-checkout. Loaded by several sections: runs once. */
(function () {
  if (window.__bookingCart) return;
  window.__bookingCart = true;

  function init() {
    // Offer bar: plugin-cart writes shipping wording into a hidden node, the visible text is ours.
    const paintOffer = (cart) => {
      document.querySelectorAll('[data-booking-offer]').forEach((bar) => {
        const msg = bar.querySelector('[data-booking-offer-msg]');
        const rest = Number(bar.dataset.threshold || 0) - Number(cart?.total_price || 0);
        if (!msg) return;
        const money = window.ThemeMoney ? window.ThemeMoney.format(rest) : String(rest);
        msg.textContent = rest > 0 ? bar.dataset.textMore.replace('[amount]', money) : bar.dataset.textDone;
      });
    };
    window.ThemeBus?.on('cart:updated', ({ cart }) => cart && paintOffer(cart));

    // Client-rendered drawer lines and suggestions carry English strings from the plugin.
    const watch = (host, fn) => {
      new MutationObserver(fn).observe(host, { childList: true, subtree: true, characterData: true });
      fn();
    };
    document.querySelectorAll('#CartDrawer [data-cart-items]').forEach((host) => {
      const d = host.dataset;
      watch(host, () => {
        host.querySelectorAll('[data-cart-gift-badge]').forEach((el) => { if (el.textContent === 'Gift' && d.textGift !== 'Gift') el.textContent = d.textGift; });
        host.querySelectorAll('[data-cart-qty-readonly]').forEach((el) => { if (el.textContent.startsWith('Qty:')) el.textContent = el.textContent.replace('Qty', d.textQty); });
        host.querySelectorAll('[data-cart-qty][aria-label^="Decrease quantity"]').forEach((el) => el.setAttribute('aria-label', d.textLess));
        host.querySelectorAll('[data-cart-qty][aria-label^="Increase quantity"]').forEach((el) => el.setAttribute('aria-label', d.textMore));
      });
    });
    document.querySelectorAll('[data-cart-rec-list][data-text-add]').forEach((host) => {
      watch(host, () => host.querySelectorAll('[data-quick-add]').forEach((el) => el.setAttribute('aria-label', host.dataset.textAdd)));
    });

    // Checkout: a fee row only shows when there is a real amount to pay.
    document.querySelectorAll('[data-booking-fee-row] [data-checkout-shipping]').forEach((el) => {
      watch(el, () => {
        const row = el.closest('[data-booking-fee-row]');
        if (row) row.hidden = !/[1-9]/.test(el.textContent);
      });
    });

    // Search spotlight: focus the field when it opens.
    document.querySelectorAll('[data-booking-focus]').forEach((modal) => {
      new MutationObserver(() => {
        if (modal.getAttribute('data-open') === 'true') setTimeout(() => modal.querySelector('input[type="search"]')?.focus(), 60);
      }).observe(modal, { attributes: true, attributeFilter: ['data-open'] });
    });

    // Contact launcher steps aside while it would sit on a booking or pay button (small screens).
    const fab = document.querySelector('[data-booking-fab]');
    if (fab) {
      let queued = false;
      const range = document.createRange();
      const hasTextUnder = (el, box) => [...el.childNodes].some((node) => {
        if (node.nodeType !== 3 || !node.textContent.trim()) return false;
        range.selectNodeContents(node);
        return [...range.getClientRects()].some((r) => r.left < box.right && r.right > box.left && r.top < box.bottom && r.bottom > box.top);
      });
      const check = () => {
        queued = false;
        const box = fab.getBoundingClientRect();
        // Sample the launcher's footprint: step aside if a control or a line of text sits under it.
        let covered = false;
        if (window.innerWidth < 900 && box.width) {
          for (const fx of [0.1, 0.5, 0.9]) {
            for (const fy of [0.1, 0.5, 0.9]) {
              const el = document.elementsFromPoint(box.left + box.width * fx, box.top + box.height * fy).find((n) => !fab.contains(n));
              if (!el || el.closest('.drawer, .modal')) continue;
              covered = covered || Boolean(el.closest('a, button, input, select, textarea, label, summary')) || hasTextUnder(el, box);
            }
          }
        }
        fab.toggleAttribute('data-booking-away', covered);
      };
      const queue = () => { if (!queued) { queued = true; requestAnimationFrame(check); } };
      window.addEventListener('scroll', queue, { passive: true });
      document.querySelectorAll('[data-sticky-cart]').forEach((bar) => new MutationObserver(queue).observe(bar, { attributes: true }));
      setTimeout(queue, 600);
      window.addEventListener('resize', queue);
      window.ThemeBus?.on('cart:updated', () => setTimeout(queue, 300));
      queue();
    }
  }

  if (document.readyState === 'complete') init();
  else document.addEventListener('DOMContentLoaded', init);

  // Stock payment method names arrive in English from the platform; show them in the visitor's language.
  const host = document.querySelector('[data-payment-methods]');
  if (host) {
    const labels = { 'Cash on Delivery': host.dataset.labelCod, 'Bank Transfer': host.dataset.labelBank };
    const translate = () => {
      const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const label = labels[node.textContent.trim()];
        if (label && label !== node.textContent.trim()) node.textContent = label;
      }
    };
    new MutationObserver(translate).observe(host, { childList: true, subtree: true });
    translate();
  }
})();
