/**
 * OPEN C CLI — offline theme preview server + static builder (moved from
 * web-base PR #32, now a standalone installable package).
 *
 *   openc serve <theme> [--port 3100] [--data <demo-dir-or-json>] [--db <sqlite-path> | --db :memory:] [--check]
 *   openc build <theme> [--out <dir>] [--data <demo-dir-or-json>] [--check]
 *   openc render <theme> --template <name> [--data <demo-dir-or-json>]
 *   openc extract <theme> [--todo|--merge]
 *   openc new <slug>
 *   openc check <theme>
 *   openc --help
 *
 * <theme> is either a slug (looked up under ./themes/_system, the web-base
 * layout) or a theme directory path (relative or absolute).
 *
 * Data comes from the theme demo package (themes/_system/<slug>/demo by
 * default) via src/theme-dev/store.js; Liquid rendering via
 * src/theme-dev/liquid.js; mock Storefront/Cart APIs via src/theme-dev/api.js.
 * Fail-closed: missing theme dir, settings_data.json, layout/theme.liquid or
 * demo data is a startup error, never a silent empty page.
 */
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createDevLiquidEngine, renderStandaloneSection, renderThemePage, renderThemeSection } from "./theme-dev/liquid.js";
import { resolveThemeSettings } from "./theme-dev/settings.js";
import { findCyclicThemeColors, findDeadSchemeFields, findFrozenSchemeColors, findUnscopedColorAliases } from "./vendor/schemeAliasCheck.js";
import { findTailwindLeaks } from "./vendor/themeTailwindGuard.js";
import { openDemoStore } from "./theme-dev/store.js";
import { buildCartJson, buildMockPaymentInstructions, createCartStore, getMockOrder, handleMockApi, listMockOrders, MOCK_PAYMENT_METHODS, MOCK_PICKUP_STORES, MOCK_PROVINCES } from "./theme-dev/api.js";
import { searchUiLibrary } from "./ui-library/search.js";
import { startUiLibraryServer } from "./ui-library/serve.js";
import { installBundledSkills } from "./ui-library/init-skills.js";
import { runRedesignGuards } from "./ui-library/redesign-check.js";

const THEMES_ROOT = path.resolve(process.cwd(), "themes", "_system");
// Directory of this file (src/) and the vendored web-base helpers next to it.
// The vendored scripts are resolved from here, never from process.cwd(),
// so `openc` works no matter where it is installed or invoked from.
const CLI_DIR = path.dirname(fileURLToPath(import.meta.url));
const VENDOR_DIR = path.join(CLI_DIR, "vendor");
// Bundled base for `openc new`: templates/skeleton ONLY (contract-header
// sections, no sample DOM). No git is ever used to fetch a base theme.
const TEMPLATES_DIR = path.join(CLI_DIR, "..", "templates");
const BUNDLED_BASE_THEME_DIR = path.join(TEMPLATES_DIR, "skeleton");
const DEFAULT_PORT = 3100;
const DEFAULT_BUILD_DIR = ".cache/theme-dev-build";
const CART_COOKIE = "theme_dev_cart";
const WATCH_DEBOUNCE_MS = 150;
const SLUG_RE = /^[a-z0-9][a-z0-9_-]*$/;

const USAGE = `theme-dev-server — offline theme preview server and static builder

Usage:
  openc serve <theme> [--port 3100] [--data <demo-dir-or-json>] [--db <sqlite-path> | --db :memory:] [--check]
  openc build <theme> [--out <dir>] [--data <demo-dir-or-json>] [--check]
  openc render <theme> --template <name> [--data <demo-dir-or-json>]
  openc extract <theme> [--todo|--merge]
  openc new <slug>
  openc check <theme>
  openc ui search <query> [--domains a,b] [--limit 5] [--json]
  openc ui serve [--port 3101] [--query <q>]
  openc init-skills [--to <dir>]
  openc --help

  <theme> is a slug (theme under ./themes/_system) or a theme directory path.

Commands:
  serve   Start the preview server (default port 3100, http://<theme>.localhost:3100).
          Watches the theme dir and reloads the Liquid engine on .liquid/.css/.json changes.
  build   Statically render every templates/*.json template to HTML files.
          Default out dir: <theme>/.cache/theme-dev-build/
  render  Render one template to stdout.
  extract Scan the theme for hardcoded UI text and lint anti-patterns, by
          running the vendored src/vendor/extractThemeStrings.ts (the same
          tool web-base runs as "npm run theme:extract"). Report only by
          default. --todo writes every string that neither the platform
          fallback nor the theme translates to <theme>/.cache/translate.todo.json;
          fill it in, then --merge copies it into <theme>/locales/vi.json.
          Needs no demo data and does not start a server.
  new     Scaffold a new theme from templates/skeleton (contract-header
          sections only, no sample DOM). Creates ./themes/_system/<slug> and renames
          the slug inside it. The new theme has no demo/ package yet: create
          one (theme-demo-package skill) before previewing it.
  check   Run every theme validator on a theme directory (Liquid/CSS/JS/
          multilingual/shared/metadata/contracts + scheme/Tailwind/redesign guards)
          and exit non-zero on failure. Same gates as "build --check".
  ui      Offline UI & design-token lookup (bundled Qiaomu + UIUX CSV BM25).
          "openc ui search <query> --json" returns style prompts, palettes,
          typography pairings & catalog links; "openc ui serve" launches a local
          visual explorer.
  init-skills
          Copy all bundled skills (theme-redesign, design-taste-frontend,
          gsap-*, caveman*, ui-review-critic, ...) into <dir>/.agents/skills.

Flags:
  --port <n>       Serve port (default 3100).
  --data <path>    Demo data dir or JSON file (default themes/_system/<slug>/demo).
  --db <path>      SQLite path for the demo store, or :memory: (default: store default).
  --out <dir>      Build output dir.
  --template <n>   Template name for render (without .json).
  --check          Run the vendored contract validator
                   (src/vendor/validateThemeContracts.mjs <themeDir> --strict)
                   and log pass/fail.
  --todo           (extract only) Write untranslated strings to
                   <theme>/.cache/translate.todo.json.
  --merge          (extract only) Merge the filled todo file into
                   <theme>/locales/vi.json.
  --help           Show this help.
`;

const SERVE_USAGE = `Usage: openc serve <theme> [--port 3100] [--data <demo-dir-or-json>] [--db <sqlite-path> | --db :memory:] [--check]`;
const BUILD_USAGE = `Usage: openc build <theme> [--out <dir>] [--data <demo-dir-or-json>] [--check]`;
const RENDER_USAGE = `Usage: openc render <theme> --template <name> [--data <demo-dir-or-json>]`;
const EXTRACT_USAGE = `Usage: openc extract <theme> [--todo|--merge]`;
const NEW_USAGE = `Usage: openc new <slug>`;
const CHECK_USAGE = `Usage: openc check <theme>`;
const UI_USAGE = `Usage:
  openc ui search <query> [--domains product,style,color,typography,landing,motion] [--limit 5] [--json]
  openc ui serve [--port 3101] [--query <q>]`;
const INIT_SKILLS_USAGE = `Usage: openc init-skills [--to <dir>]`;

/* ------------------------------------------------------------------ types */

type DemoStore = {
  listProducts: (opts?: Record<string, unknown>) => unknown;
  getProductBySlug: (slug: string) => unknown;
  listCollections: () => unknown;
  getCollectionBySlug: (slug: string) => unknown;
  searchProducts: (q: string, opts?: Record<string, unknown>) => unknown;
  listPosts: () => unknown;
  getPostBySlug: (slug: string) => unknown;
  listPages: () => unknown;
  getPageBySlug: (slug: string) => unknown;
  getMenu: (handle: string) => unknown;
  listReviews: (productSlug: string) => unknown;
  addReview: (productSlug: string, data: Record<string, unknown>) => unknown;
  getShop: () => unknown;
};

/**
 * Fake logged-in customer for preview only (contract stub, NOT a login):
 * lets the account + checkout templates render with a customer drop, the way
 * production does for a signed-in shopper. There is no auth behind it —
 * /account/login still has no OTP flow and /api/customer/otp stays 404.
 */
function buildStubCustomer(): Record<string, unknown> {
  const orders = listMockOrders().map((o) => {
    const order = o as Record<string, unknown>;
    return {
      ...order,
      customer_url: `/account/orders/${String(order["orderId"] ?? order["order_code"] ?? "")}`,
    };
  });
  const defaultAddress = {
    name: "Demo Customer", first_name: "Demo", last_name: "Customer",
    phone: "0900000000", address1: "123 Demo Street", address2: "",
    city: "Ho Chi Minh City", province: "Ho Chi Minh City", zip: "700000",
    country: "Vietnam",
  };
  return {
    id: "mock-customer", first_name: "Demo", last_name: "Customer",
    name: "Demo Customer", email: "demo@example.test", phone: "0900000000",
    default_address: defaultAddress, addresses: [defaultAddress],
    orders, orders_count: orders.length,
  };
}

type LiquidEngine = unknown;
type Carts = Record<string, unknown>;
type Context = Record<string, unknown>;

function fail(message: string): never {
  throw new Error(message);
}

function log(message: string): void {
  console.log(`theme-dev-server: ${message}`);
}

function logError(message: string): void {
  console.error(`theme-dev-server: ${message}`);
}

/* ------------------------------------------------------------- arg parsing */

interface ParsedArgs {
  command: string | undefined;
  slug: string | undefined;
  opts: Map<string, string | true>;
}

const BOOLEAN_FLAGS = new Set(["check", "help", "write", "json", "todo", "merge"]);

function parseArgs(argv: string[]): ParsedArgs {
  const command = argv[0] && !argv[0].startsWith("--") ? argv[0] : undefined;
  const rest = command === undefined ? argv : argv.slice(1);
  const slug = rest[0] && !rest[0].startsWith("--") ? rest[0] : undefined;
  const flagArgs = slug === undefined ? rest : rest.slice(1);
  const opts = new Map<string, string | true>();
  for (let i = 0; i < flagArgs.length; i += 1) {
    const token = flagArgs[i];
    if (!token.startsWith("--")) fail(`Unexpected argument '${token}'. ${commandUsage(command)}`);
    const eq = token.indexOf("=");
    const name = eq >= 0 ? token.slice(2, eq) : token.slice(2);
    if (!name) fail(`Invalid flag '${token}'. ${commandUsage(command)}`);
    if (BOOLEAN_FLAGS.has(name)) {
      if (eq >= 0) fail(`Flag --${name} takes no value. ${commandUsage(command)}`);
      opts.set(name, true);
      continue;
    }
    const value = eq >= 0 ? token.slice(eq + 1) : flagArgs[i + 1];
    if (eq < 0) {
      if (value === undefined || value.startsWith("--")) {
        fail(`Flag --${name} requires a value. ${commandUsage(command)}`);
      }
      i += 1;
    }
    if (!value) fail(`Flag --${name} requires a non-empty value. ${commandUsage(command)}`);
    opts.set(name, value);
  }
  return { command, slug, opts };
}

function commandUsage(command: string | undefined): string {
  if (command === "serve") return SERVE_USAGE;
  if (command === "build") return BUILD_USAGE;
  if (command === "render") return RENDER_USAGE;
  if (command === "extract") return EXTRACT_USAGE;
  if (command === "new") return NEW_USAGE;
  if (command === "check") return CHECK_USAGE;
  if (command === "ui") return UI_USAGE;
  if (command === "init-skills") return INIT_SKILLS_USAGE;
  return USAGE;
}

function requireFlags(opts: Map<string, string | true>, allowed: string[], command: string): void {
  for (const name of opts.keys()) {
    if (!allowed.includes(name)) {
      fail(`Unknown flag --${name} for '${command}'. ${commandUsage(command)}`);
    }
  }
}

function optString(opts: Map<string, string | true>, name: string): string | undefined {
  const v = opts.get(name);
  return typeof v === "string" ? v : undefined;
}

/* ---------------------------------------------------------- theme resolution */

/**
 * A theme is addressed either by slug (looked up under ./themes/_system,
 * the web-base layout) or by a directory path (relative or absolute).
 * Path mode is what makes the standalone CLI usable with a theme folder
 * checked out anywhere, e.g. `openc serve ./my-theme`.
 */
function isThemePathArg(arg: string): boolean {
  return arg.includes("/") || arg.includes(path.sep);
}

/** Display name for a theme: the slug, or the directory name in path mode. */
function themeName(arg: string, themeDir: string): string {
  return isThemePathArg(arg) ? path.basename(themeDir) : arg;
}

function resolveThemeDir(arg: string): string {
  const themeDir = isThemePathArg(arg)
    ? path.resolve(process.cwd(), arg)
    : path.join(THEMES_ROOT, arg);
  if (!isThemePathArg(arg) && !SLUG_RE.test(arg)) {
    fail(`Invalid theme slug '${arg}' (lowercase letters, digits, '-' and '_' only).`);
  }
  if (!fs.existsSync(themeDir) || !fs.statSync(themeDir).isDirectory()) {
    fail(
      isThemePathArg(arg)
        ? `Theme directory not found: ${themeDir}.`
        : `Theme directory not found: ${themeDir} (no theme '${arg}' under themes/_system).`,
    );
  }
  if (!fs.existsSync(path.join(themeDir, "layout", "theme.liquid"))) {
    fail(`Missing required file: ${path.join(themeDir, "layout", "theme.liquid")}.`);
  }
  if (!fs.existsSync(path.join(themeDir, "config", "settings_data.json"))) {
    fail(`Missing required file: ${path.join(themeDir, "config", "settings_data.json")}.`);
  }
  return themeDir;
}

/**
 * Extract only needs the theme directory to exist: it scans .liquid/.json
 * files and needs neither demo data nor layout/theme.liquid, so unlike
 * resolveThemeDir it does not require those.
 */
function resolveThemeDirForExtract(arg: string): string {
  const themeDir = isThemePathArg(arg)
    ? path.resolve(process.cwd(), arg)
    : path.join(THEMES_ROOT, arg);
  if (!isThemePathArg(arg) && !SLUG_RE.test(arg)) {
    fail(`Invalid theme slug '${arg}' (lowercase letters, digits, '-' and '_' only).`);
  }
  if (!fs.existsSync(themeDir) || !fs.statSync(themeDir).isDirectory()) {
    fail(
      isThemePathArg(arg)
        ? `Theme directory not found: ${themeDir}.`
        : `Theme directory not found: ${themeDir} (no theme '${arg}' under themes/_system).`,
    );
  }
  return themeDir;
}

function resolveDataDir(themeDir: string, dataOpt: string | undefined): string {
  if (dataOpt !== undefined) {
    const resolved = path.resolve(process.cwd(), dataOpt);
    if (!fs.existsSync(resolved)) {
      fail(`Demo data path not found: ${resolved} (pass --data <demo-dir-or-json>).`);
    }
    return resolved;
  }
  const demoDir = path.join(themeDir, "demo");
  if (!fs.existsSync(demoDir)) {
    fail(
      `Demo data directory not found: ${demoDir}. Pass --data <demo-dir-or-json> to point at demo data.`,
    );
  }
  return demoDir;
}

function readJsonFile<T>(file: string): T {
  return JSON.parse(fs.readFileSync(file, "utf8")) as T;
}

function listTemplateNames(themeDir: string): string[] {
  const dir = path.join(themeDir, "templates");
  if (!fs.existsSync(dir)) fail(`Missing required directory: ${dir}.`);
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => f.slice(0, -".json".length))
    .sort();
}

function templateExists(themeDir: string, name: string): boolean {
  return fs.existsSync(path.join(themeDir, "templates", `${name}.json`));
}

/* ------------------------------------------------------------ cart handling */

function parseCookies(req: IncomingMessage): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const eq = part.indexOf("=");
    if (eq > 0) out[part.slice(0, eq).trim()] = decodeURIComponent(part.slice(eq + 1).trim());
  }
  return out;
}

/**
 * Call a store method that may be sync or async and fall back on error. The
 * demo store methods are synchronous, so calling .catch() on their plain
 * return value would throw — always go through this helper instead.
 */
async function safe<T>(fn: () => T | Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch {
    return fallback;
  }
}

/** Resolve the Shopify-shaped cart drop from the theme_dev_cart cookie. */
async function resolveCart(
  store: DemoStore,
  carts: Carts,
  req: IncomingMessage,
): Promise<Record<string, unknown>> {
  const emptyState = { id: "", lines: [], note: null, attributes: {}, discountCode: null, wishlist: [] };
  const cartId = parseCookies(req)[CART_COOKIE];
  if (!cartId) return buildCartJson(store as never, emptyState as never) as Record<string, unknown>;
  const getter = carts["getCart"] ?? carts["get"];
  if (typeof getter === "function") {
    try {
      const cart = await (getter as (id: string) => unknown).call(carts, cartId);
      if (cart && typeof cart === "object") {
        return buildCartJson(store as never, cart as never) as Record<string, unknown>;
      }
    } catch (err) {
      logError(`Failed to load cart ${cartId}: ${(err as Error).message}`);
    }
  }
  return buildCartJson(store as never, emptyState as never) as Record<string, unknown>;
}

/* ---------------------------------------------------------- context building */

function asArray(value: unknown): Array<Record<string, unknown>> {
  return Array.isArray(value) ? (value as Array<Record<string, unknown>>) : [];
}

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

interface DevContext {
  store: DemoStore;
  carts: Carts;
  settings: unknown;
  slug: string;
  baseUrl: string;
  req: IncomingMessage;
}

async function buildBaseContext(env: DevContext, pagePath: string): Promise<Context> {
  const { store } = env;
  const [products, collections, posts, pages, shopData] = await Promise.all([
    safe(() => store.listProducts(), []),
    // Each collection carries its products, so collections[handle].products works on any page.
    safe(() => store.listCollections().map((c) => store.getCollectionBySlug(String((c as { slug?: unknown }).slug)) ?? c), []),
    safe(() => store.listPosts(), []),
    safe(() => store.listPages(), []),
    safe(() => store.getShop(), null),
  ]);
  const shop = asObject(shopData);
  const productList = asArray(products);
  const collectionList = asArray(collections);
  const postList = asArray(posts);
  const pageList = asArray(pages);

  // Shopify-style `collections` drop: a real array (so {% for %} and .size see
  // only the real collections) with handle-keyed properties attached (so
  // collections[handle] and collections.all resolve, like production).
  // NOTE: do NOT turn this into a plain object map — LiquidJS `for` over an
  // object yields its keys, which would break the list-collections template.
  const collectionsDrop = collectionList as Array<Record<string, unknown>> & Record<string, unknown>;
  for (const c of collectionList) {
    const handle = String(c["handle"] ?? c["slug"] ?? "");
    if (handle) collectionsDrop[handle] = c;
  }
  collectionsDrop["all"] = {
    id: "all", slug: "all", handle: "all", title: "All products", name: "All products",
    products: productList, products_count: productList.length, url: "/collections/all",
  };

  // Menus: every demo menu is a linklist (like production), not just the
  // two well-known handles — a theme may link any menu (e.g. the footer
  // "Information" column uses `footer-menu`). A missing menu is an empty
  // linklist, never a crash.
  const linklists: Record<string, unknown> = {};
  const menuHandles = new Set<string>(["main-menu", "footer"]);
  for (const h of await safe(() => store.listMenuHandles(), [] as string[])) menuHandles.add(String(h));
  for (const handle of menuHandles) {
    try {
      const menu = await store.getMenu(handle);
      if (menu) linklists[handle] = menu;
    } catch {
      // No menu with this handle in the demo data.
    }
  }

  // Blogs: group posts by their blog handle (first post category in demo
  // data). Blog title/url come from the matching post category when present.
  const blogs: Record<string, Record<string, unknown>> = {};
  for (const post of postList) {
    const handle = String(post["blog_handle"] ?? post["blog"] ?? "news");
    const category = collectionList.find((c) => String(c["slug"] ?? "") === handle);
    const blog = (blogs[handle] ??= {
      handle, slug: handle, id: handle,
      title: String(category?.["title"] ?? category?.["name"] ?? handle),
      url: `/blogs/${handle}`, comments_enabled: true, articles: [],
    });
    (blog["articles"] as Array<Record<string, unknown>>).push(post);
    blog["articles_count"] = (blog["articles"] as unknown[]).length;
  }

  // `all_products`: handle-keyed product map (the `products` array above is
  // the ordered list; this is the lookup drop themes read as
  // all_products[handle] and that hydratePickers resolves section pickers
  // against). Built from the same views, so no second query.
  const allProducts: Record<string, unknown> = {};
  for (const p of productList) {
    const handle = String(p["handle"] ?? p["slug"] ?? "");
    if (handle) allProducts[handle] = p;
  }

  // `pages`: handle-keyed map from the optional demo content/pages.json
  // (empty when the demo has no pages — the drop still exists).
  const pagesDrop: Record<string, unknown> = {};
  for (const pg of pageList) {
    const handle = String(pg["handle"] ?? pg["slug"] ?? "");
    if (handle) pagesDrop[handle] = pg;
  }

  // `localization`: language + available languages from the demo manifest
  // locales (en + vi for the muse demo). The current one is the `locale`
  // cookie set by POST /localization, "en" until the switcher is used.
  const demoLocales = Array.isArray(shop["locales"]) ? (shop["locales"] as unknown[]).map(String) : ["en"];
  const availableLanguages = (demoLocales.length > 0 ? demoLocales : ["en"]).map((code) => ({
    iso_code: code,
    name: code === "vi" ? "Vietnamese" : "English",
    endonym_name: code === "vi" ? "Tiếng Việt" : "English",
  }));

  const wantedLocale = parseCookies(env.req)["locale"] ?? "en";
  const currentLocale = demoLocales.includes(wantedLocale) ? wantedLocale : "en";

  const cart = await resolveCart(env.store, env.carts, env.req);

  return {
    shop: {
      name: shop["name"] ?? env.slug,
      url: env.baseUrl,
      currency: "VND",
      money_format: "{{amount}}₫",
      description: "",
      // shop.turnstile is intentionally NOT mocked: it is a production
      // captcha site key, so templates read it as nil here.
      ...shop,
      url: env.baseUrl,
      currency: "VND",
    },
    settings: env.settings,
    // Production global listing the shop's enabled plugins. The CLI only
    // enables plugins whose backends it actually stubs; today that is
    // 'product-review' (the product-reviews section renders only when this
    // is present or the section's always_show is on). Add a key here only
    // together with its stub, so a gated section never renders broken.
    active_plugins: ["product-review", "flash-sale", "gift-product", "digital-downloads"],
    // Shop setting "sign in to review": `OPENC_REVIEW_REQUIRE_LOGIN=1 openc serve ...` previews it.
    product_reviews: { require_login: process.env.OPENC_REVIEW_REQUIRE_LOGIN === "1" },
    routes: {
      root_url: "/",
      all_products_collection_url: "/collections/all",
      collections_url: "/collections",
      cart_url: "/cart",
      checkout_url: "/checkout",
      blogs_url: "/blogs",
      search_url: "/search",
      account_url: "/account",
      account_login_url: "/account/login",
      account_wishlist_url: "/account/wishlist",
    },
    collections: collectionsDrop,
    products: productList,
    all_products: allProducts,
    pages: pagesDrop,
    customer: buildStubCustomer(),
    localization: {
      language: { iso_code: currentLocale },
      available_languages: availableLanguages,
    },
    cart,
    linklists,
    blogs,
    articles: postList,
    // Same top-level global as web-base (plugin custom objects, public fields only).
    metaobjects: shop["metaobjects"] ?? {},
    request: {
      path: pagePath,
      host: env.req.headers.host ?? "",
      locale: { iso_code: currentLocale },
    },
    content_for_header: "",
    canonical_url: `${env.baseUrl}${pagePath}`,
  };
}

/* ------------------------------------------------------------------ */
/* Collection pagination (route layer owns slicing, like production:   */
/* the vendored {% paginate %} tag is a pass-through, it does not cut  */
/* the array itself).                                                 */
/* ------------------------------------------------------------------ */

/** Products per page for the collection template (templates/collection.json -> main section settings, default 12). */
function getCollectionPerPage(themeDir: string): number {
  try {
    const json = JSON.parse(fs.readFileSync(path.join(themeDir, "templates", "collection.json"), "utf-8")) as {
      sections?: Record<string, { settings?: Record<string, unknown> }>;
    };
    const raw = json.sections?.main?.settings?.products_per_page;
    const n = typeof raw === "number" ? raw : Number(raw);
    if (Number.isFinite(n) && n >= 1 && n <= 100) return Math.floor(n);
  } catch {
    // Missing/invalid template JSON: fall back to the schema default.
  }
  return 12;
}

/** Sort a copy of the collection products the way Shopify's sort_by does. Unknown values keep store order. */
function sortCollectionProducts(products: Array<Record<string, unknown>>, sortBy: string): Array<Record<string, unknown>> {
  const sorted = [...products];
  const priceOf = (p: Record<string, unknown>) => Number(p["effective_price"] ?? p["price"] ?? 0);
  const titleOf = (p: Record<string, unknown>) => String(p["title"] ?? p["name"] ?? "");
  switch (sortBy) {
    case "price-ascending":
      sorted.sort((a, b) => priceOf(a) - priceOf(b) || titleOf(a).localeCompare(titleOf(b)));
      break;
    case "price-descending":
      sorted.sort((a, b) => priceOf(b) - priceOf(a) || titleOf(a).localeCompare(titleOf(b)));
      break;
    case "title-ascending":
      sorted.sort((a, b) => titleOf(a).localeCompare(titleOf(b)));
      break;
    case "title-descending":
      sorted.sort((a, b) => titleOf(b).localeCompare(titleOf(a)));
      break;
    case "created-descending":
      sorted.reverse(); // Store order is oldest first (rowid ASC); newest first = reversed.
      break;
    default:
      break; // created-ascending, best-selling, featured, manual, "": store order.
  }
  return sorted;
}

/** Shopify-style `paginate` drop for the pagination snippet (numbered mode): pages, current_page, previous/next, parts. */
function buildPaginateDrop(
  pagePath: string,
  sortBy: string,
  currentPage: number,
  pages: number,
  pageSize: number,
  items: number,
): Record<string, unknown> {
  const urlFor = (page: number): string => {
    const params = new URLSearchParams();
    if (sortBy) params.set("sort_by", sortBy);
    params.set("page", String(page));
    return `${pagePath}?${params.toString()}`;
  };
  // Windowed parts: first, last, current ± 1, with "…" gaps in between.
  const shown = new Set<number>([1, pages]);
  for (let p = currentPage - 1; p <= currentPage + 1; p++) if (p >= 1 && p <= pages) shown.add(p);
  const parts: Array<Record<string, unknown>> = [];
  let last = 0;
  for (const p of [...shown].sort((a, b) => a - b)) {
    if (p - last > 1) parts.push({ title: "…", url: "", is_link: false });
    parts.push({ title: p, url: urlFor(p), is_link: p !== currentPage });
    last = p;
  }
  return {
    page_size: pageSize,
    current_page: currentPage,
    pages,
    items,
    previous: currentPage > 1 ? { title: currentPage - 1, url: urlFor(currentPage - 1), is_link: true } : null,
    next: currentPage < pages ? { title: currentPage + 1, url: urlFor(currentPage + 1), is_link: true } : null,
    parts,
  };
}

/** Enrich the base context with the drops a specific template expects. */
async function contextForTemplate(
  env: DevContext,
  base: Context,
  templateName: string,
  extra: Record<string, unknown> = {},
): Promise<Context> {
  const ctx: Context = { ...base, template: templateName, page_title: String(base["shop"] ? (asObject(base["shop"])["name"] ?? env.slug) : env.slug), ...extra };
  const { store } = env;
  if (templateName === "product") {
    const slug = String(extra["productSlug"] ?? "");
    const product = slug
      ? await safe(() => store.getProductBySlug(slug), null)
      : (asArray(base["products"])[0] ?? null);
    ctx["product"] = product ?? null;
    if (product) {
      const reviews = await safe(() => store.listReviews(String(asObject(product)["handle"] ?? slug)), []);
      ctx["reviews"] = reviews;
      // `recommendations.products`: same-collection products for the PDP
      // cross-sell fallback (product.metafields.custom.cross_sell | default:
      // recommendations.products). Never the product itself.
      const handle = String(asObject(product)["handle"] ?? slug);
      const ownCollections = (asObject(product)["collections"] as unknown[]) ?? [];
      let recs: Array<Record<string, unknown>> = [];
      for (const c of ownCollections) {
        // product.collections entries are collection objects ({slug, handle,
        // title, url}), not slugs: String(c) gave "[object Object]", no
        // collection ever matched, and recommendations fell back to the
        // first products in the catalogue (mascara/lipstick under a men's
        // lotion). Read the slug/handle off the object, like api.ts does.
        const collSlug = typeof c === "string" ? c : String(asObject(c)["slug"] ?? asObject(c)["handle"] ?? "");
        if (!collSlug) continue;
        const found = asArray(await safe(() => store.listProducts({ collection: collSlug }), []));
        recs = found.filter((p) => String(p["handle"] ?? p["slug"] ?? "") !== handle);
        if (recs.length > 0) break;
      }
      if (recs.length === 0) {
        recs = asArray(await safe(() => store.listProducts(), [])).filter(
          (p) => String(p["handle"] ?? p["slug"] ?? "") !== handle,
        );
      }
      ctx["recommendations"] = { products: recs.slice(0, 4) };
    }
  } else if (templateName === "collection") {
    const slug = String(extra["collectionSlug"] ?? "");
    let collection: unknown = null;
    if (extra["term"]) {
      collection = extra["term"];
    } else if (slug === "all") {
      collection = { handle: "all", title: "All products", products: base["products"], products_count: asArray(base["products"]).length, url: "/collections/all" };
    } else if (slug) {
      collection = await safe(() => store.getCollectionBySlug(slug), null);
    } else {
      collection = asArray(base["collections"])[0] ?? null;
    }
    // Pagination (route layer): slice collection.products by ?page= and the
    // template's products_per_page, honour ?sort_by=, and expose a
    // Shopify-style `paginate` drop. products_count stays the TOTAL so the
    // "N products" label is right on every page; the {% paginate %} tag
    // itself is a pass-through, so the section iterates only this page.
    const colObj = asObject(collection ?? {});
    const perPage = Number(extra["__perPage"] ?? 12) || 12;
    const sortBy = String(extra["__sortBy"] ?? "");
    const sorted = sortCollectionProducts(asArray(colObj["products"] ?? []), sortBy);
    const total = sorted.length;
    const pages = Math.max(1, Math.ceil(total / perPage));
    let currentPage = parseInt(String(extra["__page"] ?? "1"), 10);
    if (!Number.isFinite(currentPage) || currentPage < 1) currentPage = 1;
    if (currentPage > pages) currentPage = pages;
    const pagePath = String(asObject(base["request"])["path"] ?? `/collections/${slug || "all"}`);
    ctx["collection"] = { ...colObj, products: sorted.slice((currentPage - 1) * perPage, currentPage * perPage), products_count: total };
    ctx["paginate"] = buildPaginateDrop(pagePath, sortBy, currentPage, pages, perPage, total);
  } else if (templateName === "article") {
    const slug = String(extra["postSlug"] ?? "");
    const article = slug
      ? await safe(() => store.getPostBySlug(slug), null)
      : (asArray(base["articles"])[0] ?? null);
    ctx["article"] = article ?? null;
    if (article) {
      const handle = String(asObject(article)["blog_handle"] ?? asObject(article)["blog"] ?? "news");
      ctx["blog"] = (asObject(base["blogs"]) as Record<string, unknown>)[handle] ?? null;
    }
  } else if (templateName === "blog" && extra["term"]) {
    ctx["blog"] = extra["term"];
    ctx["articles"] = asObject(extra["term"])["articles"] ?? [];
  } else if (templateName === "blog") {
    const handle = String(extra["blogHandle"] ?? "");
    const blogs = asObject(base["blogs"]) as Record<string, unknown>;
    ctx["blog"] = (handle ? blogs[handle] : Object.values(blogs)[0]) ?? null;
  } else if (templateName === "search") {
    const q = String(extra["query"] ?? "");
    const found = q
      ? await safe(() => store.searchProducts(q), { results: [], total: 0 })
      : { results: [], total: 0 };
    const results = asArray((found as Record<string, unknown>)["results"]);
    // `search.performed` (the template gates on it) + `search.resources`
    // (same shape as /search/suggest JSON) so the search page renders
    // products, collections and articles like production.
    const qLower = q.toLowerCase();
    const matchedCollections = q
      ? asArray(base["collections"]).filter((c) => `${c["title"] ?? ""} ${c["excerpt"] ?? ""}`.toLowerCase().includes(qLower))
      : [];
    const matchedArticles = q
      ? asArray(base["articles"]).filter((p) => `${p["title"] ?? ""} ${p["excerpt"] ?? ""} ${p["body"] ?? ""}`.toLowerCase().includes(qLower))
      : [];
    ctx["search"] = {
      terms: q, performed: q.length > 0, results, results_count: results.length,
      resources: {
        products: results,
        collections: matchedCollections.map((c) => ({ title: c["title"], handle: c["slug"], url: `/collections/${c["slug"]}` })),
        articles: matchedArticles.map((p) => ({ title: p["title"], handle: p["slug"], url: `/blogs/${p["slug"]}` })),
        pages: [],
        queries: q ? [q] : [],
      },
    };
  } else if (templateName === "checkout") {
    ctx["payment_methods"] = MOCK_PAYMENT_METHODS;
    ctx["fulfillment_methods"] = [
      { method: "delivery", title: "Shipping delivery", enabled: true },
      { method: "pickup", title: "Store pickup", enabled: true },
    ];
    ctx["pickup_stores"] = MOCK_PICKUP_STORES;
    ctx["provinces"] = MOCK_PROVINCES;
    ctx["methodConfig"] = {
      delivery: true,
      pickup: true,
      paymentMethods: MOCK_PAYMENT_METHODS,
      stores: MOCK_PICKUP_STORES,
      provinces: MOCK_PROVINCES,
    };
  } else if (templateName === "page" || templateName.startsWith("page.")) {
    const slug = String(extra["pageSlug"] ?? "");
    ctx["page"] = slug ? await safe(() => store.getPageBySlug(slug), null) : null;
  } else if (templateName === "order-confirmation") {
    const code = String(extra["orderCode"] ?? "");
    const foundOrder = code ? (getMockOrder(code) as Record<string, unknown> | undefined) ?? null : null;
    if (foundOrder) {
      ctx["order"] = foundOrder;
      ctx["paymentInstructionHtml"] = String(foundOrder["paymentInstructionHtml"] ?? "");
      ctx["pickupStore"] = foundOrder["pickupStore"] ?? null;
      ctx["downloadableItems"] = Array.isArray(foundOrder["downloadableItems"]) ? foundOrder["downloadableItems"] : [];
    } else {
      // Static build / preview fallback so /order-confirmation shows realistic confirmation + QR structure.
      const fallbackPay = buildMockPaymentInstructions("DEMO1024", "bank_transfer", 1250000);
      ctx["order"] = {
        order_number: "DEMO1024",
        name: "DEMO1024",
        financial_status: "pending",
        payment_method: "bank_transfer",
        payment_instructions: fallbackPay.structured,
        subtotal_price: 1220000,
        total_discounts: 0,
        total_shipping_price: 30000,
        total_price: 1250000,
        line_items: [],
      };
      ctx["paymentInstructionHtml"] = fallbackPay.html;
      ctx["pickupStore"] = null;
      ctx["downloadableItems"] = [];
    }
    ctx["upsellProducts"] = asArray(base["products"]).slice(0, 4);
  } else if (templateName === "customers/order") {
    const code = String(extra["orderCode"] ?? "");
    const foundOrder = code ? (getMockOrder(code) as Record<string, unknown> | undefined) ?? null : null;
    if (foundOrder) {
      ctx["order"] = foundOrder;
      ctx["downloadableItems"] = Array.isArray(foundOrder["downloadableItems"]) ? foundOrder["downloadableItems"] : [];
    } else {
      ctx["order"] = listMockOrders()[0] ?? null;
      const o = ctx["order"] as Record<string, unknown> | null;
      ctx["downloadableItems"] = o && Array.isArray(o["downloadableItems"]) ? o["downloadableItems"] : [];
    }
  } else if (templateName === "customers/wishlist") {
    const cartId = parseCookies(env.req)[CART_COOKIE];
    const getter = env.carts["getCart"] ?? env.carts["get"];
    const rawCart = cartId && typeof getter === "function" ? await safe(() => (getter as (id: string) => unknown).call(env.carts, cartId), null) : null;
    const rawIds = asArray(asObject(rawCart)["wishlist"]).map(String);
    const wishlistProducts = (await Promise.all(rawIds.map((slug) => safe(() => store.getProductBySlug(slug), null)))).filter((p): p is Record<string, unknown> => p != null);
    ctx["products"] = wishlistProducts;
    ctx["wishlist_ids"] = rawIds;
  }
  return ctx;
}

/* ------------------------------------------------------- contract check (--check) */

/** web-base `validate:theme` guards that need only the theme dir (scheme aliases, dead scheme fields, Tailwind leaks). */
function runThemeGuards(themeDir: string): boolean {
  const problems: string[] = [];
  // Contract-header / free themes carry design tokens globally and do not
  // use color_schemes: scheme guards would only produce false failures.
  let skipSchemeGuards = false;
  try {
    const manifest = JSON.parse(
      fs.readFileSync(path.join(themeDir, "section-contracts.json"), "utf8"),
    ) as Record<string, unknown>;
    if (manifest["freeTheme"] === true || manifest["skeletonTheme"] === true || manifest["contractTheme"] === true) {
      skipSchemeGuards = true;
    }
  } catch { /* no manifest: fall through to schema check */ }
  if (!skipSchemeGuards) {
    try {
      const schemaRaw = fs.readFileSync(
        path.join(themeDir, "config", "settings_schema.json"), "utf8",
      );
      if (!schemaRaw.includes('"color_schemes"')) skipSchemeGuards = true;
    } catch { /* unreadable schema: keep guards */ }
  }
  if (skipSchemeGuards) {
    log("Theme guards: scheme checks skipped (skeleton/free theme or no color_schemes); Tailwind guard still runs.");
  }
  for (const m of skipSchemeGuards ? [] : findUnscopedColorAliases(themeDir)) {
    problems.push(`colour alias not redeclared in the scheme block (changing a section scheme will not recolour children): ${m}`);
  }
  for (const id of skipSchemeGuards ? [] : findDeadSchemeFields(themeDir)) {
    problems.push(`scheme field "${id}" is editable but theme-variables.liquid never reads it`);
  }
  for (const v of skipSchemeGuards ? [] : findCyclicThemeColors(themeDir)) {
    problems.push(`Tailwind self-referencing colour ${v} is not redeclared in the scheme block (bg-x/text-x resolve to nothing)`);
  }
  for (const m of skipSchemeGuards ? [] : findFrozenSchemeColors(themeDir)) {
    problems.push(`colour does not follow the section scheme: ${m}`);
  }
  for (const leak of findTailwindLeaks(themeDir)) {
    problems.push(`Tailwind is not allowed in any theme (write plain CSS: tokens + base + per-section): ${leak}`);
  }
  if (problems.length === 0) {
    log("Theme guards passed (scheme aliases, dead scheme fields, cyclic/frozen colours, Tailwind leaks).");
    return true;
  }
  for (const p of problems) logError(p);
  logError(`Theme guards FAILED (${problems.length} problem(s)).`);
  return false;
}

function runContractCheck(themeDir: string): Promise<boolean> {
  return new Promise((resolve) => {
    const child: ChildProcess = spawn(
      "node",
      [path.join(VENDOR_DIR, "validateThemeContracts.mjs"), themeDir, "--strict"],
      { cwd: process.cwd(), stdio: "inherit" },
    );
    child.on("error", (err) => {
      logError(`Contract check failed to start: ${err.message}`);
      resolve(false);
    });
    child.on("close", (code) => {
      if (code === 0) log("Contract check passed (validateThemeContracts.mjs --strict).");
      else logError(`Contract check FAILED (exit code ${code}).`);
      const guardsOk = runThemeGuards(themeDir);
      resolve(code === 0 && guardsOk);
    });
  });
}

function runSubprocess(command: string, args: string[], cwd: string): Promise<number> {
  return new Promise((resolve) => {
    const child: ChildProcess = spawn(command, args, { cwd, stdio: "inherit" });
    child.on("error", () => resolve(1));
    child.on("close", (code) => resolve(code ?? 1));
  });
}

/**
 * Shared theme gates used by `openc check` and `build --check`: every
 * ported validator (Liquid/CSS/JS/multilingual/shared styles/DOM lock)
 * plus the contract check (contracts + scheme/Tailwind guards). Each gate
 * prints its own report; this function adds one PASS/FAIL line per gate
 * and returns true only if every non-skipped gate passes.
 *
 * The metadata gate (validate-metadata.mjs) is SKIPPED, not failed: it
 * scans web-base's src/graphql/metadata/objects, which openc-cli does not
 * ship, so there is no metadata input to check here.
 *
 * Validators run with cwd set to the package root so their
 * process.cwd()-relative lookups (e.g. the vendored locales) resolve the
 * same way no matter where `openc` is invoked from. The theme dir is
 * always passed as an absolute path.
 */
async function runThemeChecks(themeDir: string): Promise<boolean> {
  const pkgRoot = path.join(CLI_DIR, "..");
  const tsx = resolveTsxCli();
  const gates: Array<{ name: string; file: string; runner: "tsx" | "node" }> = [
    { name: "Reference shots", file: "scripts/check-reference.mjs", runner: "node" },
    { name: "Liquid", file: "scripts/validateThemeLiquid.ts", runner: "tsx" },
    { name: "Liquid engine", file: "scripts/validateLiquidEngine.mjs", runner: "node" },
    { name: "W3C HTML/ARIA", file: "scripts/validateThemeW3cHtml.mjs", runner: "node" },
    { name: "CSS", file: "scripts/validateThemeCss.ts", runner: "tsx" },
    { name: "JS", file: "scripts/validateThemeJs.ts", runner: "tsx" },
    { name: "Multilingual", file: "scripts/validateThemeMultilingual.ts", runner: "tsx" },
    { name: "Shared styles", file: "scripts/validateThemeSharedStyles.mjs", runner: "node" },
    { name: "DOM lock", file: "scripts/validateCloneDomLock.ts", runner: "tsx" },
  ];
  let passed = 0;
  let failed = 0;
  for (const gate of gates) {
    const scriptPath = path.join(pkgRoot, gate.file);
    if (!fs.existsSync(scriptPath)) {
      log(`[check] ${gate.name}: SKIPPED (script not found: ${gate.file}).`);
      continue;
    }
    log(`[check] ${gate.name}: running ${gate.file} ...`);
    const code =
      gate.runner === "tsx"
        ? await runSubprocess(process.execPath, [tsx, scriptPath, themeDir], pkgRoot)
        : await runSubprocess(process.execPath, [scriptPath, themeDir], pkgRoot);
    if (code === 0) {
      passed += 1;
      log(`[check] ${gate.name}: PASS.`);
    } else {
      failed += 1;
      logError(`[check] ${gate.name}: FAIL (exit code ${code}).`);
    }
  }
  log("[check] Metadata: SKIPPED (validate-metadata.mjs scans web-base src/graphql/metadata/objects, which openc-cli does not ship).");
  const redesign = runRedesignGuards(themeDir);
  if (redesign.hardcodedHexInSections.length > 0) {
    const sample = redesign.hardcodedHexInSections.slice(0, 5).map((h) => `${h.file}:${h.line} (${h.match})`).join(", ");
    log(`[check] Redesign guard WARN: ${redesign.hardcodedHexInSections.length} hardcoded hex color(s) in assets/sections/*.css (prefer var(--color-*)): ${sample}`);
  }
  for (const warn of redesign.gsapWarnings) {
    log(`[check] Redesign guard WARN: ${warn}`);
  }
  log("[check] Contracts + guards:");
  const contractsOk = await runContractCheck(themeDir);
  if (contractsOk) passed += 1;
  else failed += 1;
  log(`[check] ${passed} gate(s) passed, ${failed} gate(s) failed.`);
  return failed === 0;
}

/* ------------------------------------------------------- string extraction */

/**
 * Resolve the tsx CLI entrypoint through normal Node module resolution, so
 * it works whether tsx is nested under this package or hoisted to a parent
 * node_modules (e.g. a global install).
 */
function resolveTsxCli(): string {
  const require = createRequire(import.meta.url);
  try {
    return require.resolve("tsx/cli");
  } catch {
    const pkgJson = require.resolve("tsx/package.json");
    return path.join(path.dirname(pkgJson), "dist", "cli.mjs");
  }
}

/**
 * Run the vendored string extractor (src/vendor/extractThemeStrings.ts) as
 * a subprocess and return its exit code. Reuse — not a copy — is deliberate:
 * the original script is top-level code (it parses process.argv and runs
 * on import, and exports nothing), so importing it would execute the scan
 * inside this process and exit it. Spawning keeps a single source of
 * truth for the extraction regexes and the Lingui dictionary logic:
 * `openc extract` always behaves exactly like web-base's
 * `npm run theme:extract`. The child inherits stdio, so its report prints
 * as-is. Extract is NOT wired into serve --check or watch mode: it only
 * reads files when explicitly invoked, and --write must stay an explicit,
 * separate action. The extractor is run with this package's own tsx (via
 * the resolved tsx CLI entrypoint), never with `npx`, so it works offline
 * and in global installs.
 */
function runStringExtract(themeDir: string, flags: string[]): Promise<number> {
  return new Promise((resolve) => {
    const scriptPath = path.join(VENDOR_DIR, "extractThemeStrings.ts");
    if (!fs.existsSync(scriptPath)) {
      logError(`String extractor not found: ${scriptPath}.`);
      resolve(1);
      return;
    }
    const args = [resolveTsxCli(), scriptPath, themeDir];
    args.push(...flags);
    const child: ChildProcess = spawn(process.execPath, args, { cwd: process.cwd(), stdio: "inherit" });
    child.on("error", (err) => {
      logError(`String extractor failed to start: ${err.message}`);
      resolve(1);
    });
    child.on("close", (code) => {
      resolve(code ?? 1);
    });
  });
}

/* ------------------------------------------------------------- static assets */

const CONTENT_TYPES: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".pdf": "application/pdf",
  ".mp4": "video/mp4",
};

function serveStaticFile(res: ServerResponse, themeDir: string, relPath: string): boolean {
  return serveStaticFileFrom(res, path.resolve(themeDir, "assets"), relPath);
}

/** Serve a file from an explicit base dir, guarding against path traversal. */
function serveStaticFileFrom(res: ServerResponse, baseDir: string, relPath: string): boolean {
  const dir = path.resolve(baseDir);
  const file = path.resolve(dir, relPath);
  if (!file.startsWith(dir + path.sep)) return false;
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return false;
  res.writeHead(200, { "content-type": CONTENT_TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
  return true;
}

/* ---------------------------------------------------------- section rendering */

interface SectionEntry {
  type?: string;
  settings?: Record<string, unknown>;
  blocks?: Record<string, { type?: string; settings?: Record<string, unknown> }>;
  block_order?: string[];
}

/**
 * Render one section through the Liquid engine directly (Shopify Section
 * Rendering API shape is assembled by the caller). Returns null when the
 * engine does not expose a file renderer.
 */
async function renderSection(
  engine: LiquidEngine,
  themeDir: string,
  sectionId: string,
  ctx: Context,
): Promise<string | null> {
  const renderFile = (engine as { renderFile?: unknown })["renderFile"];
  if (typeof renderFile !== "function") return null;
  const indexJson = path.join(themeDir, "templates", "index.json");
  if (!fs.existsSync(indexJson)) return null;
  const sections = asObject(readJsonFile<Record<string, unknown>>(indexJson)["sections"]) as Record<
    string,
    SectionEntry
  >;
  const entry = sections[sectionId];
  if (!entry?.type) return null;
  const blocks = (entry.block_order ?? Object.keys(entry.blocks ?? {})).map((id) => ({
    id,
    type: (entry.blocks ?? {})[id]?.type ?? "",
    settings: (entry.blocks ?? {})[id]?.settings ?? {},
  }));
  const scope: Context = {
    ...ctx,
    section: { id: sectionId, settings: entry.settings ?? {}, blocks },
  };
  const html = await (renderFile as (file: string, scope: Context) => Promise<string> | string).call(
    engine,
    `sections/${entry.type}.liquid`,
    scope,
  );
  return String(html);
}

/* ------------------------------------------------------------------- server */

interface ServerEnv {
  store: DemoStore;
  carts: Carts;
  slug: string;
  themeDir: string;
  demoMediaDir: string;
  baseUrl: string;
  getEngine: () => LiquidEngine;
  getSettings: () => unknown;
}

function sendHtml(res: ServerResponse, status: number, html: string): void {
  res.writeHead(status, { "content-type": "text/html; charset=utf-8" });
  res.end(html);
}

function sendJson(res: ServerResponse, status: number, value: unknown): void {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(value));
}

async function render404(
  env: ServerEnv,
  req: IncomingMessage,
  res: ServerResponse,
  pagePath: string,
): Promise<void> {
  if (templateExists(env.themeDir, "404")) {
    try {
      const base = await buildBaseContext(
        { store: env.store, carts: env.carts, settings: env.getSettings(), slug: env.slug, baseUrl: env.baseUrl, req },
        pagePath,
      );
      const ctx = await contextForTemplate(
        { store: env.store, carts: env.carts, settings: env.getSettings(), slug: env.slug, baseUrl: env.baseUrl, req },
        base,
        "404",
      );
      const html = await renderThemePage(env.getEngine(), env.themeDir, "404", ctx);
      sendHtml(res, 404, String(html));
      return;
    } catch (err) {
      logError(`Failed to render 404 template: ${(err as Error).message}`);
    }
  }
  sendHtml(res, 404, "<!doctype html><html><body><h1>404 — Page not found</h1></body></html>");
}

async function handlePageRoute(
  env: ServerEnv,
  req: IncomingMessage,
  res: ServerResponse,
  pagePath: string,
  query: URLSearchParams,
): Promise<void> {
  const segments = pagePath.split("/").filter(Boolean);
  let templateName: string | undefined;
  let extra: Record<string, unknown> = {};

  if (pagePath === "/") {
    templateName = "index";
  } else if (segments[0] === "products" && segments.length === 1) {
    templateName = "collection";
    extra = { collectionSlug: "all" };
  } else if (segments[0] === "products" && segments.length === 2) {
    templateName = "product";
    extra = { productSlug: segments[1] };
  } else if (segments[0] === "collections" && segments.length === 1) {
    templateName = "list-collections";
  } else if (segments[0] === "collections" && segments.length === 2) {
    templateName = "collection";
    extra = { collectionSlug: segments[1] };
  } else if (segments[0] === "blogs" && segments.length === 2) {
    templateName = "blog";
    extra = { blogHandle: segments[1] };
  } else if (segments[0] === "blogs" && segments.length === 3) {
    templateName = "article";
    extra = { blogHandle: segments[1], postSlug: segments[2] };
  } else if (segments[0] === "search" && segments.length === 1) {
    templateName = "search";
    extra = { query: query.get("q") ?? "" };
  } else if (segments[0] === "checkout" && segments.length === 1) {
    templateName = "checkout";
  } else if (segments[0] === "account" && segments.length === 1) {
    templateName = "customers/account";
  } else if (segments[0] === "account" && segments.length === 2 && segments[1] === "login") {
    templateName = "customers/login";
  } else if (segments[0] === "account" && segments.length === 2 && segments[1] === "wishlist") {
    templateName = "customers/wishlist";
  } else if (segments[0] === "account" && segments.length === 3 && segments[1] === "orders") {
    templateName = "customers/order";
    extra = { orderCode: segments[2] };
  } else if (segments[0] === "contact" && segments.length === 1) {
    templateName = "page.contact";
  } else if (segments[0] === "order-confirmation") {
    templateName = "order-confirmation";
    extra = { orderCode: segments[1] ?? "" };
  } else if (segments[0] === "pages" && segments.length === 2) {
    templateName = `page.${segments[1]}`;
    extra = { pageSlug: segments[1] };
  } else if (segments[0] === "cart" && segments.length === 1) {
    templateName = "cart";
  }

  // /<taxonomy>/<term>: `templates/<taxonomy>.json` wins; a product taxonomy falls back to
  // collection, a post taxonomy to category then blog (same order as web-base).
  let termTemplate: string | undefined;
  if (templateName === undefined && segments.length === 3 && segments[0] === "blog" && env.store.getTaxonomy(segments[1])?.objectType === "post") {
    res.writeHead(301, { Location: `/${segments[1]}/${segments[2]}` });
    res.end();
    return;
  }
  const taxonomy = segments.length === 2 ? env.store.getTaxonomy(segments[0]) : null;
  if (templateName === undefined && taxonomy) {
    const term = await safe(() => env.store.getTerm(taxonomy.slug, segments[1]), null);
    if (term) {
      templateName = taxonomy.objectType === "product" ? "collection" : "blog";
      extra = { term, collectionSlug: segments[1] };
      const names = taxonomy.objectType === "product" ? [taxonomy.slug, "collection"] : [taxonomy.slug, "category", "blog"];
      termTemplate = names.find((name) => templateExists(env.themeDir, name));
    }
  }

  // /pages/:handle: a per-page template (page.<handle>.json) wins, otherwise
  // the generic page.json renders with the `page` drop (production behaviour).
  if (templateName !== undefined && templateName.startsWith("page.") && !templateExists(env.themeDir, templateName) && templateExists(env.themeDir, "page")) {
    templateName = "page";
  }

  if (templateName === undefined || !templateExists(env.themeDir, templateName)) {
    await render404(env, req, res, pagePath);
    return;
  }

  // Collection pages honour ?page= / ?sort_by= (passed with a __ prefix so
  // they never collide with Liquid drops).
  if (templateName === "collection") {
    extra = {
      ...extra,
      __page: query.get("page") ?? "",
      __sortBy: query.get("sort_by") ?? "",
      __perPage: getCollectionPerPage(env.themeDir),
    };
  }

  // Product / collection / article slugs that do not exist in demo data are 404s.
  if (templateName === "product" && extra["productSlug"]) {
    const product = await safe(() => env.store.getProductBySlug(String(extra["productSlug"])), null);
    if (!product) {
      await render404(env, req, res, pagePath);
      return;
    }
  }
  if (templateName === "collection" && !extra["term"] && extra["collectionSlug"] && extra["collectionSlug"] !== "all") {
    const collection = await safe(() => env.store.getCollectionBySlug(String(extra["collectionSlug"])), null);
    if (!collection) {
      await render404(env, req, res, pagePath);
      return;
    }
  }
  if (templateName === "article" && extra["postSlug"]) {
    const post = await safe(() => env.store.getPostBySlug(String(extra["postSlug"])), null);
    if (!post) {
      await render404(env, req, res, pagePath);
      return;
    }
  }

  const devCtx: DevContext = {
    store: env.store,
    carts: env.carts,
    settings: env.getSettings(),
    slug: env.slug,
    baseUrl: env.baseUrl,
    req,
  };
  const base = await buildBaseContext(devCtx, pagePath);
  const ctx = await contextForTemplate(devCtx, base, templateName, extra);

  // Shopify Section Rendering API: `?section_id=<type>` returns just that
  // section's HTML, without the layout — the quick-view modal fetches
  // `/products/<slug>?section_id=quick-view` and injects the response into
  // the modal body, so a full page here renders the whole storefront
  // inside the modal. Render by section TYPE with schema defaults, using
  // the page context (so `product` is set on PDP quick views).
  const sectionId = query.get("section_id");
  if (sectionId) {
    const html = await renderStandaloneSection(env.getEngine(), env.themeDir, sectionId, ctx);
    sendHtml(res, 200, String(html));
    return;
  }

  const html = await renderThemePage(env.getEngine(), env.themeDir, termTemplate ?? templateName, ctx);
  sendHtml(res, 200, String(html));
}

function createRequestHandler(env: ServerEnv): (req: IncomingMessage, res: ServerResponse) => void {
  return (req, res) => {
    void (async () => {
      try {
        const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
        const pagePath = decodeURIComponent(url.pathname);

        // (1) Mock Storefront / Cart API — handled by src/theme-dev/api.js.
        // The API can render sections as HTML (Shopify-style ?section_id=);
        // the renderer lives in liquid.js, so pass a callback that builds
        // the page context and renders the section by type.
        if (await handleMockApi(req, res, {
          store: env.store,
          carts: env.carts,
          renderSection: async (sectionType, context) => {
            const devCtx: DevContext = {
              store: env.store, carts: env.carts, settings: env.getSettings(),
              slug: env.slug, baseUrl: env.baseUrl, req,
            };
            const base = await buildBaseContext(devCtx, "/search");
            return renderStandaloneSection(env.getEngine(), env.themeDir, sectionType, { ...base, ...context });
          },
          // `sections=main` on cart calls: render the cart template's main
          // section (instance id "main", else its first section) with the
          // request's cart so plugin-cart can swap the cart page in place.
          renderCartMainSection: async () => {
            const cartTemplatePath = path.join(env.themeDir, "templates", "cart.json");
            if (!fs.existsSync(cartTemplatePath)) return null;
            const tpl = readJsonFile<{ sections?: Record<string, unknown>; order?: string[] }>(cartTemplatePath);
            const sectionId = tpl.sections?.["main"] ? "main" : tpl.order?.[0];
            if (!sectionId) return null;
            const devCtx: DevContext = {
              store: env.store, carts: env.carts, settings: env.getSettings(),
              slug: env.slug, baseUrl: env.baseUrl, req,
            };
            const base = await buildBaseContext(devCtx, "/cart");
            const ctx = await contextForTemplate(devCtx, base, "cart");
            return renderThemeSection(env.getEngine(), env.themeDir, sectionId, { ...ctx, template_name: "cart" });
          },
        })) return;

        // (2) Theme static assets.
        if (pagePath.startsWith("/assets/")) {
          if (serveStaticFile(res, env.themeDir, pagePath.slice("/assets/".length))) return;
          await render404(env, req, res, pagePath);
          return;
        }
        if (pagePath.startsWith("/cdn/")) {
          const rest = pagePath.slice("/cdn/".length).replace(/^shop\/files\//, "");
          if (serveStaticFile(res, env.themeDir, rest)) return;
          await render404(env, req, res, pagePath);
          return;
        }
        // (2b) Demo media files referenced as /demo-media/<file> in demo data.
        if (pagePath.startsWith("/demo-media/")) {
          if (serveStaticFileFrom(res, env.demoMediaDir, pagePath.slice("/demo-media/".length))) return;
          await render404(env, req, res, pagePath);
          return;
        }

        // (3) Section Rendering API: /?sections=<id1,id2>
        const sectionsParam = url.searchParams.get("sections");
        if (sectionsParam !== null) {
          const ids = sectionsParam.split(",").map((s) => s.trim()).filter(Boolean);
          const devCtx: DevContext = {
            store: env.store,
            carts: env.carts,
            settings: env.getSettings(),
            slug: env.slug,
            baseUrl: env.baseUrl,
            req,
          };
          const base = await buildBaseContext(devCtx, pagePath);
          const ctx = await contextForTemplate(devCtx, base, "index");
          const sections: Record<string, string> = {};
          for (const id of ids) {
            const html = await renderSection(env.getEngine(), env.themeDir, id, ctx);
            if (html === null) {
              sendJson(res, 500, {
                error: "Section rendering is not supported by the Liquid engine (no renderFile).",
              });
              return;
            }
            sections[id] = html;
          }
          sendJson(res, 200, { sections });
          return;
        }

        // (4) Page routes.
        await handlePageRoute(env, req, res, pagePath, url.searchParams);
      } catch (err) {
        // Never crash the server on a render error: log + 500 with the message (dev mode).
        const message = err instanceof Error ? err.message : String(err);
        logError(`${req.method} ${req.url} — ${message}`);
        if (!res.headersSent) {
          sendHtml(
            res,
            500,
            `<!doctype html><html><body><h1>500 — Render error</h1><pre>${escapeHtml(message)}</pre></body></html>`,
          );
        } else {
          res.end();
        }
      }
    })();
  };
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/* -------------------------------------------------------------- watch mode */

function watchThemeDir(
  themeDir: string,
  onReload: (relPath: string) => void,
): Array<fs.FSWatcher> {
  const watchers: Array<fs.FSWatcher> = [];
  const dirs = [
    themeDir,
    "layout",
    "sections",
    "snippets",
    "templates",
    "assets",
    "config",
    "locales",
  ]
    .map((d) => (d === themeDir ? themeDir : path.join(themeDir, d)))
    .filter((d) => fs.existsSync(d) && fs.statSync(d).isDirectory());
  let timer: NodeJS.Timeout | undefined;
  let pending: string | undefined;
  for (const dir of dirs) {
    try {
      const watcher = fs.watch(dir, (eventType, filename) => {
        if (!filename || !/\.(liquid|css|json)$/.test(filename)) return;
        pending = path.relative(themeDir, path.join(dir, filename)).replace(/\\/g, "/");
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          if (pending) {
            onReload(pending);
            pending = undefined;
          }
        }, WATCH_DEBOUNCE_MS);
      });
      watcher.on("error", (err) => logError(`Watcher error on ${dir}: ${err.message}`));
      watchers.push(watcher);
    } catch (err) {
      logError(`Cannot watch ${dir}: ${(err as Error).message}`);
    }
  }
  return watchers;
}

/* ----------------------------------------------------------------- commands */

async function cmdServe(slug: string, opts: Map<string, string | true>): Promise<void> {
  const portRaw = optString(opts, "port");
  const port = portRaw !== undefined ? Number(portRaw) : DEFAULT_PORT;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    fail(`Invalid --port '${portRaw}' (must be an integer 1-65535).`);
  }
  const themeDir = resolveThemeDir(slug);
  const name = themeName(slug, themeDir);
  const dataDir = resolveDataDir(themeDir, optString(opts, "data"));
  const dbPath = optString(opts, "db");

  const store = (await openDemoStore({ themeDir, dataDir, dbPath })) as DemoStore;
  const carts = (await createCartStore()) as Carts;
  const baseUrl = `http://${name}.localhost:${port}`;

  // Liquid engine + settings, reloadable by the watcher.
  const liquidModule = (await import("./theme-dev/liquid.js")) as Record<string, unknown>;
  const clearDevLiquidEngine = liquidModule["clearDevLiquidEngine"] as
    | ((themeDir: string) => unknown)
    | undefined;
  const clearCache =
    typeof liquidModule["clearDevLiquidCache"] === "function"
      ? (liquidModule["clearDevLiquidCache"] as (engine: unknown) => unknown)
      : typeof liquidModule["clearLiquidCache"] === "function"
        ? (liquidModule["clearLiquidCache"] as (engine: unknown) => unknown)
        : undefined;
  let engine: LiquidEngine = createDevLiquidEngine(themeDir, { baseUrl });
  let settings: unknown = resolveThemeSettings(themeDir);

  const reload = async (relPath: string): Promise<void> => {
    try {
      if (typeof clearDevLiquidEngine === "function") {
        clearDevLiquidEngine(themeDir);
      } else if (clearCache) {
        await clearCache(engine);
      } else {
        engine = createDevLiquidEngine(themeDir, { baseUrl });
      }
      settings = resolveThemeSettings(themeDir);
      log(`Changed ${relPath} — reloaded theme.`);
    } catch (err) {
      logError(`Reload after change to ${relPath} failed: ${(err as Error).message}`);
    }
  };

  const env: ServerEnv = {
    store,
    carts,
    slug: name,
    themeDir,
    demoMediaDir: path.join(dataDir, "media"),
    baseUrl,
    getEngine: () => engine,
    getSettings: () => settings,
  };
  const server = http.createServer(createRequestHandler(env));
  server.on("error", (err: NodeJS.ErrnoException) => {
    if (err.code === "EADDRINUSE") fail(`Port ${port} is already in use (try --port <other>).`);
    fail(`Server error: ${err.message}`);
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, () => resolve());
  });
  log(`Serving theme '${name}' at ${baseUrl}`);
  log(`Theme dir: ${themeDir}`);
  log(`Demo data: ${dataDir}${dbPath ? ` (db: ${dbPath})` : ""}`);
  log("Watching theme files for changes (.liquid/.css/.json). Press Ctrl+C to stop.");

  watchThemeDir(themeDir, (relPath) => {
    void reload(relPath);
  });

  if (opts.get("check") === true) {
    // Non-blocking: serving continues whether the check passes or fails.
    void runContractCheck(themeDir);
  }

  await new Promise<void>((resolve) => {
    const shutdown = (): void => {
      server.close(() => resolve());
    };
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
  });
}

async function cmdBuild(slug: string, opts: Map<string, string | true>): Promise<void> {
  const themeDir = resolveThemeDir(slug);
  const name = themeName(slug, themeDir);
  const dataDir = resolveDataDir(themeDir, optString(opts, "data"));
  const dbPath = optString(opts, "db");
  const outDir = path.resolve(
    process.cwd(),
    optString(opts, "out") ?? path.join(themeDir, DEFAULT_BUILD_DIR),
  );

  const store = (await openDemoStore({ themeDir, dataDir, dbPath })) as DemoStore;
  const carts = (await createCartStore()) as Carts;
  const baseUrl = `http://${name}.localhost:${DEFAULT_PORT}`;
  const engine: LiquidEngine = createDevLiquidEngine(themeDir, { baseUrl });
  const settings: unknown = resolveThemeSettings(themeDir);

  const names = listTemplateNames(themeDir);
  if (names.length === 0) fail(`No templates found in ${path.join(themeDir, "templates")}.`);
  fs.mkdirSync(outDir, { recursive: true });

  // A dummy request object is enough for context building (no cart cookie).
  const fakeReq = { headers: {} } as IncomingMessage;
  const devCtx: DevContext = { store, carts, settings, slug: name, baseUrl, req: fakeReq };
  const base = await buildBaseContext(devCtx, "/");
  let written = 0;
  for (const name of names) {
    const ctx = await contextForTemplate(devCtx, base, name);
    const html = await renderThemePage(engine, themeDir, name, ctx);
    const outFile = path.join(outDir, `${name}.html`);
    fs.writeFileSync(outFile, `${String(html)}\n`);
    log(`Rendered ${name}.json → ${path.relative(process.cwd(), outFile)}`);
    written += 1;
  }
  log(`Built ${written} template(s) into ${outDir}.`);

  if (opts.get("check") === true) {
    await runThemeChecks(themeDir);
  }
}

async function cmdRender(slug: string, opts: Map<string, string | true>): Promise<void> {
  const templateName = optString(opts, "template");
  if (!templateName) fail(`--template <name> is required for render. ${RENDER_USAGE}`);
  const themeDir = resolveThemeDir(slug);
  const name = themeName(slug, themeDir);
  const dataDir = resolveDataDir(themeDir, optString(opts, "data"));
  const dbPath = optString(opts, "db");

  if (!templateExists(themeDir, templateName)) {
    fail(`Template not found: ${path.join(themeDir, "templates", `${templateName}.json`)}.`);
  }
  const store = (await openDemoStore({ themeDir, dataDir, dbPath })) as DemoStore;
  const carts = (await createCartStore()) as Carts;
  const baseUrl = `http://${name}.localhost:${DEFAULT_PORT}`;
  const engine: LiquidEngine = createDevLiquidEngine(themeDir, { baseUrl });
  const settings: unknown = resolveThemeSettings(themeDir);

  const fakeReq = { headers: {} } as IncomingMessage;
  const devCtx: DevContext = { store, carts, settings, slug: name, baseUrl, req: fakeReq };
  const base = await buildBaseContext(devCtx, "/");
  const ctx = await contextForTemplate(devCtx, base, templateName);
  const html = await renderThemePage(engine, themeDir, templateName, ctx);
  process.stdout.write(String(html));
}

async function cmdExtract(slug: string, opts: Map<string, string | true>): Promise<void> {
  const themeDir = resolveThemeDirForExtract(slug);
  const flags = ["todo", "merge"].filter((f) => opts.get(f) === true).map((f) => `--${f}`);
  if (!flags.length) log("Report only — nothing will be written. Pass --todo to export untranslated strings.");
  const code = await runStringExtract(themeDir, flags);
  if (code !== 0) {
    fail(`String extraction failed (exit code ${code}).`);
  }
}

/* ------------------------------------------------------- theme scaffolding */

/**
 * theme-redesign skill rule: theme (and category) names must not contain
 * `&`, `and` or `và`. Checked per hyphen/underscore segment so names like
 * "candle" (which merely contains "and" as a substring) still pass.
 */
function validateNewSlug(slug: string): void {
  if (!SLUG_RE.test(slug)) {
    fail(`Invalid theme slug '${slug}' (lowercase letters, digits, '-' and '_' only).`);
  }
  if (slug.includes("&")) {
    fail(`Invalid theme slug '${slug}': theme names must not contain '&' (theme-redesign skill rule).`);
  }
  const segments = slug.toLowerCase().split(/[-_]/);
  if (segments.includes("and") || segments.includes("và")) {
    fail(`Invalid theme slug '${slug}': theme names must not contain 'and' or 'và' (theme-redesign skill rule).`);
  }
}

function countFilesRecursive(dir: string): number {
  let count = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) count += countFilesRecursive(p);
    else if (entry.isFile()) count += 1;
  }
  return count;
}

function writeJsonFile(file: string, value: unknown): void {
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

/**
 * Scaffold a new theme from templates/skeleton only. There is no --from
 * sample theme to copy. The destination is always ./themes/_system/<slug>
 * so the new theme is immediately addressable by slug. Renames the slug
 * inside the copy (config/settings_schema.json theme_info.theme_name and
 * section-contracts.json "theme" + description path). Refuses to overwrite
 * an existing directory. Never touches git or any other repository: the
 * base is the bundled skeleton (contract headers, no sample DOM).
 */
async function cmdNew(slug: string, opts: Map<string, string | true>): Promise<void> {
  validateNewSlug(slug);
  if (opts.has("from")) {
    fail("`openc new` forks templates/skeleton only; copying a sample theme (--from) is not supported.");
  }
  const sourceDir = BUNDLED_BASE_THEME_DIR;
  const sourceSlug = path.basename(sourceDir);
  if (!fs.existsSync(sourceDir) || !fs.statSync(sourceDir).isDirectory()) {
    fail(`Base theme directory not found: ${sourceDir}.`);
  }
  if (!fs.existsSync(path.join(sourceDir, "layout", "theme.liquid"))) {
    fail(`Base theme is missing layout/theme.liquid: ${sourceDir}.`);
  }
  const destDir = path.join(THEMES_ROOT, slug);
  if (fs.existsSync(destDir)) {
    fail(`Theme directory already exists: ${destDir} (refusing to overwrite).`);
  }
  fs.cpSync(sourceDir, destDir, { recursive: true });
  const copied = countFilesRecursive(destDir);

  const displayName = slug.charAt(0).toUpperCase() + slug.slice(1);
  const schemaFile = path.join(destDir, "config", "settings_schema.json");
  if (fs.existsSync(schemaFile)) {
    const schema = readJsonFile<unknown>(schemaFile);
    // settings_schema.json is a top-level array whose first element is the
    // { name: "theme_info", theme_name, ... } group; tolerate the object
    // shape ({ theme_info: {...} }) too.
    const groups = Array.isArray(schema) ? schema : [schema];
    for (const group of groups) {
      if (group && typeof group === "object") {
        const g = group as Record<string, unknown>;
        const themeInfo =
          g["name"] === "theme_info"
            ? g
            : (g["theme_info"] as Record<string, unknown> | undefined);
        if (themeInfo && typeof themeInfo === "object") {
          themeInfo["theme_name"] = displayName;
        }
      }
    }
    writeJsonFile(schemaFile, schema);
  }
  const contractsFile = path.join(destDir, "section-contracts.json");
  if (fs.existsSync(contractsFile)) {
    const contracts = readJsonFile<Record<string, unknown>>(contractsFile);
    if (typeof contracts["theme"] === "string") contracts["theme"] = slug;
    if (typeof contracts["description"] === "string") {
      contracts["description"] = (contracts["description"] as string).replace(
        `themes/_system/${sourceSlug}`,
        `themes/_system/${slug}`,
      );
    }
    writeJsonFile(contractsFile, contracts);
  }

  log(`Created theme '${slug}' from ${sourceDir}`);
  log(`Theme dir: ${destDir}`);
  log(`Files copied: ${copied} (theme_name set to '${displayName}'; section-contracts.json theme set to '${slug}').`);
  log(
    `NOTE: the new theme has no demo/ package yet. Create one first (theme-demo-package skill), ` +
      `then preview it with \`openc serve ${slug}\` (default port 3100).`,
  );
  log(
    `NOTE: sections are contract-header placeholders. Code DOM/CSS per section ` +
      `from the reference site / Refero, keep the JS plugin core hooks, and ` +
      `accept each section with the 1:1 comparison script before moving on.`,
  );
}

/**
 * `openc check <theme>`: run every theme gate and fail the process when
 * any gate fails. Same gates as `build --check`.
 */
async function cmdCheck(slug: string, _opts: Map<string, string | true>): Promise<void> {
  const themeDir = resolveThemeDir(slug);
  const ok = await runThemeChecks(themeDir);
  if (!ok) fail(`Theme check FAILED for '${slug}'. See the gate failures above.`);
  log(`Theme check PASSED for '${slug}'.`);
}

async function cmdUi(args: string[]): Promise<void> {
  const sub = args[0];
  if (!sub || sub === "--help" || sub === "-h") {
    console.log(UI_USAGE);
    return;
  }
  if (sub === "search") {
    const terms: string[] = [];
    let domains: string[] = [];
    let limit = 5;
    let asJson = false;
    for (let i = 1; i < args.length; i += 1) {
      const tok = args[i];
      if (tok === "--json") {
        asJson = true;
      } else if (tok === "--domains" && args[i + 1]) {
        domains = args[++i].split(",").map((s) => s.trim()).filter(Boolean);
      } else if (tok.startsWith("--domains=")) {
        domains = tok.slice(10).split(",").map((s) => s.trim()).filter(Boolean);
      } else if (tok === "--limit" && args[i + 1]) {
        limit = Number(args[++i]) || 5;
      } else if (tok.startsWith("--limit=")) {
        limit = Number(tok.slice(8)) || 5;
      } else if (!tok.startsWith("--")) {
        terms.push(tok);
      } else {
        fail(`Unknown flag '${tok}' for 'ui search'. ${UI_USAGE}`);
      }
    }
    const query = terms.join(" ").trim();
    if (!query) fail(`Search query required. ${UI_USAGE}`);
    const result = searchUiLibrary(query, { domains, limit });
    if (asJson) {
      console.log(JSON.stringify(result, null, 2));
      return;
    }
    console.log(`=== OpenC UI Lookup: "${result.query}" ===`);
    if (result.qiaomu.styles.length > 0) {
      console.log("\n[Visual Styles]");
      for (const s of result.qiaomu.styles) {
        console.log(`- ${String(s.name)} (${String(s.slug)}): ${String(s.tagline ?? "")}`);
      }
    }
    if (result.qiaomu.components.length > 0) {
      console.log("\n[UI Components]");
      for (const c of result.qiaomu.components) {
        console.log(`- ${String(c.name)}: ${String(c.tagline ?? "")}`);
      }
    }
    for (const [dom, rows] of Object.entries(result.uiux)) {
      console.log(`\n[UIUX: ${dom}]`);
      for (const r of rows) console.log(`- ${JSON.stringify(r)}`);
    }
    if (result.qiaomu.catalog.length > 0) {
      console.log("\n[Catalog References]");
      for (const item of result.qiaomu.catalog) {
        console.log(`- ${item.brand} (${item.category}): ${item.previewUrl}`);
      }
    }
    return;
  }
  if (sub === "serve") {
    let port = 3101;
    let query = "luxury jewelry";
    for (let i = 1; i < args.length; i += 1) {
      const tok = args[i];
      if (tok === "--port" && args[i + 1]) port = Number(args[++i]) || 3101;
      else if (tok.startsWith("--port=")) port = Number(tok.slice(7)) || 3101;
      else if (tok === "--query" && args[i + 1]) query = args[++i];
      else if (tok.startsWith("--query=")) query = tok.slice(8);
      else fail(`Unknown argument '${tok}' for 'ui serve'. ${UI_USAGE}`);
    }
    await startUiLibraryServer(port, query);
    await new Promise(() => {});
    return;
  }
  fail(`Unknown ui subcommand '${sub}'. ${UI_USAGE}`);
}

async function cmdInitSkills(args: string[]): Promise<void> {
  if (args.includes("--help") || args.includes("-h")) {
    console.log(INIT_SKILLS_USAGE);
    return;
  }
  let target = process.cwd();
  for (let i = 0; i < args.length; i += 1) {
    const tok = args[i];
    if (tok === "--to" && args[i + 1]) target = args[++i];
    else if (tok.startsWith("--to=")) target = tok.slice(5);
    else if (!tok.startsWith("--")) target = tok;
    else fail(`Unknown flag '${tok}' for 'init-skills'. ${INIT_SKILLS_USAGE}`);
  }
  const res = installBundledSkills(target);
  log(`Installed ${res.installed.length} skills into ${res.targetDir}: ${res.installed.join(", ")}`);
}

/* --------------------------------------------------------------------- main */

async function main(): Promise<void> {
  const rawArgs = process.argv.slice(2);
  if (rawArgs[0] === "ui") {
    await cmdUi(rawArgs.slice(1));
    return;
  }
  if (rawArgs[0] === "init-skills") {
    await cmdInitSkills(rawArgs.slice(1));
    return;
  }
  const { command, slug, opts } = parseArgs(rawArgs);

  if (opts.get("help") === true || command === "help") {
    console.log(command === undefined ? USAGE : commandUsage(command));
    return;
  }
  if (command === undefined) {
    console.error(USAGE);
    fail("No command given (serve | build | render | extract | new | check).");
  }
  if (
    command !== "serve" &&
    command !== "build" &&
    command !== "render" &&
    command !== "extract" &&
    command !== "new" &&
    command !== "check"
  ) {
    fail(`Unknown command '${command}'. ${USAGE}`);
  }
  if (!slug) fail(`Theme slug required. ${commandUsage(command)}`);

  if (command === "serve") {
    requireFlags(opts, ["port", "data", "db", "check", "help"], command);
    await cmdServe(slug, opts);
  } else if (command === "build") {
    requireFlags(opts, ["out", "data", "db", "check", "help"], command);
    await cmdBuild(slug, opts);
  } else if (command === "extract") {
    requireFlags(opts, ["todo", "merge", "help"], command);
    await cmdExtract(slug, opts);
  } else if (command === "new") {
    requireFlags(opts, ["from", "help"], command);
    await cmdNew(slug, opts);
  } else if (command === "check") {
    requireFlags(opts, ["help"], command);
    await cmdCheck(slug, opts);
  } else {
    requireFlags(opts, ["template", "data", "db", "help"], command);
    await cmdRender(slug, opts);
  }
}

main()
  .then(() => process.exit(process.exitCode ?? 0))
  .catch((err) => {
    console.error(`theme-dev-server: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
