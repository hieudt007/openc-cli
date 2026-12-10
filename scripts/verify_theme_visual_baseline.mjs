/**
 * VERIFY_THEME_VISUAL_BASELINE.MJS
 * Capture and compare full-page PNG pixels (`pngjs`) + DOM `getComputedStyle()` & geometry
 * across Desktop & Mobile routes to guarantee 0% visual drift during CSS/JS/Settings refactors.
 *
 * Ported to openc-cli: run against `openc serve <theme>` (default port 3100).
 * No Postgres/tenant — the dev server seeds the theme's demo/ into SQLite :memory:.
 *
 * Usage:
 *   node scripts/verify_theme_visual_baseline.mjs --capture --base-url http://luster.localhost:3100 --out themes/_system/openc/.cache/visual_baseline
 *   node scripts/verify_theme_visual_baseline.mjs --compare --base-url http://luster.localhost:3100 --out themes/_system/openc/.cache/visual_baseline
 */
import puppeteer from 'puppeteer-core';
import { PNG } from 'pngjs';
import fs from 'node:fs';
import path from 'node:path';

function parseArgs() {
  const args = {};
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const eq = a.indexOf('=');
    if (eq !== -1) {
      args[a.slice(2, eq)] = a.slice(eq + 1);
    } else if (argv[i + 1] && !argv[i + 1].startsWith('--')) {
      args[a.slice(2)] = argv[++i];
    } else {
      args[a.slice(2)] = true;
    }
  }
  return args;
}

const args = parseArgs();
const MODE = args.compare ? 'compare' : 'capture';
const BASE_URL = (args['base-url'] || 'http://127.0.0.1:3100').replace(/\/$/, '');
const CHROME_PATH = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const OUT_DIR = path.resolve(args.out || 'themes/_system/openc/.cache/visual_baseline');
const CLASS_MAP_PATH = args['class-map'] ? path.resolve(String(args['class-map'])) : '';
let CLASS_MAP = {};
if (CLASS_MAP_PATH && fs.existsSync(CLASS_MAP_PATH)) {
  try {
    const parsedMap = JSON.parse(fs.readFileSync(CLASS_MAP_PATH, 'utf8'));
    CLASS_MAP = parsedMap.fullMap || parsedMap || {};
  } catch (e) {
    console.warn(`⚠️ Failed to parse --class-map ${CLASS_MAP_PATH}: ${e.message}`);
  }
}

function resolveSelectorWithClassMap(sel, classMap) {
  if (!classMap || !Object.keys(classMap).length) return sel;
  return sel.replace(/\.([A-Za-z_-][A-Za-z0-9_-]*)/g, (m, cls) => '.' + (classMap[cls] || cls));
}

function getMappedWrapperTargets(classMap) {
  const targets = [];
  for (const [oldCls, newCls] of Object.entries(classMap || {})) {
    if (
      oldCls === 'section' || oldCls === 'section-inner' || oldCls === 'swiper' || oldCls === 'swiper-wrapper' ||
      oldCls.endsWith('__inner') || oldCls.endsWith('__wrapper') || oldCls.endsWith('__container') || oldCls.endsWith('__grid')
    ) {
      targets.push(newCls);
    }
  }
  return targets;
}

const DIFF_TOLERANCE_PCT = Number(args['tolerance-pct'] ?? 0.1);
const ROUTE_LIST = String(args.routes || '/,/collections/earrings,/products/cordella')
  .split(',')
  .map((r) => r.trim())
  .filter(Boolean);

fs.mkdirSync(OUT_DIR, { recursive: true });

const DEFAULT_SELECTORS = [
  'html', 'body', 'header', 'nav', 'main', 'footer',
  '.announcement-bar', '.announcement-bar__item', '.topbar',
  '.header', '.header__inner', '.header__logo-link', '.header__links-primary',
  '.btn', '.btn--primary', '.btn--secondary', '.button', '.button--primary',
  '.hero', '.slideshow', '.image-with-text-slider',
  '.product-item', '.product-item__meta', '.product-card', '.card-wrapper', '.collection-card',
  '.featured-collection-slider', '.featured-collection', '.testimonials', '.footer',
  '.disclosure__toggle', '.flag-icon', '.quick-cart__wrapper', '.cart-drawer',
  'h1', 'h2', 'p', 'a',
];
const SELECTORS = args.selectors
  ? String(args.selectors).split(',').map((s) => s.trim()).filter(Boolean)
  : DEFAULT_SELECTORS;

const STYLE_PROPS = [
  'display', 'position', 'color', 'backgroundColor',
  'fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'textTransform',
  'borderRadius', 'borderTopWidth', 'borderTopColor',
  'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
  'marginTop', 'marginBottom', 'boxShadow', 'opacity', 'zIndex',
];

async function freezeDeterministic(page) {
  await page.evaluate(async () => {
    document.querySelectorAll('img[loading="lazy"]').forEach((img) => img.removeAttribute('loading'));
    for (let y = 0; y <= document.body.scrollHeight; y += 800) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 40));
    }
    window.scrollTo(0, 0);
    document.querySelectorAll('.animation, [class*="animation--"], .image--animate').forEach((el) => el.classList.add('is-visible', 'loaded'));
    await document.fonts.ready;
    await Promise.all(
      Array.from(document.images).map(async (img) => {
        if (!img.complete) {
          await new Promise((res) => { img.onload = res; img.onerror = res; setTimeout(res, 2500); });
        }
        if (typeof img.decode === 'function') {
          await img.decode().catch(() => {});
        }
      })
    );
    document.querySelectorAll('video').forEach((v) => {
      try { v.pause(); v.currentTime = 0; } catch {}
    });
    document.querySelectorAll('.swiper').forEach((el) => {
      if (el.swiper && el.swiper.autoplay && el.swiper.autoplay.running) {
        try { el.swiper.autoplay.stop(); el.swiper.slideTo(0, 0); } catch {}
      }
    });
    const st = document.createElement('style');
    st.textContent = `
      scrolling-content [js-marquee-content], .scrolling-content__text { animation-play-state: paused !important; transform: none !important; }
      *, *::before, *::after { caret-color: transparent !important; transition-duration: 0s !important; animation-duration: 0s !important; }
    `;
    document.head.appendChild(st);
  });
  await new Promise((r) => setTimeout(r, 350));
}

async function sampleDom(page) {
  const mappedSelectors = Array.from(new Set([
    ...SELECTORS,
    ...SELECTORS.map((s) => resolveSelectorWithClassMap(s, CLASS_MAP)),
  ]));
  const mappedWrappers = getMappedWrapperTargets(CLASS_MAP);
  return page.evaluate((selectors, props, extraWrappers) => {
    const extraWrapperSet = new Set(extraWrappers || []);
    const nodes = {};
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const styles = {};
      for (const p of props) styles[p] = cs[p];
      nodes[sel] = {
        styles,
        rect: {
          w: Math.round(r.width * 10) / 10,
          h: Math.round(r.height * 10) / 10,
        },
      };
    }

    const TRANSIENT = new Set([
      'swiper-initialized', 'swiper-horizontal', 'swiper-pointer-events',
      'swiper-backface-hidden', 'swiper-button-disabled', 'swiper-slide-active',
      'swiper-slide-next', 'swiper-slide-prev', 'swiper-slide-visible',
      'swiper-watch-progress', 'scroll-container-initialized', 'is-visible',
      'visible', 'loaded', 'lazyload',
    ]);

    const sectionWrappers = Array.from(
      document.querySelectorAll('[id^="os-section-"], [id^="shopify-section-"]')
    );
    const sections = {};
    sectionWrappers.forEach((sec, idx) => {
      const themedEl = sec.querySelector('[data-theme-section]');
      const sectionType = themedEl?.getAttribute('data-theme-section') || sec.querySelector('[data-section-type]')?.getAttribute('data-section-type') || 'unknown';
      const rawId = sec.id || `sec-${idx}`;
      const stableKey = `${idx.toString().padStart(2, '0')}_${rawId.replace(/^(os|shopify)-section-/, '')}`;
      const r = sec.getBoundingClientRect();
      const cs = getComputedStyle(sec);
      const wrapperClasses = Array.from(sec.querySelectorAll('*'))
        .flatMap((el) => Array.from(el.classList || []))
        .filter((c) => c === 'section' || c === 'section-inner' || c === 'swiper' || c === 'swiper-wrapper' || c.endsWith('__inner') || c.endsWith('__wrapper') || c.endsWith('__container') || c.endsWith('__grid') || extraWrapperSet.has(c))
        .filter((c) => !TRANSIENT.has(c));

      const skeletonNodes = [];
      const allChildren = Array.from(sec.querySelectorAll('*')).slice(0, 120);
      for (const el of allChildren) {
        const clsList = Array.from(el.classList || []).filter((c) => !TRANSIENT.has(c) && !/^[a-z]{2,4}-s-/.test(c));
        const jsAttrs = Array.from(el.attributes).map((a) => a.name).filter((n) => n.startsWith('js-'));
        const dataAttrs = Array.from(el.attributes).map((a) => a.name).filter((n) => n.startsWith('data-') && !n.includes('section-id'));
        if (clsList.length || jsAttrs.length || dataAttrs.length) {
          skeletonNodes.push(`${el.tagName.toLowerCase()}${clsList.length ? '.' + clsList.slice(0, 3).join('.') : ''}${jsAttrs.length ? '[' + jsAttrs.join(',') + ']' : ''}`);
        }
      }

      sections[stableKey] = {
        id: rawId,
        sectionType,
        outerClasses: Array.from(sec.classList || []).filter((c) => !TRANSIENT.has(c)),
        rect: {
          y: Math.round((r.top + window.scrollY) * 10) / 10,
          w: Math.round(r.width * 10) / 10,
          h: Math.round(r.height * 10) / 10,
        },
        styles: {
          display: cs.display,
          paddingTop: cs.paddingTop,
          paddingBottom: cs.paddingBottom,
          backgroundColor: cs.backgroundColor,
        },
        counts: {
          elements: sec.querySelectorAll('*').length,
          images: sec.querySelectorAll('img').length,
          svgs: sec.querySelectorAll('svg').length,
          links: sec.querySelectorAll('a').length,
          buttons: sec.querySelectorAll('button').length,
        },
        requiredWrappers: Array.from(new Set(wrapperClasses)).sort(),
        skeletonSample: Array.from(new Set(skeletonNodes)).slice(0, 40),
      };
    });

    // Dynamic recommendation widgets shuffle items per request; keep layout checks on them, exclude raw pixels.
    const dynamicBands = Array.from(document.querySelectorAll('.recommended-products')).map((el) => {
      const r = el.getBoundingClientRect();
      return { top: Math.floor(r.top + window.scrollY), bottom: Math.ceil(r.bottom + window.scrollY) };
    });
    return {
      docHeight: document.documentElement.scrollHeight,
      docWidth: document.documentElement.scrollWidth,
      sectionCount: Object.keys(sections).length,
      dynamicBands,
      nodes,
      sections,
    };
  }, mappedSelectors, STYLE_PROPS, mappedWrappers);
}

function comparePng(bufA, bufB, diffPath, ignoreBands = []) {
  const a = PNG.sync.read(bufA);
  const b = PNG.sync.read(bufB);
  if (a.width !== b.width || a.height !== b.height) {
    return { sameSize: false, wA: a.width, hA: a.height, wB: b.width, hB: b.height, diffPct: 100 };
  }
  const diff = new PNG({ width: a.width, height: a.height });
  let diffPixels = 0;
  const total = a.width * a.height;
  for (let i = 0; i < a.data.length; i += 4) {
    const y = Math.floor(i / 4 / a.width);
    const inIgnore = ignoreBands.some((band) => y >= band.top && y <= band.bottom);
    const dr = Math.abs(a.data[i] - b.data[i]);
    const dg = Math.abs(a.data[i + 1] - b.data[i + 1]);
    const db = Math.abs(a.data[i + 2] - b.data[i + 2]);
    const da = Math.abs(a.data[i + 3] - b.data[i + 3]);
    if (!inIgnore && (dr > 3 || dg > 3 || db > 3 || da > 3)) {
      diffPixels++;
      diff.data[i] = 255;
      diff.data[i + 1] = 0;
      diff.data[i + 2] = 0;
      diff.data[i + 3] = 255;
    } else {
      diff.data[i] = Math.round(a.data[i] * 0.35);
      diff.data[i + 1] = Math.round(a.data[i + 1] * 0.35);
      diff.data[i + 2] = Math.round(a.data[i + 2] * 0.35);
      diff.data[i + 3] = 255;
    }
  }
  const diffPct = Number(((diffPixels / total) * 100).toFixed(4));
  if (diffPixels > 0 && diffPath) {
    fs.writeFileSync(diffPath, PNG.sync.write(diff));
  }
  return { sameSize: true, width: a.width, height: a.height, diffPixels, diffPct };
}

function compareDom(baseDom, curDom) {
  const issues = [];
  if (Math.abs(baseDom.docHeight - curDom.docHeight) > 2) {
    issues.push(`docHeight ${baseDom.docHeight} -> ${curDom.docHeight}`);
  }
  if (Math.abs(baseDom.docWidth - curDom.docWidth) > 1) {
    issues.push(`docWidth ${baseDom.docWidth} -> ${curDom.docWidth}`);
  }
  for (const [sel, bNode] of Object.entries(baseDom.nodes)) {
    const mappedSel = resolveSelectorWithClassMap(sel, CLASS_MAP);
    const cNode = curDom.nodes[sel] || (mappedSel !== sel ? curDom.nodes[mappedSel] : undefined);
    if (!cNode) { issues.push(`missing ${sel}`); continue; }
    for (const [k, bv] of Object.entries(bNode.styles)) {
      if (cNode.styles[k] !== bv) {
        issues.push(`${sel} style.${k}: "${bv}" -> "${cNode.styles[k]}"`);
      }
    }
    for (const rk of ['w', 'h']) {
      if (Math.abs(bNode.rect[rk] - cNode.rect[rk]) > 1) {
        issues.push(`${sel} rect.${rk}: ${bNode.rect[rk]} -> ${cNode.rect[rk]}`);
      }
    }
  }
  if (baseDom.sections && curDom.sections) {
    for (const [secKey, bSec] of Object.entries(baseDom.sections)) {
      const cSec = curDom.sections[secKey];
      if (!cSec) {
        issues.push(`missing section ${secKey}`);
        continue;
      }
      const curWrappers = new Set(cSec.requiredWrappers || []);
      for (const wCls of bSec.requiredWrappers || []) {
        const mappedWrapper = CLASS_MAP[wCls];
        if (!curWrappers.has(wCls) && !(mappedWrapper && curWrappers.has(mappedWrapper))) {
          issues.push(`section ${secKey} dropped wrapper class .${wCls}`);
        }
      }
      if (Math.abs(bSec.rect.h - cSec.rect.h) > 2 && !(secKey.includes('recommended'))) {
        issues.push(`section ${secKey} rect.h: ${bSec.rect.h} -> ${cSec.rect.h}`);
      }
    }
  }
  return issues;
}

function buildTargets() {
  const targets = ROUTE_LIST.map((route, idx) => {
    const slug = route === '/' ? 'home' : route.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '');
    return {
      name: `${idx === 0 ? 'home' : slug}_desktop`,
      url: `${BASE_URL}${route.startsWith('/') ? route : '/' + route}`,
      vp: { width: 1440, height: 900 },
      fullPage: true,
    };
  });
  targets.push({
    name: 'home_mobile',
    url: `${BASE_URL}${ROUTE_LIST[0]?.startsWith('/') ? ROUTE_LIST[0] : '/' + (ROUTE_LIST[0] || '')}`,
    vp: { width: 390, height: 844 },
    fullPage: true,
  });
  return targets;
}

async function main() {
  const targets = buildTargets();
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox'],
  });
  const errors = [];
  const results = {};

  for (const t of targets) {
    const p = await browser.newPage();
    p.on('console', (m) => { if (m.type() === 'error') errors.push(`${t.name} console: ${m.text()}`); });
    p.on('pageerror', (e) => errors.push(`${t.name} pageerror: ${e.message}`));
    p.on('response', (r) => {
      if (r.status() >= 400 && !r.url().includes('.mp4')) {
        errors.push(`${t.name} HTTP ${r.status()}: ${r.url()}`);
      }
    });
    await p.setViewport(t.vp);
    await p.goto(t.url, { waitUntil: 'load', timeout: 60000 });
    await new Promise((r) => setTimeout(r, 1200));
    await freezeDeterministic(p);

    const pngBuf = await p.screenshot({ fullPage: t.fullPage });
    const domData = await sampleDom(p);
    const pngPath = path.join(OUT_DIR, `${t.name}.png`);
    const jsonPath = path.join(OUT_DIR, `${t.name}.json`);

    if (MODE === 'capture') {
      fs.writeFileSync(pngPath, pngBuf);
      fs.writeFileSync(jsonPath, JSON.stringify(domData, null, 2));
      results[t.name] = { captured: true, docH: domData.docHeight, nodes: Object.keys(domData.nodes).length };
    } else {
      const basePng = fs.readFileSync(pngPath);
      const baseDom = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
      const pngDiff = comparePng(basePng, pngBuf, path.join(OUT_DIR, `diff_${t.name}.png`), baseDom.dynamicBands || []);
      const domIssues = compareDom(baseDom, domData);
      results[t.name] = { pngDiff, domIssuesCount: domIssues.length, domIssues: domIssues.slice(0, 15) };
    }
    await p.close();
  }

  await browser.close();
  console.log('MODE:', MODE, '| OUT_DIR:', OUT_DIR);
  console.log('ERRORS:', errors);
  console.log(JSON.stringify(results, null, 2));

  const fatalErrors = errors.filter((e) => !e.includes('status of 404') && !e.includes('ERR_CONNECTION_RESET'));
  if (fatalErrors.length) process.exit(1);

  if (MODE === 'compare') {
    const failed = Object.entries(results).filter(
      ([, r]) => r.pngDiff.diffPct > DIFF_TOLERANCE_PCT || !r.pngDiff.sameSize || r.domIssuesCount > 0
    );
    if (failed.length) {
      console.error('VISUAL_DIFF_FAILED:', failed.map(([k]) => k));
      process.exit(1);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
