// Moves the whole contact widget into the header so no floating button covers page content.
// The elements keep the listeners they bound to their own buttons.
customElements.whenDefined('customer-chat').then(() => {
  const fab = document.querySelector('.a-fab');
  const slot = document.querySelector('[data-chat-slot]');
  if (!fab || !slot) return;
  slot.append(fab);
  // moving it runs its disconnect cleanup, which drops the outside-click and Escape closers
  document.addEventListener('click', (e) => { if (!fab.contains(e.target)) fab.setOpen?.(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') fab.setOpen?.(false); });
});

// Links to #CustomerChatDrawer (help boxes) open the chat through its own button.
document.addEventListener('click', (e) => {
  const link = e.target.closest('a[href="#CustomerChatDrawer"]');
  const toggle = document.querySelector('[data-chat-toggle]');
  if (!link || !toggle) return;
  e.preventDefault();
  toggle.click();
});
