// Shared contract-header generation: turn any openc section into a
// contract-only section. The header (Liquid comment) lists everything the
// machine contract requires — variables, content settings, JS/plugin
// hooks, custom elements, ids, API endpoints, locale keys — and the body
// is a minimal placeholder that merely touches those hooks/settings so
// validators pass. DOM/CSS are deliberately absent: the agent codes them
// from the reference site, not from an openc sample layout.
//
// Presentation settings (color_scheme, motion, reveal, hover, layout,
// columns, alignment, font, radius, ...) are dropped: design tokens live
// once in config/settings_schema.json, effects live in code.

import { readFileSync } from "node:fs";
import { basename } from "node:path";

export const PRESENTATION_TYPES = new Set([
  "color", "color_scheme", "color_scheme_group", "font_picker", "range",
  "header", "paragraph",
]);

const PRESENTATION_ID_RE =
  /(^|_)(color|colors|scheme|layout|motion|reveal|hover|alignment|align|columns|column|spacing|padding|margin|font|radius|ratio|position|display|style|width|height|size|sticky_header_type|menu_type|image_position|text_position|overlay_opacity|animation|effect|variant_style|card_style|button_style)(_|$)/;

export function isPresentationSetting(s) {
  if (!s || !s.id) return true;
  if (PRESENTATION_TYPES.has(s.type)) return true;
  if (PRESENTATION_ID_RE.test(s.id)) return true;
  return false;
}

export function contentSettings(list) {
  return (Array.isArray(list) ? list : []).filter((s) => !isPresentationSetting(s));
}

const ROOTS = [
  "product", "collection", "collections", "all_products", "cart", "shop",
  "section", "block", "settings", "routes", "request", "template",
  "customer", "product_reviews", "search", "blog", "article", "page", "pages", "linklists",
  "localization", "recommendations", "active_plugins", "paginate",
  "canonical_url", "page_title", "page_description", "content_for_layout",
  "content_for_header", "gift_card", "order", "checkout", "form",
  "current_tags", "current_page", "handle", "metaobjects",
];

const uniq = (a) => [...new Set(a)].sort();

// Layout-level globals injected from template JSON (see
// src/theme-dev/liquid.ts renderThemePage): they have no dotted root, so
// the variable regex below would miss them. minimal_menu /
// footer_minimal_menu are snippet render params for footer-minimal.
const STANDALONE_VARIABLES = [
  "header_variant", "footer_variant", "is_focused_layout", "layout_mode",
  "minimal_menu", "footer_minimal_menu",
];

// Templates that must use minimal chrome (focused pages + landing).
// The layout owns the switch: variant "minimal" renders the
// header-minimal/footer-minimal snippet INSTEAD of the header/footer
// section group, "none" renders nothing, anything else the full group.
export const MINIMAL_CHROME_TEMPLATES = [
  "checkout", "customers/login", "customers/account", "customers/order",
  "order-confirmation", "product.landing",
];

const MINIMAL_CHROME_NOTE =
  `Chrome variant contract: template JSON header_variant/footer_variant = "minimal" on ${MINIMAL_CHROME_TEMPLATES.join(", ")}. ` +
  "Layout owns the switch (header_variant/footer_variant/is_focused_layout/layout_mode globals): " +
  '"minimal" renders the minimal snippet instead of the section group, "none" renders nothing, otherwise the full group.';

// Extra contract for the chrome files so regenerating a header never
// drops the minimal variant. Keyed by file basename.
export function chromeContractExtra(file) {
  switch (basename(file)) {
    case "header.liquid":
      return {
        variables: ["header_variant", "is_focused_layout", "layout_mode"],
        renders: ["header-minimal"],
        notes: [
          MINIMAL_CHROME_NOTE,
          "This section is the STANDARD header only (inside header-group with announcement-bar). Do not duplicate minimal DOM here; code snippets/header-minimal.liquid (data-header-minimal, data-cart-count, data-drawer-open) for focused pages.",
        ],
        bodyLines: [
          "  {%- if header_variant == 'minimal' -%}{% render 'header-minimal' %}{%- endif -%}",
        ],
      };
    case "footer.liquid":
      return {
        variables: ["footer_variant", "is_focused_layout", "layout_mode"],
        renders: ["footer-minimal"],
        notes: [
          MINIMAL_CHROME_NOTE,
          "This section is the STANDARD footer only (inside footer-group). Minimal pages render snippets/footer-minimal.liquid (data-footer-minimal) with minimal_menu: section.settings.minimal_menu; do not duplicate minimal DOM here.",
        ],
        bodyLines: [
          "  {%- if footer_variant == 'minimal' -%}{% render 'footer-minimal', minimal_menu: section.settings.minimal_menu %}{%- endif -%}",
        ],
      };
    case "header-minimal.liquid":
      return {
        variables: ["header_variant", "is_focused_layout", "layout_mode"],
        notes: [
          MINIMAL_CHROME_NOTE,
          "Rendered by layout INSTEAD of header-group when header_variant == 'minimal': back link, centered logo (shop.name), cart/secure affordance. Keep data-header-minimal, data-cart-count, data-drawer-open hooks.",
        ],
      };
    case "footer-minimal.liquid":
      return {
        variables: ["footer_variant", "is_focused_layout", "layout_mode", "minimal_menu", "footer_minimal_menu"],
        notes: [
          MINIMAL_CHROME_NOTE,
          "Rendered by layout INSTEAD of footer-group when footer_variant == 'minimal', with minimal_menu param (link_list handle or menu object; fall back to linklists['footer']). Keep data-footer-minimal hook.",
        ],
      };
    case "main-checkout.liquid":
      return {
        hooks: ["data-sheet-select"],
        apis: ["GET /api/address-autocomplete?input=", "GET /api/cart", "GET /api/cart/fulfillment-methods?country=", "GET /api/provinces?country=", "GET /api/cart/payment-methods", "GET /api/cart/coupons", "GET /api/cart/shipping-preview?fulfillmentMethod=&province=&subtotal=", "POST /api/cart/apply-coupon", "POST /cart/checkout", "POST /api/cart/clear"],
        notes: [
          "GET /api/address-autocomplete?input= -> {predictions:[{description, compound?:{province}}]}; called from 2 characters, 260ms debounce",
          "GET /api/cart -> {items[], items_subtotal_price, total_price, total_discount, coupon_code}",
          "GET /api/provinces?country= -> {provinces:[string]}; fetched when the country field changes. Empty or Vietnam -> VN list; other countries -> [] and the province field is hidden",
          "GET /api/cart/fulfillment-methods?country= -> {methods:[\"delivery\"|\"pickup\"], provinces:[string], stores:[{id,name,address}]}",
          "GET /api/cart/payment-methods -> {methods:[{method,title,...}]}",
          "GET /api/cart/coupons -> {coupons:[{code,discountType,discountValue,minOrderTotal}]}",
          "GET /api/cart/shipping-preview?fulfillmentMethod=&province=&subtotal= -> {shippingFee}",
          "POST /api/cart/apply-coupon -> body {code, subtotal}; returns {ok, discountAmount?, error?}",
          "POST /cart/checkout -> returns {redirectUrl?, orderId?}",
          "POST /api/cart/clear -> called after a successful checkout",
          "Known gap: the web-base backend returns fulfillment `methods` as objects ({method, enabled}) and sends no provinces/stores. The shapes above are what plugin-checkout.js reads (and what theme preview returns).",
          "data-sheet-select on a <select>: phones (<=56.25rem) open it as the searchable bottom sheet #SelectSheet (select-sheet.js; data-picksheet-title, data-picksheet-search, data-picksheet-list, data-picksheet-empty).",
        ],
      };
    default:
      return {};
  }
}

export function parseSection(file) {
  const src = readFileSync(file, "utf8");
  const schemaMatch = src.match(/\{%-?\s*schema\s*-?%\}([\s\S]*?)\{%-?\s*endschema\s*-?%\}/);
  let schema = null;
  if (schemaMatch) {
    try { schema = JSON.parse(schemaMatch[1]); } catch { schema = null; }
  }
  const body = src
    .replace(/\{%-?\s*schema\s*-?%\}[\s\S]*?\{%-?\s*endschema\s*-?%\}/, "")
    .replace(/\{%-?\s*comment\s*-?%\}[\s\S]*?\{%-?\s*endcomment\s*-?%\}/g, "");

  const vars = [];
  const varRe = new RegExp(`\\b(${ROOTS.join("|")})((?:\\.[a-zA-Z_]\\w*)+)`, "g");
  for (const m of body.matchAll(varRe)) {
    const full = m[1] + m[2];
    if (/^(section|block)\.settings\./.test(full)) continue;
    if (full.startsWith("settings.")) continue; // global tokens, listed once
    vars.push(full);
  }
  const hooks = [];
  for (const m of body.matchAll(/\b(data-[a-zA-Z0-9-]+)/g)) hooks.push(m[1]);
  const elements = [];
  for (const m of body.matchAll(/<([a-z][a-z0-9]*-[a-z0-9-]+)[\s>]/g)) elements.push(m[1]);
  const ids = [];
  for (const m of body.matchAll(/\bid="([^"{]+)"/g)) ids.push(m[1]);
  const apis = [];
  for (const m of body.matchAll(/["'`](\/(?:api|cart|search|contact|account|checkout|products|collections)[^"'` ]*)["'`]/g)) {
    apis.push(m[1].replace(/\{\{[^}]*\}\}/g, ":param"));
  }
  const locales = [];
  for (const m of body.matchAll(/['"]([a-zA-Z][\w.-]*)['"]\s*\|\s*t\b/g)) locales.push(m[1]);
  for (const m of body.matchAll(/\bt:([a-zA-Z][\w.-]*)/g)) locales.push(m[1]);
  const locals = [];
  for (const m of body.matchAll(/\{%-?\s*(?:assign|capture)\s+([a-zA-Z_]\w*)/g)) locals.push(m[1]);
  const renders = [];
  for (const m of body.matchAll(/\{%-?\s*render\s+['"]([^'"]+)['"]/g)) renders.push(m[1]);
  // Render param names (minimal_menu: ...) are writes, not reads.
  const bodyNoRender = body
    .replace(/\{%-?\s*render\b[\s\S]*?-?%\}/g, "")
    .replace(/data-contract-(?:section|setting|block-setting)="[^"]*"/g, "");
  for (const name of STANDALONE_VARIABLES) {
    if (locals.includes(name)) continue;
    if (new RegExp(`(?<![\\w.])${name}\\b`).test(bodyNoRender)) vars.push(name);
  }

  return {
    file: basename(file),
    name: schema?.name || basename(file, ".liquid"),
    schema,
    variables: uniq(vars),
    hooks: uniq(hooks),
    customElements: uniq(elements),
    ids: uniq(ids),
    apiEndpoints: uniq(apis),
    localeKeys: uniq(locales),
    renders: uniq(renders),
    locals: uniq(locals),
  };
}

function cleanSchema(schema, fallbackName) {
  const out = { name: schema?.name || fallbackName };
  if (schema?.tag) out.tag = schema.tag;
  if (schema?.class) out.class = schema.class;
  out.settings = contentSettings(schema?.settings);
  const blocks = (schema?.blocks || [])
    .filter((b) => b && b.type && b.type !== "@app")
    .map((b) => ({ type: b.type, name: b.name || b.type, settings: contentSettings(b.settings) }));
  if (blocks.length) out.blocks = blocks;
  if (schema?.enabled_on) out.enabled_on = schema.enabled_on;
  // Preset with content settings only, so the section stays addable.
  const presetSettings = {};
  for (const s of out.settings) if (s.default !== undefined) presetSettings[s.id] = s.default;
  out.presets = [{ name: out.name, settings: presetSettings }];
  return out;
}

export function renderContractSection(parsed, extra = {}) {
  const hooks = uniq([...parsed.hooks, ...(extra.hooks || [])]);
  const elements = uniq([...parsed.customElements, ...(extra.elements || [])]);
  const variables = uniq([...parsed.variables, ...(extra.variables || [])]);
  const renders = uniq([...(parsed.renders || []), ...(extra.renders || [])]);
  const schema = cleanSchema(parsed.schema, parsed.name);
  const lines = [];
  const list = (label, items) => {
    lines.push(`  ${label} (${items.length}): ${items.length ? items.join(", ") : "-"}`);
  };
  lines.push("{% comment %}");
  lines.push(`  CONTRACT-HEADER SECTION: ${parsed.file} (${schema.name})`);
  lines.push("  DOM/CSS intentionally absent. Code them from the reference site.");
  lines.push("  Keep: variables, content settings, hooks, custom elements, ids, API, locale keys.");
  lines.push("  Design tokens: global config/settings_schema.json only. No per-section");
  lines.push("  color/motion/layout schema; effects live in code per reference.");
  lines.push("  JS: plugin-core hooks shipped with skeleton (base-core + plugin-*.js), do not rewrite core JS.");
  for (const note of extra.notes || []) lines.push(`  ${note}`);
  if (hooks.includes("data-require-login")) {
    lines.push("  Sign-in: `product_reviews.require_login` (shop setting) puts data-require-login on <product-reviews>;");
    lines.push("  plugin-reviews.js then sends guests to /account/login?return_to=... Do not test `customer` in Liquid (page cache).");
  }
  list("Liquid variables", variables);
  list("Local assigns in source", parsed.locals || []);
  list("Content settings", schema.settings.map((s) => `${s.id}[${s.type}]`));
  for (const b of schema.blocks || []) {
    list(`Block ${b.type}`, b.settings.map((s) => `${s.id}[${s.type}]`));
  }
  list("data-* hooks", hooks);
  list("Custom elements", elements);
  list("IDs to emit", parsed.ids);
  list("API endpoints", extra.apis || parsed.apiEndpoints);
  list("Locale keys", parsed.localeKeys);
  list("Snippets rendered by source", renders);
  lines.push("{% endcomment %}");

  const hookAttrs = hooks.map((h) => `${h}=""`).join(" ");
  lines.push(`<div data-contract-section="${parsed.file.replace(/\.liquid$/, "")}"${hookAttrs ? " " + hookAttrs : ""}>`);
  for (const el of elements) lines.push(`  <${el}></${el}>`);
  for (const s of schema.settings) {
    lines.push(`  {%- if section.settings.${s.id} -%}<span data-contract-setting="${s.id}"></span>{%- endif -%}`);
  }
  if ((schema.blocks || []).length) {
    lines.push("  {%- for block in section.blocks -%}");
    lines.push("    <div {{ block.shopify_attributes }}>");
    const seen = new Set();
    for (const b of schema.blocks) {
      for (const s of b.settings) {
        if (seen.has(s.id)) continue;
        seen.add(s.id);
        lines.push(`      {%- if block.settings.${s.id} -%}<span data-contract-block-setting="${s.id}"></span>{%- endif -%}`);
      }
    }
    lines.push("    </div>");
    lines.push("  {%- endfor -%}");
  }
  // Touch required variables so contract checks see real references.
  variables.slice(0, 120).forEach((v, i) => {
    lines.push(`  {%- assign _contract_${i} = ${v} -%}`);
  });
  for (const line of extra.bodyLines || []) lines.push(line);
  lines.push("</div>");
  if (extra.noSchema) { lines.push(""); return { source: lines.join("\n"), schema }; }
  lines.push("");
  lines.push("{% schema %}");
  lines.push(JSON.stringify(schema, null, 2));
  lines.push("{% endschema %}");
  lines.push("");
  return { source: lines.join("\n"), schema };
}
