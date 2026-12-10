/**
 * VENDORED from web-base `scripts/inject-section-css-links.mjs`
 * (hieudt007/web-base, master b10cc93b69c18fd6d756f49759f3e77ed698c971, blob 056f9c616ee3825d16c4738607affa318c5e2a73). Fetched 2026-12-10 via GitHub MCP.
 * Copied verbatim except this header and the import rewires noted below.
 * Standalone (node only).
 * See src/vendor/README.md.
 */
// Per-section stylesheet loading (Shopify OS 2.0 style): prepend
// {{ 'sections/<name>.css' | asset_url | stylesheet_tag }} to every section/snippet that has a paired CSS file.
// Usage: node scripts/inject-section-css-links.mjs themes/_system/<slug>
import fs from "node:fs";
import path from "node:path";
const root = process.argv[2];
if (!root) { console.error("usage: node scripts/inject-section-css-links.mjs <themeDir>"); process.exit(1); }
let added = 0;
for (const [dir, prefix] of [["sections", ""], ["snippets", "snippet-"]]) {
  const d = path.join(root, dir);
  for (const f of fs.readdirSync(d).filter((x) => x.endsWith(".liquid"))) {
    const name = f.replace(/\.liquid$/, "");
    const css = `sections/${prefix}${name}.css`;
    if (!fs.existsSync(path.join(root, "assets", css))) continue;
    const p = path.join(d, f);
    const src = fs.readFileSync(p, "utf8");
    const tag = `{{ '${css}' | asset_url | stylesheet_tag }}`;
    if (src.includes(tag)) continue;
    fs.writeFileSync(p, tag + "\n" + src);
    added++;
  }
}
console.log(`linked ${added} files`);
