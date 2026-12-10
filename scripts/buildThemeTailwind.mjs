#!/usr/bin/env node
/**
 * VENDORED from web-base `scripts/buildThemeTailwind.mjs`
 * (hieudt007/web-base, master b10cc93b69c18fd6d756f49759f3e77ed698c971, blob c36aef55d7d35a38c7f50c724ca34d49098d3447). Fetched 2026-12-10 via GitHub MCP.
 * Copied verbatim except this header and the import rewires noted below.
 * Standalone except npm deps tailwindcss (compile) and clean-css.
 * See src/vendor/README.md.
 */
/**
 * Build pre-compiled static Tailwind CSS bundle (`assets/tailwind.min.css`)
 * for Tailwind-authored base themes (e.g. `themes/_system/openc`),
 * eliminating 400KB+ runtime `tailwind.js` compiler from the browser.
 *
 * Usage:
 *   node scripts/buildThemeTailwind.mjs themes/_system/openc
 */
import fs from "node:fs";
import path from "node:path";
import { compile } from "tailwindcss";
import CleanCSS from "clean-css";

const THEME_CONFIG_CSS = `
@import "tailwindcss/theme.css";
@import "tailwindcss/utilities.css";

@theme {
  --color-bg: var(--color-background);
  --color-surface: var(--color-surface);
  --color-surface-hover: var(--color-surface-hover);
  --color-surface-active: var(--color-surface-active);
  --color-bubble: var(--color-bubble);
  --color-fg: var(--color-foreground);
  --color-fg-secondary: var(--color-foreground-secondary);
  --color-fg-muted: var(--color-foreground-muted);
  --color-primary: var(--color-primary);
  --color-primary-hover: var(--color-primary-hover);
  --color-primary-soft: var(--color-primary-soft);
  --color-primary-fg: var(--color-primary-foreground);
  --color-border: var(--color-border);
  --color-border-strong: var(--color-border-strong);
  --color-success: var(--color-success);
  --color-warning: var(--color-warning);
  --color-danger: var(--color-danger);
  --font-sans: var(--font-body-family);
  --font-heading: var(--font-heading-family);
  --radius-surface: var(--surface-radius);
  --radius-card: var(--card-radius);
  --radius-control: var(--control-radius);
  --radius-button: var(--button-radius);
  --aspect-product: var(--card-media-aspect);
  --shadow-soft: var(--shadow-soft);
  --shadow-card: var(--shadow-card);
  --shadow-composer: var(--shadow-composer);
  --shadow-popup: var(--shadow-popup);
  --container-container: var(--container-max-width);
  --container-narrow: var(--container-narrow-width);
}
`;

function collectSourceFiles(themeRoot) {
  const files = [];
  for (const sub of ["layout", "sections", "snippets", "templates"]) {
    const dir = path.join(themeRoot, sub);
    if (!fs.existsSync(dir)) continue;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith(".liquid")) {
        files.push(path.join(dir, entry.name));
      }
    }
  }
  const assetsDir = path.join(themeRoot, "assets");
  if (fs.existsSync(assetsDir)) {
    for (const entry of fs.readdirSync(assetsDir, { withFileTypes: true })) {
      if (
        entry.isFile() &&
        entry.name.endsWith(".js") &&
        entry.name !== "tailwind.js" &&
        entry.name !== "tailwind-config.js" &&
        !entry.name.endsWith(".min.js")
      ) {
        files.push(path.join(assetsDir, entry.name));
      }
    }
  }
  return files;
}

function extractCandidates(files) {
  const candidates = new Set();

  for (const file of files) {
    let raw = fs.readFileSync(file, "utf8");
    // Strip schema blocks so schema labels don't pollute candidates
    raw = raw.replace(/\{%-?\s*schema\s*-?%\}[\s\S]*?\{%-?\s*endschema\s*-?%\}/g, "");

    if (file.endsWith(".liquid")) {
      // Class attributes (strip {{ }} and {% %})
      for (const m of raw.matchAll(/class=(["'])([\s\S]*?)\1/g)) {
        const cleaned = m[2].replace(/\{\{[\s\S]*?\}\}|\{%[\s\S]*?%\}/g, " ");
        for (const tok of cleaned.split(/\s+/)) {
          if (tok) candidates.add(tok);
        }
      }
      // Liquid string assignments/conditionals inside {% %} (e.g. 'hidden md:block', 'sm:grid-cols-3')
      for (const tag of raw.matchAll(/\{%[\s\S]*?%\}/g)) {
        for (const str of tag[0].matchAll(/(['"])([^'"\n]+)\1/g)) {
          for (const tok of str[2].split(/\s+/)) {
            if (tok && /^[!a-z0-9_:/\[\].-]+$/i.test(tok)) candidates.add(tok);
          }
        }
      }
    } else if (file.endsWith(".js")) {
      // Static template HTML strings inside JS plugins
      for (const m of raw.matchAll(/class=(["'`])([\s\S]*?)\1/g)) {
        const cleaned = m[2].replace(/\$\{[\s\S]*?\}/g, " ");
        for (const tok of cleaned.split(/\s+/)) {
          if (tok) candidates.add(tok);
        }
      }
    }
  }

  return [...candidates].sort();
}

async function main() {
  const themeArg = process.argv[2] || "themes/_system/openc";
  const themeRoot = path.resolve(process.cwd(), themeArg);
  if (path.basename(themeRoot) !== "openc") {
    console.error("❌ Tailwind chi danh cho theme openc. Cac theme khac viet CSS thuan (assets/base.css + tokens.css).");
    process.exit(1);
  }
  if (!fs.existsSync(themeRoot)) {
    console.error(`❌ Theme directory not found: ${themeRoot}`);
    process.exit(1);
  }

  const twPkgDir = path.resolve(process.cwd(), "node_modules/tailwindcss");
  const files = collectSourceFiles(themeRoot);
  const candidates = extractCandidates(files);

  const compiler = await compile(THEME_CONFIG_CSS, {
    base: twPkgDir,
    loadStylesheet: async (id, currentBase) => {
      if (id === "tailwindcss" || id === "tailwindcss/index.css") {
        const p = path.join(twPkgDir, "index.css");
        return { content: fs.readFileSync(p, "utf8"), base: path.dirname(p) };
      }
      if (id.startsWith("tailwindcss/")) {
        const rel = id.slice("tailwindcss/".length);
        const p = path.join(twPkgDir, rel);
        return { content: fs.readFileSync(p, "utf8"), base: path.dirname(p) };
      }
      const resolved = path.resolve(currentBase, id);
      if (fs.existsSync(resolved)) {
        return { content: fs.readFileSync(resolved, "utf8"), base: path.dirname(resolved) };
      }
      return { content: "", base: currentBase };
    },
  });

  const compiled = compiler.build(candidates);
  const minified = new CleanCSS({ level: 1 }).minify(compiled);
  if (minified.errors.length > 0) {
    console.error("❌ CleanCSS errors:", minified.errors);
    process.exit(1);
  }

  const outPath = path.join(themeRoot, "assets", "tailwind.min.css");
  const banner = "/* Pre-compiled Tailwind CSS (Zero runtime JS, Preflight disabled; tokens mapped to tokens.css) */\n";
  fs.writeFileSync(outPath, banner + minified.styles + "\n", "utf8");

  const sizeKb = (Buffer.byteLength(minified.styles, "utf8") / 1024).toFixed(1);
  console.log(`✅ Compiled ${candidates.length} candidate tokens across ${files.length} files -> ${path.relative(process.cwd(), outPath)} (${sizeKb} KB)`);
}

main().catch((err) => {
  console.error("❌ buildThemeTailwind error:", err);
  process.exit(1);
});
