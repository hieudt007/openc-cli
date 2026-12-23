// Marks a rail arrow that has nowhere left to go; the core native slider keeps no such state.
(() => {
  const mark = (track) => {
    const slider = track.closest('ui-slider');
    slider?.querySelector('[data-slider-prev]')?.toggleAttribute('data-at-end', track.scrollLeft <= 1);
    slider?.querySelector('[data-slider-next]')?.toggleAttribute('data-at-end', track.scrollLeft + track.clientWidth >= track.scrollWidth - 1);
  };
  const all = () => document.querySelectorAll('ui-slider [data-slider-track]').forEach(mark);
  document.addEventListener('scroll', (e) => { if (e.target.matches?.('[data-slider-track]')) mark(e.target); }, true);
  addEventListener('resize', all);
  addEventListener('load', all);
  all();
})();
