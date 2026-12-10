/**
 * VERIFY_THEME_RUNTIME_GATE.MJS
 * Theme-agnostic Runtime QA & Anti-Regression Gate for cloned/custom themes.
 * Enforces:
 *   1. Zero console errors, page errors, broken images, or >= 400 HTTP failures across routes
 *   2. Zero horizontal overflow on Desktop (1440px) & Mobile (390px, hasTouch true & false)
 *   3. Multi-card grid sanity check on Desktop (catches broken 1-col 100%-width product/collection cards)
 *   4. Product media center occlusion check via elementFromPoint()
 *   5. Drawer/Modal round-trip close check (open -> click X close button -> verify closed)
 *
 * Ported to openc-cli: run against `openc serve <theme>` (default port 3100).
 * No Postgres/tenant — the dev server seeds the theme's demo/ into SQLite :memory:.
 *
 * Usage:
 *   node scripts/verify_theme_runtime_gate.mjs --base-url http://<theme>.localhost:3100 --routes "/,/collections/all,/products/<handle>"
 */
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';

function parseArgs() {
  const args = {};
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const eq = a.indexOf('=');
    if (eq !== -1) args[a.slice(2, eq)] = a.slice(eq + 1);
    else if (argv[i + 1] && !argv[i + 1].startsWith('--')) args[a.slice(2)] = argv[++i];
    else args[a.slice(2)] = true;
  }
  return args;
}

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    process.env.PUPPETEER_EXECUTABLE_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Chrome/Edge binary not found. Set CHROME_PATH.');
}

async function auditPageState(page, route, { maxCardRatio = 0.65, forbidTerms = [] } = {}) {
  return page.evaluate((rt, ratioLimit, bannedTerms) => {
    const imgs = Array.from(document.querySelectorAll('img')).filter((i) => {
      const s = i.getAttribute('src');
      return s && !s.startsWith('data:');
    });
    const brokenImgs = imgs
      .filter((i) => {
        const r = i.getBoundingClientRect();
        return (r.width > 0 || r.height > 0) && i.complete && i.naturalWidth === 0;
      })
      .map((i) => i.src);

    // Check desktop multi-card grid widths (catch missing --f-columns-* / broken CSS grid)
    const oversizedGridCards = [];
    const gridContainers = Array.from(document.querySelectorAll('.f-grid, .products-list, .grid, ul.grid'));
    for (const grid of gridContainers) {
      if (grid.closest('.swiper-wrapper, .drawer, [hidden], [aria-hidden="true"]')) continue;
      const gr = grid.getBoundingClientRect();
      if (gr.width < 600 || gr.height === 0) continue;
      const cards = Array.from(grid.querySelectorAll(':scope > * .product-card, :scope > .product-card, :scope > * .collection-card, :scope > .collection-card, :scope > * .product-item, :scope > .card-wrapper'));
      if (cards.length < 2) continue;
      for (const card of cards.slice(0, 6)) {
        const cr = card.getBoundingClientRect();
        if (cr.width > gr.width * ratioLimit) {
          oversizedGridCards.push({
            route: rt,
            gridClass: grid.className.slice(0, 80),
            cardWidth: Math.round(cr.width),
            gridWidth: Math.round(gr.width),
            title: card.querySelector('h2, h3, .product-card__title, .card__heading')?.textContent?.trim()?.slice(0, 50) || '',
          });
        }
      }
    }

    // Check primary product gallery center pixel isn't occluded by an oversized circle/overlay button
    const occludedMedia = [];
    const mainMedia = document.querySelector('.product__media-item img, .product__media img, .product-media img');
    if (mainMedia) {
      const mr = mainMedia.getBoundingClientRect();
      if (mr.width > 80 && mr.height > 80) {
        const cx = mr.left + mr.width / 2;
        const cy = Math.min(window.innerHeight - 10, Math.max(10, mr.top + mr.height / 2));
        const topEl = document.elementFromPoint(cx, cy);
        if (topEl && topEl.closest('.btn--icon-circle, button.product__media-zoom.btn--icon-circle')) {
          occludedMedia.push({ route: rt, topTag: topEl.tagName, topClass: String(topEl.className || '') });
        }
      }
    }

    const bodyText = document.body.innerText || '';
    const leakedForbidden = bannedTerms.filter((t) => t && bodyText.toLowerCase().includes(t.toLowerCase()));

    // Detect nested duplicate section wrapper ids (e.g. #os-section-foo > #os-section-foo)
    const nestedDuplicateSectionWrappers = [];
    document.querySelectorAll('[id^="os-section-"], [id^="shopify-section-"]').forEach((el) => {
      const parentSec = el.parentElement?.closest('[id^="os-section-"], [id^="shopify-section-"]');
      if (parentSec && parentSec.id === el.id) {
        nestedDuplicateSectionWrappers.push({ route: rt, id: el.id, outerTag: parentSec.tagName, innerTag: el.tagName });
      }
    });

    return {
      title: document.title,
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 2,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      imgCount: imgs.length,
      brokenImgs,
      oversizedGridCards,
      occludedMedia,
      leakedForbidden,
      nestedDuplicateSectionWrappers,
    };
  }, route, maxCardRatio, forbidTerms);
}

async function testDrawersRoundTrip(page) {
  const results = [];
  const drawerSelectors = [
    { name: 'CartDrawer', trigger: '[aria-controls="CartDrawer"], [aria-controls="cart-drawer"], a[href="/cart"].cart-drawer-button, .header__icon--cart', drawer: '#CartDrawer, #cart-drawer, cart-drawer', close: '#CartDrawer button.drawer__close-btn, #cart-drawer button[is="close-button"], cart-drawer [aria-label*="Close" i], cart-drawer button[aria-controls="CartDrawer"], cart-drawer button[aria-controls="cart-drawer"]' },
    { name: 'MenuDrawer', trigger: '[aria-controls="MenuDrawer"], [aria-controls="header-sidebar-menu"], header-drawer summary, button.menu-drawer-button', drawer: '#MenuDrawer, #header-sidebar-menu, menu-drawer, navigation-drawer', close: '#MenuDrawer button.drawer__close-btn, #header-sidebar-menu button[is="close-button"], menu-drawer [aria-label*="Close" i], navigation-drawer [aria-label*="Close" i]' },
  ];

  for (const d of drawerSelectors) {
    const trig = await page.$(d.trigger);
    const drw = await page.$(d.drawer);
    if (!trig || !drw) continue;
    const isTrigVisible = await trig.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden';
    });
    if (!isTrigVisible) continue;

    await trig.click().catch(() => {});
    await new Promise((r) => setTimeout(r, 900));
    const opened = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      const inner = el.querySelector('.drawer__inner, .menu-drawer') || el;
      const r = inner.getBoundingClientRect();
      return !el.hasAttribute('hidden') && (el.hasAttribute('open') || getComputedStyle(el).display !== 'none') && r.width > 50;
    }, d.drawer);

    let closedByButton = false;
    if (opened) {
      // Chỉ chọn nút đóng đang hiển thị (nút đầu tiên trong DOM có thể nằm trong submenu/panel ẩn).
      let closeBtn = null;
      for (const cand of await page.$$(d.close)) {
        const visible = await cand.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden';
        });
        if (visible) { closeBtn = cand; break; }
      }
      if (closeBtn) {
        await closeBtn.click().catch(() => {});
        await new Promise((r) => setTimeout(r, 950));
        closedByButton = await page.evaluate((sel) => {
          const el = document.querySelector(sel);
          if (!el) return false;
          return !el.hasAttribute('open') || el.hasAttribute('hidden') || getComputedStyle(el).display === 'none';
        }, d.drawer);
      }
      if (!closedByButton) {
        await page.keyboard.press('Escape').catch(() => {});
        await new Promise((r) => setTimeout(r, 600));
        // Theme không có nút X hiển thị (vd. menu drawer mobile): đóng được bằng Escape thì hợp lệ.
        if (!closeBtn) {
          closedByButton = await page.evaluate((sel) => {
            const el = document.querySelector(sel);
            return !el || !el.hasAttribute('open') || el.hasAttribute('hidden') || getComputedStyle(el).display === 'none';
          }, d.drawer);
        }
      }
    }
    results.push({ name: d.name, opened, closedByButton });
  }
  return results;
}

async function auditFilledCartDrawer(page, envLabel) {
  const addBtn = await page.$('main form[action*="/cart/add"] button[type="submit"]:not([disabled])');
  if (!addBtn) return null;
  await addBtn.click().catch(() => {});
  await new Promise((r) => setTimeout(r, 1200));

  const res = await page.evaluate(() => {
    const cd = document.querySelector('#CartDrawer, #cart-drawer, cart-drawer');
    if (!cd) return { ok: false, issues: ['CartDrawer element missing'] };
    const opened = !cd.hasAttribute('hidden') && (cd.hasAttribute('open') || getComputedStyle(cd).display !== 'none');
    const items = cd.querySelectorAll('line-item, .cart-item').length;
    const issues = [];
    if (!opened) issues.push('Add-to-cart did not open CartDrawer');
    if (items === 0) issues.push('CartDrawer has 0 items after Add-to-Cart');

    const sh = cd.shadowRoot;
    const contentEl = sh?.querySelector('[part="content"]') || cd;
    const cr = contentEl.getBoundingClientRect();
    const vw = window.innerWidth;
    if (cr.right > vw + 2 || cr.left < -2) {
      issues.push(`Drawer horizontal overflow (${Math.round(cr.left)}..${Math.round(cr.right)} vs vw=${vw})`);
    }

    const checkoutBtn = cd.querySelector('button[name="checkout"], a[href*="checkout"]');
    const vcBtn = cd.querySelector('[slot="footer"] a[href*="/cart"]');
    const legalEl = cd.querySelector('.ts-cart-drawer__legal, .cart-drawer__legal');
    const checkTargets = [checkoutBtn, vcBtn, cd.querySelector('[slot="footer"]')].filter(Boolean);
    for (const el of checkTargets) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && (r.right > vw + 2 || r.left < -2)) {
        issues.push(`Footer control overflow (${Math.round(r.right)} > vw=${vw})`);
        break;
      }
    }

    const bottomAnchor = legalEl?.querySelector('p, span') || legalEl || vcBtn || checkoutBtn;
    const footerPart = sh?.querySelector('[part="footer"]');
    const footerBottom = footerPart && footerPart.getBoundingClientRect().height > 0 ? footerPart.getBoundingClientRect().bottom : cr.bottom;
    const visibleBottom = Math.min(cr.bottom, footerBottom);
    let bottomGap = null;
    if (bottomAnchor && cr.height > 0) {
      const br = bottomAnchor.getBoundingClientRect();
      bottomGap = Math.round(visibleBottom - br.bottom);
      if (bottomGap < 12) {
        issues.push(`Footer bottom gap too tight (${bottomGap}px < 12px)`);
      }
    }

    const fsText = cd.querySelector('free-shipping-bar')?.innerText?.trim() || '';
    if (/Spend\s{2,}more/i.test(fsText)) {
      issues.push(`FreeShippingBar missing amount ("${fsText}")`);
    }
    return { ok: issues.length === 0, issues, items, bottomGap, hasLegal: !!legalEl, fsText };
  });

  // Close drawer cleanly
  await page.keyboard.press('Escape').catch(() => {});
  await new Promise((r) => setTimeout(r, 400));
  return { env: envLabel, ...res };
}

async function main() {
  const args = parseArgs();
  const baseUrl = String(args['base-url'] || 'http://127.0.0.1:3100').replace(/\/$/, '');
  const routes = String(args.routes || '/,/collections/all,/search?q=a').split(',').map((s) => s.trim()).filter(Boolean);
  const maxCardRatio = Number(args['max-card-ratio'] ?? 0.65);
  const forbidTerms = args['forbid-terms'] ? String(args['forbid-terms']).split(',').map((s) => s.trim()).filter(Boolean) : [];

  const browser = await puppeteer.launch({
    executablePath: findChrome(),
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu'],
  });

  const consoleErrors = [];
  const pageErrors = [];
  const failedResponses = [];
  const routeAudits = {};
  const drawerTests = {};
  const mobileAudits = {};

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900 });
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('response', (r) => {
      if (r.status() >= 400 && !r.url().includes('favicon') && !r.url().includes('.mp4')) {
        failedResponses.push({ url: r.url(), status: r.status() });
      }
    });

    for (const r of routes) {
      const resp = await page.goto(baseUrl + (r.startsWith('/') ? r : '/' + r), { waitUntil: 'load', timeout: 60000 });
      await new Promise((res) => setTimeout(res, 700));
      const audit = await auditPageState(page, r, { maxCardRatio, forbidTerms });
      audit.status = resp ? resp.status() : 0;
      routeAudits[r] = audit;
      if (r === '/') drawerTests.desktop = await testDrawersRoundTrip(page);
    }

    for (const hasTouch of [true, false]) {
      const mPage = await browser.newPage();
      await mPage.setViewport({ width: 390, height: 844, isMobile: hasTouch, hasTouch });
      const mobileRoutes = {};
      let mDrawers = [];
      let mFilledCart = null;
      for (const r of routes) {
        const cleanR = r.startsWith('/') ? r : '/' + r;
        await mPage.goto(baseUrl + cleanR, { waitUntil: 'load', timeout: 60000 });
        await new Promise((res) => setTimeout(res, 600));
        const rAudit = await auditPageState(mPage, cleanR, { maxCardRatio: 1.0, forbidTerms });
        mobileRoutes[cleanR] = {
          overflowX: rAudit.overflowX,
          scrollWidth: rAudit.scrollWidth,
          innerWidth: rAudit.innerWidth,
          brokenImgs: rAudit.brokenImgs,
        };
        if (cleanR === '/') mDrawers = await testDrawersRoundTrip(mPage);
        if (!mFilledCart && (cleanR.includes('/product/') || cleanR.includes('/products/'))) {
          mFilledCart = await auditFilledCartDrawer(mPage, `mobile_${hasTouch}`);
        }
      }
      mobileAudits[`hasTouch_${hasTouch}`] = {
        overflowX: Object.values(mobileRoutes).some((x) => x.overflowX),
        brokenImgs: Object.values(mobileRoutes).flatMap((x) => x.brokenImgs),
        routes: mobileRoutes,
        drawers: mDrawers,
        filledCart: mFilledCart,
      };
      await mPage.close();
    }

    // Desktop filled cart audit on first product route (if present in --routes)
    let desktopFilledCart = null;
    const prodRoute = routes.find((r) => r.includes('/product/') || r.includes('/products/'));
    if (prodRoute) {
      await page.goto(baseUrl + (prodRoute.startsWith('/') ? prodRoute : '/' + prodRoute), { waitUntil: 'load', timeout: 60000 });
      await new Promise((res) => setTimeout(res, 600));
      desktopFilledCart = await auditFilledCartDrawer(page, 'desktop');
    }

    const failures = [];
    if (consoleErrors.length) failures.push(`consoleErrors(${consoleErrors.length})`);
    if (pageErrors.length) failures.push(`pageErrors(${pageErrors.length})`);
    if (failedResponses.length) failures.push(`failedResponses(${failedResponses.length})`);

    for (const [r, a] of Object.entries(routeAudits)) {
      if (a.status >= 400) failures.push(`${r}: HTTP ${a.status}`);
      if (a.overflowX) failures.push(`${r}: horizontal overflow desktop (${a.scrollWidth} > ${a.innerWidth})`);
      if (a.brokenImgs.length) failures.push(`${r}: ${a.brokenImgs.length} broken images`);
      if (a.oversizedGridCards.length) failures.push(`${r}: ${a.oversizedGridCards.length} oversized desktop grid cards (> ${Math.round(maxCardRatio * 100)}%)`);
      if (a.occludedMedia.length) failures.push(`${r}: product gallery center occluded by overlay`);
      if (a.leakedForbidden.length) failures.push(`${r}: forbidden/dirty terms visible: ${a.leakedForbidden.join(', ')}`);
      if (a.nestedDuplicateSectionWrappers?.length) failures.push(`${r}: nested duplicate section wrapper(s): ${a.nestedDuplicateSectionWrappers.map((x) => x.id).join(', ')}`);
    }
    for (const d of [...(drawerTests.desktop || []), ...(mobileAudits.hasTouch_true?.drawers || [])]) {
      if (d.opened && !d.closedByButton) failures.push(`${d.name}: opened cleanly but close X button failed`);
    }
    for (const [mk, ma] of Object.entries(mobileAudits)) {
      for (const [mr, mra] of Object.entries(ma.routes || {})) {
        if (mra.overflowX) failures.push(`mobile ${mk} ${mr}: horizontal overflow (${mra.scrollWidth} > ${mra.innerWidth})`);
        if (mra.brokenImgs.length) failures.push(`mobile ${mk} ${mr}: ${mra.brokenImgs.length} broken images`);
      }
      if (ma.filledCart && !ma.filledCart.ok) {
        failures.push(`mobile ${mk} filledCart: ${ma.filledCart.issues.join('; ')}`);
      }
    }
    if (desktopFilledCart && !desktopFilledCart.ok) {
      failures.push(`desktop filledCart: ${desktopFilledCart.issues.join('; ')}`);
    }

    console.log(JSON.stringify({ passed: failures.length === 0, failures, consoleErrors, pageErrors, failedResponses, routeAudits, drawerTests, desktopFilledCart, mobileAudits }, null, 2));
    if (failures.length > 0) process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
