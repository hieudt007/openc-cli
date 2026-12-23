// A popup inside the sticky buy column cannot cover the header: give it the page as its parent.
document.querySelectorAll('.a-pdp-modal').forEach((modal) => document.body.append(modal));
