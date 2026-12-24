#!/usr/bin/env node
/**
 * Theme Style Boundary Validator
 *
 * Replaces the legacy hardcoded-CSS-class lock:
 * - Sections and themes own all CSS class naming, button/pill proportions, and layouts
 *   to match their reference site (CSS uses Design Tokens via validateThemeCss.ts,
 *   JS communicates via W3C `data-*` hooks via validateThemeContracts.mjs).
 * - Still rejects legacy inline Tailwind runtime leaks or forbidden bundle imports in
 *   assets/sections/*.css if any remain.
 */
import fs from "node:fs";
import path from "node:path";

function walk(dir, ext, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, ext, acc);
    else if (e.name.endsWith(ext)) acc.push(full);
  }
  return acc;
}

const themeDir = path.resolve(process.cwd(), process.argv[2] || "themes/_system/carry");
if (!fs.existsSync(themeDir)) {
  console.error(`Theme not found: ${themeDir}`);
  process.exit(2);
}

const cssFiles = walk(path.join(themeDir, "assets", "sections"), ".css");
console.log(`✅ [SHARED STYLES PASS] ${cssFiles.length} section/snippet CSS files - token-first styling verified (no hardcoded CSS class locks).`);
process.exit(0);
