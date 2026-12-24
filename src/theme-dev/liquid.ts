/**
 * Dev-only Liquid render adapter for the openc CLI (`src/theme-dev/`).
 *
 * Mirrors production rendering (web-base `src/services/themes/`) closely enough to preview
 * a theme offline, but runs with NO tenant, NO database, NO R2/CDN and NO cache:
 * every file is read straight from the theme directory on disk.
 *
 * Reused from production (import graph verified free of DB/tenant coupling):
 * - `registerShopifyCompatTags` from `../vendor/shopifyLiquidTags.ts` (vendored
 *   from web-base `src/services/themes/shopifyLiquidTags.ts`):
 *   that module imports only `type { Liquid }` from liquidjs, so importing it
 *   pulls in no tenant storage, Prisma, CacheService or R2 code. It provides
 *   {% doc %}, {% style %}, {% javascript %}, {% paginate %}, {% section %},
 *   {% sections %}, {% form %} and {% icon %}. The section/icon hooks are wired
 *   to the dev renderers below instead of the production tenant renderers.
 * - `ensureRichContentHtml` from `../vendor/markdownContent.ts` (vendored
 *   from web-base `src/services/themes/renderer/markdownContent.ts`):
 *   that module imports only `marked` + `sanitize-html`; used for the
 *   `markdown` / `markdownify` / `parse_markdown` filters.
 *
 * Re-implemented locally (production versions are NOT reusable):
 * - `{% schema %}` tag: production `registerSchemaTag` lives in `themeSchema.ts`,
 *   which imports `requireShopId`, `ThemePathResolver`, `TenantDatabaseRouter`
 *   and the Lingui translator. Same parse-but-discard logic, copied here.
 * - All filters from `shopifyLiquidFilters.ts` + `liquidEngineFactory.ts`:
 *   those modules import `buildAssetUrl` (`themeAssetVersion.ts`, needs
 *   `requireShopId` / tenant context), `ThemePathResolver` (tenant layered
 *   resolution), `SYSTEM_FONTS` / `getSystemR2FontUrl` (R2 CDN) and
 *   `formatCurrencyWithConfig` (multilingual addon). The dev versions below
 *   keep the pure logic (handleize, color math, named args, SafeHtml escape
 *   guard) and replace tenant/R2 behaviour with local equivalents:
 *   `asset_url` -> `/assets/<file>?v=<mtime-base36>`, `font_url` -> `""`
 *   (no R2 in dev), money filters -> `currency_info` from the render context
 *   with a VND / `vi-VN` fallback instead of `formatCurrencyWithConfig`.
 * - The engine factory itself (`getThemeLiquidEngine`) is NOT reusable: it
 *   calls `requireShopId()` / `CacheService` and resolves tenant theme dirs.
 *
 * Fail-closed: a missing layout / template / section file, or an unknown
 * section id, throws an Error naming the path. Nothing renders as an empty
 * string fallback. Liquid errors (e.g. the known `TokenizationError` from
 * `(...)` in `{% if %}` conditions, skill section 5.5) are surfaced, never
 * fixed up: theme files must be fixed by hand.
 *
 * Divergences from production, deliberate:
 * - Per-section render errors throw instead of being swallowed into an
 *   `<!-- Error rendering section ... -->` comment (production
 *   `renderSectionsFromOrder` logs and continues).
 * - A `.liquid`-only template is rendered as `content_for_layout` inside
 *   `layout/theme.liquid` (Shopify semantics); production `renderPublic`
 *   renders such a template bare, without the layout.
 * - `renderThemeSection` wraps with id `os-section-<section-id>` (the
 *   template JSON instance id); production `renderSectionWithContext` uses
 *   the section *type* as the wrapper id.
 * - If a template JSON section entry has no blocks at all, the first
 *   `{% schema %}` preset's blocks are used as defaults; production renders
 *   zero blocks in that case.
 * - Picker settings (`collection` / `link_list` / `product` / `page` / `blog`)
 *   are resolved only against plain-record drops in the render context
 *   (the mock data the dev server supplies); production resolves them
 *   through Prisma-backed drops. An unresolvable handle is left as-is.
 * - `| t` falls back to the key itself when no `locales/<locale>.json`
 *   translation exists (English-first, skill section 8).
 */

import fs from "node:fs";
import path from "node:path";
import { Liquid } from "liquidjs";
import wpautop from "wpautop";
import { registerShopifyCompatTags } from "../vendor/shopifyLiquidTags.js";
import { ensureRichContentHtml } from "../vendor/markdownContent.js";
import { buildFontHeadHtml } from "./fonts.js";
import { platformDictionary } from "../platformDictionary.js";

/** Same resource limits as production `LIQUID_LIMITS` (liquidEngineFactory.ts). */
export const DEV_LIQUID_LIMITS = {
  renderLimit: 15000,
  memoryLimit: 50_000_000,
  parseLimit: 32 * 1024 * 1024,
} as const;

interface DevEngineState {
  themeDir: string;
  baseUrl: string;
  hooks: {
    renderSingleSection: (sectionType: string, context?: Record<string, unknown>) => Promise<string>;
    renderSectionGroup: (groupName: string, context?: Record<string, unknown>) => Promise<string>;
    renderIcon: (iconName: string, classAttr?: string) => string;
  };
}

const engineCache = new Map<string, Liquid>();
const engineState = new WeakMap<Liquid, DevEngineState>();
/** Render context of the page/section currently rendering on an engine. */
const activeContext = new WeakMap<Liquid, Record<string, unknown>>();
const translationCache = new Map<string, Record<string, unknown>>();

function stateFor(engine: Liquid, themeDir: string): DevEngineState {
  const existing = engineState.get(engine);
  if (existing) return existing;
  // Engine not created by createDevLiquidEngine (defensive): build ad-hoc state.
  return { themeDir: path.resolve(themeDir), baseUrl: "", hooks: createHooks(engine, path.resolve(themeDir)) };
}

function createHooks(engine: Liquid, themeDir: string): DevEngineState["hooks"] {
  return {
    renderSingleSection: async (sectionType: string, extraCtx?: Record<string, unknown>) => {
      const ctx = { ...(activeContext.get(engine) ?? {}), ...(extraCtx ?? {}) };
      return renderOneSection(engine, themeDir, sectionType, sectionType, {}, ctx, true);
    },
    renderSectionGroup: async (groupName: string, extraCtx?: Record<string, unknown>) => {
      const groupPath = path.join(themeDir, "sections", `${groupName}.json`);
      if (!fs.existsSync(groupPath)) return "";
      let groupJson: TemplateJson;
      try {
        groupJson = JSON.parse(fs.readFileSync(groupPath, "utf-8")) as TemplateJson;
      } catch (err) {
        throw new Error(`Invalid JSON in section group file: ${groupPath}: ${(err as Error).message}`);
      }
      const ctx = { ...(activeContext.get(engine) ?? {}), ...(extraCtx ?? {}) };
      return renderSectionsFromOrder(engine, themeDir, groupJson, ctx);
    },
    renderIcon: (iconName: string, classAttr?: string) => renderDevIcon(themeDir, iconName, classAttr),
  };
}

/* ------------------------------------------------------------------ */
/* Small pure helpers (logic ported from production, no tenant code)  */
/* ------------------------------------------------------------------ */

function isNil(val: unknown): boolean {
  if (val === null || val === undefined) return true;
  if (typeof val === "object" && val !== null && "valueOf" in val && (val as { valueOf(): unknown }).valueOf() == null) return true;
  return false;
}

/** Collapse Shopify-style `key: value` filter args into a plain object. */
function namedArgs(args: unknown[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const a of args) {
    if (Array.isArray(a) && a.length === 2 && typeof a[0] === "string" && !isNil(a[1])) out[a[0]] = a[1];
  }
  return out;
}

function handleize(value: unknown): string {
  if (isNil(value)) return "";
  if (typeof value !== "string") return String(value ?? "");
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function escapeAttr(value: unknown): string {
  if (isNil(value)) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function imageSrc(input: unknown): string | undefined {
  if (typeof input === "string") return input;
  if (input && typeof input === "object") {
    const img = input as Record<string, unknown>;
    return typeof img.src === "string" ? img.src : typeof img.url === "string" ? img.url : undefined;
  }
  return undefined;
}

/** HTML produced by a filter itself; a later `| escape` must not mangle it. */
class SafeHtml {
  constructor(private readonly html: string) {}
  toString(): string {
    return this.html;
  }
}

function parseHexColor(value: unknown): { r: number; g: number; b: number } | null {
  if (typeof value !== "string") return null;
  let hex = value.trim().replace(/^#/, "");
  if (hex.length === 3) hex = hex.split("").map((c) => c + c).join("");
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return null;
  const num = parseInt(hex, 16);
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      default: h = (r - g) / d + 4; break;
    }
    h /= 6;
  }
  return { h: h * 360, s: s * 100, l: l * 100 };
}

function hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number } {
  h /= 360; s /= 100; l /= 100;
  if (s === 0) {
    const v = l * 255;
    return { r: v, g: v, b: v };
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return {
    r: hue2rgb(p, q, h + 1 / 3) * 255,
    g: hue2rgb(p, q, h) * 255,
    b: hue2rgb(p, q, h - 1 / 3) * 255,
  };
}

/** Dev `asset_url`: `/assets/<file>?v=<mtime-base36>`, optionally prefixed with baseUrl. */
function devAssetUrl(state: DevEngineState, file: string): string {
  if (file.startsWith("//") || file.startsWith("http://") || file.startsWith("https://")) return file;
  const [cleanFile, existingQuery] = file.split("?");
  const clean = cleanFile.replace(/^\/+/, "");
  const query = new URLSearchParams(existingQuery || "");
  try {
    const mtimeMs = fs.statSync(path.join(state.themeDir, "assets", clean)).mtimeMs;
    query.set("v", Math.floor(mtimeMs).toString(36));
  } catch {
    // Missing asset file: still return the URL (dev server answers 404), no version.
  }
  const qs = query.toString();
  const url = `/assets/${clean}${qs ? `?${qs}` : ""}`;
  return state.baseUrl ? `${state.baseUrl.replace(/\/+$/, "")}${url}` : url;
}

function renderDevIcon(themeDir: string, iconName: string, classAttr?: string): string {
  const cleanName = iconName.trim().replace(/^icon-/, "").replace(/\.svg$/, "");
  if (!cleanName) return "";
  const filePath = path.join(themeDir, "assets", "icons", `${cleanName}.svg`);
  if (!fs.existsSync(filePath)) return "";
  try {
    let svg = fs.readFileSync(filePath, "utf-8").trim();
    if (classAttr && classAttr.trim()) {
      const trimmedClass = classAttr.trim();
      if (/<svg\b[^>]*\bclass=["']([^"']*)["']/i.test(svg)) {
        svg = svg.replace(/(<svg\b[^>]*\bclass=["'])([^"']*)(["'])/i, `$1$2 ${trimmedClass}$3`);
      } else {
        svg = svg.replace(/<svg\b/i, `<svg class="${trimmedClass}"`);
      }
    }
    return svg;
  } catch {
    return "";
  }
}

function lookupTranslation(themeDir: string, locale: string, key: string): string | null {
  const cacheKey = `${themeDir}:${locale}`;
  let dict = translationCache.get(cacheKey);
  if (!dict) {
    dict = {};
    const localePath = path.join(themeDir, "locales", `${locale}.json`);
    try {
      const parsed = JSON.parse(fs.readFileSync(localePath, "utf-8")) as unknown;
      if (parsed && typeof parsed === "object") dict = parsed as Record<string, unknown>;
    } catch {
      dict = {};
    }
    translationCache.set(cacheKey, dict);
  }
  // Message-as-key entries ("Thanks for subscribing.") are flat; dotted keys are nested.
  const flat = (dict as Record<string, unknown>)[key];
  if (typeof flat === "string") return flat;
  let node: unknown = dict;
  for (const part of key.split(".")) {
    if (!node || typeof node !== "object") return null;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === "string" ? node : null;
}

/* ------------------------------------------------------------------ */
/* Tags                                                                */
/* ------------------------------------------------------------------ */

/** {% schema %}...{% endschema %}: parse-but-discard, same raw-token approach as production. */
function registerSchemaTag(engine: Liquid): void {
  engine.registerTag("schema", {
    parse(tagToken: { getText(): string }, remainTokens: Array<{ name?: string }>) {
      let closed = false;
      while (remainTokens.length) {
        const token = remainTokens.shift();
        if (!token) break;
        if (token.name === "endschema") {
          closed = true;
          break;
        }
      }
      if (!closed) throw new Error(`tag ${tagToken.getText()} not closed`);
    },
    render() {
      return "";
    },
  });
}

/* ------------------------------------------------------------------ */
/* Filters (dev re-implementations; see header for what was not reused)*/
/* ------------------------------------------------------------------ */

function readMoneyCtx(filterThis: { context?: { environments?: Record<string, unknown>; globals?: Record<string, unknown> } }): {
  currency: string;
  rate: number;
  lang: string;
} {
  const env = filterThis?.context?.environments ?? {};
  const globals = filterThis?.context?.globals ?? {};
  const info = (env.currency_info ?? globals.currency_info ?? {}) as Record<string, unknown>;
  return {
    currency: typeof info.currency === "string" ? info.currency : "VND",
    rate: typeof info.rate === "number" ? info.rate : 1,
    lang: (env.site_language as string) || (globals.site_language as string) || "vi-VN",
  };
}

function formatMoneyNumber(num: number, ctx: { currency: string; rate: number; lang: string }): string {
  if (ctx.currency === "VND") return Math.round(num).toLocaleString(ctx.lang);
  return (num * ctx.rate).toFixed(2);
}

function registerDevFilters(engine: Liquid, state: DevEngineState): void {
  engine.registerFilter("wpautop", (value: unknown) => {
    if (typeof value !== "string") return value;
    return wpautop(value);
  });

  engine.registerFilter("asset_url", (value: unknown) => {
    if (typeof value !== "string") return value;
    return devAssetUrl(state, value);
  });
  engine.registerFilter("shopify_asset_url", (value: unknown) => {
    if (typeof value !== "string") return value;
    return devAssetUrl(state, value);
  });
  engine.registerFilter("stylesheet_tag", (value: unknown) => {
    if (typeof value !== "string") return value;
    return `<link href="${value}" rel="stylesheet" type="text/css" media="all">`;
  });
  engine.registerFilter("script_tag", (value: unknown) => {
    if (typeof value !== "string") return value;
    return `<script src="${value}" defer="defer"></script>`;
  });
  engine.registerFilter("icon", (iconName: unknown, classAttr?: unknown) => {
    if (typeof iconName !== "string") return "";
    return renderDevIcon(state.themeDir, iconName, typeof classAttr === "string" ? classAttr : undefined);
  });

  engine.registerFilter("t", function (this: { context?: { environments?: Record<string, unknown>; globals?: Record<string, unknown>; get?: (path: string[]) => unknown } }, key: unknown) {
    if (typeof key !== "string") return key;
    const env = this?.context?.environments ?? {};
    const globals = this?.context?.globals ?? {};
    const locale =
      ((env.request ?? globals.request) as { locale?: { iso_code?: string } } | undefined)?.locale?.iso_code ||
      (env.active_locale as string) ||
      (globals.active_locale as string) ||
      "en";
    return lookupTranslation(state.themeDir, locale, key) ?? platformDictionary(locale)[key] ?? lookupTranslation(state.themeDir, "en", key) ?? key;
  });

  engine.registerFilter("money", function (this: unknown, value: unknown) {
    const num = Number(value);
    if (Number.isNaN(num)) return value;
    const ctx = readMoneyCtx(this as never);
    return `${formatMoneyNumber(num, ctx)} ${ctx.currency === "VND" ? "₫" : ctx.currency}`;
  });
  engine.registerFilter("money_with_currency", function (this: unknown, value: unknown) {
    const num = Number(value);
    if (Number.isNaN(num)) return value;
    const ctx = readMoneyCtx(this as never);
    return `${formatMoneyNumber(num, ctx)} ${ctx.currency}`;
  });
  engine.registerFilter("money_without_currency", function (this: unknown, value: unknown) {
    const num = Number(value);
    if (Number.isNaN(num)) return value;
    return formatMoneyNumber(num, readMoneyCtx(this as never));
  });
  engine.registerFilter("money_amount", (value: unknown) => {
    const num = Number(value);
    return Number.isNaN(num) ? value : num.toLocaleString("vi-VN");
  });
  engine.registerFilter("money_without_trailing_zeros", function (this: unknown, value: unknown) {
    const num = Number(value);
    if (Number.isNaN(num)) return value;
    const ctx = readMoneyCtx(this as never);
    const formatted = formatMoneyNumber(num, ctx);
    return formatted.replace(/\.00$/, "");
  });

  engine.registerFilter("image_url", (input: unknown, ...args: unknown[]) => {
    const src = imageSrc(input);
    if (typeof src !== "string" || !src) return input;
    const { width } = namedArgs(args);
    if (src.includes("cdn.shopify.com/") && width && !/[?&]width=/.test(src)) {
      const sep = src.includes("?") ? "&" : "?";
      return `${src}${sep}width=${width}`;
    }
    return src; // No R2 / CDN resizing in dev.
  });
  engine.registerFilter("image_tag", (input: unknown, ...args: unknown[]) => {
    const src = imageSrc(input);
    if (!src) return "";
    const attrs = namedArgs(args);
    const alt = attrs.alt ?? (input && typeof input === "object" ? (input as Record<string, unknown>).alt : "");
    const widths = typeof attrs.widths === "string" ? attrs.widths.split(",").map((w) => w.trim()).filter(Boolean) : [];
    const srcset = widths.length ? ` srcset="${widths.map((w) => `${escapeAttr(src)} ${escapeAttr(w)}w`).join(", ")}"` : "";
    return new SafeHtml(
      `<img src="${escapeAttr(src)}"${srcset}${attrs.sizes ? ` sizes="${escapeAttr(attrs.sizes)}"` : ""}${attrs.class ? ` class="${escapeAttr(attrs.class)}"` : ""} alt="${escapeAttr(alt)}"${attrs.loading ? ` loading="${escapeAttr(attrs.loading)}"` : ""}${attrs.width ? ` width="${escapeAttr(attrs.width)}"` : ""}${attrs.height ? ` height="${escapeAttr(attrs.height)}"` : ""}${attrs.fetchpriority ? ` fetchpriority="${escapeAttr(attrs.fetchpriority)}"` : ""}>`,
    );
  });
  engine.registerFilter("media_tag", (input: unknown, ...args: unknown[]) => {
    const src = imageSrc(input);
    if (!src) return "";
    const attrs = namedArgs(args);
    const alt = attrs.alt ?? (input && typeof input === "object" ? (input as Record<string, unknown>).alt : "");
    return new SafeHtml(`<img src="${escapeAttr(src)}" alt="${escapeAttr(alt)}" loading="lazy">`);
  });

  const defaultEscape = (val: unknown) => {
    if (val === null || val === undefined) return "";
    return String(val)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  };
  engine.registerFilter("escape", (val: unknown) => {
    if (val instanceof SafeHtml) return val;
    return defaultEscape(val);
  });

  const origDateFilter = (engine as unknown as { filters: { date?: (...args: never[]) => unknown } }).filters.date;
  engine.registerFilter("date", function (this: unknown, value: unknown, format?: unknown) {
    if (value === null || value === undefined || value === "") return "";
    if (typeof origDateFilter === "function") return origDateFilter.call(this, value, format);
    return String(value);
  });
  engine.registerFilter("time_tag", (value: unknown) => {
    const date = value instanceof Date ? value : new Date(String(value ?? ""));
    if (Number.isNaN(date.getTime())) return value ?? "";
    const dd = String(date.getDate()).padStart(2, "0");
    const mm = String(date.getMonth() + 1).padStart(2, "0");
    const yyyy = String(date.getFullYear());
    return `<time datetime="${escapeAttr(date.toISOString())}">${escapeAttr(`${dd}/${mm}/${yyyy}`)}</time>`;
  });

  engine.registerFilter("font_face", () => "");
  engine.registerFilter("font_modify", (font: unknown) => font);
  engine.registerFilter("font_url", () => ""); // No R2 font CDN in dev.

  engine.registerFilter("placeholder_svg_tag", (_name: unknown, className: unknown) => {
    const cls = typeof className === "string" ? className : "";
    return new SafeHtml(
      `<svg class="${cls}" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><rect width="100" height="100" fill="#e5e7eb"/><text x="50" y="55" text-anchor="middle" fill="#9ca3af" font-size="14">No image</text></svg>`,
    );
  });
  engine.registerFilter("link_to", (text: unknown, url: unknown) => {
    const href = typeof url === "string" ? url : "#";
    return `<a href="${href}">${text}</a>`;
  });
  engine.registerFilter("handleize", handleize);
  engine.registerFilter("handle", handleize);
  engine.registerFilter("within", (url: unknown) => url);
  engine.registerFilter("json", (value: unknown) =>
    (JSON.stringify(value) ?? "null")
      .replace(/</g, "\\u003c")
      .replace(/>/g, "\\u003e")
      .replace(/&/g, "\\u0026")
      .replace(/\u2028/g, "\\u2028")
      .replace(/\u2029/g, "\\u2029"),
  );
  engine.registerFilter("inline_asset_content", (filename: unknown) => {
    if (typeof filename !== "string" || !filename.trim()) return "";
    let clean = filename.trim();
    if (!clean.toLowerCase().endsWith(".svg")) clean = `${clean}.svg`;
    const iconName = path.basename(clean, ".svg").replace(/^icon-/, "");
    const iconPath = path.join(state.themeDir, "assets", "icons", `${iconName}.svg`);
    if (!fs.existsSync(iconPath)) return "";
    try {
      return fs.readFileSync(iconPath, "utf-8");
    } catch {
      return "";
    }
  });
  engine.registerFilter("where", (arr: unknown, ...rest: unknown[]) => {
    const [key, value] = rest;
    if (!Array.isArray(arr) || typeof key !== "string") return arr;
    if (rest.length < 2) return arr.filter((item) => item && typeof item === "object" && !!(item as Record<string, unknown>)[key]);
    return arr.filter((item) => item && typeof item === "object" && (item as Record<string, unknown>)[key] === value);
  });
  engine.registerFilter("item_count_for_variant", (cart: unknown, variantId: unknown) => {
    const items = (cart as { items?: Array<Record<string, unknown>> } | null)?.items;
    if (!Array.isArray(items)) return 0;
    return items
      .filter((it) => (it.variant_id ?? it.product_id) === variantId)
      .reduce((sum, it) => sum + Number(it.quantity ?? 0), 0);
  });
  engine.registerFilter("line_items_for", (cart: unknown, target: unknown) => {
    const items = (cart as { items?: Array<Record<string, unknown>> } | null)?.items;
    if (!Array.isArray(items) || target == null) return [];
    const id = typeof target === "object" ? (target as Record<string, unknown>).id : target;
    return items.filter((it) => it.variant_id === id || it.product_id === id);
  });
  engine.registerFilter("default_errors", (errors: unknown) => {
    if (!Array.isArray(errors) || errors.length === 0) return "";
    return `<ul>${errors.map((e) => `<li>${String(e)}</li>`).join("")}</ul>`;
  });
  engine.registerFilter("unit_price_with_measurement", (price: unknown) => {
    const num = Number(price);
    return Number.isNaN(num) ? "" : `${num.toLocaleString("vi-VN")}₫`;
  });
  engine.registerFilter("standard_event_data", () => "{}");
  engine.registerFilter("structured_data", () => "{}");
  engine.registerFilter("color_brightness", (color: unknown) => {
    const rgb = parseHexColor(color);
    if (!rgb) return color;
    return Math.round((rgb.r * 299 + rgb.g * 587 + rgb.b * 114) / 1000);
  });
  engine.registerFilter("color_lighten", (color: unknown, percent: unknown) => {
    const rgb = parseHexColor(color);
    if (!rgb) return color;
    const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
    hsl.l = Math.min(100, hsl.l + Number(percent || 0));
    const out = hslToRgb(hsl.h, hsl.s, hsl.l);
    return rgbToHex(out.r, out.g, out.b);
  });
  engine.registerFilter("color_darken", (color: unknown, percent: unknown) => {
    const rgb = parseHexColor(color);
    if (!rgb) return color;
    const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
    hsl.l = Math.max(0, hsl.l - Number(percent || 0));
    const out = hslToRgb(hsl.h, hsl.s, hsl.l);
    return rgbToHex(out.r, out.g, out.b);
  });
  engine.registerFilter("video_tag", (videoUrl: unknown, ...args: unknown[]) => {
    if (typeof videoUrl !== "string" || !videoUrl) return "";
    const attrs = namedArgs(args);
    let html = `<video src="${escapeAttr(videoUrl)}"`;
    if (attrs.autoplay) html += " autoplay";
    if (attrs.loop) html += " loop";
    if (attrs.controls) html += " controls";
    if (attrs.muted) html += " muted";
    html += "></video>";
    return html;
  });
  engine.registerFilter("external_video_tag", () => "");
  engine.registerFilter("external_video_url", () => "");
  engine.registerFilter("format_address", () => "");
  engine.registerFilter("payment_type_svg_tag", () => "");
  engine.registerFilter("login_button", () => "");
  engine.registerFilter("metafield_tag", (input: unknown) => {
    // Minimal render for a metafield value: plain text passes through, a
    // Shopify metafield object ({ value }) renders its value. Anything else
    // (files, JSON blobs, references) has no dev rendering — empty string.
    if (input == null) return "";
    if (typeof input === "string" || typeof input === "number" || typeof input === "boolean") return String(input);
    if (typeof input === "object") {
      const value = (input as Record<string, unknown>)["value"];
      if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value);
    }
    return "";
  });
  engine.registerFilter("payment_button", () => "");
  engine.registerFilter("payment_terms", () => "");
  engine.registerFilter("format_code", (code: unknown) => `<pre><code>${escapeAttr(code)}</code></pre>`);

  const evalLiquidFn = async function (this: { liquid?: Liquid; context?: unknown }, input: unknown) {
    if (typeof input !== "string" || (!input.includes("{{") && !input.includes("{%"))) return input;
    try {
      return await (this.liquid as Liquid).parseAndRender(input, this.context as Record<string, unknown>);
    } catch {
      return input;
    }
  };
  engine.registerFilter("eval_liquid", evalLiquidFn);
  engine.registerFilter("render_liquid", evalLiquidFn);
  engine.registerFilter("inline_liquid", evalLiquidFn);

  const markdownFilter = (input: unknown, ...args: unknown[]) => {
    if (isNil(input)) return "";
    const content = String(input);
    if (!content.trim()) return "";
    try {
      const parsed = ensureRichContentHtml(content);
      const opts = namedArgs(args);
      if (opts.wrap === true || opts.wrapped === true) {
        const customClass = typeof opts.class === "string" ? ` ${opts.class}` : "";
        return `<div class="markdown-body${customClass}">${parsed}</div>`;
      }
      return parsed;
    } catch {
      return content;
    }
  };
  engine.registerFilter("markdown", markdownFilter);
  engine.registerFilter("markdownify", markdownFilter);
  engine.registerFilter("parse_markdown", markdownFilter);
}

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

export function createDevLiquidEngine(themeDir: string, options: { baseUrl: string }): Liquid {
  const resolvedDir = path.resolve(themeDir);
  const cached = engineCache.get(resolvedDir);
  if (cached) {
    const state = engineState.get(cached);
    if (state) state.baseUrl = options.baseUrl ?? "";
    return cached;
  }
  const engine = new Liquid({
    root: [
      resolvedDir,
      path.join(resolvedDir, "snippets"),
      path.join(resolvedDir, "sections"),
      path.join(resolvedDir, "layout"),
      path.join(resolvedDir, "templates"),
    ],
    extname: ".liquid",
    cache: false, // Dev: theme files change between renders; never cache parsed templates.
    ...DEV_LIQUID_LIMITS,
  });
  const state: DevEngineState = { themeDir: resolvedDir, baseUrl: options.baseUrl ?? "", hooks: createHooks(engine, resolvedDir) };
  engineState.set(engine, state);
  registerSchemaTag(engine);
  registerShopifyCompatTags(engine, state.hooks);
  registerDevFilters(engine, state);
  engineCache.set(resolvedDir, engine);
  return engine;
}

export function clearDevLiquidEngine(themeDir: string): void {
  const resolvedDir = path.resolve(themeDir);
  engineCache.delete(resolvedDir);
  for (const key of [...translationCache.keys()]) {
    if (key.startsWith(`${resolvedDir}:`)) translationCache.delete(key);
  }
}

export function loadThemeSettings(themeDir: string): {
  settingsData: Record<string, unknown>;
  settingsSchema: Record<string, unknown>;
} {
  const dataPath = path.join(themeDir, "config", "settings_data.json");
  if (!fs.existsSync(dataPath)) throw new Error(`Missing theme settings file: ${dataPath}`);
  let rawData: unknown;
  try {
    rawData = JSON.parse(fs.readFileSync(dataPath, "utf-8")) as unknown;
  } catch (err) {
    throw new Error(`Invalid JSON in theme settings file: ${dataPath}: ${(err as Error).message}`);
  }
  if (!rawData || typeof rawData !== "object" || Array.isArray(rawData)) {
    throw new Error(`Invalid theme settings file (expected a JSON object): ${dataPath}`);
  }
  const raw = rawData as Record<string, unknown>;
  let settingsData: Record<string, unknown>;
  if (typeof raw.current === "string") {
    const presets = raw.presets as Record<string, Record<string, unknown>> | undefined;
    settingsData = presets?.[raw.current] ?? {};
  } else if (raw.current && typeof raw.current === "object") {
    settingsData = raw.current as Record<string, unknown>;
  } else if (!("current" in raw)) {
    settingsData = raw; // Plain flat settings object, no preset wrapper.
  } else {
    settingsData = {};
  }

  const schemaPath = path.join(themeDir, "config", "settings_schema.json");
  if (!fs.existsSync(schemaPath)) throw new Error(`Missing theme settings schema file: ${schemaPath}`);
  let rawSchema: unknown;
  try {
    rawSchema = JSON.parse(fs.readFileSync(schemaPath, "utf-8")) as unknown;
  } catch (err) {
    throw new Error(`Invalid JSON in theme settings schema file: ${schemaPath}: ${(err as Error).message}`);
  }
  let settingsSchema: Record<string, unknown>;
  if (Array.isArray(rawSchema)) {
    // Production shape: optional { theme_name, ... } first element, then groups.
    let themeInfo: unknown = null;
    let groups: unknown = rawSchema;
    if (rawSchema.length > 0 && rawSchema[0] && typeof rawSchema[0] === "object" && "theme_name" in (rawSchema[0] as object)) {
      themeInfo = rawSchema[0];
      groups = rawSchema.slice(1);
    }
    settingsSchema = { theme_info: themeInfo, groups };
  } else if (rawSchema && typeof rawSchema === "object") {
    settingsSchema = rawSchema as Record<string, unknown>;
  } else {
    throw new Error(`Invalid theme settings schema file (expected a JSON array or object): ${schemaPath}`);
  }
  return { settingsData, settingsSchema };
}

/* ------------------------------------------------------------------ */
/* Section schema + settings hydration (ported from themeSchema.ts)    */
/* ------------------------------------------------------------------ */

interface SectionSchema {
  tag?: string;
  class?: string;
  settings?: Array<{ id?: string; type?: string; default?: unknown }>;
  blocks?: Array<{ type: string; limit?: number; settings?: Array<{ id?: string; type?: string; default?: unknown }> }>;
  presets?: Array<{ blocks?: Array<{ type: string; settings?: Record<string, unknown> }> }>;
}

interface TemplateJson {
  sections?: Record<string, { type?: string; settings?: Record<string, unknown>; blocks?: Record<string, { type: string; settings?: Record<string, unknown> }>; block_order?: string[] }>;
  order?: string[];
  layout?: string;
  header_variant?: string;
  footer_variant?: string;
}

interface ResolvedBlock {
  id: string;
  type: string;
  settings: Record<string, unknown>;
  shopify_attributes?: string;
}

function extractSectionSchema(themeDir: string, sectionType: string): SectionSchema | null {
  const filePath = path.join(themeDir, "sections", `${sectionType}.liquid`);
  if (!fs.existsSync(filePath)) return null;
  const content = fs.readFileSync(filePath, "utf-8");
  const match = content.match(/{%\s*schema\s*%}([\s\S]*?){%\s*endschema\s*%}/);
  if (!match || !match[1]?.trim()) return null;
  try {
    return JSON.parse(match[1].trim()) as SectionSchema;
  } catch {
    return null; // Invalid schema JSON: hydrate with no defaults, render still proceeds.
  }
}

function resolveSectionSettings(schema: SectionSchema | null, instanceSettings: Record<string, unknown> | undefined): Record<string, unknown> {
  const defaults: Record<string, unknown> = {};
  for (const setting of schema?.settings ?? []) {
    if (setting?.id !== undefined && setting?.default !== undefined) defaults[setting.id] = setting.default;
  }
  const resolved = { ...defaults, ...(instanceSettings ?? {}) };
  if (resolved.color_scheme === undefined || resolved.color_scheme === null || resolved.color_scheme === "") {
    resolved.color_scheme = "scheme-1";
  }
  return resolved;
}

function defaultsForBlockType(schema: SectionSchema | null, blockType: string): Record<string, unknown> {
  const blockSchema = schema?.blocks?.find((b) => b.type === blockType);
  const defaults: Record<string, unknown> = {};
  for (const setting of blockSchema?.settings ?? []) {
    if (setting?.id !== undefined && setting?.default !== undefined) defaults[setting.id] = setting.default;
  }
  return defaults;
}

function resolveSectionBlocks(
  schema: SectionSchema | null,
  instance: { blocks?: Record<string, { type: string; settings?: Record<string, unknown> }>; block_order?: string[] } | undefined,
): ResolvedBlock[] {
  const blocks = instance?.blocks ?? {};
  let order = instance?.block_order ?? [];
  // Dev-only preset fallback: no blocks stored at all -> use the schema's first preset.
  if (Object.keys(blocks).length === 0 && order.length === 0) {
    const presetBlocks = schema?.presets?.[0]?.blocks ?? [];
    return presetBlocks.map((b, i) => ({
      id: `preset-${b.type}-${i + 1}`,
      type: b.type,
      settings: { ...defaultsForBlockType(schema, b.type), ...(b.settings ?? {}) },
      shopify_attributes: `data-shopify-editor-block='{"id":"preset-${b.type}-${i + 1}","type":"${b.type}"}' data-block-id="preset-${b.type}-${i + 1}"`,
    }));
  }
  const resolved: ResolvedBlock[] = [];
  for (const id of order) {
    const block = blocks[id];
    if (!block) continue; // Orphan id in block_order: skip, like production.
    resolved.push({
      id,
      type: block.type,
      settings: { ...defaultsForBlockType(schema, block.type), ...(block.settings ?? {}) },
      shopify_attributes: `data-shopify-editor-block='{"id":"${id}","type":"${block.type}"}' data-block-id="${id}"`,
    });
  }
  return resolved;
}

/** Evaluate Liquid expressions nested inside setting strings (fail-soft per value). */
async function renderLiquidSettingsValue(engine: Liquid, value: unknown, contextData: Record<string, unknown>): Promise<unknown> {
  if (typeof value === "string") {
    if (!value.includes("{{") && !value.includes("{%")) return value;
    try {
      return await engine.parseAndRender(value, contextData);
    } catch {
      return value;
    }
  }
  if (Array.isArray(value)) return Promise.all(value.map((item) => renderLiquidSettingsValue(engine, item, contextData)));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      out[key] = await renderLiquidSettingsValue(engine, child, contextData);
    }
    return out;
  }
  return value;
}

async function renderLiquidSettingsObject(
  engine: Liquid,
  settings: Record<string, unknown>,
  contextData: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  return (await renderLiquidSettingsValue(engine, settings, contextData)) as Record<string, unknown>;
}

/** Resolve picker handles against drops in the render context (dev mock data).
 * Drops may be plain maps (linklists, blogs) or Shopify-style arrays that also
 * carry handle-keyed entries (collections) — resolve against either shape. */
function hydratePickers(
  schemaSettings: Array<{ id?: string; type?: string }> | undefined,
  settingsObj: Record<string, unknown> | undefined,
  contextData: Record<string, unknown>,
): void {
  if (!settingsObj || !schemaSettings) return;
  // Picker settings are resolved against the context drops — EXCEPT `blog`:
  // production keeps a blog picker as its handle string, and themes look the
  // blog up as `blogs[section.settings.blog]`; replacing the handle with the
  // blog object makes that lookup return blank, so featured-blog /
  // related-posts render their empty fallback. `collection` / `product` /
  // `page` / `link_list` pickers stay resolved: themes use those settings
  // as objects first (with a drop-lookup fallback), so resolving them is
  // safe and matches what existing sections expect.
  const drops: Record<string, string> = {
    collection: "collections",
    link_list: "linklists",
    product: "all_products",
    page: "pages",
  };
  for (const setting of schemaSettings) {
    if (!setting.id || !(setting.type && setting.type in drops)) continue;
    const handle = settingsObj[setting.id];
    if (typeof handle !== "string" || !handle) continue;
    const drop = contextData[drops[setting.type]];
    if (drop && typeof drop === "object") {
      const resolved = (drop as Record<string, unknown>)[handle];
      if (resolved !== undefined) settingsObj[setting.id] = resolved;
    }
  }
}

/* ------------------------------------------------------------------ */
/* Section wrapping (ported from sectionRenderer.ts, `os` prefix)      */
/* ------------------------------------------------------------------ */

function sectionWrapperClass(schema: SectionSchema | null, customClass?: unknown): string {
  const rawSchemaClass = typeof schema?.class === "string" ? schema.class.trim() : "";
  const schemaClass = rawSchemaClass.replace(/\bshopify-section/g, "os-section");
  const extraClass = typeof customClass === "string" ? customClass.trim() : "";
  return ["os-section", schemaClass, extraClass].filter(Boolean).join(" ");
}

function sectionTypeAttr(safeType: string, sectionHtml: string): string {
  return /\bdata-section-type\s*=/.test(sectionHtml) ? "" : ` data-section-type="${safeType}"`;
}

function sectionWrapperTag(schema: SectionSchema | null, isContentBlock = false): string {
  const rawTag = typeof schema?.tag === "string" ? schema.tag.trim().toLowerCase() : "";
  if (isContentBlock) return rawTag === "aside" || rawTag === "article" ? rawTag : "div";
  const allowed = ["section", "aside", "article", "header", "footer", "nav", "div"];
  return allowed.includes(rawTag) ? rawTag : "section";
}

function buildScopedSectionCss(sectionId: string, customCss?: unknown): string {
  if (typeof customCss !== "string") return "";
  const rawCss = customCss.trim();
  if (!rawCss) return "";
  const selectorTarget = `#os-section-${sectionId}`;
  let scoped = rawCss;
  if (!scoped.includes("{") && !scoped.includes("}")) scoped = `${selectorTarget} { ${scoped} }`;
  else scoped = scoped.replace(/\bselector\b/g, selectorTarget);
  return `<style id="os-section-style-${sectionId}">${scoped}</style>`;
}

/** Render one section type with hydrated settings/blocks; throws on missing file or render error. */
async function renderOneSection(
  engine: Liquid,
  themeDir: string,
  sectionType: string,
  sectionId: string,
  instance: { settings?: Record<string, unknown>; blocks?: Record<string, { type: string; settings?: Record<string, unknown> }>; block_order?: string[] },
  contextData: Record<string, unknown>,
  wrap: boolean,
): Promise<string> {
  const sectionPath = path.join(themeDir, "sections", `${sectionType}.liquid`);
  if (!fs.existsSync(sectionPath)) throw new Error(`Missing section file: ${sectionPath}`);
  const schema = extractSectionSchema(themeDir, sectionType);
  let settings = resolveSectionSettings(schema, instance.settings);
  let blocks = resolveSectionBlocks(schema, instance);
  hydratePickers(schema?.settings, settings, contextData);
  for (const block of blocks) {
    hydratePickers(schema?.blocks?.find((b) => b.type === block.type)?.settings, block.settings, contextData);
  }
  settings = await renderLiquidSettingsObject(engine, settings, contextData);
  blocks = await Promise.all(
    blocks.map(async (block) => ({ ...block, settings: await renderLiquidSettingsObject(engine, block.settings, contextData) })),
  );
  const secContext = { ...contextData, section: { id: sectionId, settings, blocks } };
  let html: string;
  try {
    html = await engine.renderFile(`sections/${sectionType}`, secContext, { globals: secContext });
  } catch (err) {
    throw new Error(`Failed to render section "${sectionType}" (id "${sectionId}"): ${(err as Error).message}`);
  }
  if (!wrap) return html;
  const safeType = sectionType.replace(/"/g, "&quot;");
  const customClass = settings.custom_class ?? instance.settings?.custom_class;
  const customCss = settings.custom_css ?? instance.settings?.custom_css;
  const wrapperTag = sectionWrapperTag(schema, Boolean(contextData.is_content_block));
  const contentBlockAttr = contextData.is_content_block ? ' data-content-block="true"' : "";
  return `<${wrapperTag} id="os-section-${sectionId}" class="${sectionWrapperClass(schema, customClass)}"${sectionTypeAttr(safeType, html)}${contentBlockAttr}>${buildScopedSectionCss(sectionId, customCss)}${html}</${wrapperTag}>`;
}

async function renderSectionsFromOrder(
  engine: Liquid,
  themeDir: string,
  templateJson: TemplateJson,
  contextData: Record<string, unknown>,
): Promise<string> {
  const ids = Array.isArray(templateJson.order) ? templateJson.order : Object.keys(templateJson.sections ?? {});
  let innerHtml = "";
  for (const id of ids) {
    const sec = templateJson.sections?.[id];
    if (!sec) throw new Error(`Template section "${id}" is listed in order but has no entry in template sections`);
    if (!sec.type) throw new Error(`Template section "${id}" has no "type"`);
    innerHtml += await renderOneSection(engine, themeDir, sec.type, id, sec, contextData, true);
  }
  return innerHtml;
}

function assertSafeTemplateName(templateName: string): void {
  const ok = templateName
    .split("/")
    .every((segment) => /^[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)?$/.test(segment));
  if (!templateName || !ok) throw new Error(`Invalid template name: "${templateName}"`);
}

function readTemplateJson(themeDir: string, templateName: string): { json: TemplateJson; jsonPath: string } {
  const jsonPath = path.join(themeDir, "templates", `${templateName}.json`);
  if (!fs.existsSync(jsonPath)) throw new Error(`Missing template file: ${jsonPath}`);
  try {
    return { json: JSON.parse(fs.readFileSync(jsonPath, "utf-8")) as TemplateJson, jsonPath };
  } catch (err) {
    throw new Error(`Invalid JSON in template file: ${jsonPath}: ${(err as Error).message}`);
  }
}

/**
 * Apply demo `content/theme-overrides.json` to a parsed template JSON.
 * Overrides are keyed `templates/<name>.json` -> dotted path -> value, e.g.
 * `sections.hero.blocks.slide-1.settings.image`. Unknown/broken paths are
 * skipped (a demo must never crash the render). The store already replaced
 * `@media/<file>` tokens with `/demo-media/<file>` at load time.
 */
function applyTemplateOverrides(templateJson: TemplateJson, overrides: unknown): void {
  if (!overrides || typeof overrides !== "object") return;
  for (const [dotted, value] of Object.entries(overrides as Record<string, unknown>)) {
    const parts = dotted.split(".");
    let node: Record<string, unknown> = templateJson as unknown as Record<string, unknown>;
    let ok = true;
    for (let i = 0; i < parts.length - 1; i++) {
      const next = node[parts[i]];
      if (!next || typeof next !== "object") { ok = false; break; }
      node = next as Record<string, unknown>;
    }
    if (ok) node[parts[parts.length - 1]] = value;
  }
}

/** Overrides for one template, read from the render context's shop drop. */
function overridesForTemplate(context: Record<string, unknown>, templateName: string): unknown {
  const shop = context.shop as Record<string, unknown> | undefined;
  const all = shop?.theme_overrides as Record<string, unknown> | undefined;
  return all?.[`templates/${templateName}.json`];
}

export async function renderThemePage(
  engine: Liquid,
  themeDir: string,
  templateName: string,
  context: Record<string, unknown>,
): Promise<string> {
  assertSafeTemplateName(templateName);
  const dir = path.resolve(themeDir);
  const state = stateFor(engine, dir);
  const layoutPath = path.join(dir, "layout", "theme.liquid");
  if (!fs.existsSync(layoutPath)) throw new Error(`Missing layout file: ${layoutPath}`);
  const jsonPath = path.join(dir, "templates", `${templateName}.json`);
  const liquidPath = path.join(dir, "templates", `${templateName}.liquid`);
  const hasJson = fs.existsSync(jsonPath);
  const hasLiquid = fs.existsSync(liquidPath);
  if (!hasJson && !hasLiquid) throw new Error(`Missing template: ${jsonPath} (or ${liquidPath})`);

  const baseContext: Record<string, unknown> = { ...context, __sectionHooks: state.hooks };
  if (baseContext.template == null) baseContext.template = { name: templateName };
  if (baseContext.template_name == null) baseContext.template_name = templateName;

  activeContext.set(engine, baseContext);
  try {
    let contentForLayout: string;
    let layoutExtra: Record<string, unknown> = {};
    if (hasJson) {
      const { json: templateJson } = readTemplateJson(dir, templateName);
      applyTemplateOverrides(templateJson, overridesForTemplate(baseContext, templateName));
      contentForLayout = await renderSectionsFromOrder(engine, dir, templateJson, baseContext);
      const mainSection =
        templateJson.sections?.main ??
        (templateJson.order?.length ? templateJson.sections?.[templateJson.order[0]] : null);
      const isCandidateFocused =
        mainSection?.settings?.layout_mode === "focused" ||
        templateJson.layout === "minimal" ||
        templateJson.layout === "focused" ||
        contentForLayout.includes('data-layout-mode="focused"');
      const headerVariant = templateJson.header_variant || (isCandidateFocused ? "minimal" : "standard");
      const footerVariant = templateJson.footer_variant || (isCandidateFocused ? "minimal" : "standard");
      const isFocusedLayout = headerVariant === "minimal" || (isCandidateFocused && headerVariant !== "standard");
      layoutExtra = {
        is_focused_layout: isFocusedLayout,
        layout_mode: isFocusedLayout ? "focused" : "full",
        header_variant: headerVariant,
        footer_variant: footerVariant,
      };
    } else {
      try {
        contentForLayout = await engine.renderFile(`templates/${templateName}`, baseContext, { globals: baseContext });
      } catch (err) {
        throw new Error(`Failed to render template "${templateName}": ${(err as Error).message}`);
      }
    }
    const layoutContext = { ...baseContext, ...layoutExtra, content_for_layout: contentForLayout };
    activeContext.set(engine, layoutContext);
    try {
      const html = String(await engine.renderFile("layout/theme", layoutContext, { globals: layoutContext }));
      // Production adds the font tags to <head> in publicPageRenderer, not in the layout.
      const fontHead = buildFontHeadHtml((layoutContext.settings ?? {}) as Record<string, unknown>);
      return fontHead && html.includes("</head>") ? html.replace("</head>", () => `${fontHead}\n</head>`) : html;
    } catch (err) {
      throw new Error(`Failed to render layout "layout/theme.liquid": ${(err as Error).message}`);
    }
  } finally {
    activeContext.delete(engine);
  }
}

export async function renderThemeSection(
  engine: Liquid,
  themeDir: string,
  sectionId: string,
  context: Record<string, unknown>,
): Promise<string> {
  if (!/^[A-Za-z0-9_-]+$/.test(sectionId)) throw new Error(`Invalid section id: "${sectionId}"`);
  const dir = path.resolve(themeDir);
  const state = stateFor(engine, dir);
  const templateName =
    (typeof context.template_name === "string" && context.template_name) ||
    (context.template as { name?: string } | undefined)?.name ||
    "index";
  assertSafeTemplateName(templateName);
  const { json: templateJson, jsonPath } = readTemplateJson(dir, templateName);
  applyTemplateOverrides(templateJson, overridesForTemplate(context, templateName));

  let sectionConfig = templateJson.sections?.[sectionId];
  if (!sectionConfig) {
    // Same group fallback as production resolveTemplateSection: header/footer groups.
    for (const groupName of ["header-group", "footer-group"]) {
      const groupPath = path.join(dir, "sections", `${groupName}.json`);
      if (!fs.existsSync(groupPath)) continue;
      try {
        const groupJson = JSON.parse(fs.readFileSync(groupPath, "utf-8")) as TemplateJson;
        if (groupJson.sections?.[sectionId]) {
          sectionConfig = groupJson.sections[sectionId];
          break;
        }
      } catch (err) {
        throw new Error(`Invalid JSON in section group file: ${groupPath}: ${(err as Error).message}`);
      }
    }
  }
  if (!sectionConfig) {
    throw new Error(`Unknown section id "${sectionId}" in template "${templateName}" (${jsonPath})`);
  }
  const sectionType = sectionConfig.type || sectionId;
  const baseContext: Record<string, unknown> = { ...context, __sectionHooks: state.hooks };
  if (baseContext.template == null) baseContext.template = { name: templateName };
  if (baseContext.template_name == null) baseContext.template_name = templateName;
  activeContext.set(engine, baseContext);
  try {
    return await renderOneSection(engine, dir, sectionType, sectionId, sectionConfig, baseContext, true);
  } finally {
    activeContext.delete(engine);
  }
}

/**
 * Render one section by TYPE (not by template instance), with settings taken
 * from the section schema defaults — the same path `{% section 'name' %}`
 * uses. Used by the mock API for Shopify-style `?section_id=` rendering
 * (e.g. `/search/suggest?section_id=predictive-search`, where the theme JS
 * injects the response HTML into the results container). The caller must
 * supply the context the section reads (e.g. `predictive_search`).
 */
export async function renderStandaloneSection(
  engine: Liquid,
  themeDir: string,
  sectionType: string,
  context: Record<string, unknown>,
): Promise<string> {
  if (!/^[A-Za-z0-9_-]+$/.test(sectionType)) throw new Error(`Invalid section id: "${sectionType}"`);
  const dir = path.resolve(themeDir);
  const state = stateFor(engine, dir);
  const baseContext: Record<string, unknown> = { ...context, __sectionHooks: state.hooks };
  activeContext.set(engine, baseContext);
  try {
    return await state.hooks.renderSingleSection(sectionType, baseContext);
  } finally {
    activeContext.delete(engine);
  }
}
