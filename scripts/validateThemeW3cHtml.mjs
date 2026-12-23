#!/usr/bin/env node
/**
 * W3C HTML5 & ARIA Static Validator for Liquid themes.
 *
 * Parses layout/sections/snippets/*.liquid (after neutralizing Liquid tags/outputs)
 * with jsdom to catch W3C structural & accessibility violations offline:
 *   1. Nested interactive elements (<a> inside <a>/<button>, <button> inside <a>/<button>)
 *   2. <img> missing alt attribute (alt="" is allowed for decorative images)
 *   3. Duplicate static id attributes within the same file
 *   4. Interactive <button> / <a> without accessible name (text, aria-label, aria-labelledby, title)
 *   5. role="tablist" static aria-selected="true" > 1
 *   6. layout/theme.liquid missing <!DOCTYPE html> or <html lang=...>
 */
import fs from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";

const themeArg = process.argv[2];
if (!themeArg) {
  console.error("Usage: node scripts/validateThemeW3cHtml.mjs <theme-dir>");
  process.exit(1);
}
const themeDir = path.resolve(themeArg);
if (!fs.existsSync(themeDir)) {
  console.error(`Theme directory not found: ${themeDir}`);
  process.exit(1);
}

const LIQUID_DIRS = ["layout", "sections", "snippets", "templates"];

function collectLiquidFiles(rootDir) {
  const out = [];
  for (const sub of LIQUID_DIRS) {
    const dir = path.join(rootDir, sub);
    if (!fs.existsSync(dir)) continue;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        for (const child of fs.readdirSync(full, { withFileTypes: true })) {
          if (child.isFile() && child.name.endsWith(".liquid")) {
            out.push(path.join(full, child.name));
          }
        }
      } else if (entry.isFile() && entry.name.endsWith(".liquid")) {
        out.push(full);
      }
    }
  }
  return out.sort();
}

function stripLiquidForDom(src) {
  // Remove {% schema %}...{% endschema %} and {% style %}...{% endstyle %} / {% comment %}...{% endcomment %}
  let s = src
    .replace(/\{%-?\s*schema\s*-?%\}[\s\S]*?\{%-?\s*endschema\s*-?%\}/g, "")
    .replace(/\{%-?\s*comment\s*-?%\}[\s\S]*?\{%-?\s*endcomment\s*-?%\}/g, "");
  // Keep {% render 'icon' ... %} as a marker span so icon-only buttons are detectable
  s = s.replace(/\{%-?\s*render\s+['"]icon['"][^%]*%\}/g, '<span data-liquid-icon="1"></span>');
  // Replace remaining {{ ... }} outputs inside attributes or text with safe placeholder
  s = s.replace(/\{\{[\s\S]*?\}\}/g, "LIQUID_EXPR");
  // Replace {% ... %} control tags with empty string
  s = s.replace(/\{%[\s\S]*?%\}/g, "");
  return s;
}

const files = collectLiquidFiles(themeDir);
const errors = [];

for (const file of files) {
  const rel = path.relative(themeDir, file).replace(/\\/g, "/");
  const raw = fs.readFileSync(file, "utf8");

  if (rel === "layout/theme.liquid") {
    if (!/<!doctype\s+html>/i.test(raw)) {
      errors.push(`${rel}: missing <!DOCTYPE html> declaration`);
    }
    if (!/<html[^>]*\blang\s*=/i.test(raw)) {
      errors.push(`${rel}: <html> missing lang attribute`);
    }
  }

  const sanitized = stripLiquidForDom(raw);
  const isFullDoc = rel.startsWith("layout/");
  const dom = new JSDOM(isFullDoc ? sanitized : `<!DOCTYPE html><body>${sanitized}</body>`);
  const doc = dom.window.document;
  const root = isFullDoc ? doc : doc.body;

  // 1. Nested interactive elements
  for (const el of root.querySelectorAll("a a, a button, button a, button button")) {
    errors.push(`${rel}: nested interactive <${el.tagName.toLowerCase()}> inside <${el.parentElement?.closest("a, button")?.tagName.toLowerCase()}>`);
  }

  // 2. <img> missing alt
  for (const img of root.querySelectorAll("img")) {
    if (!img.hasAttribute("alt")) {
      const srcHint = img.getAttribute("src") || "";
      errors.push(`${rel}: <img> missing alt attribute (${srcHint.slice(0, 60)})`);
    }
  }

  // 3. Duplicate static id (skip dynamic LIQUID_EXPR ids and {% if/else %} branches)
  if (!/\{%-?\s*(if|elsif|else|case|unless)\b/.test(raw)) {
    const seenIds = new Set();
    for (const el of root.querySelectorAll("[id]")) {
      const id = (el.getAttribute("id") || "").trim();
      if (!id || id.includes("LIQUID_EXPR")) continue;
      if (seenIds.has(id)) {
        errors.push(`${rel}: duplicate static id="${id}"`);
      }
      seenIds.add(id);
    }
  }

  // 4. Icon-only <button> / <a> without accessible name
  for (const el of root.querySelectorAll("button, a")) {
    const hasAria =
      el.hasAttribute("aria-label") ||
      el.hasAttribute("aria-labelledby") ||
      el.hasAttribute("title");
    if (hasAria) continue;
    const text = (el.textContent || "").replace(/\s+/g, "").trim();
    const imgWithAlt = el.querySelector("img[alt]:not([alt=''])");
    if (!text && !imgWithAlt) {
      const cls = el.getAttribute("class") || el.tagName.toLowerCase();
      errors.push(`${rel}: <${el.tagName.toLowerCase()} class="${cls}"> missing accessible name (text or aria-label)`);
    }
  }

  // 5. Tablist static aria-selected="true" > 1 (outside conditional branches)
  if (!/\{%-?\s*(if|elsif|else|case|unless)\b/.test(raw)) {
    for (const tablist of root.querySelectorAll('[role="tablist"]')) {
      const selected = tablist.querySelectorAll('[role="tab"][aria-selected="true"]');
      if (selected.length > 1) {
        errors.push(`${rel}: [role="tablist"] has ${selected.length} static aria-selected="true" tabs`);
      }
    }
  }
}

console.log(`\n🔍 W3C HTML/ARIA Validator: đã quét ${files.length} file Liquid...`);
if (errors.length === 0) {
  console.log(`✅ TUYỆT VỜI: 100% file Liquid đạt chuẩn W3C HTML/ARIA cơ bản (0 vi phạm)!\n`);
  process.exit(0);
}

console.error(`\n❌ PHÁT HIỆN ${errors.length} VI PHẠM W3C HTML/ARIA:`);
for (const err of errors.slice(0, 30)) {
  console.error(`  • ${err}`);
}
if (errors.length > 30) {
  console.error(`  ... và ${errors.length - 30} lỗi khác.`);
}
process.exit(1);
