#!/usr/bin/env node
/**
 * VENDORED from web-base `scripts/validateThemeSharedStyles.mjs`
 * (hieudt007/web-base, master b10cc93b69c18fd6d756f49759f3e77ed698c971, blob f5c8ae89a6baa4449e8964f77cf5fb51016118db). Fetched 2026-12-10 via GitHub MCP.
 * Copied verbatim except this header and the import rewires noted below.
 * Standalone except npm dep postcss (via createRequire).
 * See src/vendor/README.md.
 */
/**
 * Theme Shared-Component Style Validator
 *
 * Shared primitives (quantity stepper, icon button, badge, ...) are styled ONCE in
 * assets/base.css. Section/snippet CSS may only position them (margin, display, flex,
 * grid, gap, align, order, position, width/max-width/flex-basis) - never restyle them
 * (border, radius, background, colour, height, padding, font...). Restyling per section
 * is how one component ends up with a different look on every page.
 *
 * Detects two cases in assets/sections/*.css:
 *   1. A rule whose selector targets a shared primitive directly (e.g. `.cart-qty`, `quantity-input`).
 *   2. A rule on a section-specific class that the Liquid applies to a shared primitive
 *      (e.g. `<quantity-input class="imp-pdp__qty-control">` + `.imp-pdp__qty-control { border: ... }`).
 *
 * Usage: node scripts/validateThemeSharedStyles.mjs themes/_system/muse
 *        (npm run validate:shared -- themes/_system/muse)
 * Exit code 1 on violations.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const postcss = require("postcss");

// Shared primitives: tag names and class names (a `-` suffix family like qty-control--sm is included).
const PRIMITIVE_TAGS = ["quantity-input", "ui-select"];
const PRIMITIVE_CLASSES = [
  "qty-control",
  "qty-control__btn",
  "qty-control__input",
  "qty-control__val",
  "cart-qty",
  "cart-qty__val",
  "icon-button",
  "button",
  "badge",
  "field__input",
  "cart-remove",
  "choice-card",
  "file-dropzone",
];

// Properties that define the look of a primitive. Layout/positioning props are allowed.
const APPEARANCE = /^(border(-(top|right|bottom|left|width|style|color|radius|(top|bottom)-(left|right)-radius))?|outline.*|background(-.*)?|color|height|min-height|max-height|padding(-.*)?|font(-.*)?|line-height|letter-spacing|text-transform|box-shadow|opacity|transition|cursor|border-radius)$/;

function walk(dir, ext, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, ext, acc);
    else if (e.name.endsWith(ext)) acc.push(full);
  }
  return acc;
}

const themeDir = path.resolve(process.cwd(), process.argv[2] || "themes/_system/muse");
if (!fs.existsSync(themeDir)) {
  console.error(`Theme not found: ${themeDir}`);
  process.exit(2);
}

// Section-specific classes sitting on a shared primitive element, from Liquid.
const boundClasses = new Map(); // class -> primitive description
const tagRe = /<([a-z][a-z0-9-]*)\b([^>]*?)>/gi;
for (const file of [...walk(path.join(themeDir, "sections"), ".liquid"), ...walk(path.join(themeDir, "snippets"), ".liquid")]) {
  const src = fs.readFileSync(file, "utf8");
  for (const m of src.matchAll(tagRe)) {
    const tag = m[1].toLowerCase();
    const cm = /class\s*=\s*"([^"]*)"/i.exec(m[2]);
    const classes = cm ? cm[1].split(/\s+/).filter((c) => c && !c.includes("{")) : [];
    const primitive = PRIMITIVE_TAGS.includes(tag)
      ? `<${tag}>`
      : classes.find((c) => PRIMITIVE_CLASSES.includes(c));
    if (!primitive) continue;
    for (const c of classes) {
      if (c === primitive || PRIMITIVE_CLASSES.includes(c) || /^(qty-control--|icon-button--|button--|badge--|tabular)/.test(c)) continue;
      boundClasses.set(c, primitive);
    }
  }
}

const hasPrimitive = (sel) => {
  const tokens = sel.match(/[a-z][a-z0-9-]*|\.[a-zA-Z_][\w-]*/g) || [];
  return tokens.find((t) => PRIMITIVE_TAGS.includes(t) || (t.startsWith(".") && PRIMITIVE_CLASSES.includes(t.slice(1))));
};
const lastCompound = (sel) => sel.trim().split(/[\s>+~]+/).pop();

const violations = [];
const cssFiles = walk(path.join(themeDir, "assets", "sections"), ".css");
for (const file of cssFiles) {
  const css = fs.readFileSync(file, "utf8");
  const root = postcss.parse(css, { from: file });
  root.walkRules((rule) => {
    const props = [];
    rule.walkDecls((d) => {
      if (APPEARANCE.test(d.prop)) props.push(d.prop);
    });
    if (!props.length) return;
    for (const sel of rule.selectors) {
      // Contextual state rules (ancestor carries a data-* state, e.g. transparent header) are allowed.
      if (sel.slice(0, Math.max(0, sel.length - lastCompound(sel).length)).includes("[data-")) continue;
      const last = lastCompound(sel);
      const direct = hasPrimitive(last);
      const bound = [...boundClasses.keys()].find((c) => new RegExp(`\\.${c}(?![\\w-])`).test(last));
      if (!direct && !bound) continue;
      violations.push({
        file: path.relative(process.cwd(), file).replace(/\\/g, "/"),
        line: rule.source?.start?.line ?? 0,
        selector: sel.trim(),
        primitive: direct || boundClasses.get(bound),
        props: [...new Set(props)].join(", "),
      });
    }
  });
}

if (!violations.length) {
  console.log(`✅ [SHARED STYLES PASS] ${cssFiles.length} section/snippet CSS files - no shared primitive is restyled outside assets/base.css.`);
  process.exit(0);
}
for (const v of violations) {
  console.log(`❌ ${v.file}:${v.line}  ${v.selector}`);
  console.log(`   restyles shared ${v.primitive} (${v.props}) - move it to assets/base.css or add a shared modifier class.`);
}
console.log(`\n${violations.length} violation(s). Shared primitives are styled once in base.css; sections may only position them.`);
process.exit(1);
