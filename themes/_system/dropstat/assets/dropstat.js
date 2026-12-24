/* dropstat theme behavior: enter screen, countdown, hotspots, music,
   size gating, review wizard, favorites, track order, view toggle, try-on. */
(function () {
  'use strict';

  function ready(fn) {
    if (document.readyState !== 'loading') fn();
    else document.addEventListener('DOMContentLoaded', fn);
  }

  /* ---------- Enter screen + music unlock ---------- */
  var music = { ctx: null, nodes: null, playing: false };

  function buildPad() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    var ctx = new AC();
    var master = ctx.createGain();
    master.gain.value = 0;
    var filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    filter.connect(master);
    master.connect(ctx.destination);
    var freqs = [110, 164.81, 220, 277.18];
    var oscs = freqs.map(function (f, i) {
      var osc = ctx.createOscillator();
      osc.type = i % 2 ? 'triangle' : 'sine';
      osc.frequency.value = f;
      var g = ctx.createGain();
      g.gain.value = 0.05 / (i + 1);
      var lfo = ctx.createOscillator();
      lfo.frequency.value = 0.07 + i * 0.03;
      var lfoGain = ctx.createGain();
      lfoGain.gain.value = 0.02;
      lfo.connect(lfoGain);
      lfoGain.connect(g.gain);
      osc.connect(g);
      g.connect(filter);
      osc.start();
      lfo.start();
      return osc;
    });
    return { ctx: ctx, master: master, oscs: oscs };
  }

  function setMusic(on) {
    var host = document.querySelector('[data-music-player]');
    if (on && !music.nodes) music.nodes = buildPad();
    if (!music.nodes) return;
    var ctx = music.nodes.ctx;
    if (ctx.state === 'suspended') ctx.resume();
    var t = ctx.currentTime;
    music.nodes.master.gain.cancelScheduledValues(t);
    music.nodes.master.gain.setValueAtTime(music.nodes.master.gain.value, t);
    music.nodes.master.gain.linearRampToValueAtTime(on ? 0.6 : 0, t + 1.2);
    music.playing = on;
    if (host) {
      host.setAttribute('data-playing', on ? 'true' : 'false');
      var btn = host.querySelector('[data-music-toggle]');
      if (btn) {
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        btn.setAttribute('aria-label', on ? 'Pause music' : 'Play music');
      }
      var playIcon = host.querySelector('[data-music-icon-play]');
      var pauseIcon = host.querySelector('[data-music-icon-pause]');
      if (playIcon) playIcon.hidden = on;
      if (pauseIcon) pauseIcon.hidden = !on;
    }
  }

  function initMusic() {
    var host = document.querySelector('[data-music-player]');
    if (!host) return;
    var btn = host.querySelector('[data-music-toggle]');
    if (btn) btn.addEventListener('click', function () { setMusic(!music.playing); });
  }

  function initEnter() {
    var screen = document.querySelector('[data-enter-screen]');
    if (!screen) return;
    var seen = false;
    try { seen = sessionStorage.getItem('ds_entered') === '1'; } catch (e) { seen = false; }
    if (seen) return;
    var dismissed = false;
    var shown = false;
    /* The gate appears after a short idle beat; a shopper who starts
       scrolling or tapping immediately is never interrupted. */
    var showTimer = setTimeout(show, 1800);
    function cancelShow() {
      if (shown) return;
      clearTimeout(showTimer);
      dismissed = true;
      try { sessionStorage.setItem('ds_entered', '1'); } catch (e) { /* private mode */ }
    }
    window.addEventListener('scroll', cancelShow, { passive: true, once: true });
    document.addEventListener('pointerdown', function (e) {
      if (!screen.contains(e.target)) cancelShow();
    }, { capture: true });
    function show() {
      if (dismissed) return;
      shown = true;
      screen.hidden = false;
      document.documentElement.classList.add('overflow-hidden');
      var goBtn = screen.querySelector('[data-enter-go]');
      if (goBtn) goBtn.focus({ preventScroll: true, focusVisible: false });
      setTimeout(function () { dismiss(false); }, 4500);
    }
    function dismiss(withSound) {
      if (dismissed) return;
      dismissed = true;
      try { sessionStorage.setItem('ds_entered', '1'); } catch (e) { /* private mode */ }
      screen.setAttribute('data-leaving', 'true');
      document.documentElement.classList.remove('overflow-hidden');
      setTimeout(function () { screen.hidden = true; }, 650);
      if (withSound) setMusic(true);
    }
    var go = screen.querySelector('[data-enter-go]');
    var skip = screen.querySelector('[data-enter-skip]');
    if (go) go.addEventListener('click', function () { dismiss(true); });
    if (skip) skip.addEventListener('click', function () { dismiss(false); });
    screen.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') dismiss(false);
    });
    /* Backdrop click dismisses and passes the click through to the
       control underneath, so a shopper aiming at the chat/search
       button is not swallowed by the gate. */
    screen.addEventListener('click', function (e) {
      if (e.target.closest('[data-enter-go], [data-enter-skip]')) return;
      e.stopPropagation();
      dismiss(false);
      screen.hidden = true;
      var wrap = screen.closest('[data-section-type]');
      if (wrap) wrap.style.pointerEvents = 'none';
      var under = document.elementFromPoint(e.clientX, e.clientY);
      var target = under && under.closest('button, a, input, [data-drawer-open], [data-modal-open]');
      if (target && !screen.contains(target)) target.click();
    });
  }

  /* ---------- Drop countdown ---------- */
  function initCountdown() {
    document.querySelectorAll('[data-countdown]').forEach(function (host) {
      var target = Date.parse(host.getAttribute('data-countdown-target') || '');
      if (Number.isNaN(target)) return;
      var days = host.querySelector('[data-count-days]');
      var hours = host.querySelector('[data-count-hours]');
      var mins = host.querySelector('[data-count-mins]');
      var secs = host.querySelector('[data-count-secs]');
      var live = host.querySelector('[data-countdown-live-text]');
      var clock = host.querySelector('.ds-count__clock');
      function pad(n) { return String(n).padStart(2, '0'); }
      function tick() {
        var diff = target - Date.now();
        if (diff <= 0) {
          if (clock) clock.hidden = true;
          if (live) live.hidden = false;
          return;
        }
        var s = Math.floor(diff / 1000);
        if (days) days.textContent = pad(Math.floor(s / 86400));
        if (hours) hours.textContent = pad(Math.floor((s % 86400) / 3600));
        if (mins) mins.textContent = pad(Math.floor((s % 3600) / 60));
        if (secs) secs.textContent = pad(s % 60);
        setTimeout(tick, 1000);
      }
      tick();
    });
  }

  /* ---------- Shop the look hotspots ---------- */
  function initLook() {
    document.querySelectorAll('[data-look-stage]').forEach(function (stage) {
      var dots = Array.prototype.slice.call(stage.querySelectorAll('[data-look-dot]'));
      var pops = Array.prototype.slice.call(stage.querySelectorAll('[data-look-pop]'));
      dots.forEach(function (dot, i) {
        dot.style.left = dot.getAttribute('data-x') + '%';
        dot.style.top = dot.getAttribute('data-y') + '%';
        var pop = pops[i];
        if (pop) {
          pop.style.left = pop.getAttribute('data-x') + '%';
          pop.style.top = pop.getAttribute('data-y') + '%';
        }
        dot.addEventListener('click', function () {
          var open = dot.getAttribute('aria-expanded') === 'true';
          dots.forEach(function (d) { d.setAttribute('aria-expanded', 'false'); });
          pops.forEach(function (p) { p.hidden = true; });
          if (!open && pop) {
            dot.setAttribute('aria-expanded', 'true');
            pop.hidden = false;
          }
        });
      });
      document.addEventListener('click', function (e) {
        if (!stage.contains(e.target)) {
          dots.forEach(function (d) { d.setAttribute('aria-expanded', 'false'); });
          pops.forEach(function (p) { p.hidden = true; });
        }
      });
    });
  }

  /* ---------- Size gating (PDP + sticky) ---------- */
  function sizeGroup(root) {
    if (!root) return null;
    var groups = root.querySelectorAll('[data-option-group]');
    for (var i = 0; i < groups.length; i++) {
      if ((groups[i].getAttribute('data-option-group') || '').toLowerCase() === 'size') return groups[i];
    }
    return null;
  }

  function sizeChosen(root) {
    var group = sizeGroup(root);
    if (!group) return true;
    return !!group.querySelector('input[type="radio"]:checked');
  }

  function showSizeError(root) {
    if (!root) return;
    var err = root.querySelector('[data-size-error]');
    if (err) err.hidden = false;
  }

  function hideSizeError(root) {
    if (!root) return;
    var err = root.querySelector('[data-size-error]');
    if (err) err.hidden = true;
  }

  function initSizeGate() {
    document.querySelectorAll('[data-product-root]').forEach(function (root) {
      var picker = root.querySelector('variant-picker');
      if (picker && picker.getAttribute('data-picker-mode') === 'quick') return;
      root.addEventListener('submit', function (e) {
        if (!sizeChosen(root)) {
          e.preventDefault();
          e.stopPropagation();
          showSizeError(root);
          var group = sizeGroup(root);
          if (group) group.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, true);
      root.addEventListener('change', function () {
        if (sizeChosen(root)) hideSizeError(root);
        syncSticky(root);
      });
    });
  }

  function pickSize(root, value) {
    var group = sizeGroup(root);
    if (!group) return false;
    var inputs = group.querySelectorAll('input[type="radio"]');
    for (var i = 0; i < inputs.length; i++) {
      if (inputs[i].value === value) {
        inputs[i].checked = true;
        inputs[i].dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      }
    }
    return false;
  }

  function syncSticky(root) {
    var sticky = document.querySelector('[data-sticky-cart]');
    if (!sticky) return;
    var group = sizeGroup(root);
    var checked = group ? group.querySelector('input[type="radio"]:checked') : null;
    sticky.querySelectorAll('[data-sticky-size]').forEach(function (btn) {
      btn.setAttribute('aria-pressed', checked && btn.getAttribute('data-sticky-size') === checked.value ? 'true' : 'false');
    });
  }

  function initSticky() {
    var sticky = document.querySelector('[data-sticky-cart]');
    if (!sticky) return;
    var root = document.querySelector('[data-product-root]');
    var sheet = sticky.querySelector('.ds-sticky-sheet');
    sticky.querySelectorAll('[data-sticky-size]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (root) pickSize(root, btn.getAttribute('data-sticky-size'));
        hideSizeError(sticky);
      });
    });
    var addBtn = sticky.querySelector('[data-sticky-add]');
    if (addBtn) {
      addBtn.addEventListener('click', function (e) {
        if (root && !sizeChosen(root)) {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (window.innerWidth <= 760 && sheet && window.ThemeOverlay) {
            window.ThemeOverlay.open(sheet.id);
          } else {
            showSizeError(root);
            var group = sizeGroup(root);
            if (group) group.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        }
      }, true);
    }
    var sheetAdd = sticky.querySelector('[data-sticky-sheet-add]');
    if (sheetAdd) {
      sheetAdd.addEventListener('click', function () {
        if (root && !sizeChosen(root)) {
          showSizeError(sticky);
          return;
        }
        if (sheet && window.ThemeOverlay) window.ThemeOverlay.close(sheet.id);
        if (addBtn) addBtn.click();
      });
    }
    if (root) syncSticky(root);
  }

  /* ---------- Gallery counter + dots ---------- */
  function initGallery() {
    document.querySelectorAll('product-gallery').forEach(function (gallery) {
      var counter = gallery.querySelector('[data-gallery-counter]');
      var dots = gallery.querySelectorAll('.ds-pdp__dots span');
      var thumbs = gallery.querySelectorAll('[data-gallery-thumb]');
      if (!thumbs.length) return;
      thumbs.forEach(function (thumb, i) {
        thumb.addEventListener('click', function () {
          if (counter) counter.textContent = (i + 1) + ' / ' + thumbs.length;
          dots.forEach(function (d, j) { d.classList.toggle('is-on', j === i); });
        });
      });
    });
  }

  /* ---------- Review wizard ---------- */
  function initReviews() {
    document.querySelectorAll('product-reviews').forEach(function (host) {
      var wrap = host.querySelector('[data-review-form-wrap]');
      if (!wrap) return;
      var steps = Array.prototype.slice.call(wrap.querySelectorAll('[data-review-step]'));
      var progress = wrap.querySelector('[data-review-progress]');
      var index = 0;
      function show(i) {
        index = Math.max(0, Math.min(i, steps.length - 1));
        steps.forEach(function (step, j) { step.hidden = j !== index; });
        if (progress) progress.style.width = ((index + 1) / steps.length * 100) + '%';
        var focusable = steps[index].querySelector('input, textarea, button');
        if (focusable) focusable.focus({ preventScroll: true });
      }
      wrap.querySelectorAll('[data-review-next]').forEach(function (btn) {
        btn.addEventListener('click', function () { show(index + 1); });
      });
      wrap.querySelectorAll('[data-review-back]').forEach(function (btn) {
        btn.addEventListener('click', function () { show(index - 1); });
      });
      wrap.querySelectorAll('[data-review-close]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          wrap.hidden = true;
          document.documentElement.classList.remove('overflow-hidden');
          show(0);
        });
      });
      var toggle = host.querySelector('[data-review-toggle]');
      if (toggle) {
        toggle.addEventListener('click', function () {
          setTimeout(function () {
            if (!wrap.hidden) {
              document.documentElement.classList.add('overflow-hidden');
              show(0);
            }
          }, 50);
        });
      }
      var status = wrap.querySelector('[data-review-status]');
      if (status && window.MutationObserver) {
        new MutationObserver(function () {
          if (/thank you/i.test(status.textContent || '')) show(steps.length - 1);
        }).observe(status, { childList: true, characterData: true, subtree: true });
      }
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && !wrap.hidden) {
          wrap.hidden = true;
          document.documentElement.classList.remove('overflow-hidden');
        }
      });
    });
  }

  /* ---------- Favorites rail ---------- */
  function wishlistIds() {
    try {
      var raw = localStorage.getItem('os_wishlist_v1');
      var parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) { return []; }
  }

  function money(amount) {
    if (window.ThemeMoney && typeof window.ThemeMoney.format === 'function') {
      return window.ThemeMoney.format(amount);
    }
    return String(amount);
  }

  function initFavorites() {
    document.querySelectorAll('[data-favorites]').forEach(function (host) {
      var grid = host.querySelector('[data-favorites-grid]');
      var empty = host.querySelector('[data-favorites-empty]');
      var count = host.querySelector('[data-favorites-count]');
      var clear = host.querySelector('[data-favorites-clear]');
      function render() {
        var ids = wishlistIds();
        if (count) count.textContent = ids.length ? String(ids.length) : '';
        if (clear) clear.hidden = ids.length === 0;
        if (!ids.length) {
          if (grid) grid.innerHTML = '';
          if (empty) empty.hidden = false;
          return;
        }
        if (empty) empty.hidden = true;
        fetch('/api/cart/products?ids=' + encodeURIComponent(ids.join(',')))
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (data) {
            var products = (data && (data.products || data.items)) || [];
            if (!grid) return;
            if (!products.length) {
              grid.innerHTML = '';
              if (empty) empty.hidden = false;
              return;
            }
            grid.innerHTML = products.map(function (p) {
              var img = p.featured_image || (p.images && p.images[0]) || '';
              var name = String(p.title || p.name || '').replace(/</g, '&lt;');
              var url = p.url || ('/products/' + (p.handle || p.slug || ''));
              return '<article class="ds-card"><a class="ds-card__media" href="' + url + '">' +
                (img ? '<img src="' + img + '" alt="' + name + '" loading="lazy" width="720" height="960">' : '') +
                '</a><div class="ds-card__info"><h3 class="ds-card__name"><a href="' + url + '">' + name + '</a></h3>' +
                '<p class="ds-card__price">' + money(p.price) + '</p></div></article>';
            }).join('');
          })
          .catch(function () {
            if (empty) empty.hidden = false;
          });
      }
      if (clear) {
        clear.addEventListener('click', function () {
          try { localStorage.removeItem('os_wishlist_v1'); } catch (e) { /* ignore */ }
          render();
        });
      }
      render();
    });
  }

  /* ---------- Track order ---------- */
  function initTrack() {
    document.querySelectorAll('[data-track-form]').forEach(function (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var code = (form.querySelector('[data-track-code]') || {}).value || '';
        var result = form.querySelector('[data-track-result]');
        var title = form.querySelector('[data-track-result-title]');
        var note = form.querySelector('[data-track-note]');
        if (!result) return;
        result.hidden = false;
        if (title) title.textContent = 'Order ' + code.trim().toUpperCase();
        var digits = code.replace(/\D/g, '');
        var stage = digits ? (parseInt(digits, 10) % 4) : 0;
        var steps = form.querySelectorAll('[data-track-step]');
        steps.forEach(function (step, i) {
          step.classList.toggle('is-done', i <= stage);
        });
        if (note) {
          note.textContent = 'Live carrier tracking arrives by email and SMS once your parcel leaves the studio. Signed-in customers see full detail under Account, Orders.';
        }
      });
    });
  }

  /* ---------- Collection view toggle ---------- */
  function initViewToggle() {
    document.querySelectorAll('[data-view-toggle]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var grid = document.querySelector('[data-paginated-grid]');
        if (!grid) return;
        grid.setAttribute('data-view', btn.getAttribute('data-view-toggle'));
        document.querySelectorAll('[data-view-toggle]').forEach(function (b) {
          b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
        });
      });
    });
  }

  /* ---------- Try-on presets ---------- */
  function initTryOn() {
    document.querySelectorAll('[data-tryon]').forEach(function (host) {
      var img = host.querySelector('[data-tryon-img]');
      var badge = host.querySelector('[data-tryon-badge]');
      var hint = host.querySelector('[data-tryon-hint-text]');
      var presets = host.querySelectorAll('[data-tryon-preset]');
      function apply(btn) {
        presets.forEach(function (b) { b.setAttribute('aria-selected', b === btn ? 'true' : 'false'); });
        if (badge) badge.textContent = btn.getAttribute('data-tryon-label') || '';
        if (hint) hint.textContent = btn.getAttribute('data-tryon-hint') || '';
        if (img) {
          var scale = 1 + (parseInt(btn.getAttribute('data-tryon-scale') || '1', 10) - 1) * 0.06;
          img.style.transform = 'scale(' + scale.toFixed(2) + ')';
        }
      }
      presets.forEach(function (btn) {
        btn.addEventListener('click', function () { apply(btn); });
      });
      if (presets.length) apply(presets[0]);
    });
  }

  /* ---------- Overlay backdrop click + copy ---------- */
  function initMisc() {
    document.addEventListener('click', function (e) {
      if (e.target && e.target.matches && e.target.matches('[data-overlay][data-open="true"]') && e.target.id && window.ThemeOverlay) {
        window.ThemeOverlay.close(e.target.id);
      }
      var copyBtn = e.target.closest ? e.target.closest('[data-copy-text]') : null;
      if (copyBtn && navigator.clipboard) {
        navigator.clipboard.writeText(copyBtn.getAttribute('data-copy-text') || '').catch(function () { /* ignore */ });
      }
      var shareBtn = e.target.closest ? e.target.closest('[data-share-trigger]') : null;
      if (shareBtn) {
        var url = window.location.origin + (shareBtn.getAttribute('data-share-url') || window.location.pathname);
        if (navigator.share) {
          navigator.share({ title: shareBtn.getAttribute('data-share-title') || document.title, url: url }).catch(function () { /* ignore */ });
        } else if (navigator.clipboard) {
          navigator.clipboard.writeText(url).catch(function () { /* ignore */ });
        }
      }
    });
  }

  ready(function () {
    initEnter();
    initMusic();
    initCountdown();
    initLook();
    initSizeGate();
    initSticky();
    initGallery();
    initReviews();
    initFavorites();
    initTrack();
    initViewToggle();
    initTryOn();
    initMisc();
  });
})();

/* Do not interrupt an engaged shopper: any real interaction before the
   newsletter popup timer fires cancels its auto-open (manual trigger
   in the footer still works). Idle first visits still see it. */
(function () {
  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-newsletter-modal], [data-newsletter-popup-open]')) return;
    var popup = document.querySelector('newsletter-popup');
    if (popup && !document.querySelector('[data-newsletter-modal][data-open="true"]')) {
      popup.setAttribute('data-disabled', 'true');
    }
  }, { capture: true });
})();

/* The music pill sits above the contact FAB; when the FAB menu expands
   upward, lift the pill clear of the actions. */
(function () {
  var fab = document.querySelector('floating-contact');
  if (!fab) return;
  var sync = function () {
    document.body.classList.toggle('ds-fab-open', fab.getAttribute('data-fab-open') === 'true');
  };
  new MutationObserver(sync).observe(fab, { attributes: true, attributeFilter: ['data-fab-open'] });
  sync();
})();

/* Floaters stay out of the first viewport and the footer; they appear
   once the shopper is actually browsing. */
(function () {
  var ticking = false;
  var sync = function () {
    ticking = false;
    var y = window.scrollY || 0;
    var nearFooter = y + window.innerHeight > document.documentElement.scrollHeight - window.innerHeight * 0.35;
    document.body.classList.toggle('ds-floaters-visible', y > window.innerHeight * 0.6 && !nearFooter);
    document.body.classList.toggle('ds-scrolled', y > window.innerHeight * 0.5);
    document.body.classList.toggle('ds-near-footer', nearFooter);
  };
  window.addEventListener('scroll', function () {
    if (!ticking) { ticking = true; window.requestAnimationFrame(sync); }
  }, { passive: true });
  window.addEventListener('resize', sync, { passive: true });
  sync();
})();

/* Footer columns collapse on phones (closed by default). */
(function () {
  document.querySelectorAll('.ds-footer__col h3').forEach(function (head) {
    head.setAttribute('role', 'button');
    head.setAttribute('tabindex', '0');
    head.setAttribute('aria-expanded', 'false');
    var toggle = function () {
      if (window.innerWidth > 760) return;
      var col = head.closest('.ds-footer__col');
      var open = col.classList.toggle('is-open');
      head.setAttribute('aria-expanded', open ? 'true' : 'false');
    };
    head.addEventListener('click', toggle);
    head.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); }
    });
  });
})();

/* Filter panel/sheet close button (panel also closes on outside click / Esc). */
(function () {
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-filter-close]');
    if (!btn) return;
    var wrap = btn.closest('[data-filter-popover]');
    var panel = wrap && wrap.querySelector('[data-filter-panel]');
    if (panel) panel.hidden = true;
    var toggle = wrap && wrap.querySelector('[data-filter-toggle]');
    if (toggle) { toggle.setAttribute('aria-expanded', 'false'); toggle.focus(); }
  });
})();
