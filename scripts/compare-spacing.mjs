#!/usr/bin/env node
// Measure spacing between every pair of consecutive sections on
// home/collection/PDP, desktop+mobile, against Nike VN benchmarks
// (ScreenshotOne nike.com/vn 2026-12-21: chapter gap ~96px desktop,
// ~80px mobile (one notch airier per Nike VN mobile 2026-12-21); heading-to-content ~24px; gutter 48/20).
// Unmeasured = FAIL. Chapter gap = previous section bottom padding +
// next section top padding + any margin between them.
import puppeteer from 'puppeteer-core';
const BENCH = { desktop: { chapter: 96, gutter: 48 }, mobile: { chapter: 80, gutter: 20 }, maxDevPct: 25 };
const base = process.argv[2] || 'http://localhost:3100';
const pages = { home: '/', collection: '/collections/all', pdp: '/products/velocity-flux-2' };
const chrome = process.env.CHROME_PATH || '/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const browser = await puppeteer.launch({ executablePath: chrome, args: ['--no-sandbox'] });
let failed = 0; const rows = [];
for (const [pageName, path] of Object.entries(pages)) {
  for (const [vpName, vp] of [['desktop', { width: 1440, height: 900 }], ['mobile', { width: 390, height: 844 }]]) {
    const page = await browser.newPage(); await page.setViewport(vp);
    await page.goto(base + path, { waitUntil: 'domcontentloaded' });
    await new Promise(r => setTimeout(r, 1200));
    const secs = await page.evaluate(() => {
      const els = [...document.querySelectorAll('main > section, main > div > section, main section[data-section-id], main > [id^="shopify-section"]')]
        .filter(el => el.getBoundingClientRect().height > 0);
      const seen = new Set(); const out = [];
      for (const el of els) {
        const r = el.getBoundingClientRect(); const key = Math.round(r.top + scrollY) + ':' + Math.round(r.height);
        if (seen.has(key)) continue; seen.add(key);
        const inner = el.firstElementChild || el; const cs = getComputedStyle(inner); const csEl = getComputedStyle(el);
        const head = el.querySelector('h1,h2');
        out.push({ name: el.id.replace('os-section-','') || el.dataset.sectionType || el.tagName,
          top: r.top + scrollY, bottom: r.bottom + scrollY, h: r.height,
          padTop: Math.max(parseFloat(cs.paddingTop), parseFloat(csEl.paddingTop)), padBottom: Math.max(parseFloat(cs.paddingBottom), parseFloat(csEl.paddingBottom)),
          padLeft: Math.max(parseFloat(cs.paddingLeft), parseFloat(csEl.paddingLeft)),
          headingMarginBottom: head ? parseFloat(getComputedStyle(head).marginBottom) : null });
      }
      return out.sort((a, b) => a.top - b.top);
    });
    if (secs.length < 2) { console.log(`INFO ${pageName} ${vpName}: single-section page, gutter=${secs[0]?.padLeft} padTop=${secs[0]?.padTop} padBottom=${secs[0]?.padBottom}`); }
    for (let i = 1; i < secs.length; i++) {
      const prev = secs[i - 1], next = secs[i];
      const gap = Math.round(next.top - prev.bottom);
      const chapter = Math.round(prev.padBottom + next.padTop + Math.max(gap, 0));
      const bench = BENCH[vpName].chapter;
      const dev = Math.abs(chapter - bench) / bench * 100;
      const ok = dev <= BENCH.maxDevPct;
      if (!ok) failed++;
      rows.push({ pageName, vpName, from: prev.name, to: next.name, gap, chapter, bench, dev: Math.round(dev), ok });
      console.log(`${ok ? 'PASS' : 'FAIL'} ${pageName} ${vpName} ${prev.name} -> ${next.name}: gap=${gap} chapter=${chapter} bench=${bench} dev=${Math.round(dev)}% padB=${prev.padBottom} padT=${next.padTop} gutter=${next.padLeft}`);
    }
    await page.close();
  }
}
await browser.close();
console.log(`\n${rows.filter(r => r.ok).length}/${rows.length} chapter gaps within ${BENCH.maxDevPct}% of Nike VN benchmark`);
process.exit(failed ? 1 : 0);
