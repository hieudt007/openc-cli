/**
 * Reusable Storefront W3C Theme JS End-to-End Test Suite
 *
 * Tests every W3C data-attribute & custom-element controller against a real running
 * openc-cli dev server (`openc serve <theme>`, port 3100) using real Chrome (`puppeteer-core`), Zero Mock:
 * NOTE: the dev server is a contract simulator — checkout, chat, reviews and
 * contact run against contract stubs (fake order codes, canned chat replies,
 * flat fake shipping fee), so the checkout & account cases can pass here.
 * What still has no stub by design: customer OTP/login auth and real payment.
 *   - base-core.js, plugin-preloader.js, plugin-reveal.js, plugin-slider.js
 *   - plugin-ui.js, plugin-commerce.js, plugin-cart.js, plugin-checkout.js
 *   - plugin-reviews.js, plugin-engagement.js, plugin-account.js, customer-chat.js
 *
 * Usage:
 *   THEME_E2E_URL=http://luster.localhost:3100 node scripts/test-theme-w3c-e2e.mjs
 *
 * Deviations from the web-base original (openc-cli port):
 * - Console errors from sandbox-blocked Google Fonts and the favicon are
 *   ignored (environment noise, not theme errors); every other console or
 *   network error still fails the running case.
 * - The Prisma cleanup at the end is removed: the CLI uses :memory: SQLite,
 *   so test data disappears when the server restarts.
 * - T5 reads the real total page count from the rendered pagination instead
 *   of hardcoding 13 (the original was written for luster's large catalog);
 *   expectations follow the true end-of-list state of the loader.
 * - T8 asserts the review form actually exists before asserting it opened
 *   (the original passed vacuously when the form was absent).
 */

import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const PDP_HANDLE = process.env.THEME_E2E_PRODUCT || 'aurelia-signet-ring';
const SEARCH_TERM = process.env.THEME_E2E_SEARCH || 'ring';
const BASE_URL = (process.env.THEME_E2E_URL || 'http://luster.localhost:3100').replace(/\/+$/, '');

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Google\\Chrome\\Application\\chrome.exe') : '',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean);

function findBrowserExecutable() {
  for (const candidate of CHROME_CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(`No Chromium/Chrome/Edge executable found. Set CHROME_PATH env var.`);
}

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

const delay = (ms) => new Promise((r) => setTimeout(r, ms));

const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAADklEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

async function main() {
  const executablePath = findBrowserExecutable();
  console.log(`🚀 Launching browser: ${executablePath}`);
  console.log(`🌐 Target Storefront: ${BASE_URL}\n`);

  const browser = await puppeteer.launch({
    executablePath,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-quic'],
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });

  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];

  // Known environment noise, ignored on purpose (verified with a probe:
  // msg.location().url is the failing resource URL):
  // - Google Fonts (fonts.googleapis.com / fonts.gstatic.com) is blocked by
  //   the sandbox network tunnel (ERR_TUNNEL_CONNECTION_FAILED); the theme
  //   falls back to system fonts, so this is not a theme failure.
  // - The R2 system-font CDN (cdn.leadbase.vn, used by the CLI's @font-face
  //   injection for catalog fonts such as Outfit) is blocked by the same
  //   tunnel — same noise class, verified 2026-12-10 with a probe that
  //   showed ONLY outfit-400/600.woff2 failing on the sage homepage.
  // - /favicon.ico 404s when no favicon is configured (the dev server now
  //   answers it, this is belt-and-braces).
  // Any other console error still fails the case it happens in.
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const failedUrl = msg.location()?.url ?? '';
      if (/^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.leadbase\.vn)\//.test(failedUrl)) return;
      if (failedUrl.endsWith('/favicon.ico')) return;
      // A guest asking who they are gets 401 by design (T12, sign in to review).
      if (failedUrl.endsWith('/api/customer/me')) return;
      consoleErrors.push(`[${page.url()}] ${msg.text()}`);
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(`[${page.url()}] ${err.message}`);
  });
  page.on('response', (res) => {
    const guestProbe = res.status() === 401 && res.url().endsWith('/api/customer/me');
    if (res.status() >= 400 && !guestProbe && !res.url().includes('favicon.ico')) {
      failedRequests.push(`${res.status()} ${res.request().method()} ${res.url()}`);
    }
  });

  const results = [];
  const createdOrderCodes = [];
  let createdReviewName = '';

  async function runCase(name, fn) {
    const start = Date.now();
    const errStart = consoleErrors.length + pageErrors.length + failedRequests.length;
    try {
      const detail = await fn();
      const newErrs = consoleErrors.length + pageErrors.length + failedRequests.length - errStart;
      if (newErrs > 0) {
        throw new Error(`Triggered ${newErrs} console/network error(s) during case`);
      }
      const ms = Date.now() - start;
      console.log(`✅ PASS [${ms}ms] ${name}${detail ? ` — ${detail}` : ''}`);
      results.push({ name, ok: true, ms, detail });
    } catch (err) {
      const ms = Date.now() - start;
      console.error(`❌ FAIL [${ms}ms] ${name}: ${err.message}`);
      results.push({ name, ok: false, ms, error: err.message });
    }
  }

  try {
    // 1. Preloader, Scroll Reveal & Desktop/Mobile Layout
    await runCase('T1 Preloader, Scroll Reveal & Viewport Overflow (plugin-preloader + plugin-reveal)', async () => {
      await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle2', timeout: 30000 });
      await page.waitForFunction(() => {
        const el = document.querySelector('page-preloader');
        return !el || el.dataset.state === 'done';
      }, { timeout: 5000 });

      // Scroll progressively to trigger all IntersectionObservers
      const totalH = await page.evaluate(() => document.body.scrollHeight);
      for (let y = 0; y <= totalH; y += 600) {
        await page.evaluate((pos) => window.scrollTo(0, pos), y);
        await delay(120);
      }
      await delay(700);

      const desktopStats = await page.evaluate(() => {
        const reveals = [...document.querySelectorAll('[data-reveal]')];
        const stuck = reveals.filter((el) => getComputedStyle(el).opacity === '0').length;
        return {
          totalReveals: reveals.length,
          stuckHidden: stuck,
          overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
        };
      });
      assert(desktopStats.stuckHidden === 0, `${desktopStats.stuckHidden} [data-reveal] stuck at opacity 0`);
      assert(!desktopStats.overflowX, 'Desktop horizontal overflow detected');

      // Mobile overflow check
      await page.setViewport({ width: 390, height: 844 });
      await delay(250);
      const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      await page.setViewport({ width: 1280, height: 900 });
      assert(!mobileOverflow, 'Mobile (390px) horizontal overflow detected');
      return `${desktopStats.totalReveals} reveal blocks visible, 0px overflow desktop & mobile`;
    });

    // 2. Slider Controller
    await runCase('T2 Slider Controls (plugin-slider.js)', async () => {
      await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle2', timeout: 30000 });
      const info = await page.evaluate(async () => {
        let sliders = [...document.querySelectorAll('ui-slider')];
        let synthetic = false;
        if (sliders.length === 0) {
          // Shop homepage currently uses single-slide hero & grid featured-collection; mount a multi-slide <ui-slider> to verify plugin-slider.js directly
          synthetic = true;
          const s = document.createElement('ui-slider');
          s.setAttribute('data-slider-engine', 'swiper');
          s.setAttribute('data-slider-per-view', '1');
          s.setAttribute('data-slider-gap', '16');
          s.style.cssText = 'display:block;width:600px;position:relative;';
          s.innerHTML = `<div data-slider-track><div>Slide 1</div><div>Slide 2</div><div>Slide 3</div></div><button type="button" data-slider-prev>Prev</button><button type="button" data-slider-next>Next</button><div data-slider-pagination></div>`;
          document.body.appendChild(s);
          window.ThemeAutoMount?.mount(s.parentElement);
          sliders = [s];
        }
        const target = sliders.find((s) => s.querySelector('[data-slider-next]')) || sliders[0];
        const viewport = target.querySelector('[data-slider-viewport]');
        const track = target.querySelector('[data-slider-track]');
        const nextBtn = target.querySelector('[data-slider-next]');
        const beforeTransform = track?.style.transform || '';
        const beforeScroll = track?.scrollLeft || 0;
        const swiperBefore = target._swiperInstance?.activeIndex ?? null;
        if (nextBtn) nextBtn.click();
        await new Promise((r) => setTimeout(r, 400));
        const changed =
          (track?.style.transform || '') !== beforeTransform ||
          (track?.scrollLeft || 0) !== beforeScroll ||
          (target._swiperInstance && target._swiperInstance.activeIndex !== swiperBefore) ||
          (target.querySelectorAll('[data-slider-track] > *').length <= Number(target.getAttribute('data-slider-per-view') || 1));
        const result = {
          count: sliders.length,
          synthetic,
          hasViewport: Boolean(viewport),
          swiperBefore,
          swiperAfter: target._swiperInstance?.activeIndex ?? null,
          changed,
        };
        if (synthetic) target.remove();
        return result;
      });
      assert(info.count > 0 && info.hasViewport, 'Slider viewport did not initialize');
      assert(info.changed, 'Slider did not respond to next control');
      return `${info.synthetic ? 'mounted via ThemeAutoMount, ' : ''}swiper index ${info.swiperBefore} -> ${info.swiperAfter}`;
    });

    // 3. Sticky Header & Mega Menu + Mobile Drawer
    await runCase('T3 Sticky Header, Mega Menu & Mobile Drawer (plugin-commerce + plugin-ui)', async () => {
      await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle2', timeout: 30000 });
      await page.evaluate(() => window.scrollTo(0, 700));
      await delay(250);
      const stickyState = await page.evaluate(() => {
        const hdr = document.querySelector('[data-header-root]');
        return {
          mode: hdr?.getAttribute('data-sticky-header'),
          scrolled: hdr?.hasAttribute('data-scrolled'),
          hidden: hdr?.getAttribute('data-sticky-hidden'),
        };
      });
      assert(stickyState.scrolled === true, `Expected [data-scrolled] attribute after scroll, got false`);
      await page.evaluate(() => window.scrollTo(0, 0));
      await delay(250);

      // Test desktop mega menu open + ESC close
      const menuResult = await page.evaluate(async () => {
        const trigger = [...document.querySelectorAll('[data-header-menu-trigger]')].find((el) => el.offsetParent !== null);
        if (!trigger) return { hasMenu: false };
        trigger.click();
        await new Promise((r) => setTimeout(r, 100));
        const item = trigger.closest('[data-header-menu]');
        const panel = item?.querySelector('[data-header-menu-panel]');
        const opened = item?.getAttribute('data-open') === 'true' && panel && !panel.hidden;
        return { hasMenu: true, opened };
      });
      assert(menuResult.hasMenu && menuResult.opened, 'Header dropdown menu did not open on click');
      await page.keyboard.press('Escape');
      await delay(100);
      const closedAfterEsc = await page.evaluate(() => !document.querySelector('[data-header-menu][data-open="true"]'));
      assert(closedAfterEsc, 'Header dropdown did not close on Escape');

      // Test MobileNavDrawer open + ESC close at mobile width
      await page.setViewport({ width: 390, height: 844 });
      await delay(150);
      await page.evaluate(() => {
        const btn = [...document.querySelectorAll('[data-drawer-open="MobileNavDrawer"]')].find((el) => el.offsetParent !== null);
        btn?.click();
      });
      await delay(350);
      const drawerCheck = await page.evaluate(() => {
        const d = document.getElementById('MobileNavDrawer') || document.querySelector('[data-nav-drawer]');
        if (!d || d.getAttribute('data-open') !== 'true') return { ok: false, reason: 'not open' };
        const panel = d.querySelector('[data-overlay-panel]') || d;
        const r = panel.getBoundingClientRect();
        const cx = Math.min(window.innerWidth - 10, Math.max(10, Math.round(r.left + r.width / 2)));
        const points = [
          Math.max(10, Math.round(r.top + 80)),
          Math.round(r.top + r.height * 0.5),
          Math.min(window.innerHeight - 16, Math.round(r.bottom - 24)),
        ];
        const occluded = points
          .map((y) => {
            const hit = document.elementFromPoint(cx, y);
            return hit && !d.contains(hit) ? { y, tag: hit.tagName, cls: hit.className } : null;
          })
          .filter(Boolean);
        return { ok: occluded.length === 0, occluded };
      });
      await page.keyboard.press('Escape');
      await delay(350);
      await page.setViewport({ width: 1280, height: 900 });
      assert(drawerCheck.ok, `MobileNavDrawer occluded or failed to open: ${JSON.stringify(drawerCheck)}`);
      return `sticky [data-scrolled]=true, dropdown & mobile drawer open/occlusion/ESC OK`;
    });

    // 4. Overlay Stack & Predictive Search
    await runCase('T4 Overlay Focus Lock & Predictive Search Fetch (plugin-ui + plugin-commerce)', async () => {
      try {
        await page.evaluate(() => {
          const btn = [...document.querySelectorAll('[data-modal-open="SearchModal"]')].find((el) => el.offsetParent !== null);
          if (!btn) throw new Error('Visible SearchModal trigger not found');
          btn.click();
        });
        await delay(350);
        const modalState = await page.evaluate(() => ({
          open: document.getElementById('SearchModal')?.getAttribute('data-open') === 'true',
          locked: document.documentElement.hasAttribute('data-scroll-locked') || document.documentElement.classList.contains('overflow-hidden'),
        }));
        assert(modalState.open && modalState.locked, 'SearchModal did not open or lock body scroll');

        const searchRespPromise = page.waitForResponse(
          (res) => res.url().includes('/search/suggest') && res.status() === 200,
          { timeout: 6000 },
        );
        await page.type('predictive-search input[type="search"]', SEARCH_TERM, { delay: 30 });
        await searchRespPromise;
        await delay(150);
        const suggestCount = await page.evaluate(() => document.querySelectorAll('[data-predictive-results] a').length);
        assert(suggestCount > 0, 'Predictive search returned 0 rendered links for "' + SEARCH_TERM + '"');

        await page.keyboard.press('Escape');
        await delay(350);
        const unlocked = await page.evaluate(() => !document.documentElement.hasAttribute('data-scroll-locked') && !document.documentElement.classList.contains('overflow-hidden'));
        assert(unlocked, 'Body scroll lock was not released on Escape');
        return `${suggestCount} live suggestions loaded via /search/suggest`;
      } finally {
        await page.keyboard.press('Escape').catch(() => {});
        await delay(200);
      }
    });

    // 5. Collection Facets, Custom <ui-select>, Filter Popover & Pagination + Step Limit
    await runCase('T5 Collection Facets, <ui-select> & Pagination / Step Cap (plugin-ui + plugin-commerce)', async () => {
      await page.goto(`${BASE_URL}/collections/all`, { waitUntil: 'networkidle2', timeout: 30000 });
      const uiSelectOk = await page.evaluate(() => {
        const trigger = document.querySelector('ui-select [data-ui-select-trigger], ui-select button.ui-select__trigger');
        if (!trigger) return false;
        trigger.click();
        const opts = document.querySelectorAll('ui-select [data-ui-select-option]').length;
        document.body.click();
        return opts > 0;
      });
      assert(uiSelectOk, '<ui-select> custom wrapper or options did not mount on collection sort');

      // Filter popover toggle & outside click close
      const filterTrig = await page.$('[data-filter-popover] [data-filter-toggle]');
      if (filterTrig) {
        await filterTrig.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
        await delay(100);
        await filterTrig.click();
        await delay(150);
        const popOpen = await page.evaluate(() => !document.querySelector('[data-filter-panel]')?.hidden);
        assert(popOpen, 'Filter popover did not open');
        // Left filter drawer (Farfetch-style) covers x=20; click truly outside the panel.
        const panelBox = await page.evaluate(() => { const r = document.querySelector('[data-filter-panel]')?.getBoundingClientRect(); return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null; });
        const outsideX = panelBox && panelBox.x < 100 ? Math.min(1200, panelBox.x + panelBox.w + 60) : 20;
        await page.mouse.click(outsideX, 300);
        await delay(150);
        const popClosed = await page.evaluate(() => Boolean(document.querySelector('[data-filter-panel]')?.hidden));
        assert(popClosed, 'Filter popover did not close on outside click');
      }

      // Test sort navigation
      const navPromise = page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 15000 });
      await page.evaluate(() => {
        const sel = document.querySelector('[data-sort-select]');
        sel.value = 'price-ascending';
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await navPromise;
      assert(page.url().includes('sort_by=price-ascending'), `Sort URL mismatch: ${page.url()}`);

      // Verify <nav class="pagination"> AND test infinite pagination-loader engine + step cap (1 auto step)
      const initialCount = await page.evaluate(() => document.querySelectorAll('[data-paginated-grid] > *').length);
      assert(initialCount > 0, 'No product cards in [data-paginated-grid]');

      // Mount a live <pagination-loader data-pagination-mode="infinite" data-lazy-steps="1"> pointing to real ?page=2
      // to exercise IntersectionObserver fetch + ThemeAutoMount + step-limit disconnect without changing shop settings.
      // NOTE: total pages come from the rendered pagination, NOT a hardcoded
      // number — the original hardcoded 13 for luster's catalog, while the
      // muse demo has 2 pages at 12/page. The loader's end-of-list state
      // (empty next-url, trigger button removed) is the correct behaviour
      // after the last page; see plugin-commerce.js loadNextPage.
      const nextHref = await page.evaluate(() => {
        const link = document.querySelector('.pagination a[href*="page=2"]');
        return link ? link.getAttribute('href') : null;
      });
      assert(Boolean(nextHref), 'Page 2 link not found on /collections/all');
      const totalPages = await page.evaluate(() => {
        const loaderAttr = Number(document.querySelector('[data-pagination-loader]')?.getAttribute('data-total-pages'));
        if (Number.isFinite(loaderAttr) && loaderAttr >= 1) return loaderAttr;
        const nums = [...document.querySelectorAll('.pagination a[href*="page="]')]
          .map((a) => Number(new URL(a.getAttribute('href'), location.origin).searchParams.get('page')))
          .filter((n) => Number.isFinite(n) && n >= 1);
        return nums.length ? Math.max(...nums) : 1;
      });

      const fetchPage2Promise = page.waitForResponse((res) => res.url().includes('page=2') && res.status() === 200);
      await page.evaluate((href, total) => {
        const oldNav = document.querySelector('.pagination');
        const loader = document.createElement('pagination-loader');
        loader.setAttribute('data-pagination-loader', '');
        loader.setAttribute('data-pagination-mode', 'infinite');
        loader.setAttribute('data-lazy-steps', '1');
        loader.setAttribute('data-next-url', href);
        loader.setAttribute('data-current-page', '1');
        loader.setAttribute('data-total-pages', String(total));
        loader.innerHTML = `<button type="button" data-pagination-trigger><span data-pagination-label>Load more</span></button><span data-pagination-progress>Page 1 of ${total}</span>`;
        oldNav.replaceWith(loader);
        window.ThemeAutoMount?.mount(loader.parentElement);
        loader.scrollIntoView({ behavior: 'instant', block: 'center' });
      }, nextHref, totalPages);
      await fetchPage2Promise;
      await delay(300);

      const afterAutoCount = await page.evaluate(() => ({
        cards: document.querySelectorAll('[data-paginated-grid] > *').length,
        nextUrl: document.querySelector('[data-pagination-loader]')?.getAttribute('data-next-url') || '',
        progress: document.querySelector('[data-pagination-progress]')?.textContent?.trim() || '',
        btnStillEnabled: !document.querySelector('[data-pagination-trigger]')?.hasAttribute('disabled'),
        triggerRemoved: document.querySelector('[data-pagination-trigger]') === null,
      }));
      assert(afterAutoCount.cards > initialCount, `Infinite loader did not append cards (${initialCount} -> ${afterAutoCount.cards})`);
      if (totalPages > 2) {
        // More pages remain after the auto step: the loader must point at
        // the next page and the manual button must stay clickable (the
        // lazy-step cap only stops auto-fetching).
        assert(afterAutoCount.nextUrl.includes('page=3'), `Expected nextUrl=page=3 after step 1, got ${afterAutoCount.nextUrl}`);
        assert(afterAutoCount.btnStillEnabled, 'Load more fallback button should remain clickable after reaching lazy_load_steps=1 cap');
      } else {
        // Page 2 is the last page: the loader clears next-url and removes
        // the trigger button (end of list), per plugin-commerce.js.
        assert(afterAutoCount.nextUrl === '', `Expected empty nextUrl at end of list, got ${afterAutoCount.nextUrl}`);
        assert(afterAutoCount.triggerRemoved, 'Load more button should be removed at end of list');
      }

      // Wait 500ms at bottom to prove observer stopped auto-fetching past step=1!
      await delay(500);
      const countAfterPause = await page.evaluate(() => document.querySelectorAll('[data-paginated-grid] > *').length);
      assert(countAfterPause === afterAutoCount.cards, `Observer exceeded lazy_load_steps=1 cap (${afterAutoCount.cards} -> ${countAfterPause})`);
      return `sort OK, <ui-select> OK, infinite fetch (${initialCount}->${afterAutoCount.cards}) capped at step=1`;
    });

    // 6. Quick View Modal & Dynamic ThemeAutoMount
    await runCase('T6 Quick View Modal & ThemeAutoMount (plugin-commerce.js)', async () => {
      await page.goto(`${BASE_URL}/collections/all`, { waitUntil: 'networkidle2', timeout: 30000 });
      let trigger = await page.$('[data-quick-view-trigger]');
      if (!trigger) {
        // Themes cloned from references without quick-view (e.g. Nike) have
        // no card trigger; inject one to still exercise the modal contract.
        await page.evaluate((handle) => {
          const b = document.createElement('button');
          b.setAttribute('data-quick-view-trigger', '');
          b.setAttribute('data-quick-view-url', `/products/${handle}?section_id=quick-view`);
          b.setAttribute('data-product-handle', handle);
          document.body.appendChild(b);
        }, PDP_HANDLE);
        trigger = await page.$('[data-quick-view-trigger]');
      }
      const qvResp = page.waitForResponse((res) => res.url().includes('section_id=quick-view') && res.status() === 200);
      await trigger.evaluate((el) => el.click());
      await qvResp;
      await page.waitForFunction(() => document.getElementById('QuickViewModal')?.getAttribute('data-open') === 'true', { timeout: 6000 });
      await delay(200);

      // Verify ThemeAutoMount bound quantity-input inside Quick View
      const qvQty = await page.evaluate(() => {
        const body = document.querySelector('[data-quick-view-body]');
        const plus = body?.querySelector('quantity-input [data-qty-step="1"]');
        const inp = body?.querySelector('quantity-input input[name="quantity"]');
        if (!plus || !inp) return null;
        plus.click();
        return inp.value;
      });
      assert(qvQty === '2', `Quick View quantity-input did not increment cleanly (got ${qvQty})`);
      await page.keyboard.press('Escape');
      await delay(350);
      return 'Quick View fetched & ThemeAutoMount bound modal controls cleanly';
    });

    // 7. PDP Variants, Quantity Input, Sticky Cart, Gallery Zoom & Review Photo Lightbox
    await runCase('T7 PDP Variants, Sticky Cart, Gallery Zoom & Review Lightbox (plugin-commerce + plugin-reviews)', async () => {
      await page.goto(`${BASE_URL}/products/${PDP_HANDLE}`, { waitUntil: 'networkidle2', timeout: 30000 });

      // Quantity input test
      const qtyResult = await page.evaluate(() => {
        const root = document.querySelector('[data-pdp-section]');
        const plus = root?.querySelector('quantity-input [data-qty-step="1"]');
        const minus = root?.querySelector('quantity-input [data-qty-step="-1"]');
        const inp = root?.querySelector('quantity-input input[name="quantity"]');
        if (!plus || !minus || !inp) return null;
        plus.click();
        const afterPlus = inp.value;
        minus.click();
        const afterMinus = inp.value;
        return { afterPlus, afterMinus };
      });
      // Quantity is an optional PDP block (removed in stride, Nike-style);
      // when present it must step 1 -> 2 -> 1, when absent add defaults to 1.
      assert(!qtyResult || (qtyResult.afterPlus === '2' && qtyResult.afterMinus === '1'), 'PDP quantity-input failed');

      // Variant switch test
      const varResult = await page.evaluate(() => {
        const picker = document.querySelector('[data-pdp-section] variant-picker');
        const beforeId = document.querySelector('[data-pdp-section] product-form input[name="id"]')?.value;
        const radios = [...(picker?.querySelectorAll('input[type="radio"]:not(:checked)') || [])];
        if (radios.length > 0) {
          radios[0].click();
        }
        const afterId = document.querySelector('[data-pdp-section] product-form input[name="id"]')?.value;
        return { optionsAvailable: radios.length, beforeId, afterId };
      });
      assert(varResult.optionsAvailable === 0 || varResult.beforeId !== varResult.afterId, 'Variant picker failed to update variant ID');

      // Sticky Cart visibility on scroll
      await page.evaluate(() => window.scrollTo(0, 1400));
      await delay(300);
      const stickyVisible = await page.evaluate(() => document.querySelector('[data-sticky-cart]')?.getAttribute('data-visible') === 'true');
      assert(stickyVisible, 'Sticky Cart Bar did not become visible when scrolling past Buy buttons');
      await page.evaluate(() => window.scrollTo(0, 0));
      await delay(200);

      try {
        // Gallery Zoom Modal + Zoom 2.5x toggle (button, or click main image)
        const zoomBtn = (await page.$('[data-gallery-zoom-btn]')) || (await page.$('[data-gallery-main] img'));
        assert(Boolean(zoomBtn), 'Gallery zoom button / main image not found');
        await zoomBtn.click();
        await delay(350);
        const galZoomState = await page.evaluate(() => {
          const modal = document.getElementById('ProductZoomModal');
          const toggle = modal?.querySelector('[data-zoom-toggle]');
          toggle?.click();
          const slideZoomed =
            Boolean(modal?.querySelector('.swiper-slide-zoomed')) ||
            Boolean(modal?.querySelector('[data-zoom-in-icon]')?.hidden) ||
            Boolean(modal?.querySelector('[data-zoom-in-icon]')?.classList.contains('hidden'));
          const bg = getComputedStyle(modal).backgroundColor;
          return { open: modal?.getAttribute('data-open') === 'true', slideZoomed, bg };
        });
        assert(galZoomState.open && galZoomState.slideZoomed, 'Product gallery Zoom Lightbox / 2.5x toggle failed');
        await page.keyboard.press('Escape');
        await delay(350);

        // Review photo lightbox zoom
        const revThumb = await page.$('[data-review-media-trigger]');
        assert(Boolean(revThumb), 'Seeded review thumbnail [data-review-media-trigger] not found');
        await revThumb.evaluate((el) => { el.scrollIntoView({ block: 'center' }); el.click(); });
        await delay(350);
        const revZoomState = await page.evaluate(() => {
          const modal = document.getElementById('ProductZoomModal');
          modal?.querySelector('[data-zoom-toggle]')?.click();
          const zoomed =
            Boolean(modal?.querySelector('.swiper-slide-zoomed')) ||
            Boolean(modal?.querySelector('[data-zoom-in-icon]')?.hidden) ||
            Boolean(modal?.querySelector('[data-zoom-in-icon]')?.classList.contains('hidden'));
          return {
            open: modal?.getAttribute('data-open') === 'true',
            zoomed,
            counter: modal?.querySelector('[data-zoom-counter]')?.textContent?.trim(),
            backdropBg: getComputedStyle(modal).backgroundColor,
          };
        });
        assert(revZoomState.open && revZoomState.zoomed && !revZoomState.backdropBg.includes('rgba(0, 0, 0, 0)'), `Review lightbox zoom/backdrop broken: ${JSON.stringify(revZoomState)}`);

        // W3C Runtime DOM & ARIA check (nested interactive, img alt, duplicate id, tablist exclusivity)
        const w3cAudit = await page.evaluate(() => {
          const issues = [];
          const nested = document.querySelectorAll('a a, a button, button a, button button');
          if (nested.length > 0) issues.push(`nested interactive elements: ${nested.length}`);
          const missingAlt = [...document.querySelectorAll('img')].filter((img) => !img.hasAttribute('alt')).length;
          if (missingAlt > 0) issues.push(`img missing alt: ${missingAlt}`);
          const seenIds = new Set();
          const dupIds = [];
          document.querySelectorAll('[id]').forEach((el) => {
            const id = el.id;
            if (!id) return;
            if (seenIds.has(id)) dupIds.push(id);
            seenIds.add(id);
          });
          if (dupIds.length > 0) issues.push(`duplicate ids: ${dupIds.slice(0, 5).join(', ')}`);
          document.querySelectorAll('[role="tablist"]').forEach((tl) => {
            const tabs = [...tl.querySelectorAll('[role="tab"]')];
            if (tabs.length > 1) {
              tabs[tabs.length - 1].click();
              const selected = tabs.filter((t) => t.getAttribute('aria-selected') === 'true');
              const activeCls = tabs.filter((t) => t.classList.contains('is-active'));
              if (selected.length !== 1) issues.push(`tablist aria-selected count=${selected.length}`);
              if (activeCls.length > 1) issues.push(`tablist .is-active count=${activeCls.length}`);
            }
          });
          return issues;
        });
        assert(w3cAudit.length === 0, `W3C DOM/ARIA audit failed: ${w3cAudit.join('; ')}`);

        return `variant ${varResult.beforeId}->${varResult.afterId}, sticky OK, zoom + review lightbox (${revZoomState.counter}) + W3C DOM/ARIA OK`;
      } finally {
        await page.keyboard.press('Escape').catch(() => {});
        await delay(350);
      }
    });

    // 8. Product Review Dropzone & Submission
    await runCase('T8 Review File Dropzone & Live Upload/Submit (plugin-ui + plugin-reviews)', async () => {
      await page.waitForFunction(() => !document.querySelector('[data-overlay][data-opening="true"]'), { timeout: 4000 }).catch(() => {});
      // Fail loudly if the review section did not render at all: the
      // original `?.hasAttribute` check passed vacuously (undefined -> !)
      // when [data-review-form-wrap] was absent from the page.
      // Reviews are an inline accordion (Nike PDP); Write a review
      // opens the WriteReviewModal. Open both before toggling.
      await page.evaluate(() => { const d = document.querySelector('#ReviewsAccordion details'); if (d) d.open = true; });
      await delay(600);
      const hasToggle = await page.evaluate(() => Boolean(document.querySelector('[data-review-toggle]')));
      assert(hasToggle, '[data-review-toggle] not found on the page — the product-reviews section did not render');
      await page.evaluate(() => {
        const btn = document.querySelector('[data-review-toggle]');
        btn?.scrollIntoView({ block: 'center', behavior: 'instant' });
        btn?.click();
      });
      await delay(250);
      const formWrapExists = await page.evaluate(() => Boolean(document.querySelector('[data-review-form-wrap]')));
      assert(formWrapExists, '[data-review-form-wrap] not found on the page — the product-reviews section did not render');
      const formOpen = await page.evaluate(() => !document.querySelector('[data-review-form-wrap]')?.hasAttribute('hidden'));
      assert(formOpen, '[data-review-form-wrap] did not open after clicking [data-review-toggle]');
      const hasDropzone = await page.evaluate(() => Boolean(document.querySelector('[data-file-dropzone] input[data-review-files]')));
      assert(hasDropzone, '.file-dropzone wrapper missing around [data-review-files]');

      // Support multi-step wizards OR direct/single-step modal review forms (do not lock theme UI to 5 steps).
      const clickNextIfVisible = async () => {
        const clicked = await page.evaluate(() => {
          const btn = document.querySelector('[data-review-next]');
          if (!btn || btn.classList.contains('hidden') || btn.hasAttribute('hidden') || btn.offsetParent === null) return false;
          btn.click();
          return true;
        });
        if (clicked) await delay(150);
        return clicked;
      };
      await page.evaluate(() => document.querySelector('[data-review-star][value="5"], [data-review-form] input[name="rating"][value="5"]')?.click());
      await clickNextIfVisible();
      await page.type('[data-review-comment]', 'Automated W3C E2E check for review upload and submission.');
      await clickNextIfVisible();

      // Create temporary 2x2 PNG buffer via DataTransfer inside browser to avoid polluting workspace files
      await page.evaluate((b64) => {
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const file = new File([bytes], 'e2e-review.png', { type: 'image/png' });
        const dt = new DataTransfer();
        dt.items.add(file);
        const input = document.querySelector('[data-review-files]');
        input.files = dt.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));
      }, TINY_PNG_BASE64);
      await delay(150);

      const previewThumbs = await page.evaluate(() => document.querySelectorAll('[data-dropzone-thumb], .file-dropzone__thumb').length);
      assert(previewThumbs === 1, `Expected 1 dropzone preview thumbnail, got ${previewThumbs}`);
      await clickNextIfVisible();

      createdReviewName = `E2E Tester ${Date.now()}`;
      await page.type('[data-review-name]', createdReviewName);
      await clickNextIfVisible();
      const submitVisible = await page.evaluate(() => {
        const b = document.querySelector('[data-review-submit]');
        return Boolean(b && !b.hidden && b.offsetParent !== null);
      });
      assert(submitVisible, 'Submit button not visible on the final review step');

      const uploadResp = page.waitForResponse((res) => res.url().includes('/api/reviews/upload'), { timeout: 10000 });
      const reviewResp = page.waitForResponse((res) => res.url().includes('/reviews') && res.request().method() === 'POST', { timeout: 10000 });
      await page.evaluate(() => {
        const btn = document.querySelector('[data-review-submit]');
        const form = document.querySelector('[data-review-form]');
        if (form && !form.checkValidity()) throw new Error('Review form invalid before submit');
        btn?.click();
      });
      const [up, rev] = await Promise.all([uploadResp, reviewResp]);
      assert(up.status() === 200 || up.status() === 201, `Upload status ${up.status()}`);
      assert(rev.status() === 200 || rev.status() === 201, `Review submit status ${rev.status()}`);
      await delay(200);
      const doneShown = await page.evaluate(() => !document.querySelector('[data-review-step="done"]')?.hidden);
      assert(doneShown, 'Review wizard did not show the thank-you step');
      return `dropzone preview OK, /api/reviews/upload 200 & review submit ${rev.status()}`;
    });

    // 9. Cart Drawer Full Live Cycle
    await runCase('T9 Cart Drawer Add, Qty +/-, Free Shipping Bar, Recommendations & Note (base-core + plugin-cart)', async () => {
      await page.goto(`${BASE_URL}/products/${PDP_HANDLE}`, { waitUntil: 'networkidle2', timeout: 30000 });
      await page.evaluate(async () => { await window.ThemeCart.clear(); });
      await delay(250);

      await page.evaluate(() => {
        // Size-required PDPs (Farfetch-style): choose first available size before Add.
        document.querySelectorAll('[data-pdp-section] variant-picker select').forEach((sel) => {
          if (!sel.value) { const opt = [...sel.options].find((o) => o.value && !o.disabled); if (opt) { sel.value = opt.value; sel.dispatchEvent(new Event('change', { bubbles: true })); } }
        });
        // Radio-pill pickers with nothing preselected (lume Full/Mini): a
        // shopper picks a size first; submitting bare is the size-missing
        // error state, not an add.
        const picker = document.querySelector('[data-pdp-section] variant-picker');
        if (picker && !picker.querySelector('input[type="radio"]:checked')) {
          picker.querySelector('input[type="radio"]:not(:disabled)')?.click();
        }
        document.querySelector('[data-pdp-section] product-form button[type="submit"]')?.scrollIntoView({ block: 'center', behavior: 'instant' });
      });
      await delay(150);
      const addResp = page.waitForResponse((res) => res.url().includes('/api/cart/add') && res.status() === 200, { timeout: 10000 });
      await page.click('[data-pdp-section] product-form button[type="submit"]');
      await addResp;
      // Page-cart themes (e.g. Nike-style, no cart drawer): body
      // data-cart-type="page" and no #CartDrawer. Verify badge, then run
      // the qty cycle on the /cart page instead of the drawer.
      const pageCart = await page.evaluate(() => document.body?.dataset.cartType === 'page' && !document.getElementById('CartDrawer'));
      if (pageCart) {
        await page.waitForFunction(() => document.querySelector('[data-cart-count]')?.textContent?.trim() === '1', { timeout: 6000 });
        await page.goto(`${BASE_URL}/cart`, { waitUntil: 'networkidle2', timeout: 30000 });
        const state1 = await page.evaluate(() => ({
          lines: document.querySelectorAll('[data-cart-page-root] [data-cart-line]').length,
          subtotal: document.querySelector('[data-cart-page-root] [data-cart-subtotal]')?.textContent?.trim(),
        }));
        assert(state1.lines === 1, `Cart page initial add failed: ${JSON.stringify(state1)}`);
        const chgResp = page.waitForResponse((res) => res.url().includes('/api/cart/change') && res.status() === 200);
        await page.click('[data-cart-page-root] [data-cart-qty="1:2"]');
        await chgResp;
        await delay(400);
        const state2 = await page.evaluate(() => ({
          badge: document.querySelector('[data-cart-count]')?.textContent?.trim(),
          subtotal: document.querySelector('[data-cart-page-root] [data-cart-subtotal]')?.textContent?.trim(),
        }));
        assert(state2.badge === '2' && state2.subtotal !== state1.subtotal, `Cart page qty increment failed: ${JSON.stringify(state2)}`);
        const updResp = page.waitForResponse((res) => res.url().includes('/api/cart/update') && res.status() === 200, { timeout: 10000 });
        await page.type('[data-cart-page-root] [data-cart-note-input]', 'E2E gift wrap note');
        await updResp;
        return `page-cart add (${state1.subtotal}) -> qty=2 (${state2.subtotal}), /cart note OK (no drawer)`;
      }
      await page.waitForFunction(() => document.getElementById('CartDrawer')?.getAttribute('data-open') === 'true', { timeout: 6000 });
      await delay(500);

      const cartState1 = await page.evaluate(() => ({
        open: document.getElementById('CartDrawer')?.getAttribute('data-open') === 'true',
        badge: document.querySelector('[data-cart-count]')?.textContent?.trim(),
        lines: document.querySelectorAll('#CartDrawer [data-cart-line]').length,
        subtotal: document.querySelector('#CartDrawer [data-cart-subtotal]')?.textContent?.trim(),
        fillWidth: document.querySelector('#CartDrawer [data-shipping-fill]')?.style.width,
        recCount: document.querySelectorAll('#CartDrawer [data-cart-rec-list] > *').length,
      }));
      assert(cartState1.open && cartState1.lines === 1 && cartState1.badge === '1', `Cart drawer initial add failed: ${JSON.stringify(cartState1)}`);

      // Increment qty 1 -> 2
      const chgResp = page.waitForResponse((res) => res.url().includes('/api/cart/change') && res.status() === 200);
      await page.click('#CartDrawer [data-cart-qty="1:2"]');
      await chgResp;
      await delay(250);
      const cartState2 = await page.evaluate(() => ({
        badge: document.querySelector('[data-cart-count]')?.textContent?.trim(),
        subtotal: document.querySelector('#CartDrawer [data-cart-subtotal]')?.textContent?.trim(),
      }));
      assert(cartState2.badge === '2' && cartState2.subtotal !== cartState1.subtotal, `Cart qty increment failed: ${JSON.stringify(cartState2)}`);

      // Update cart note on /cart page
      await page.goto(`${BASE_URL}/cart`, { waitUntil: 'networkidle2', timeout: 30000 });
      const updResp = page.waitForResponse((res) => res.url().includes('/api/cart/update') && res.status() === 200, { timeout: 10000 });
      await page.type('[data-cart-page-root] [data-cart-note-input]', 'E2E gift wrap note');
      await updResp;
      return `add (${cartState1.subtotal}) -> qty=2 (${cartState2.subtotal}), shippingFill=${cartState1.fillWidth}, ${cartState1.recCount} recs, /cart note OK`;
    });

    // 10. Checkout Flow & Live Order Creation
    await runCase('T10 Checkout Fulfillment, Address, Payment & Live Submit (plugin-checkout.js)', async () => {
      await page.goto(`${BASE_URL}/checkout`, { waitUntil: 'networkidle2', timeout: 30000 });
      await page.waitForFunction(() => document.querySelectorAll('[data-checkout-province] option').length > 1, { timeout: 6000 });
      await page.waitForFunction(() => document.querySelectorAll('[data-payment-methods] input[type="radio"]').length > 0, { timeout: 6000 });

      const summaryImgs = await page.evaluate(() => document.querySelectorAll('checkout-flow img').length);
      assert(summaryImgs > 0, 'Checkout Order Summary missing product thumbnails');

      // Test Delivery <-> Pickup toggle only when the theme renders pickup options per reference.
      const hasPickupOption = await page.evaluate(() => Boolean(document.querySelector('[data-fulfillment-options] input[value="pickup"]')));
      if (hasPickupOption) {
        await page.click('[data-fulfillment-options] input[value="pickup"]');
        await delay(150);
        const pickupShown = await page.evaluate(() => !document.querySelector('[data-pickup-fields]')?.hasAttribute('hidden'));
        await page.click('[data-fulfillment-options] input[value="delivery"]');
        await delay(150);
        assert(pickupShown, 'Pickup toggle did not reveal [data-pickup-fields]');
      }

      // Fill checkout form & submit real order (use isolated E2E phone to avoid pending-order rate cap on 0385501122)
      await page.type('input[name="customerName"]', 'E2E Tester');
      await page.type('input[name="customerPhone"]', '0399998877');
      await page.evaluate(() => {
        const sel = document.querySelector('[data-checkout-province]');
        sel.value = sel.options[1].value;
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await delay(300);
      await page.type('input[name="customerAddress"]', '216 Nguyen Lan');

      // One-page accordion (Nike): Delivery -> Payment -> Order Review,
      // one-page checkout: payment + pay now visible without Continue steps.
      await page.waitForFunction(() => {
        const pay = document.querySelector('[data-payment-methods] input');
        const submit = document.querySelector('[data-checkout-submit]');
        return pay && submit && pay.offsetParent !== null && submit.offsetParent !== null;
      }, { timeout: 6000 });

      const orderRespPromise = page.waitForResponse((res) => res.url().includes('/cart/checkout'), { timeout: 15000 });
      const navPromise = page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 15000 });
      await page.evaluate(() => document.querySelector('[data-checkout-submit]')?.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await page.click('[data-checkout-submit]');
      const [orderResp] = await Promise.all([orderRespPromise, navPromise]);
      assert(orderResp.status() === 200 || orderResp.status() === 201, `Checkout submit returned ${orderResp.status()}`);
      assert(page.url().includes('/order-confirmation'), `Expected redirect to /order-confirmation, got ${page.url()}`);

      const orderCodeMatch = page.url().match(/\/order-confirmation\/([A-Z0-9]+)/i);
      if (orderCodeMatch) createdOrderCodes.push(orderCodeMatch[1]);
      return `placed real order ${orderCodeMatch?.[1] || ''}, redirected cleanly`;
    });

    // 11. Wishlist, Cookie Consent, Newsletter & Customer Chat
    await runCase('T11 Wishlist, Cookie Consent, Newsletter & Customer Chat (plugin-commerce + engagement + customer-chat)', async () => {
      await page.goto(`${BASE_URL}/products/${PDP_HANDLE}`, { waitUntil: 'networkidle2', timeout: 30000 });

      // Wishlist toggle on -> off, when the theme has one (stride PDP
      // removed the wishlist button by design 21/12/2026).
      const hasWishlist = await page.evaluate(() => Boolean(document.querySelector('[data-wishlist-toggle]')));
      if (hasWishlist) {
        await page.evaluate(() => document.querySelector('[data-wishlist-toggle]')?.scrollIntoView({ block: 'center', behavior: 'instant' }));
        await page.click('[data-wishlist-toggle]');
        await delay(200);
        const wlOn = await page.evaluate(() => ({
          pressed: document.querySelector('[data-wishlist-toggle]')?.getAttribute('aria-pressed') === 'true',
          stored: JSON.parse(localStorage.getItem('os_wishlist_v1') || '[]').length > 0,
        }));
        assert(wlOn.pressed && wlOn.stored, 'Wishlist toggle did not persist locally');
        await page.click('[data-wishlist-toggle]');
        await delay(200);
      }

      // Navigate to Home for Newsletter section, Cookie Consent & Customer Chat
      await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle2', timeout: 30000 });

      // Cookie consent reopen -> accept
      await page.evaluate(() => document.querySelector('[data-cookie-consent-reopen]')?.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await page.click('[data-cookie-consent-reopen]');
      await delay(300);
      const ccOpen = await page.evaluate(() => document.querySelector('cookie-consent')?.getAttribute('data-open') === 'true');
      assert(ccOpen, 'Cookie consent banner did not reopen');
      await page.click('[data-cookie-action="accept"]');
      await delay(350);
      const ccSaved = await page.evaluate(() => JSON.parse(localStorage.getItem('os_cookie_consent_v1') || '{}').status === 'accepted');
      assert(ccSaved, 'Cookie consent decision did not save to localStorage');

      // Newsletter submit. Themes with a visible newsletter section use it
      // directly; themes whose only storefront-form lives in the (hidden)
      // newsletter popup (e.g. stride) open it via its footer trigger first —
      // typing into the hidden popup input is "not clickable".
      const nlScope = await page.evaluate(async () => {
        const visible = (el) => Boolean(el && el.offsetParent !== null);
        if (visible(document.querySelector('storefront-form input[type="email"]'))) return 'storefront-form';
        const trigger = document.querySelector('[data-newsletter-popup-open]');
        if (!trigger) return 'storefront-form';
        trigger.scrollIntoView({ block: 'center', behavior: 'instant' });
        trigger.click();
        await new Promise((r) => setTimeout(r, 400));
        return visible(document.querySelector('[data-newsletter-modal] storefront-form input[type="email"]'))
          ? '[data-newsletter-modal] storefront-form'
          : 'storefront-form';
      });
      await page.evaluate((scope) => document.querySelector(`${scope} input[type="email"]`)?.scrollIntoView({ block: 'center', behavior: 'instant' }), nlScope);
      await page.type(`${nlScope} input[type="email"]`, 'e2e-test@luster.test');
      const nlResp = page.waitForResponse((res) => res.url().includes('/contact') && res.request().method() === 'POST');
      await page.click(`${nlScope} button[type="submit"]`);
      const nl = await nlResp;
      assert(nl.status() === 200, `Newsletter /contact failed (${nl.status()})`);
      await delay(200);
      const nlStatusVisible = await page.evaluate((scope) => {
        const st = document.querySelector(`${scope} [data-form-status]`);
        return Boolean(st && !st.hasAttribute('hidden') && !st.classList.contains('hidden') && st.textContent.trim().length > 0);
      }, nlScope);
      assert(nlStatusVisible, 'Newsletter success status message did not appear');
      // Popup themes auto-close ~900ms after lead:submitted; wait so the
      // overlay cannot cover the chat toggle below.
      await page.waitForFunction(
        () => !document.querySelector('[data-newsletter-modal][data-open="true"]'),
        { timeout: 3000 },
      ).catch(() => {});

      // Customer Chat open + close
      const chatInit = page.waitForResponse((res) => res.url().includes('/api/customer-chat/init') && res.status() === 200);
      // Themes with several contact buttons keep the chat one inside the floating menu: open it first, as a shopper does.
      // Scroll-gated FABs (lume mobile: hidden at the page top so it covers no
      // first-viewport content, hidden again over the footer) have no fab menu;
      // scroll like a shopper until the toggle is actually visible/tappable.
      const chatShown = () => page.evaluate(() => {
        const el = document.querySelector('[data-chat-toggle]');
        return Boolean(el && el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
          getComputedStyle(el).pointerEvents !== 'none');
      });
      if (!(await chatShown())) {
        if (await page.$('[data-fab-toggle]')) {
          await page.click('[data-fab-toggle]');
          await delay(350);
        }
        for (const screens of [0.75, 1.5, 0]) {
          if (await chatShown()) break;
          await page.evaluate((n) => scrollTo({ top: n * window.innerHeight, behavior: 'instant' }), screens);
          await delay(500);
        }
      }
      assert(await chatShown(), 'Customer chat toggle never became visible');
      await page.click('[data-chat-toggle]');
      await chatInit;
      await delay(350);
      const chatOpen = await page.evaluate(() => document.querySelector('[data-chat-drawer]')?.getAttribute('data-open') === 'true');
      assert(chatOpen, 'Customer chat drawer failed to open');
      await page.keyboard.press('Escape');
      await delay(300);
      return 'wishlist toggle, cookie consent accept, newsletter submit, chat init 200 OK';
    });

    // 12. Shop setting "sign in to review": a guest is sent to the login page instead of the form.
    await runCase('T12 Sign-in Required To Review (plugin-reviews + plugin-account)', async () => {
      await page.goto(`${BASE_URL}/products/${PDP_HANDLE}`, { waitUntil: 'networkidle2', timeout: 30000 });
      await page.evaluate(() => { const d = document.querySelector('#ReviewsAccordion details'); if (d) d.open = true; });
      // The preview prints the flag only with OPENC_REVIEW_REQUIRE_LOGIN=1; set it as Liquid would.
      const set = await page.evaluate(() => {
        const host = document.querySelector('product-reviews');
        host?.setAttribute('data-require-login', '');
        return Boolean(host?.querySelector('[data-review-toggle]'));
      });
      assert(set, 'No <product-reviews> with [data-review-toggle] on the product page');
      await Promise.all([
        page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 15000 }),
        page.evaluate(() => document.querySelector('product-reviews [data-review-toggle]').click()),
      ]);
      const url = new URL(page.url());
      assert(url.pathname === '/account/login', `Guest was not sent to login, at ${url.pathname}`);
      const back = url.searchParams.get('return_to') || '';
      assert(back.startsWith(`/products/${PDP_HANDLE}`), `return_to lost: "${back}"`);
      const stored = await page.evaluate(() => sessionStorage.getItem('os_login_return'));
      assert(stored === back, `Login page did not keep return_to: "${stored}"`);
      return `guest redirected, return_to=${back}`;
    });
  } finally {
    await browser.close();

    // No cleanup needed: the dev server keeps its demo data in an in-memory
    // SQLite database (and carts in RAM), so any review / newsletter lead /
    // order the run created vanishes when the server restarts. (The web-base
    // version deleted those rows from Postgres via Prisma; openc-cli has no
    // Prisma and no src/db.js, so that import was only producing a warning.)
  }

  console.log('\n================ SUMMARY ================');
  const passed = results.filter((r) => r.ok).length;
  console.log(`Passed: ${passed}/${results.length}`);
  if (consoleErrors.length) console.error('Console errors:', consoleErrors);
  if (pageErrors.length) console.error('Page errors:', pageErrors);
  if (failedRequests.length) console.error('Failed network requests:', failedRequests);

  if (passed !== results.length || consoleErrors.length > 0 || pageErrors.length > 0 || failedRequests.length > 0) {
    process.exit(1);
  }
  process.exit(0);
}

main().catch((err) => {
  console.error('Fatal E2E runner error:', err);
  process.exit(1);
});
