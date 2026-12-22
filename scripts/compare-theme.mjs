#!/usr/bin/env node
// Unified theme comparison & QA script:
//   1. Image-vs-image layout comparison (ignores text/photo content; outputs
//      3-panel [Ref | Build | EdgeDiff] + band-by-band similarity %).
//   2. Live DOM geometry, spacing, grid columns, card ratio, button/icon
//      sizes, overflow, and interactive hidden-state checks against
//      .cache/compare-bench.json (<= 7%).
//
// Usage:
//   # Compare 2 images or URLs (layout only, ignores content):
//   node scripts/compare-theme.mjs --ref a.png --build b.png [--out dir]
//   node scripts/compare-theme.mjs --ref-url https://nike.com/vn --build-url https://stride-theme-demo.openc.vn/vi --above-fold --hide-demo --viewport desktop
//
//   # Audit live theme DOM + capture evidence + composites:
//   node scripts/compare-theme.mjs --theme themes/_system/<slug> --url http://localhost:3100 [--group <page>] [--strict]

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import puppeteer from "puppeteer-core";
import sharp from "sharp";
import { findBrowserExecutable } from "./lib/chrome.mjs";

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (!a.startsWith("--")) continue;
    const eq = a.indexOf("=");
    if (eq !== -1) out[a.slice(2, eq)] = a.slice(eq + 1);
    else if (argv[i + 1] && !argv[i + 1].startsWith("--")) out[a.slice(2)] = argv[++i];
    else out[a.slice(2)] = true;
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
const isImageMode = Boolean(args.ref || args.build || args["ref-url"] || args["build-url"]);

const themeDir = args.theme ? resolve(String(args.theme)) : null;
const outDir = resolve(
  String(
    args.out ||
      (themeDir ? join(themeDir, ".cache", "evidence") : ".cache/compare-out"),
  ),
);
mkdirSync(outDir, { recursive: true });

async function launchBrowser() {
  return puppeteer.launch({
    executablePath: findBrowserExecutable(),
    headless: "new",
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-blink-features=AutomationControlled",
    ],
  });
}

async function stripDemoIfRequested(page, hideSelector, hideDemo) {
  if (!hideSelector && !hideDemo) return;
  await page.evaluate((sel, stripDemo) => {
    if (sel) {
      for (const el of document.querySelectorAll(sel)) el.remove();
    }
    if (stripDemo) {
      for (const el of [...document.querySelectorAll("div, header, aside, section")]) {
        const r = el.getBoundingClientRect();
        const txt = (el.innerText || "").trim();
        if (
          r.top <= 10 &&
          r.height > 0 &&
          r.height <= 80 &&
          (txt.includes("Website demo") || txt.includes("Dùng thử theme này")) &&
          el.children.length <= 6
        ) {
          el.remove();
          break;
        }
      }
    }
  }, hideSelector, hideDemo);
  await new Promise((r) => setTimeout(r, 200));
}

async function compareLayoutImages(refPath, buildPath, vpName, destDir, opts = {}) {
  const COMP_WIDTH = 720;
  const bandHeight = Number(opts.bandHeight || 120);
  const refOrigMeta = await sharp(refPath).metadata();
  const buildOrigMeta = await sharp(buildPath).metadata();

  const refScaled = await sharp(refPath).resize({ width: COMP_WIDTH }).png().toBuffer();
  const buildScaled = await sharp(buildPath).resize({ width: COMP_WIDTH }).png().toBuffer();
  const refMeta = await sharp(refScaled).metadata();
  const buildMeta = await sharp(buildScaled).metadata();
  const commonH = Math.min(refMeta.height || 1, buildMeta.height || 1);

  const [grayA, grayB, rgbaA, rgbaB] = await Promise.all([
    sharp(refScaled).extract({ left: 0, top: 0, width: COMP_WIDTH, height: commonH }).grayscale().blur(1.8).raw().toBuffer(),
    sharp(buildScaled).extract({ left: 0, top: 0, width: COMP_WIDTH, height: commonH }).grayscale().blur(1.8).raw().toBuffer(),
    sharp(refScaled).extract({ left: 0, top: 0, width: COMP_WIDTH, height: commonH }).ensureAlpha().raw().toBuffer(),
    sharp(buildScaled).extract({ left: 0, top: 0, width: COMP_WIDTH, height: commonH }).ensureAlpha().raw().toBuffer(),
  ]);

  function sobelEdges(gray, w, h) {
    const edges = new Uint8Array(w * h);
    for (let y = 1; y < h - 1; y += 1) {
      for (let x = 1; x < w - 1; x += 1) {
        const i = y * w + x;
        const gx = -gray[i - w - 1] + gray[i - w + 1] - 2 * gray[i - 1] + 2 * gray[i + 1] - gray[i + w - 1] + gray[i + w + 1];
        const gy = -gray[i - w - 1] - 2 * gray[i - w] - gray[i - w + 1] + gray[i + w - 1] + 2 * gray[i + w] + gray[i + w + 1];
        edges[i] = Math.min(255, Math.round(Math.hypot(gx, gy) / 4)) > 22 ? 1 : 0;
      }
    }
    return edges;
  }

  function dilate(edge, w, h, r = 4) {
    const out = new Uint8Array(w * h);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        if (!edge[y * w + x]) continue;
        for (let dy = -r; dy <= r; dy += 1) {
          const ny = y + dy;
          if (ny < 0 || ny >= h) continue;
          for (let dx = -r; dx <= r; dx += 1) {
            const nx = x + dx;
            if (nx >= 0 && nx < w) out[ny * w + nx] = 1;
          }
        }
      }
    }
    return out;
  }

  const edgeA = sobelEdges(grayA, COMP_WIDTH, commonH);
  const edgeB = sobelEdges(grayB, COMP_WIDTH, commonH);
  const dilA = dilate(edgeA, COMP_WIDTH, commonH, 4);
  const dilB = dilate(edgeB, COMP_WIDTH, commonH, 4);

  const bgLum = (g) => {
    let s = 0, n = 0;
    for (let i = 0; i < g.length; i += 17) { s += g[i]; n += 1; }
    return s / Math.max(1, n);
  };
  const meanLumA = bgLum(grayA);
  const meanLumB = bgLum(grayB);

  const bands = [];
  const scaledBandH = Math.max(40, Math.round((bandHeight * COMP_WIDTH) / (refOrigMeta.width || COMP_WIDTH)));
  for (let y0 = 0; y0 < commonH; y0 += scaledBandH) {
    const y1 = Math.min(commonH, y0 + scaledBandH);
    let eA = 0, eB = 0, mA = 0, mB = 0, aA = 0, aB = 0, px = 0;
    for (let y = y0; y < y1; y += 1) {
      for (let x = 0; x < COMP_WIDTH; x += 1) {
        const idx = y * COMP_WIDTH + x;
        px += 1;
        if (edgeA[idx]) { eA += 1; if (dilB[idx]) mA += 1; }
        if (edgeB[idx]) { eB += 1; if (dilA[idx]) mB += 1; }
        if (Math.abs(grayA[idx] - meanLumA) > 18 || edgeA[idx]) aA += 1;
        if (Math.abs(grayB[idx] - meanLumB) > 18 || edgeB[idx]) aB += 1;
      }
    }
    const prec = eB ? mB / eB : 1;
    const rec = eA ? mA / eA : 1;
    const edgeF1 = prec + rec > 0 ? (2 * prec * rec) / (prec + rec) : 1;
    const occA = aA / px;
    const occB = aB / px;
    const sim = 0.55 * edgeF1 + 0.45 * (1 - Math.abs(occA - occB));
    bands.push({
      yStartPx: Math.round((y0 * (refOrigMeta.width || COMP_WIDTH)) / COMP_WIDTH),
      yEndPx: Math.round((y1 * (refOrigMeta.width || COMP_WIDTH)) / COMP_WIDTH),
      edgeF1Pct: Number((edgeF1 * 100).toFixed(1)),
      occupancyRefPct: Number((occA * 100).toFixed(1)),
      occupancyBuildPct: Number((occB * 100).toFixed(1)),
      layoutSimilarityPct: Number((sim * 100).toFixed(1)),
      layoutDeviationPct: Number(((1 - sim) * 100).toFixed(1)),
    });
  }

  const CELL = 24;
  const cols = Math.floor(COMP_WIDTH / CELL);
  const rows = Math.floor(commonH / CELL);
  let blockDiff = 0;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      let aAct = 0, bAct = 0;
      for (let dy = 0; dy < CELL; dy += 1) {
        for (let dx = 0; dx < CELL; dx += 1) {
          const idx = (r * CELL + dy) * COMP_WIDTH + (c * CELL + dx);
          if (Math.abs(grayA[idx] - meanLumA) > 18 || edgeA[idx]) aAct += 1;
          if (Math.abs(grayB[idx] - meanLumB) > 18 || edgeB[idx]) bAct += 1;
        }
      }
      blockDiff += Math.abs(aAct - bAct) / (CELL * CELL);
    }
  }
  const blockOccSimPct = Number(((1 - blockDiff / Math.max(1, rows * cols)) * 100).toFixed(1));
  const avgEdgeF1Pct = Number((bands.reduce((s, b) => s + b.edgeF1Pct, 0) / Math.max(1, bands.length)).toFixed(1));
  const overallSimPct = Number((0.5 * avgEdgeF1Pct + 0.5 * blockOccSimPct).toFixed(1));
  const overallDevPct = Number((100 - overallSimPct).toFixed(1));

  // Coarse structural section & column detection (horizontal + vertical projection on blurred 180px grid)
  async function extractStructuralSections(scaledBuf, origW, scaledH) {
    const W = 180;
    const H = Math.max(1, Math.round((scaledH * W) / COMP_WIDTH));
    const g = await sharp(scaledBuf).resize({ width: W, height: H }).grayscale().blur(1.5).raw().toBuffer();
    const samples = [];
    for (let i = 0; i < g.length; i += 17) samples.push(g[i]);
    samples.sort((a, b) => a - b);
    const bg = samples[Math.floor(samples.length * 0.85)] ?? 255;
    const activeRow = new Uint8Array(H);
    const x0 = 4, x1 = W - 6; // exclude right scrollbar
    const spanW = Math.max(1, x1 - x0);
    for (let y = 0; y < H; y += 1) {
      let rowAct = 0;
      for (let x = x0; x < x1; x += 1) {
        if (Math.abs(g[y * W + x] - bg) > 14) rowAct += 1;
      }
      if (rowAct / spanW > 0.06) activeRow[y] = 1;
    }
    // Bridge tiny <= 1px vertical gaps inside a section (e.g., text line-height)
    for (let y = 1; y < H - 1; y += 1) {
      if (activeRow[y - 1] && !activeRow[y] && activeRow[y + 1]) activeRow[y] = 1;
    }
    const rawSegs = [];
    let inSeg = false, s0 = 0;
    for (let y = 0; y < H; y += 1) {
      if (activeRow[y] && !inSeg) { inSeg = true; s0 = y; }
      else if (!activeRow[y] && inSeg) { inSeg = false; rawSegs.push([s0, y]); }
    }
    if (inSeg) rawSegs.push([s0, H]);

    // Merge segments separated by < 24px (internal heading-to-cards or card-to-caption gaps)
    const minInterGap = Math.max(2, Math.round((24 * W) / (origW || COMP_WIDTH)));
    const mergedSegs = [];
    for (const seg of rawSegs) {
      if (mergedSegs.length && seg[0] - mergedSegs[mergedSegs.length - 1][1] < minInterGap) {
        mergedSegs[mergedSegs.length - 1][1] = seg[1];
      } else {
        mergedSegs.push([...seg]);
      }
    }

    const scaleY = (origW || COMP_WIDTH) / W;
    const segs = [];
    for (const [y0, y1] of mergedSegs) {
      if ((y1 - y0) * scaleY < 24) continue;
      const colAct = new Uint8Array(W);
      for (let x = x0; x < x1; x += 1) {
        let cnt = 0;
        for (let y = y0; y < y1; y += 1) {
          if (Math.abs(g[y * W + x] - bg) > 14) cnt += 1;
        }
        if (cnt / Math.max(1, y1 - y0) > 0.25) colAct[x] = 1;
      }
      let colsCount = 0, inCol = false, colLen = 0;
      for (let x = 0; x < W; x += 1) {
        if (colAct[x]) { if (!inCol) { inCol = true; colLen = 0; } colLen += 1; }
        else if (inCol) { inCol = false; if (colLen >= 6) colsCount += 1; }
      }
      if (inCol && colLen >= 6) colsCount += 1;
      const prevEnd = segs.length ? segs[segs.length - 1].yEndPx : 0;
      const yStartPx = Math.round(y0 * scaleY);
      const yEndPx = Math.round(y1 * scaleY);
      segs.push({
        index: segs.length + 1,
        yStartPx,
        yEndPx,
        heightPx: yEndPx - yStartPx,
        gapBeforePx: Math.max(0, yStartPx - prevEnd),
        columns: Math.max(1, colsCount),
      });
    }
    return segs;
  }

  const [refSections, buildSections] = await Promise.all([
    extractStructuralSections(refScaled, refOrigMeta.width, commonH),
    extractStructuralSections(buildScaled, buildOrigMeta.width, commonH),
  ]);

  const maxSec = Math.max(refSections.length, buildSections.length);
  const sectionMatches = [];
  let secScoreSum = 0;
  for (let i = 0; i < maxSec; i += 1) {
    const r = refSections[i] || null;
    const b = buildSections[i] || null;
    let sim = 0;
    if (r && b) {
      const colMatch = r.columns === b.columns ? 1 : Math.max(0, 1 - Math.abs(r.columns - b.columns) * 0.35);
      const hRatio = Math.min(r.heightPx, b.heightPx) / Math.max(1, r.heightPx, b.heightPx);
      const gapDiff = Math.abs(r.gapBeforePx - b.gapBeforePx);
      const gapScore = Math.max(0, 1 - gapDiff / 80);
      sim = 0.45 * colMatch + 0.35 * hRatio + 0.2 * gapScore;
    }
    secScoreSum += sim;
    sectionMatches.push({ index: i + 1, ref: r, build: b, simPct: Number((sim * 100).toFixed(1)) });
  }
  const structuralLayoutSimPct = Number(((secScoreSum / Math.max(1, maxSec)) * 100).toFixed(1));

  const diffBuf = Buffer.alloc(COMP_WIDTH * commonH * 4);
  for (let y = 0; y < commonH; y += 1) {
    const r = Math.min(rows - 1, Math.floor(y / CELL));
    for (let x = 0; x < COMP_WIDTH; x += 1) {
      const i = y * COMP_WIDTH + x;
      const o = i * 4;
      const base = Math.round(((grayA[i] + grayB[i]) / 2) * 0.42);
      const aAct = Math.abs(grayA[i] - meanLumA) > 20 || edgeA[i] ? 1 : 0;
      const bAct = Math.abs(grayB[i] - meanLumB) > 20 || edgeB[i] ? 1 : 0;
      let cr = base, cg = base, cb = base;
      if (aAct && bAct) {
        cr = Math.round(base * 0.7 + 30);
        cg = Math.min(255, Math.round(base * 0.7 + 110));
        cb = Math.round(base * 0.7 + 45);
      } else if (aAct && !bAct) {
        cr = Math.min(255, Math.round(base * 0.6 + 170));
        cg = Math.round(base * 0.5 + 25);
        cb = Math.round(base * 0.5 + 25);
      } else if (bAct && !aAct) {
        cr = Math.round(base * 0.5 + 25);
        cg = Math.round(base * 0.6 + 110);
        cb = Math.min(255, Math.round(base * 0.6 + 185));
      }
      diffBuf[o] = cr; diffBuf[o + 1] = cg; diffBuf[o + 2] = cb; diffBuf[o + 3] = 255;
    }
  }

  // Draw clean horizontal band rulers + similarity labels on the diff overlay
  const scaleBack = (refOrigMeta.width || COMP_WIDTH) / COMP_WIDTH;
  const rulerLines = bands
    .map((b, idx) => {
      const yPos = Math.round(b.yStartPx / scaleBack);
      const color = b.layoutSimilarityPct >= 75 ? "#22c55e" : b.layoutSimilarityPct >= 55 ? "#f59e0b" : "#ef4444";
      return `<line x1="0" y1="${yPos}" x2="${COMP_WIDTH}" y2="${yPos}" stroke="${color}" stroke-width="1.5" stroke-dasharray="6 4"/>
        <rect x="6" y="${yPos + 4}" width="150" height="18" rx="4" fill="rgba(0,0,0,0.72)"/>
        <text x="12" y="${yPos + 16}" fill="${color}" font-family="sans-serif" font-size="11" font-weight="700">#${idx + 1} y=${b.yStartPx}px sim=${b.layoutSimilarityPct}%</text>`;
    })
    .join("");
  const rulerSvg = Buffer.from(`<svg width="${COMP_WIDTH}" height="${commonH}" xmlns="http://www.w3.org/2000/svg">${rulerLines}</svg>`);

  const [diffPng, refPanel, buildPanel] = await Promise.all([
    sharp(diffBuf, { raw: { width: COMP_WIDTH, height: commonH, channels: 4 } })
      .composite([{ input: rulerSvg, left: 0, top: 0 }])
      .png()
      .toBuffer(),
    sharp(rgbaA, { raw: { width: COMP_WIDTH, height: commonH, channels: 4 } }).png().toBuffer(),
    sharp(rgbaB, { raw: { width: COMP_WIDTH, height: commonH, channels: 4 } }).png().toBuffer(),
  ]);

  const compositePath = join(destDir, `layout-compare-${vpName}.png`);
  const gap = 8;
  await sharp({
    create: { width: COMP_WIDTH * 3 + gap * 2, height: commonH, channels: 4, background: { r: 230, g: 230, b: 230, alpha: 1 } },
  })
    .composite([
      { input: refPanel, left: 0, top: 0 },
      { input: buildPanel, left: COMP_WIDTH + gap, top: 0 },
      { input: diffPng, left: COMP_WIDTH * 2 + gap * 2, top: 0 },
    ])
    .png()
    .toFile(compositePath);

  return {
    viewport: vpName,
    refSize: { width: refOrigMeta.width, height: refOrigMeta.height },
    buildSize: { width: buildOrigMeta.width, height: buildOrigMeta.height },
    avgEdgeStructureSimPct: avgEdgeF1Pct,
    blockLayoutOccupancySimPct: blockOccSimPct,
    overallLayoutSimPct: overallSimPct,
    overallLayoutDevPct: overallDevPct,
    structuralLayoutSimPct,
    refSectionCount: refSections.length,
    buildSectionCount: buildSections.length,
    sectionMatches,
    compositeImage: compositePath,
    bands,
  };
}

if (isImageMode) {
  const vpName = String(args.viewport || "desktop").toLowerCase();
  const vp = vpName === "mobile" ? { width: 390, height: 844, isMobile: true } : { width: 1440, height: 900, isMobile: false };
  const aboveFold = Boolean(args["above-fold"]);
  const hideSelector = args["hide-selector"] ? String(args["hide-selector"]) : "";
  const hideDemo = Boolean(args["hide-demo"]);
  const maskMedia = Boolean(args["mask-media"]);

  let refPath = args.ref ? resolve(String(args.ref)) : null;
  let buildPath = args.build ? resolve(String(args.build)) : null;

  if (args["ref-url"] || args["build-url"]) {
    const browser = await launchBrowser();
    try {
      const cap = async (url, dest) => {
        const page = await browser.newPage();
        await page.setUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36");
        await page.setViewport(vp);
        const resp = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
        await new Promise((r) => setTimeout(r, 2500));
        await page.evaluate(async () => {
          for (let y = 0; y < document.body.scrollHeight; y += 700) {
            window.scrollTo(0, y);
            await new Promise((r) => setTimeout(r, 120));
          }
          window.scrollTo(0, 0);
        });
        await new Promise((r) => setTimeout(r, 800));
        await stripDemoIfRequested(page, hideSelector, hideDemo);
        if (maskMedia) {
          await page.evaluate(() => {
            const style = document.createElement("style");
            style.textContent = `
              #onetrust-consent-sdk, .onetrust-pc-dark-filter, cookie-consent { display: none !important; }
              img { opacity: 0 !important; }
              video { opacity: 0 !important; }
              picture, img { background: #b8b8b8 !important; }
            `;
            document.head.appendChild(style);
            const blankSvg = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16'%3E%3Crect width='16' height='16' fill='%23b8b8b8'/%3E%3C/svg%3E";
            for (const img of document.querySelectorAll("img")) {
              const r = img.getBoundingClientRect();
              if (r.width > 0 && r.height > 0) {
                img.style.backgroundColor = "#b8b8b8";
                img.style.opacity = "1";
                img.removeAttribute("srcset");
                img.src = blankSvg;
              }
            }
          });
          await new Promise((r) => setTimeout(r, 300));
        }
        const title = await page.title().catch(() => "");
        await page.screenshot({ path: dest, fullPage: !aboveFold });
        await page.close();
        return { status: resp?.status() ?? null, title };
      };
      if (args["ref-url"]) {
        refPath = join(outDir, `ref-${vpName}.png`);
        const info = await cap(String(args["ref-url"]), refPath);
        console.log(`Captured ref (${info.status}, "${info.title}") -> ${refPath}`);
      }
      if (args["build-url"]) {
        buildPath = join(outDir, `build-${vpName}.png`);
        const info = await cap(String(args["build-url"]), buildPath);
        console.log(`Captured build (${info.status}, "${info.title}") -> ${buildPath}`);
      }
    } finally {
      await browser.close();
    }
  }

  if (!refPath || !buildPath || !existsSync(refPath) || !existsSync(buildPath)) {
    console.error("usage: node scripts/compare-theme.mjs --ref <a.png> --build <b.png> [--out dir]");
    console.error("   or: node scripts/compare-theme.mjs --ref-url <url> --build-url <url> [--above-fold] [--hide-demo] [--viewport desktop|mobile]");
    process.exit(2);
  }

  const res = await compareLayoutImages(refPath, buildPath, vpName, outDir, { bandHeight: args["band-height"] });
  const jsonPath = join(outDir, `layout-report-${vpName}.json`);
  writeFileSync(jsonPath, JSON.stringify(res, null, 2));
  console.log(`Layout similarity: ${res.overallLayoutSimPct}% (structural=${res.structuralLayoutSimPct}%, refSections=${res.refSectionCount} vs buildSections=${res.buildSectionCount})`);
  for (const m of res.sectionMatches || []) {
    const rStr = m.ref ? `${m.ref.columns}col h=${m.ref.heightPx}px gap=${m.ref.gapBeforePx}px` : "MISSING";
    const bStr = m.build ? `${m.build.columns}col h=${m.build.heightPx}px gap=${m.build.gapBeforePx}px` : "MISSING";
    console.log(`  sec#${m.index}: ${m.simPct}% | ref(${rStr}) vs build(${bStr})`);
  }
  console.log(`Composite: ${res.compositeImage}`);
  const maxDev = Number(args["max-dev"] || 15);
  if (args.strict && res.overallLayoutDevPct > maxDev) process.exit(1);
  process.exit(0);
}

// Live DOM + Evidence QA Mode
const baseUrl = String(args.url || "http://localhost:3100").replace(/\/+$/, "");
const groupFilter = args.group ? String(args.group).toLowerCase() : null;
const strict = Boolean(args.strict);
const benchPath = args.bench
  ? resolve(String(args.bench))
  : themeDir && existsSync(join(themeDir, ".cache", "compare-bench.json"))
    ? join(themeDir, ".cache", "compare-bench.json")
    : null;

let config = { maxDeviationPct: 7, targets: [] };
if (benchPath) {
  if (!existsSync(benchPath)) {
    console.error(`bench file not found: ${benchPath}`);
    process.exit(2);
  }
  config = { ...config, ...JSON.parse(readFileSync(benchPath, "utf8")) };
}
const MAX_DEV = Number(args["max-dev"] ?? config.maxDeviationPct ?? 7);

function resolveRefPath(p) {
  if (!p) return null;
  if (isAbsolute(p)) return existsSync(p) ? p : null;
  if (themeDir) {
    for (const base of [themeDir, join(themeDir, ".cache")]) {
      const cand = resolve(base, p);
      if (existsSync(cand)) return cand;
    }
  }
  const cwdCand = resolve(p);
  return existsSync(cwdCand) ? cwdCand : null;
}

const browser = await launchBrowser();
let targets = config.targets || [];
if (targets.length === 0) {
  const page = await browser.newPage();
  let pdpUrl = "/products/all";
  try {
    await page.goto(`${baseUrl}/collections/all`, { waitUntil: "domcontentloaded", timeout: 15000 });
    const href = await page.evaluate(() => document.querySelector('a[href*="/products/"]')?.getAttribute("href"));
    if (href) pdpUrl = href;
  } catch { /* fallback */ } finally { await page.close(); }
  targets = [
    { name: "home", group: "home", url: "/", selector: "main", titleSelector: "h1, h2", buttonSelector: "a.btn, button.btn, .button", iconSelector: "svg" },
    { name: "collection", group: "collection", url: "/collections/all", selector: "main", gridSelector: ".product-grid, [data-product-grid], main ul, main .grid", cardSelector: ".product-card, .card-wrapper, [data-product-card]", titleSelector: "h1, h2", buttonSelector: "a.btn, button.btn, .button", iconSelector: "svg" },
    { name: "pdp", group: "pdp", url: pdpUrl, selector: "main", titleSelector: "h1", buttonSelector: "[data-add-to-cart], [data-buy-now], button[type='submit']", iconSelector: "svg" },
  ];
}
if (groupFilter) targets = targets.filter((t) => String(t.group || "").toLowerCase() === groupFilter);
if (targets.length === 0) {
  console.error(`no targets matched${groupFilter ? ` for group "${groupFilter}"` : ""}`);
  await browser.close();
  process.exit(2);
}

const report = [];
let failed = 0;
const pctDev = (a, e) => (a == null || e == null || e === 0 ? null : Number(((Math.abs(a - e) / Math.abs(e)) * 100).toFixed(2)));

for (const target of targets) {
  const targetDir = join(outDir, target.name);
  mkdirSync(targetDir, { recursive: true });
  const targetResult = { name: target.name, group: target.group || "default", viewports: {}, interactions: [] };

  for (const vp of [{ name: "desktop", width: 1440, height: 900, isMobile: false }, { name: "mobile", width: 390, height: 844, isMobile: true }]) {
    const page = await browser.newPage();
    await page.setViewport({ width: vp.width, height: vp.height, isMobile: vp.isMobile });
    await page.goto(new URL(target.url || "/", baseUrl).href, { waitUntil: "domcontentloaded", timeout: 20000 });
    await new Promise((r) => setTimeout(r, 1200));

    const metrics = await page.evaluate((selCfg) => {
      const root = selCfg.selector ? document.querySelector(selCfg.selector) : document.body;
      const overflow = document.documentElement.scrollWidth > window.innerWidth + 1;
      const textErr = /\[OBJECT OBJECT\]|\bundefined\b|\bNaN\b/.test(document.body.innerText);
      const csRoot = root ? getComputedStyle(root) : null;
      const rectRoot = root ? root.getBoundingClientRect() : null;

      let columns = null, gutterPx = null;
      if (selCfg.gridSelector) {
        const grid = document.querySelector(selCfg.gridSelector);
        if (grid) {
          const gcs = getComputedStyle(grid);
          gutterPx = parseFloat(gcs.columnGap) || parseFloat(gcs.gap) || 0;
          const children = [...grid.children].filter((c) => c.getBoundingClientRect().height > 0);
          if (children.length >= 2) {
            const firstTop = Math.round(children[0].getBoundingClientRect().top);
            columns = children.filter((c) => Math.abs(c.getBoundingClientRect().top - firstTop) < 8).length;
          }
        }
      }
      let cardRatio = null;
      if (selCfg.cardSelector) {
        const card = document.querySelector(selCfg.cardSelector);
        const media = card?.querySelector("img, picture, .media, [data-card-media]") || card;
        if (media) {
          const r = media.getBoundingClientRect();
          if (r.height > 0) cardRatio = Number((r.width / r.height).toFixed(3));
        }
      }
      let buttonHeightPx = null, iconPx = null, titlePx = null;
      if (selCfg.buttonSelector) {
        const btn = (root || document).querySelector(selCfg.buttonSelector);
        if (btn) buttonHeightPx = Number(btn.getBoundingClientRect().height.toFixed(1));
      }
      if (selCfg.iconSelector) {
        const svg = (root || document).querySelector(selCfg.iconSelector);
        if (svg) { const r = svg.getBoundingClientRect(); iconPx = Number(Math.max(r.width, r.height).toFixed(1)); }
      }
      if (selCfg.titleSelector) {
        const h = (root || document).querySelector(selCfg.titleSelector);
        if (h) titlePx = parseFloat(getComputedStyle(h).fontSize);
      }
      return {
        found: Boolean(root), overflow, textErr,
        heightPx: rectRoot ? Math.round(rectRoot.height) : null,
        spacingPx: csRoot ? Math.round(parseFloat(csRoot.paddingTop) + parseFloat(csRoot.paddingBottom)) : 0,
        gutterPx: gutterPx ?? (csRoot ? Math.round(parseFloat(csRoot.paddingLeft)) : 0),
        columns, cardRatio, buttonHeightPx, iconPx, titlePx,
      };
    }, target);

    const shotPath = join(targetDir, `${vp.name}.png`);
    if (target.fullPage || !target.selector || target.selector === "main" || target.selector === "body") {
      await page.screenshot({ path: shotPath, fullPage: true });
    } else {
      const el = await page.$(target.selector);
      if (el) await el.screenshot({ path: shotPath });
      else await page.screenshot({ path: shotPath, fullPage: true });
    }

    const refFile = resolveRefPath(vp.name === "desktop" ? target.referenceDesktop : target.referenceMobile);
    let layoutComp = null;
    if (refFile) layoutComp = await compareLayoutImages(refFile, shotPath, vp.name, targetDir);

    const bench = target.bench?.[vp.name] || {};
    const deviations = {};
    let maxDev = 0;
    for (const [k, expected] of Object.entries(bench)) {
      const dev = pctDev(metrics[k], expected);
      if (dev != null) { deviations[k] = dev; if (dev > maxDev) maxDev = dev; }
    }
    const vpIssues = [];
    if (!metrics.found) vpIssues.push(`selector "${target.selector}" missing`);
    if (metrics.overflow) vpIssues.push("horizontal overflow");
    if (metrics.textErr) vpIssues.push("raw [OBJECT OBJECT]/undefined/NaN");
    if (Object.keys(bench).length > 0 && maxDev > MAX_DEV) vpIssues.push(`maxDev ${maxDev}% > ${MAX_DEV}%`);
    if (vpIssues.length > 0) failed += 1;

    for (const inter of target.interactions || []) {
      if (inter.viewport && inter.viewport !== vp.name) continue;
      let ok = false, note = "";
      try {
        const trigger = await page.$(inter.selector);
        if (!trigger) note = `trigger missing: ${inter.selector}`;
        else {
          if (inter.action === "hover") await trigger.hover();
          else if (inter.action === "type") await trigger.type(inter.text || "shirt");
          else await trigger.click();
          await new Promise((r) => setTimeout(r, inter.waitMs ?? 350));
          const visible = inter.assertVisible
            ? await page.evaluate((s) => {
                const el = document.querySelector(s);
                if (!el) return false;
                const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
                return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none" && parseFloat(cs.opacity) > 0;
              }, inter.assertVisible)
            : true;
          await page.screenshot({ path: join(targetDir, `${inter.name}-${vp.name}.png`), fullPage: false });
          ok = visible;
          if (!visible) note = `assertVisible failed: ${inter.assertVisible}`;
          if (inter.closeAction === "escape") await page.keyboard.press("Escape");
          else if (inter.closeSelector) { const c = await page.$(inter.closeSelector); if (c) await c.click(); }
        }
      } catch (err) { note = err.message; }
      if (!ok) failed += 1;
      targetResult.interactions.push({ name: inter.name, viewport: vp.name, ok, note });
      console.log(`${ok ? "PASS" : "FAIL"} [${target.name}/${vp.name}] interaction "${inter.name}"${note ? ` — ${note}` : ""}`);
    }

    targetResult.viewports[vp.name] = { metrics, deviations, maxDeviationPct: maxDev, layoutComp, issues: vpIssues, screenshot: shotPath };
    console.log(
      `${vpIssues.length === 0 ? "PASS" : "FAIL"} [${target.name}/${vp.name}] spacing=${metrics.spacingPx}px gutter=${metrics.gutterPx}px maxDev=${maxDev}%${layoutComp ? ` layoutSim=${layoutComp.overallLayoutSimPct}%` : ""}${vpIssues.length ? ` (${vpIssues.join(", ")})` : ""}`,
    );
    await page.close();
  }
  report.push(targetResult);
}

await browser.close();
const reportPath = join(outDir, "qa-report.json");
writeFileSync(reportPath, JSON.stringify({ baseUrl, maxDeviationPct: MAX_DEV, targets: report }, null, 2));
console.log(`\nQA report saved: ${reportPath}`);
if (strict && failed > 0) process.exit(1);
