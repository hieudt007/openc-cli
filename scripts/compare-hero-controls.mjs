#!/usr/bin/env node
// Compare hero controls (pause/play button, progress ring, icon
// centring, page dots)
// against locked reference benchmarks. A missing benchmark or a missing
// measurement is a FAIL, never a pass: "not measured" must not read as
// "matches". Benchmarks: Nike VN mobile screenshot 2026-12-21 (ring
// ~30px CSS at 390 wide with filled bars ~43% of the ring; stride uses a
// 44px touch target with a 28px icon box so the glyph reads at Nike
// weight) — update BENCH with the reference, date and source when the
// reference changes.
import puppeteer from 'puppeteer-core';

const BENCH = {
  source: 'nike.com/vn mobile screenshot + ScreenshotOne 2026-12-21',
  buttonPx: 32, iconPx: 16, dotPx: 7, dotsBottomPx: 32.5, pauseBottomPx: 20, tileBtnHeightPx: 32, tileBtnFontPx: 16, maxCentreOffsetPx: 0.5, maxDeviationPct: 7,
};
const url = process.argv[2] || 'http://localhost:3100/';
const chrome = process.env.CHROME_PATH || '/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const browser = await puppeteer.launch({ executablePath: chrome, args: ['--no-sandbox'] });
let failed = 0;
for (const [name, vp] of [['desktop', { width: 1440, height: 900 }], ['mobile', { width: 390, height: 844 }]]) {
  const page = await browser.newPage(); await page.setViewport(vp);
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await new Promise(r=>setTimeout(r,1500));
  // Progress ring: must advance while playing, freeze while paused,
  // advance again on play, and reset when the slide changes (dot tap).
  // Missing ring/measurement is a FAIL, like every other check here.
  const progress = () => page.evaluate(() => {
    const btn = document.querySelector('.stride-hero__pause');
    const ring = btn?.querySelector('[data-slider-progress-ring] svg')?.children[1];
    if (!btn || !ring) return null;
    return { value: Number(btn.getAttribute('data-slider-progress')),
      dashoffset: parseFloat(ring.style.strokeDashoffset),
      length: ring.getTotalLength() };
  });
  const p0 = await progress();
  await new Promise(r=>setTimeout(r,1200));
  const p1 = await progress();
  await page.click('.stride-hero__pause');
  await new Promise(r=>setTimeout(r,300));
  const pPaused0 = await progress();
  await new Promise(r=>setTimeout(r,1200));
  const pPaused1 = await progress();
  await page.click('.stride-hero__pause');
  await new Promise(r=>setTimeout(r,1200));
  const pResumed = await progress();
  const dots = await page.$$('.stride-hero__dots .swiper-pagination-bullet');
  if (dots.length > 1) await dots[1].click();
  await new Promise(r=>setTimeout(r,250));
  const pReset = await progress();
  const ringOk = [p0, p1, pPaused0, pPaused1, pResumed, pReset].every(Boolean)
    && p1.value > p0.value + 0.05
    && Math.abs(pPaused1.value - pPaused0.value) < 0.005
    && pResumed.value > pPaused1.value + 0.05
    && pReset.value < 0.15
    && Math.abs(p1.dashoffset - p1.length * (1 - p1.value)) < 1;
  console.log(`${ringOk ? 'PASS' : 'FAIL'} ${name} progress-ring: ${p0?.value}->${p1?.value} paused ${pPaused0?.value}->${pPaused1?.value} resumed ${pResumed?.value} reset ${pReset?.value} dashoffset=${p1?.dashoffset}/${p1?.length}`);
  if (!ringOk) failed++;
  // Back to a known state for the geometry checks below: playing, so
  // the first state measured is pause and the click shows play.
  await page.evaluate(() => {
    const btn = document.querySelector('.stride-hero__pause');
    if (btn?.getAttribute('data-paused') === 'true') btn.click();
  });
  for (const state of ['pause', 'play']) {
    if (state === 'play') { await page.click('.stride-hero__pause'); await new Promise(r=>setTimeout(r,400)); }
    const m = await page.evaluate(() => {
      const btn = document.querySelector('.stride-hero__pause');
      if (!btn) return null;
      const vis = [...btn.querySelectorAll('.stride-hero__pause-icon, .stride-hero__play-icon')].find(s => getComputedStyle(s).display !== 'none');
      const svg = vis?.querySelector('svg');
      const dots = [...document.querySelectorAll('.stride-hero__dots .swiper-pagination-bullet')];
      if (!svg || !dots.length) return null;
      const b = btn.getBoundingClientRect(), s = svg.getBoundingClientRect(), d = dots[0].getBoundingClientRect();
      const hero = document.querySelector('.stride-hero').getBoundingClientRect();
      const tileBtn = document.querySelector('.stride-tile__copy .stride-btn');
      const tb = tileBtn?.getBoundingClientRect();
      const tiles = document.querySelector('.stride-tiles');
      return { button: b.width, icon: s.width, dot: d.width, dotCount: dots.length,
        dotsBottom: hero.bottom - d.bottom, pauseBottom: hero.bottom - b.bottom,
        centreDiff: Math.abs((d.y + d.height/2) - (b.y + b.height/2)),
        tileBtnH: tb?.height, tileBtnW: tb?.width,
        tileBtnFont: tileBtn ? parseFloat(getComputedStyle(tileBtn).fontSize) : null,
        tileCarousel: tiles ? tiles.scrollWidth > tiles.clientWidth + 4 : null,
        dx: (s.x + s.width / 2) - (b.x + b.width / 2), dy: (s.y + s.height / 2) - (b.y + b.height / 2),
        dotsVisible: dots.every(x => { const r = x.getBoundingClientRect(); return r.x >= 0 && r.x + r.width <= innerWidth; }) };
    });
    if (!m) { console.log(`FAIL ${name} ${state}: not measured (button/icon/dots missing)`); failed++; continue; }
    const dev = (v, bench) => Math.abs(v - bench) / bench * 100;
    const ok = dev(m.button, BENCH.buttonPx) <= BENCH.maxDeviationPct
      && dev(m.icon, BENCH.iconPx) <= BENCH.maxDeviationPct
      && dev(m.dot, BENCH.dotPx) <= BENCH.maxDeviationPct
      && Math.abs(m.dx) <= BENCH.maxCentreOffsetPx && Math.abs(m.dy) <= BENCH.maxCentreOffsetPx
      && dev(m.dotsBottom, BENCH.dotsBottomPx) <= 10 && dev(m.pauseBottom, BENCH.pauseBottomPx) <= 10
      && m.centreDiff <= 1
      && m.tileBtnH != null && dev(m.tileBtnH, BENCH.tileBtnHeightPx) <= BENCH.maxDeviationPct
      && m.tileBtnFont === BENCH.tileBtnFontPx
      && (name === 'desktop' || m.tileCarousel === true)
      && m.dotsVisible;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${state}: button=${m.button}px icon=${m.icon}px dot=${m.dot}px x${m.dotCount} dx=${m.dx} dy=${m.dy} dotsBottom=${m.dotsBottom} pauseBottom=${m.pauseBottom} centreDiff=${m.centreDiff} tileBtn=${m.tileBtnW}x${m.tileBtnH} font=${m.tileBtnFont} carousel=${m.tileCarousel} dotsVisible=${m.dotsVisible} (bench ${BENCH.source})`);
    if (!ok) failed++;
  }
  await page.close();
}

// Button size rule: small pill (~32px) everywhere except primary
// actions Add to Bag / Buy now PDP (~60), Checkout (~60), Login (~56).
for (const [name, path, sel, bench] of [
  ['pdp-add', '/products/velocity-flux-2', '[data-add-to-cart]', 60],
  ['pdp-buy', '/products/velocity-flux-2', '[data-buy-now]', 60],
  ['login', '/account/login', 'button[type="submit"]', 56],
  ['checkout', '/checkout', '[data-checkout-submit]', 60],
]) {
  const page = await browser.newPage(); await page.setViewport({ width: 390, height: 844 });
  await page.goto(new URL(path, url).href, { waitUntil: 'domcontentloaded' });
  await new Promise(r=>setTimeout(r,1200));
  const h = await page.evaluate((sel) => document.querySelector(sel)?.getBoundingClientRect().height ?? null, sel);
  const ok = h != null && Math.abs(h - bench) <= 4;
  console.log(`${ok ? 'PASS' : 'FAIL'} button ${name}: height=${h} bench=${bench}`);
  if (!ok) failed++;
  await page.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
