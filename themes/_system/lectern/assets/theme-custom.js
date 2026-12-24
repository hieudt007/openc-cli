/* Lectern: buy-now enrolment, lesson player with progress, my courses. */
(() => {
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const json = async (url, options) => {
    const res = await fetch(url, { credentials: 'same-origin', ...options });
    if (!res.ok) throw new Error(String(res.status));
    return res.json();
  };
  const phone = () => window.matchMedia('(max-width: 749px)').matches;

  /* ---- enrolment: class choice, then straight to checkout ---- */
  const picker = () => $('[data-pdp-section] [data-cohort-picker]');
  const needsClass = () => {
    const p = picker();
    return Boolean(p) && $$('[data-option-group]', p).some((group) => !$('input:checked', group));
  };
  const askForClass = () => {
    const p = picker();
    $('[data-choose-message]', p).hidden = false;
    const sheet = document.getElementById('CohortSheet');
    if (phone() && sheet && window.ThemeOverlay) {
      window.ThemeOverlay.open('CohortSheet');
      return;
    }
    p.scrollIntoView({ block: 'center', behavior: 'smooth' });
    $('input:not(:disabled)', p)?.focus({ preventScroll: true });
  };

  async function enrol(form, button) {
    const id = $('input[name="id"]', form).value;
    button.disabled = true;
    button.dataset.loading = 'true';
    try {
      const cart = await json('/cart.js').catch(() => ({ items: [] }));
      const inCart = (cart.items || []).some((item) => String(item.variant_id ?? item.id) === String(id));
      if (!inCart) {
        const qty = Number(document.querySelector(`input[name="quantity"][form="${form.id}"]`)?.value || 1);
        await window.ThemeCart.add(id, qty, {}, { openDrawer: false });
      }
      window.location.href = '/checkout';
    } catch (error) {
      window.ThemeToast?.show(error.message, 'danger');
      button.disabled = false;
      delete button.dataset.loading;
    }
  }

  document.addEventListener('submit', (event) => {
    const wrap = event.target.closest('product-form[data-buy-now]');
    if (!wrap) return;
    event.preventDefault();
    event.stopPropagation();
    if (needsClass()) askForClass();
    else enrol(event.target, $('button[type="submit"]', event.target));
  }, true);

  document.addEventListener('click', (event) => {
    if (!event.target.closest('[data-sticky-buy-now]') || !needsClass()) return;
    event.preventDefault();
    event.stopPropagation();
    askForClass();
  }, true);

  document.addEventListener('change', (event) => {
    const p = event.target.closest('[data-cohort-picker]');
    if (p) $('[data-choose-message]', p).hidden = true;
  });

  document.addEventListener('click', (event) => {
    const choice = event.target.closest('[data-cohort-choice]');
    const p = picker();
    if (!choice || !p) return;
    const radio = $$('input[type="radio"]', p).find((input) => input.value === choice.dataset.cohortChoice);
    if (!radio) return;
    radio.checked = true;
    radio.dispatchEvent(new Event('change', { bubbles: true }));
    window.ThemeOverlay?.close('CohortSheet');
  });

  /* ---- intro video stops with its modal ---- */
  function watchVideoModals() {
    $$('[data-video-modal]').forEach((modal) => {
      if (modal.dataset.watched) return;
      modal.dataset.watched = 'true';
      const video = $('video', modal);
      new MutationObserver(() => {
        if (modal.getAttribute('data-open') === 'true') video.play().catch(() => {});
        else video.pause();
      }).observe(modal, { attributes: true, attributeFilter: ['data-open'] });
    });
  }

  /* ---- lesson player ---- */
  const embedUrl = (url) => {
    const youtube = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{6,})/);
    if (youtube) return `https://www.youtube-nocookie.com/embed/${youtube[1]}`;
    const vimeo = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
    return vimeo ? `https://player.vimeo.com/video/${vimeo[1]}` : '';
  };

  function setProgress(root, done, total, label) {
    $$('[data-progress-bar]', root).forEach((bar) => bar.style.setProperty('--progress', `${total ? Math.round((done / total) * 100) : 0}%`));
    $$('[data-progress-text]', root).forEach((el) => { el.textContent = `${done}/${total} ${label}`; });
  }

  /* A guest has nothing to unlock: ask who is signed in first, so course pages do not raise 401 errors for every visitor. */
  let session;
  const signedIn = () => (session ||= fetch('/api/customer/me', { credentials: 'same-origin' }).then((res) => res.ok, () => false));

  async function initCurriculum() {
    const root = $('[data-curriculum]');
    if (!root || root.dataset.bound) return;
    root.dataset.bound = 'true';
    const courseId = root.dataset.courseId;
    const api = `/api/customer/courses/${encodeURIComponent(courseId)}`;
    if (!(await signedIn())) return; // guest: the public lesson list stays locked
    let access;
    try {
      access = await json(api);
    } catch {
      return; // guest: the public lesson list stays locked
    }
    if (!access.enrolled || !access.lessons?.length) return;

    const lessons = [...access.lessons].sort((a, b) => a.position - b.position);
    const player = $('[data-lesson-player]', root);
    const doneButton = $('[data-player-done]', player);
    let current = lessons.find((lesson) => !lesson.done) || lessons[0];

    const rowOf = (lesson) => $$('[data-lesson]', root).find((row) => row.dataset.lesson === String(lesson.id));
    const paint = () => {
      lessons.forEach((lesson) => {
        const row = rowOf(lesson);
        if (!row) return;
        row.removeAttribute('aria-disabled');
        row.toggleAttribute('data-done', Boolean(lesson.done));
        if (lesson.id === current.id) row.setAttribute('aria-current', 'true');
        else row.removeAttribute('aria-current');
        $('[data-lesson-state]', row).textContent = lesson.done ? root.dataset.textDone : row.dataset.kind === 'document' ? root.dataset.textOpen : root.dataset.textWatch;
        $('[data-icon="locked"]', row).hidden = true;
        $('[data-icon="open"]', row).hidden = Boolean(lesson.done);
        $('[data-icon="done"]', row).hidden = !lesson.done;
      });
      const done = lessons.filter((lesson) => lesson.done).length;
      setProgress(root, done, lessons.length, root.dataset.textProgress);
      const owned = $('[data-owned-area]');
      if (owned) setProgress(owned, done, lessons.length, root.dataset.textProgress);
      doneButton.setAttribute('aria-pressed', String(Boolean(current.done)));
      $('[data-player-done-label]', doneButton).textContent = current.done ? root.dataset.textUnmark : root.dataset.textMark;
    };

    const show = (lesson) => {
      current = lesson;
      const stage = $('[data-player-stage]', player);
      stage.textContent = '';
      const url = lesson.videoUrl || '';
      const embed = embedUrl(url);
      let media;
      if (url && rowOf(lesson)?.dataset.kind === 'document') {
        media = document.createElement('a');
        media.className = 'button';
        media.href = url;
        media.target = '_blank';
        media.rel = 'noopener';
        media.textContent = root.dataset.textOpen;
      } else if (embed) {
        media = document.createElement('iframe');
        media.src = embed;
        media.allow = 'fullscreen; picture-in-picture';
        media.title = lesson.name;
      } else if (url) {
        media = document.createElement('video');
        media.src = url;
        media.controls = true;
        media.playsInline = true;
        media.preload = 'metadata';
      } else {
        media = document.createElement('p');
        media.textContent = root.dataset.textNovideo;
      }
      stage.append(media);
      const index = lessons.indexOf(lesson);
      $('[data-player-number]', player).textContent = `${index + 1}/${lessons.length}`;
      $('[data-player-title]', player).textContent = lesson.name;
      paint();
    };

    root.addEventListener('click', (event) => {
      const row = event.target.closest('[data-lesson]');
      if (!row) return;
      const lesson = lessons.find((item) => String(item.id) === row.dataset.lesson);
      if (!lesson) return;
      show(lesson);
      player.scrollIntoView({ block: 'start', behavior: 'smooth' });
    });

    doneButton.addEventListener('click', async () => {
      const lesson = current;
      doneButton.disabled = true;
      try {
        await json(`${api}/lessons/${encodeURIComponent(lesson.id)}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ done: !lesson.done }),
        });
        lesson.done = !lesson.done;
        paint();
      } catch {
        window.ThemeToast?.show(root.dataset.textError, 'danger');
      }
      doneButton.disabled = false;
    });

    player.hidden = false;
    show(current);
    const buy = $('[data-buy-area]');
    const owned = $('[data-owned-area]');
    if (buy && owned) {
      buy.hidden = true;
      owned.hidden = false;
      const choose = picker();
      if (choose) choose.hidden = true;
    }
    $('[data-sticky-cart]')?.setAttribute('hidden', '');
    paint();
    if (window.location.hash === '#player') player.scrollIntoView({ block: 'start' });
  }

  /* ---- account: progress for every course the buyer can open ---- */
  async function initMyCourses() {
    const root = $('[data-my-courses]');
    if (!root || root.dataset.bound) return;
    root.dataset.bound = 'true';
    if (!(await signedIn())) return;
    await Promise.all($$('[data-my-course]', root).map(async (card) => {
      try {
        const access = await json(`/api/customer/courses/${encodeURIComponent(card.dataset.myCourse)}`);
        if (!access.enrolled) return;
        $('.progress', card).hidden = false;
        setProgress(card, access.lessons.filter((lesson) => lesson.done).length, access.lessons.length, root.dataset.textProgress);
        const link = $('[data-course-link]', card);
        link.textContent = root.dataset.textContinue;
        link.href = `${link.getAttribute('href')}#player`;
      } catch { /* not signed in or not paid yet: the card keeps its pending text */ }
    }));
  }

  /* ---- checkout: translate the platform's default payment titles (a merchant's own titles stay),
     and preselect bank transfer: nothing is delivered for a course, so cash is not the natural default. ---- */
  function initPaymentLabels() {
    const host = $('[data-payment-methods][data-label-cod]');
    if (!host || host.dataset.bound) return;
    host.dataset.bound = 'true';
    const defaults = {
      cod: ['Cash on Delivery', host.dataset.labelCod],
      bank_transfer: ['Bank Transfer', host.dataset.labelBankTransfer],
    };
    new MutationObserver(() => {
      $$('input[name="paymentMethod"]', host).forEach((input) => {
        const text = input.closest('label')?.querySelector('span');
        const [original, translated] = defaults[input.value] || [];
        if (text && translated && text.textContent.trim() === original) text.textContent = translated;
      });
      const bank = $('input[value="bank_transfer"]', host);
      if (bank && !bank.checked) bank.click();
    }).observe(host, { childList: true });
  }

  const init = () => {
    watchVideoModals();
    initCurriculum();
    initMyCourses();
    initPaymentLabels();
  };
  init();
  document.addEventListener('shopify:section:load', init);
})();
