#!/usr/bin/env node
// Hard gates for theme-create-free themes. Text in a skill is easy to skip;
// this script is the part an agent cannot talk its way past.
//
// Usage: node scripts/check-free-theme.mjs themes/_system/<slug> [--base templates/skeleton]
//
// Fails (exit 1) when:
//   1. Any Liquid/CSS file is byte-identical to a file in templates/skeleton
//      (a placeholder left uncoded, or copied sample markup). The JS plugin
//      core shipped with skeleton is identical by design and excluded, as are
//      the skeleton frame files every fork keeps: layout/theme.liquid,
//      snippets/meta-tags.liquid, snippets/theme-variables.liquid.
//   2. A section/block/config setting id is a presentation setting
//      (color_scheme, layout, motion, reveal, hover, alignment, ...).
//      Free-theme settings carry content only; presentation lives in code.
//   3. Liquid renders a reviews rating object directly
//      (metafields.reviews.rating), which prints [OBJECT OBJECT].
//   4. .cache/design_dna.md is missing, or has no full Refero UUID and
//      preview-image link to check the build against.
//   5. Section evidence is incomplete: .cache/compare-progress.md must
//      carry one accepted row per section/component (reference image,
//      desktop + mobile screenshots on disk, numeric measurements incl.
//      spacing, max deviation <= 7%, status pass). Missing/pending rows
//      fail. See scripts/check-section-evidence.mjs.
// Warns (exit stays 0) on light warm background hexes in CSS, the
// dirty-yellow failure mode; legitimate when the locked style calls for it.

import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { extname, join, relative, resolve } from "node:path";
import { checkSectionEvidence } from "./lib/section-evidence.mjs";

const args = process.argv.slice(2);
const themeArg = args.find((a) => !a.startsWith("--"));
const baseIdx = args.indexOf("--base");
const baseArg = baseIdx >= 0 ? args[baseIdx + 1] : "templates/skeleton";
if (!themeArg) {
  console.error("usage: node scripts/check-free-theme.mjs themes/_system/<slug> [--base templates/skeleton]");
  process.exit(2);
}
const themeDir = resolve(themeArg);
const baseDir = resolve(baseArg);
for (const [label, dir] of [["theme", themeDir], ["base", baseDir]]) {
  if (!existsSync(dir)) {
    console.error(`${label} dir not found: ${dir}`);
    process.exit(2);
  }
}

const CODE_EXT = new Set([".liquid", ".css", ".svg"]);
// JS plugin core shipped with skeleton: kept verbatim, hooks only.
const PLUGIN_CORE = /^(base-core|customer-chat|plugin-.*|marked\.min|swiper-bundle\.min)\.(js|css)$/;
const FRAME_FILES = ["layout/theme.liquid", "snippets/meta-tags.liquid", "snippets/theme-variables.liquid"];
function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".cache" || name === "demo") continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (CODE_EXT.has(extname(name)) && !PLUGIN_CORE.test(name) &&
             !FRAME_FILES.some((f) => p.endsWith(f))) out.push(p);
  }
  return out;
}
const sha256 = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");

const failures = [];
const warnings = [];

// Gate 1: no copied files.
const baseByHash = new Map();
for (const p of walk(baseDir)) {
  const h = sha256(p);
  if (!baseByHash.has(h)) baseByHash.set(h, relative(baseDir, p));
}
const themeFiles = walk(themeDir);
let identical = 0;
for (const p of themeFiles) {
  const hit = baseByHash.get(sha256(p));
  if (hit) {
    identical += 1;
    failures.push(`copied file: ${relative(themeDir, p)} is byte-identical to base ${hit}`);
  }
}
console.log(`hash gate: ${themeFiles.length} theme files vs ${baseByHash.size} base files, ${identical} identical`);

// Gate 2: content-only settings.
const PRESENTATION_IDS = new Set([
  "color_scheme", "color_schemes", "layout", "motion", "reveal",
  "hover_effect", "hover", "alignment", "text_alignment", "columns",
  "spacing", "padding", "margin", "background_color", "text_color",
  "font_size", "border_radius", "image_ratio", "card_style",
]);
let settingCount = 0;
for (const p of themeFiles.filter((f) => f.endsWith(".liquid"))) {
  const src = readFileSync(p, "utf8");
  for (const m of src.matchAll(/"id"\s*:\s*"([a-z0-9_]+)"/g)) {
    settingCount += 1;
    if (PRESENTATION_IDS.has(m[1])) {
      failures.push(`presentation setting "${m[1]}" in ${relative(themeDir, p)}`);
    }
  }
    // Gate 3: raw rating object render.
  if (/metafields\.reviews\.rating(?!\s*\|\s*default)/.test(src) && !/metafields\.reviews\.rating\.value/.test(src)) {
    failures.push(`raw rating object rendered in ${relative(themeDir, p)} (prints [OBJECT OBJECT]; use avg_rating)`);
  }
}
// Gate 3b: every {% icon 'name' %} used in Liquid must have a matching assets/icons/<name>.svg in this theme.
{
  const iconsDir = join(themeDir, "assets", "icons");
  const cleanLiquid = (s) => s.replace(/\{%-?\s*comment\s*-?%\}[\s\S]*?\{%-?\s*endcomment\s*-?%\}/g, "").replace(/\{%-?\s*schema\s*-?%\}[\s\S]*?\{%-?\s*endschema\s*-?%\}/g, "");
  for (const p of walk(themeDir).filter((f) => f.endsWith(".liquid"))) {
    const src = cleanLiquid(readFileSync(p, "utf8"));
    for (const m of src.matchAll(/\{%-?\s*icon\s+['"]([a-zA-Z0-9_-]+)['"]/g)) {
      if (!existsSync(join(iconsDir, `${m[1]}.svg`))) {
        failures.push(`missing icon asset: assets/icons/${m[1]}.svg referenced in ${relative(themeDir, p)}`);
      }
    }
  }
}
console.log(`settings gate: ${settingCount} setting ids scanned`);

// Gate 4: reference lock in design DNA.
const dnaPath = join(themeDir, ".cache", "design_dna.md");
if (!existsSync(dnaPath)) {
  failures.push("missing .cache/design_dna.md (reference lock + section mapping table required)");
} else {
  const dna = readFileSync(dnaPath, "utf8");
  const uuids = dna.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi) ?? [];
  const images = dna.match(/images\.refero\.design\/[^\s)]+/g) ?? [];
  console.log(`reference gate: ${uuids.length} full UUIDs, ${images.length} Refero image links in design DNA`);
  if (uuids.length === 0) failures.push("design DNA has no full Refero UUID");
  if (images.length === 0) failures.push("design DNA has no Refero preview-image link");
  // Each section should be named in the DNA mapping; report coverage.
  const sectionsDir = join(themeDir, "sections");
  if (existsSync(sectionsDir)) {
    const sections = readdirSync(sectionsDir).filter((f) => f.endsWith(".liquid")).map((f) => f.replace(/\.liquid$/, ""));
    const unmapped = sections.filter((s) => !dna.includes(s));
    console.log(`section mapping: ${sections.length - unmapped.length}/${sections.length} sections named in design DNA`);
    if (unmapped.length > 0) {
      failures.push(`sections not named in design DNA mapping (name each with its Refero source, or mark functional/no-reference): ${unmapped.join(", ")}`);
    }
  }
}

// Gate 5: per-section acceptance evidence (reference/desktop/mobile
// images, measurements, deviation <= 7%, status pass; pending fails).
{
  const evidence = checkSectionEvidence(themeDir);
  console.log(`section evidence gate: ${evidence.rows.length} row(s), ${evidence.sections.length} section(s), ${evidence.failures.length} failure(s)`);
  for (const f of evidence.failures) failures.push(`section evidence: ${f}`);
}

// Warning: light warm hexes (dirty-yellow backgrounds).
for (const p of themeFiles.filter((f) => f.endsWith(".css"))) {
  const src = readFileSync(p, "utf8");
  for (const m of src.matchAll(/#([0-9a-f]{6})\b/gi)) {
    const n = parseInt(m[1], 16);
    const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    if (r > 200 && r - b > 14 && r >= g && g >= b) {
      warnings.push(`light warm hex #${m[1].toLowerCase()} in ${relative(themeDir, p)} — dirty-yellow risk unless the locked style calls for it`);
    }
  }
}

for (const w of [...new Set(warnings)]) console.log(`WARN ${w}`);
if (failures.length > 0) {
  for (const f of failures) console.error(`FAIL ${f}`);
  console.error(`check-free-theme: ${failures.length} hard-gate failure(s)`);
  process.exit(1);
}
console.log("check-free-theme: all hard gates pass");
