#!/usr/bin/env node
/**
 * Theme Spacing & DOM Geometry Auditor (Static CSS + Multi-Route Headless Chrome)
 *
 * Ported to openc-cli: run the live-DOM part against `openc serve <theme>`
 * (default port 3100, URL http://<theme>.localhost:3100). Static audit needs only
 * the theme directory; no Postgres/tenant.
 *
 * Usage:
 *   node scripts/auditThemeSpacing.mjs --theme themes/_system/tidewater
 *   node scripts/auditThemeSpacing.mjs --url http://theme-test-tidewater.localhost:3100
 *   node scripts/auditThemeSpacing.mjs --theme themes/_system/tidewater --url http://theme-test-tidewater.localhost:3100
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

function parseArgs(argv) {
  const args = { theme: null, url: null, json: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--theme" && argv[i + 1]) args.theme = argv[++i];
    else if (argv[i] === "--url" && argv[i + 1]) args.url = argv[++i].replace(/\/+$/, "");
    else if (argv[i] === "--json") args.json = true;
  }
  return args;
}

function collectFiles(dir, ext, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) collectFiles(full, ext, acc);
    else if (e.isFile() && e.name.endsWith(ext)) acc.push(full);
  }
  return acc;
}

function runStaticAudit(themeDir) {
  const root = path.resolve(process.cwd(), themeDir);
  const violations = [];

  if (!fs.existsSync(root)) {
    violations.push({ code: "MISSING_THEME", file: themeDir, message: `Theme directory not found: ${root}` });
    return violations;
  }

  const sectionsCssDir = path.join(root, "assets", "sections");
  const cssFiles = collectFiles(sectionsCssDir, ".css");
  const bundleCss = path.join(root, "assets", "sections.css");
  if (fs.existsSync(bundleCss)) cssFiles.push(bundleCss);

  // 1. Detect Tailwind :where(... > :not(:last-child)) specificity trap
  for (const file of cssFiles) {
    const rel = path.relative(process.cwd(), file).replace(/\\/g, "/");
    const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
    lines.forEach((line, idx) => {
      if (/:where\([^)]*:not\(:last-child\)\)/.test(line)) {
        violations.push({
          code: "WHERE_SPECIFICITY_TRAP",
          file: rel,
          line: idx + 1,
          message:
            "Selector `:where(... > :not(:last-child))` (specificity 0,0,0) loses to `p { margin: 0 }` / `h1..h6 { margin: 0 }` (0,0,1) in base.css. Convert stack containers to `display: flex; flex-direction: column; gap: ...` or remove `:where()` wrapper for RTE blocks.",
        });
      }
    });
  }

  // 2. Detect <fieldset class="..."> whose CSS uses flex/grid gap without `> legend { margin-bottom: ... }`
  const liquidFiles = [
    ...collectFiles(path.join(root, "sections"), ".liquid"),
    ...collectFiles(path.join(root, "snippets"), ".liquid"),
    ...collectFiles(path.join(root, "templates"), ".liquid"),
  ];
  const fieldsetClasses = new Set();
  for (const lf of liquidFiles) {
    const txt = fs.readFileSync(lf, "utf8");
    const re = /<fieldset\b[^>]*class=["']([^"']+)["'][^>]*>/gi;
    let m;
    while ((m = re.exec(txt)) !== null) {
      for (const cls of m[1].split(/\s+/)) {
        if (cls && !cls.includes("{{") && !cls.includes("{%")) fieldsetClasses.add(cls.trim());
      }
    }
  }
  if (fieldsetClasses.size > 0) {
    const allSectionCss = cssFiles
      .filter((f) => path.basename(f) !== "sections.css")
      .map((f) => ({ rel: path.relative(process.cwd(), f).replace(/\\/g, "/"), txt: fs.readFileSync(f, "utf8") }));
    for (const cls of fieldsetClasses) {
      const esc = cls.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const blockRe = new RegExp(`\\.${esc}\\s*\\{([\\s\\S]*?)\\n\\}`, "m");
      for (const f of allSectionCss) {
        const bm = f.txt.match(blockRe);
        if (!bm) continue;
        const body = bm[1];
        const usesGap = /gap\s*:/.test(body);
        const hasLegendMargin =
          /&\s*>\s*legend\s*\{[\s\S]*?margin-bottom\s*:/.test(body) ||
          new RegExp(`\\.${esc}\\s*>\\s*legend\\s*\\{[\\s\\S]*?margin-bottom\\s*:`).test(f.txt);
        if (usesGap && !hasLegendMargin) {
          violations.push({
            code: "FIELDSET_LEGEND_GAP_IGNORED",
            file: f.rel,
            message: `Class \`.${cls}\` is applied to a <fieldset> with \`gap:\`, but browser specs exclude <legend> from flex/grid gap. Add \`& > legend { margin-bottom: var(--space-*); }\`.`,
          });
        }
      }
    }
  }

  // 3. Detect .field__input--sm / --lg losing to `input[type="email"|"text"|...]` (specificity 0,1,1) in base.css
  const baseCssPath = path.join(root, "assets", "base.css");
  if (fs.existsSync(baseCssPath)) {
    const baseTxt = fs.readFileSync(baseCssPath, "utf8");
    const relBase = path.relative(process.cwd(), baseCssPath).replace(/\\/g, "/");
    if (/input\[type=["']text["']\][\s\S]{0,400}\.field__input\s*\{/.test(baseTxt)) {
      for (const mod of ["field__input--sm", "field__input--lg"]) {
        const hasSingleOnly = new RegExp(`(?:^|\\n)\\.${mod}\\s*\\{`).test(baseTxt);
        const hasBoosted = new RegExp(`(?:\\.field__input\\.${mod}|input\\.${mod})`).test(baseTxt);
        if (hasSingleOnly && !hasBoosted) {
          violations.push({
            code: "INPUT_MODIFIER_SPECIFICITY",
            file: relBase,
            message: `\`.${mod}\` (0,1,0) is overridden by \`input[type="..."]\` (0,1,1). Scope it as \`.field__input.${mod}, input.${mod}, .${mod}\`.`,
          });
        }
      }
    }
  }

  // 4. Detect responsive stacked row inputs using unconditional `flex: 1` inside mobile flex-direction: column
  for (const file of cssFiles) {
    if (path.basename(file) === "sections.css") continue;
    const rel = path.relative(process.cwd(), file).replace(/\\/g, "/");
    const txt = fs.readFileSync(file, "utf8");
    const rowRe = /\.([a-z0-9_-]*__[a-z0-9_-]*row)\s*\{([\s\S]*?)\n\}/gi;
    let rm;
    while ((rm = rowRe.exec(txt)) !== null) {
      const rowCls = rm[1];
      const rowBody = rm[2];
      if (!/flex-direction\s*:\s*column/.test(rowBody) || !/@media[\s\S]*flex-direction\s*:\s*row/.test(rowBody)) continue;
      const prefix = rowCls.replace(/-row$/, "");
      const escPrefix = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const inputRe = new RegExp(`\\.(${escPrefix}-input)\\s*\\{([\\s\\S]*?)\\n\\}`, "m");
      const im = txt.match(inputRe);
      if (im) {
        const topLevelBody = im[2].split("@media")[0];
        if (/flex\s*:\s*1\b/.test(topLevelBody)) {
          violations.push({
            code: "COLUMN_FLEX_INPUT_SHRINK",
            file: rel,
            message: `\`.${im[1]}\` sets unconditional \`flex: 1\` inside vertical mobile \`.${rowCls}\`, compressing input height. Move \`flex: 1;\` inside the row \`@media\` query and use \`width: 100%;\` on mobile.`,
          });
        }
      }
    }
  }

  return violations;
}

function findChromeExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return undefined;
}

async function runLiveDomAudit(baseUrl) {
  let puppeteer;
  try {
    puppeteer = require("puppeteer-core");
  } catch {
    puppeteer = require("puppeteer");
  }

  const executablePath = findChromeExecutable();
  const browser = await puppeteer.launch({
    ...(executablePath ? { executablePath } : {}),
    headless: "new",
    args: ["--no-sandbox"],
  });

  const violations = [];
  const inspectedRoutes = [];

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 900 });

    // Discover real routes including multi-variant product pages
    const linkMap = new Map();
    for (const seed of ["/", "/collections/all", "/collections", "/blogs/news", "/blogs"]) {
      try {
        await page.goto(baseUrl + seed, { waitUntil: "networkidle2", timeout: 15000 });
        const hrefs = await page.evaluate(() =>
          [...document.querySelectorAll("a[href]")].map((a) => a.getAttribute("href") || "")
        );
        for (const h of hrefs) {
          if (h.startsWith("/")) linkMap.set(h, true);
        }
      } catch {
        // Ignore unavailable optional seed route
      }
    }

    const links = [...linkMap.keys()];
    const productCandidates = links.filter((h) => /^\/(?:products|product)\/[^/?#]+/.test(h)).slice(0, 6);
    let chosenProduct = productCandidates[0] || null;

    // Prefer a product page that actually renders variant picker (<fieldset data-option-group>)
    for (const prodUrl of productCandidates) {
      try {
        await page.goto(baseUrl + prodUrl, { waitUntil: "networkidle2", timeout: 12000 });
        const hasVariants = await page.evaluate(() => Boolean(document.querySelector("variant-picker, [data-option-group]")));
        if (hasVariants) {
          chosenProduct = prodUrl;
          break;
        }
      } catch {
        // try next
      }
    }

    const routes = [
      "/",
      links.find((h) => /^\/collections\/[^/?#]+/.test(h)) || "/collections/all",
      chosenProduct,
      "/cart",
      "/checkout",
      "/search?q=a",
      links.find((h) => /^\/blogs\/[^/?#]+$/.test(h)),
      links.find((h) => /^\/blogs\/[^/]+\/[^/?#]+$/.test(h)),
      links.find((h) => /^\/pages\/[^/?#]+$/.test(h)),
      "/account/login",
    ].filter(Boolean);

    const uniqueRoutes = [...new Set(routes)];

    async function auditCurrentDom(label, vpName) {
      // Phủ toàn trang trong viewport để elementFromPoint kiểm tra được mọi vị trí
      const baseVp = page.viewport();
      const fullH = await page.evaluate(() => document.documentElement.scrollHeight);
      await page.setViewport({ ...baseVp, height: Math.min(Math.max(fullH, baseVp.height), 12000) });
      await new Promise((r) => setTimeout(r, 150));
      const findings = await page.evaluate((isMobile) => {
        const out = [];
        // Mọi container (không phụ thuộc tiền tố class của theme: sy-, imp-, ...)
        const containers = document.querySelectorAll("body *");
        const seen = new Set();

        for (const parent of containers) {
          if (seen.has(parent)) continue;
          seen.add(parent);
          const ps = getComputedStyle(parent);
          if (ps.display === "none" || ps.visibility === "hidden") continue;

          const children = [...parent.children].filter((c) => {
            const t = c.tagName.toLowerCase();
            if (["script", "style", "template", "link"].includes(t)) return false;
            if (t === "input" && c.type === "hidden") return false;
            const s = getComputedStyle(c);
            if (s.display === "none" || s.position === "absolute" || s.position === "fixed") return false;
            const r = c.getBoundingClientRect();
            return r.height > 0 && r.width > 0;
          });
          if (children.length < 2) continue;

          const rowGapPx = parseFloat(ps.rowGap || ps.gap || "0") || 0;
          const pTag = parent.tagName.toLowerCase();
          const pCls = (parent.getAttribute("class") || "").trim().split(/\s+/)[0] || "";
          const parentDesc = `${pTag}${pCls ? "." + pCls : ""}`;

          for (let i = 0; i < children.length - 1; i++) {
            const elA = children[i];
            const elB = children[i + 1];
            const a = elA.getBoundingClientRect();
            const b = elB.getBoundingClientRect();
            const horizOverlap = Math.min(a.right, b.right) - Math.max(a.left, b.left);
            if (horizOverlap <= 0) continue;

            const dist = +(b.top - a.bottom).toFixed(1);
            if (dist >= -0.5 && dist < 1.5) {
              const tA = elA.tagName.toLowerCase();
              const tB = elB.tagName.toLowerCase();
              const cA = (elA.getAttribute("class") || "").trim().split(/\s+/)[0] || "";
              const cB = (elB.getAttribute("class") || "").trim().split(/\s+/)[0] || "";
              const pair = `${tA}${cA ? "." + cA : ""} -> ${tB}${cB ? "." + cB : ""}`;

              if (rowGapPx > 0) {
                out.push({
                  code: "DECLARED_GAP_IGNORED",
                  parent: parentDesc,
                  pair,
                  message: `Container declared row-gap ${rowGapPx}px (${ps.display}) but vertical gap is ${dist}px`,
                });
              } else {
                const sA = getComputedStyle(elA);
                const sB = getComputedStyle(elB);
                const hasBuffer =
                  parseFloat(sA.paddingBottom) > 0 ||
                  parseFloat(sB.paddingTop) > 0 ||
                  parseFloat(sA.borderBottomWidth) > 0 ||
                  parseFloat(sB.borderTopWidth) > 0;
                const textOrControlTags = new Set([
                  "p",
                  "h1",
                  "h2",
                  "h3",
                  "h4",
                  "h5",
                  "h6",
                  "legend",
                  "label",
                  "form",
                  "fieldset",
                  "storefront-form",
                ]);
                if (!hasBuffer && (textOrControlTags.has(tA) || textOrControlTags.has(tB))) {
                  out.push({
                    code: "ZERO_GAP_UNBUFFERED",
                    parent: parentDesc,
                    pair,
                    message: `Unbuffered 0px vertical gap (${dist}px) between text/control siblings`,
                  });
                }
              }
            }

            // Detect compacted mobile column-flex input next to stacked taller button
            if (isMobile && ps.display === "flex" && ps.flexDirection === "column") {
              if (elA.tagName.toLowerCase() === "input" && elB.tagName.toLowerCase() === "button") {
                if (a.height < 40 && b.height - a.height >= 4) {
                  out.push({
                    code: "COMPACTED_INPUT_MOBILE",
                    parent: parentDesc,
                    pair: `${elA.className} -> ${elB.className}`,
                    message: `Mobile input height (${a.height.toFixed(1)}px) is shorter than stacked button (${b.height.toFixed(1)}px)`,
                  });
                }
              }
            }
          }
        }

        // ---- Text geometry checks (theme-agnostic) ----
        const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "TITLE", "HEAD"]);
        const visible = (e) => {
          const s = getComputedStyle(e);
          return s.display !== "none" && s.visibility !== "hidden" && parseFloat(s.opacity) !== 0;
        };
        const descOf = (e) => {
          const c = typeof e.className === "string" ? e.className.trim().split(/s+/)[0] : "";
          return e.tagName.toLowerCase() + (c ? "." + c : "");
        };
        const textItems = [];
        for (const e of document.querySelectorAll("body *")) {
          if (SKIP.has(e.tagName) || e.closest("svg") || !visible(e)) continue;
          const rects = [];
          for (const n of e.childNodes) {
            if (n.nodeType !== 3 || n.textContent.trim().length < 2) continue;
            const rg = document.createRange();
            rg.selectNode(n);
            for (const r of rg.getClientRects()) if (r.width > 1 && r.height > 1) rects.push(r);
          }
          if (!rects.length) continue;
          const s = getComputedStyle(e);
          const fs = parseFloat(s.fontSize) || 16;
          const lh = s.lineHeight === "normal" ? fs * 1.2 : parseFloat(s.lineHeight);
          const rows = new Set(rects.map((r) => Math.round(r.top / 2))).size;
          // Chỉ xét chữ thật sự đang hiển thị: điểm giữa phải trúng chính nó (loại details đóng, bị che, bị cắt)
          const mx = rects.reduce((s, r) => s + r.left + r.width / 2, 0) / rects.length;
          const my = rects.reduce((s, r) => s + r.top + r.height / 2, 0) / rects.length;
          const hit = document.elementFromPoint(mx, my);
          if (!hit || !(hit === e || e.contains(hit))) continue;
          textItems.push({
            e, fs, lh, rows,
            top: Math.min(...rects.map((r) => r.top)),
            bottom: Math.max(...rects.map((r) => r.bottom)),
            left: Math.min(...rects.map((r) => r.left)),
            right: Math.max(...rects.map((r) => r.right)),
          });
        }

        // Horizontal border lines (owner top/bottom borders wider than 24px)
        const lines = [];
        for (const e of document.querySelectorAll("body *")) {
          if (SKIP.has(e.tagName) || !visible(e)) continue;
          const s = getComputedStyle(e);
          const r = e.getBoundingClientRect();
          if (r.width < 24) continue;
          const inline = s.display.startsWith("inline");
          const bt = parseFloat(s.borderTopWidth), bb = parseFloat(s.borderBottomWidth);
          if (bt > 0 && s.borderTopStyle !== "none") lines.push({ e, y: r.top, x1: r.left, x2: r.right, kind: "top", inline });
          if (bb > 0 && s.borderBottomStyle !== "none") lines.push({ e, y: r.bottom - bb, x1: r.left, x2: r.right, kind: "bottom", inline });
        }

        const seenGeo = new Set();
        const pushGeo = (code, el, key, message) => {
          const k = code + "|" + descOf(el) + "|" + key;
          if (seenGeo.has(k)) return;
          seenGeo.add(k);
          out.push({ code, parent: descOf(el), pair: key, message });
        };

        for (const T of textItems) {
          const gapMax = Math.max(3, T.fs * 0.25);
          // 1. TEXT_NEAR_BORDER: glyph box within a few px of a border line, no breathing room
          for (const L of lines) {
            if (L.inline && L.e.contains(T.e)) continue; // underline-style border on the text's own inline wrapper
            const ov = Math.min(T.right, L.x2) - Math.max(T.left, L.x1);
            if (ov < Math.min(24, (T.right - T.left) * 0.3)) continue;
            const below = L.y - T.bottom; // line under the text
            const above = T.top - (L.y + 1); // line above the text
            if (below >= -1 && below < gapMax && L.e !== T.e) {
              pushGeo("TEXT_NEAR_BORDER", T.e, descOf(L.e) + " (" + L.kind + ")", `Text sits ${below.toFixed(1)}px above a border line (needs >= ${gapMax.toFixed(0)}px): add padding/margin-bottom`);
            } else if (above >= -1 && above < gapMax && L.e !== T.e) {
              pushGeo("TEXT_NEAR_BORDER", T.e, descOf(L.e) + " (" + L.kind + ")", `Text sits ${above.toFixed(1)}px below a border line (needs >= ${gapMax.toFixed(0)}px): add padding/margin-top`);
            }
          }
          // 2. LINE_HEIGHT_TIGHT / TEXT_CLIPPED
          const ratio = T.lh / T.fs;
          if (ratio < 1.0 || (T.rows >= 2 && ratio < 1.2 && T.fs <= 28)) {
            pushGeo("LINE_HEIGHT_TIGHT", T.e, "lh " + ratio.toFixed(2), `line-height ${T.lh.toFixed(1)}px / font-size ${T.fs}px = ${ratio.toFixed(2)} on ${T.rows} line(s)`);
          }
          const s2 = getComputedStyle(T.e);
          const clamped = (s2.webkitLineClamp && s2.webkitLineClamp !== "none") || s2.textOverflow === "ellipsis";
          const srOnly = T.e.clientHeight <= 2 || T.e.clientWidth <= 2;
          if (!clamped && !srOnly && s2.overflowY !== "visible" && T.e.clientHeight > 0 && T.e.scrollHeight > T.e.clientHeight + 1 && s2.display !== "inline") {
            pushGeo("TEXT_CLIPPED", T.e, "scroll " + T.e.scrollHeight + ">" + T.e.clientHeight, "Text taller than its box with overflow hidden/auto");
          }
        }
        // 3. TEXT_OVERLAP between different elements
        for (let i = 0; i < textItems.length && i < 600; i++) {
          for (let j = i + 1; j < textItems.length && j < 600; j++) {
            const A = textItems[i], B = textItems[j];
            if (A.e.contains(B.e) || B.e.contains(A.e)) continue;
            const w = Math.min(A.right, B.right) - Math.max(A.left, B.left);
            const h = Math.min(A.bottom, B.bottom) - Math.max(A.top, B.top);
            if (w > 2 && h > Math.min(A.fs, B.fs) * 0.3) {
              pushGeo("TEXT_OVERLAP", A.e, descOf(B.e), `Text boxes overlap by ${w.toFixed(0)}x${h.toFixed(0)}px`);
            }
          }
        }
        return out;
      }, vpName === "mobile");

      await page.setViewport(baseVp);
      for (const f of findings) {
        violations.push({ route: label, viewport: vpName, ...f });
      }
    }

    for (const vp of [
      { name: "mobile", width: 390, height: 844 },
      { name: "desktop", width: 1280, height: 900 },
    ]) {
      await page.setViewport({ width: vp.width, height: vp.height });
      for (const r of uniqueRoutes) {
        await page.goto(baseUrl + r, { waitUntil: "networkidle2", timeout: 15000 });
        inspectedRoutes.push(`${vp.name}:${r}`);
        await auditCurrentDom(r, vp.name);
      }
    }

    // Interactive Quick View & Cart Drawer check on desktop
    await page.setViewport({ width: 1280, height: 900 });
    await page.goto(baseUrl + (uniqueRoutes.find((r) => r.startsWith("/collections")) || "/"), {
      waitUntil: "networkidle2",
      timeout: 15000,
    });
    const qvBtn = await page.$("[data-quick-view-trigger]");
    if (qvBtn) {
      await qvBtn.click();
      await new Promise((r) => setTimeout(r, 800));
      inspectedRoutes.push("desktop:modal/quick-view");
      await auditCurrentDom("modal/quick-view", "desktop");
    }
  } finally {
    await browser.close();
  }

  // Deduplicate by code + parent + pair
  const dedup = [...new Map(violations.map((v) => [`${v.code}|${v.parent}|${v.pair}`, v])).values()];
  return { violations: dedup, inspectedCount: inspectedRoutes.length };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.theme && !args.url) {
    console.error("Usage: node scripts/auditThemeSpacing.mjs [--theme <themeDir>] [--url <baseUrl>] [--json]");
    process.exit(1);
  }

  const allViolations = [];
  let liveCount = 0;

  if (args.theme) {
    const staticViolations = runStaticAudit(args.theme);
    allViolations.push(...staticViolations.map((v) => ({ scope: "static", ...v })));
  }

  if (args.url) {
    const { violations, inspectedCount } = await runLiveDomAudit(args.url);
    liveCount = inspectedCount;
    allViolations.push(...violations.map((v) => ({ scope: "dom", ...v })));
  }

  if (args.json) {
    console.log(JSON.stringify({ ok: allViolations.length === 0, inspectedViews: liveCount, violations: allViolations }, null, 2));
  } else if (allViolations.length === 0) {
    const parts = [];
    if (args.theme) parts.push(`Static CSS (${args.theme})`);
    if (args.url) parts.push(`Live DOM (${liveCount} views on ${args.url})`);
    console.log(`✅ [SPACING AUDIT PASS] ${parts.join(" + ")} — 0 spacing/specificity violations.`);
  } else {
    console.error(`❌ [SPACING AUDIT FAIL] Found ${allViolations.length} violation(s):`);
    for (const v of allViolations) {
      const loc = v.file ? `${v.file}${v.line ? `:${v.line}` : ""}` : `${v.viewport}:${v.route} ${v.parent} (${v.pair})`;
      console.error(`  • [${v.code}] ${loc}\n    ${v.message}`);
    }
  }

  process.exit(allViolations.length === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error("❌ [SPACING AUDIT ERROR]", err);
  process.exit(1);
});
