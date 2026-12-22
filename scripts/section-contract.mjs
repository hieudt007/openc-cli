#!/usr/bin/env node
// List the machine contract of one section (or every section in a theme):
// Liquid variables, schema settings/blocks, data-* hooks, custom elements,
// ids/classes JS or E2E may depend on, API endpoints and locale keys.
// Purpose: an agent redesigns the DOM from scratch with confidence — this
// list is what must survive, everything else (markup, classes, layout)
// is free to be demolished and rewritten.
//
// Usage:
//   node scripts/section-contract.mjs <section.liquid>
//   node scripts/section-contract.mjs <theme-dir> [--section <name>]
//   node scripts/section-contract.mjs <path> --json
//
// Exit 0 always on readable input; 2 on bad usage/missing path.

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, join, resolve } from "node:path";

const args = process.argv.slice(2);
const jsonOut = args.includes("--json");
const secIdx = args.indexOf("--section");
const onlySection = secIdx >= 0 ? args[secIdx + 1] : null;
const target = args.find((a, i) => !a.startsWith("--") && (secIdx < 0 || i !== secIdx + 1));
if (!target) {
  console.error("usage: node scripts/section-contract.mjs <section.liquid|theme-dir> [--section <name>] [--json]");
  process.exit(2);
}
const targetPath = resolve(target);
if (!existsSync(targetPath)) {
  console.error(`not found: ${targetPath}`);
  process.exit(2);
}

// Liquid root objects provided by the engine/CLI contract.
const ROOTS = [
  "product", "collection", "collections", "all_products", "cart", "shop",
  "section", "block", "settings", "routes", "request", "template",
  "customer", "search", "blog", "article", "page", "pages", "linklists",
  "localization", "recommendations", "active_plugins", "paginate",
  "canonical_url", "page_title", "page_description", "content_for_layout",
  "content_for_header", "gift_card", "order", "checkout", "form",
  "current_tags", "current_page", "handle", "metaobjects",
];

// Layout-level globals injected from template JSON (header/footer
// minimal chrome switch) + footer-minimal render params: no dotted root.
const STANDALONE_VARIABLES = [
  "header_variant", "footer_variant", "is_focused_layout", "layout_mode",
  "minimal_menu", "footer_minimal_menu",
];

function uniqSorted(arr) {
  return [...new Set(arr)].sort();
}

function parseSchema(src) {
  const m = src.match(/\{%-?\s*schema\s*-?%\}([\s\S]*?)\{%-?\s*endschema\s*-?%\}/);
  if (!m) return null;
  try {
    return JSON.parse(m[1]);
  } catch {
    return { __unparseable: true };
  }
}

function settingsOf(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((s) => s && s.id)
    .map((s) => ({ id: s.id, type: s.type || "?", label: s.label || "" }));
}

function contractOf(file) {
  const src = readFileSync(file, "utf8");
  const schema = parseSchema(src);
  const body = src
    .replace(/\{%-?\s*schema\s*-?%\}[\s\S]*?\{%-?\s*endschema\s*-?%\}/, "")
    .replace(/\{%-?\s*comment\s*-?%\}[\s\S]*?\{%-?\s*endcomment\s*-?%\}/g, "");

  // Liquid variables: root.field(.field)* — skip section.settings/block.settings
  // (reported via schema) but keep section.id / block.id style usage.
  const vars = [];
  const varRe = new RegExp(`\\b(${ROOTS.join("|")})((?:\\.[a-zA-Z_]\\w*)+)`, "g");
  for (const m of body.matchAll(varRe)) {
    const full = m[1] + m[2];
    if (/^(section|block)\.settings\./.test(full)) continue;
    vars.push(full);
  }
  const locals = [];
  for (const m of body.matchAll(/\{%-?\s*(?:assign|capture)\s+([a-zA-Z_]\w*)/g)) locals.push(m[1]);
  // Render param names (minimal_menu: ...) are writes, not reads.
  const bodyNoRender = body
    .replace(/\{%-?\s*render\b[\s\S]*?-?%\}/g, "")
    .replace(/data-contract-(?:section|setting|block-setting)="[^"]*"/g, "");
  for (const name of STANDALONE_VARIABLES) {
    if (locals.includes(name)) continue;
    if (new RegExp(`(?<![\\w.])${name}\\b`).test(bodyNoRender)) vars.push(name);
  }
  // Bare roots used without a field (e.g. {% if customer %})
  const bareRoots = ROOTS.filter((r) =>
    new RegExp(`\\b${r}\\b`).test(body) && !vars.some((v) => v.startsWith(r + "."))
  );

  // data-* hooks (attribute names, with example value when static)
  const hooks = [];
  for (const m of body.matchAll(/\b(data-[a-zA-Z0-9-]+)(?:\s*=\s*"([^"{]*)")?/g)) {
    hooks.push(m[2] ? `${m[1]}="${m[2]}"` : m[1]);
  }

  // Custom elements: <foo-bar ...>
  const elements = [];
  for (const m of body.matchAll(/<([a-z][a-z0-9]*-[a-z0-9-]+)[\s>]/g)) elements.push(m[1]);

  // ids (static + Liquid-templated patterns)
  const ids = [];
  for (const m of body.matchAll(/\bid="([^"]+)"/g)) ids.push(m[1]);

  // Classes that look like JS/E2E anchors (js-*, *-trigger, drawer/modal ids in class form)
  const classes = [];
  for (const m of body.matchAll(/\bclass="([^"{]+)"/g)) {
    for (const c of m[1].split(/\s+/)) {
      if (/^(js-|is-|has-)/.test(c) || /(trigger|drawer|modal|overlay|popup)$/.test(c)) classes.push(c);
    }
  }

  // API endpoints: fetch/action/href to /api, /cart, /search/suggest, /contact...
  const apis = [];
  for (const m of body.matchAll(/["'`](\/(?:api|cart|search|contact|account|checkout|products|collections)[^"'` ]*)["'`]/g)) {
    apis.push(m[1].replace(/\{\{[^}]*\}\}/g, ":param"));
  }

  // Locale keys: 'key' | t  and  t:namespace.key style
  const locales = [];
  for (const m of body.matchAll(/['"]([a-zA-Z][\w.-]*)['"]\s*\|\s*t\b/g)) locales.push(m[1]);
  for (const m of body.matchAll(/\bt:([a-zA-Z][\w.-]*)/g)) locales.push(m[1]);

  // Rendered snippets + icons
  const renders = [];
  for (const m of body.matchAll(/\{%-?\s*render\s+['"]([^'"]+)['"]/g)) renders.push(m[1]);
  const icons = [];
  for (const m of body.matchAll(/\{%-?\s*icon\s+['"]([^'"]+)['"]/g)) icons.push(m[1]);

  // Form types / section_id endpoints (quick-view style)
  const forms = [];
  for (const m of body.matchAll(/\{%-?\s*form\s+['"]([^'"]+)['"]/g)) forms.push(m[1]);

  return {
    file: basename(file),
    name: schema?.name || null,
    variables: uniqSorted(vars),
    bareRoots: uniqSorted(bareRoots),
    settings: schema ? settingsOf(schema.settings) : [],
    blocks: (schema?.blocks || []).map((b) => ({
      type: b.type,
      name: b.name || "",
      settings: settingsOf(b.settings),
    })),
    presets: (schema?.presets || []).map((p) => p.name).filter(Boolean),
    enabledOn: schema?.enabled_on || null,
    hooks: uniqSorted(hooks),
    customElements: uniqSorted(elements),
    ids: uniqSorted(ids),
    anchorClasses: uniqSorted(classes),
    apiEndpoints: uniqSorted(apis),
    localeKeys: uniqSorted(locales),
    renders: uniqSorted(renders),
    icons: uniqSorted(icons),
    forms: uniqSorted(forms),
  };
}

let files = [];
if (statSync(targetPath).isDirectory()) {
  const secDir = join(targetPath, "sections");
  const dir = existsSync(secDir) ? secDir : targetPath;
  files = readdirSync(dir)
    .filter((f) => f.endsWith(".liquid"))
    .filter((f) => !onlySection || f === `${onlySection}.liquid` || f === onlySection)
    .sort()
    .map((f) => join(dir, f));
  if (!files.length) {
    console.error(`no .liquid sections found under ${dir}`);
    process.exit(2);
  }
} else {
  files = [targetPath];
}

const results = files.map(contractOf);

if (jsonOut) {
  console.log(JSON.stringify(results.length === 1 ? results[0] : results, null, 2));
  process.exit(0);
}

for (const r of results) {
  console.log(`\n=== ${r.file}${r.name ? ` — ${r.name}` : ""} ===`);
  const line = (label, items) => {
    if (items.length) console.log(`${label} (${items.length}): ${items.join(", ")}`);
  };
  line("Liquid variables", r.variables);
  line("Bare roots", r.bareRoots);
  if (r.settings.length) {
    console.log(`Settings (${r.settings.length}):`);
    for (const s of r.settings) console.log(`  - ${s.id} [${s.type}]${s.label ? ` ${s.label}` : ""}`);
  }
  for (const b of r.blocks) {
    console.log(`Block ${b.type}${b.name ? ` (${b.name})` : ""}: ${b.settings.map((s) => `${s.id}[${s.type}]`).join(", ") || "(no settings)"}`);
  }
  line("Presets", r.presets);
  if (r.enabledOn) console.log(`enabled_on: ${JSON.stringify(r.enabledOn)}`);
  line("data-* hooks", r.hooks);
  line("Custom elements", r.customElements);
  line("IDs", r.ids);
  line("Anchor classes", r.anchorClasses);
  line("API endpoints", r.apiEndpoints);
  line("Locale keys", r.localeKeys);
  line("Renders", r.renders);
  line("Icons", r.icons);
  line("Forms", r.forms);
  console.log("Keep: variables + hooks + custom elements + ids + API + locale keys. Free: DOM, classes, layout, section name.");
}
