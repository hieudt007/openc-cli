/**
 * Theme dev mock store: loads a theme demo package (JSON, source of truth)
 * and seeds it into SQLite (node:sqlite, no new dependency). All API queries
 * go through SQL; the raw JSON is never filtered in JS after seeding.
 *
 * URL convention: `@media/<file>` tokens resolve to `/demo-media/<file>`,
 * served as static files from the theme's `demo/media/` directory (W1).
 * Product ids are the product slugs; variant ids are the demo variant keys.
 * Prices are stored as integer VND (USD x vndPerUnit, rounded to 1000).
 */
import { bookingMetaobjects } from "./bookings.js";
import { BOOKING_RESOURCE_OBJECTS } from "../vendor/demo/demoPackage.js";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

// --- Demo package shapes (mirror src/services/themes/demo/demoPackage.ts) ---
export interface DemoManifest {
  version: number;
  theme: string;
  shop: { slug: string; name: string };
  sourceLocale: "en";
  baseLocale: "vi";
  locales: string[];
  sourceCurrency: "USD" | "VND";
  vndPerUnit: number;
  plugins: string[];
  contentHash: string;
}
export interface DemoVariant {
  key: string;
  sku: string | null;
  attributes: Record<string, string>;
  price: string;
  salePrice: string | null;
  stock: number | null;
  status: string | null;
}
export interface DemoProduct {
  vendor?: string | null;
  brand?: string | null;
  slug: string;
  name: string;
  sku: string | null;
  price: string;
  salePrice: string | null;
  stock: number | null;
  excerpt: string | null;
  description: string | null;
  contentBlocks: unknown;
  imageUrls: string[];
  status: string;
  layout: string | null;
  hasVariants: boolean;
  variants: DemoVariant[];
  collections: string[];
  flat: Record<string, unknown>;
  /** Terms of shop-defined taxonomies: { <taxonomy slug>: [term slug] }. */
  taxonomies?: Record<string, string[]>;
  /** Optional per-product metafields: { namespace: { key: value } }. Seed into the metafields table. */
  metafields?: Record<string, Record<string, unknown>>;
}
export interface DemoCategory {
  type: string;
  slug: string;
  name: string;
  parent: string | null;
  excerpt: string | null;
  body: string | null;
  contentBlocks: unknown;
  seo: unknown;
  coverImage: string | null;
  /** Optional per-collection metafields: { namespace: { key: value } }. */
  metafields?: Record<string, Record<string, unknown>>;
}
export interface DemoPost {
  type: string;
  slug: string;
  title: string;
  body: string | null;
  contentBlocks: unknown;
  excerpt: string | null;
  coverImage: string | null;
  status: string;
  layout: string | null;
  categories: string[];
  /** Terms of shop-defined taxonomies: { <taxonomy slug>: [term slug] }. */
  taxonomies?: Record<string, string[]>;
  /** Optional per-article metafields: { namespace: { key: value } }. */
  metafields?: Record<string, Record<string, unknown>>;
  /** Optional ISO publish date; preview falls back to a slug-derived date. */
  publishedAt?: string | null;
}
export interface DemoTaxonomy {
  slug: string;
  name: string;
  objectType: "product" | "post";
  relation: "one" | "many";
}
/** Taxonomies every shop has; their terms are categories of type "product" / "post". */
const SYSTEM_TAXONOMIES: DemoTaxonomy[] = [
  { slug: "collections", name: "Collections", objectType: "product", relation: "many" },
  { slug: "category", name: "Category", objectType: "post", relation: "many" },
];
export interface DemoPage {
  slug: string;
  title: string;
  body: string | null;
  excerpt: string | null;
  coverImage: string | null;
  status: string;
  layout: string | null;
}
export interface DemoRecord {
  entityId: string;
  data: Record<string, unknown>;
}
export type DemoOverlay = Record<string, Record<string, string>>;

export interface DemoStore {
  listProducts(opts?: { collection?: string; sort?: string; limit?: number; offset?: number }): unknown[];
  getProductBySlug(slug: string): unknown | null;
  listCollections(): unknown[];
  getCollectionBySlug(slug: string): unknown | null;
  getTaxonomy(slug: string): DemoTaxonomy | null;
  /** One term of a taxonomy with its products or articles. */
  getTerm(taxonomy: string, slug: string): Record<string, unknown> | null;
  searchProducts(q: string, opts?: { limit?: number; offset?: number }): { results: unknown[]; total: number };
  listPosts(): unknown[];
  getPostBySlug(slug: string): unknown | null;
  listPages(): unknown[];
  getPageBySlug(slug: string): unknown | null;
  getMenu(handle: string): unknown | null;
  /** All menu handles in the demo (production exposes every menu as a linklist). */
  listMenuHandles(): string[];
  listReviews(productSlug: string): unknown[];
  /** Insert a submitted review (status "pending", like production) and return its view. */
  addReview(productSlug: string, data: { customerName: string; rating: number; comment?: string | null; attachmentUrls?: string[] }): unknown;
  getShop(): Record<string, unknown>;
  close(): void;
}

const MEDIA_TOKEN = /@media\/([A-Za-z0-9._-]+)/g;
const DEMO_MEDIA_URL = "/demo-media/";

function fail(message: string): never {
  throw new Error(message);
}

function readJsonFile<T>(file: string): T {
  let raw: string;
  try {
    raw = fs.readFileSync(file, "utf8");
  } catch {
    fail(`Cannot read file: ${file}`);
  }
  try {
    return JSON.parse(raw!) as T;
  } catch (err) {
    fail(`Invalid JSON in ${file}: ${(err as Error).message}`);
  }
}

function readJsonIfExists<T>(file: string, fallback: T): T {
  return fs.existsSync(file) ? readJsonFile<T>(file) : fallback;
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function setPath(obj: Record<string, unknown>, dotted: string, value: unknown): void {
  const parts = dotted.split(".");
  let cur: Record<string, unknown> = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const next = cur[parts[i]];
    if (next == null || typeof next !== "object") cur[parts[i]] = {};
    cur = cur[parts[i]] as Record<string, unknown>;
  }
  cur[parts[parts.length - 1]] = value;
}

/** Resolve `@media/<file>` tokens to `/demo-media/<file>` URLs, recursively. */
function replaceMediaTokens<T>(value: T): T {
  const walk = (v: unknown): unknown => {
    if (typeof v === "string") return v.replace(MEDIA_TOKEN, (_m, f: string) => `${DEMO_MEDIA_URL}${f}`);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") {
      const out: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(v as Record<string, unknown>)) out[k] = walk(x);
      return out;
    }
    return v;
  };
  return walk(value) as T;
}

/** USD -> VND, same rule as the production importer: round to nearest 1000, min 1000. */
function toVnd(raw: string | null | undefined, manifest: DemoManifest): number | null {
  if (raw == null || raw === "") return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  if (manifest.sourceCurrency === "VND") return Math.round(n);
  return Math.max(1000, Math.round((n * manifest.vndPerUnit) / 1000) * 1000);
}

function entityKey(kind: string, slug: string, type?: string): string {
  if (kind === "product") return `product:${slug}`;
  if (kind === "category") return `category:${type ?? "product"}:${slug}`;
  if (kind === "post") return `post:${type ?? "post"}:${slug}`;
  return `${kind}:${slug}`;
}

/** Apply the vi overlay onto a cloned content tree (production importer shape; preview base is EN). */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function applyViOverlay<T extends Record<string, unknown>>(content: T, vi: DemoOverlay): T {
  const out = clone(content);
  const apply = (key: string, entity: Record<string, unknown>, paths: string[]) => {
    const overlay = vi[key];
    if (!overlay) return;
    for (const p of paths) {
      const text = overlay[p];
      if (typeof text === "string" && text.trim()) setPath(entity, p, text);
    }
  };
  for (const p of (out.products as DemoProduct[] | undefined) ?? []) {
    apply(entityKey("product", p.slug), p as unknown as Record<string, unknown>, ["name", "excerpt", "description"]);
  }
  for (const c of (out.categories as DemoCategory[] | undefined) ?? []) {
    apply(entityKey("category", c.slug, c.type), c as unknown as Record<string, unknown>, ["name", "excerpt", "body"]);
  }
  for (const p of (out.posts as DemoPost[] | undefined) ?? []) {
    apply(entityKey("post", p.slug, p.type), p as unknown as Record<string, unknown>, ["title", "excerpt", "body"]);
  }
  for (const pg of (out.pages as DemoPage[] | undefined) ?? []) {
    apply(entityKey("page", pg.slug), pg as unknown as Record<string, unknown>, ["title", "excerpt", "body"]);
  }
  const records = (out.records as Record<string, DemoRecord[]> | undefined) ?? {};
  for (const slug of BOOKING_RESOURCE_OBJECTS) {
    for (const r of records[slug] ?? []) {
      apply(`record:${slug}:${r.entityId}`, r as unknown as Record<string, unknown>, ["data.name", "data.description", "data.chapter"]);
    }
  }
  for (const r of records.product_reviews ?? []) {
    const overlay = vi[`record:product_reviews:${r.entityId}`];
    if (!overlay) continue;
    if (typeof overlay["data.comment"] === "string" && overlay["data.comment"].trim()) r.data.comment = overlay["data.comment"];
    if (typeof overlay["data.title"] === "string" && overlay["data.title"].trim()) r.data.title = overlay["data.title"];
  }
  return out;
}

interface LoadedDemo {
  manifest: DemoManifest;
  categories: DemoCategory[];
  products: DemoProduct[];
  posts: DemoPost[];
  pages: DemoPage[];
  taxonomies: DemoTaxonomy[];
  menus: DemoRecord[];
  reviews: DemoRecord[];
  themeOverrides: Record<string, Record<string, unknown>>;
  /** Optional metaobjects payload (content/metaobjects.json, {} when absent). */
  metaobjects: Record<string, unknown>;
  contentHash: string;
}

function loadDemoDir(demoDir: string): LoadedDemo {
  if (!fs.existsSync(demoDir) || !fs.statSync(demoDir).isDirectory()) {
    fail(`Demo directory not found: ${demoDir}`);
  }
  const manifestFile = path.join(demoDir, "manifest.json");
  if (!fs.existsSync(manifestFile)) fail(`Demo manifest not found: ${manifestFile}`);
  const manifest = readJsonFile<DemoManifest>(manifestFile);
  if (!manifest || typeof manifest !== "object" || !manifest.shop?.slug || !manifest.theme) {
    fail(`Invalid demo manifest (missing theme/shop): ${manifestFile}`);
  }
  if (manifest.version !== 1) fail(`Unsupported demo package version ${manifest.version} in ${manifestFile}`);
  const vi = readJsonIfExists<DemoOverlay>(path.join(demoDir, "i18n", "vi.json"), {});
  const en = {
    categories: readJsonIfExists<DemoCategory[]>(path.join(demoDir, "content", "categories.json"), []),
    products: readJsonIfExists<DemoProduct[]>(path.join(demoDir, "content", "products.json"), []),
    posts: readJsonIfExists<DemoPost[]>(path.join(demoDir, "content", "posts.json"), []),
    pages: readJsonIfExists<DemoPage[]>(path.join(demoDir, "content", "pages.json"), []),
    metaobjects: readJsonIfExists<Record<string, unknown>>(path.join(demoDir, "content", "metaobjects.json"), {}),
    records: {
      menus: readJsonIfExists<DemoRecord[]>(path.join(demoDir, "content", "records", "menus.json"), []),
      product_reviews: readJsonIfExists<DemoRecord[]>(path.join(demoDir, "content", "records", "product_reviews.json"), []),
      ...Object.fromEntries(
        BOOKING_RESOURCE_OBJECTS.map((o) => [o, readJsonIfExists<DemoRecord[]>(path.join(demoDir, "content", "records", `${o}.json`), [])]),
      ),
    },
    themeOverrides: readJsonIfExists<Record<string, Record<string, unknown>>>(path.join(demoDir, "content", "theme-overrides.json"), {}),
  };
  // Preview renders the English authoring copy as the base content, matching
  // the preview's default English UI; the vi overlay in demo/i18n/vi.json
  // stays complete for the production importer (baseLocale vi there).
  void vi;
  const base = { products: en.products, categories: en.categories, posts: en.posts, pages: en.pages, records: en.records };
  const resolvedEn = replaceMediaTokens(en);
  const resolvedBase = replaceMediaTokens(base);
  const hash = crypto
    .createHash("sha256")
    .update(JSON.stringify({ manifest, en: resolvedEn }))
    .digest("hex")
    .slice(0, 16);
  return {
    manifest,
    categories: resolvedBase.categories as DemoCategory[],
    products: resolvedBase.products as DemoProduct[],
    posts: resolvedBase.posts as DemoPost[],
    pages: resolvedBase.pages as DemoPage[],
    taxonomies: readJsonIfExists<DemoTaxonomy[]>(path.join(demoDir, "content", "taxonomies.json"), []),
    menus: resolvedBase.records.menus as DemoRecord[],
    reviews: resolvedBase.records.product_reviews as DemoRecord[],
    themeOverrides: replaceMediaTokens(en.themeOverrides),
    metaobjects: {
      ...replaceMediaTokens(en.metaobjects),
      ...bookingMetaobjects(resolvedBase.records as Record<string, DemoRecord[]>),
    },
    contentHash: manifest.contentHash || hash,
  };
}

/**
 * `--data` override: a single .json file is a products-only override merged
 * over the theme demo data (same slug replaces, new slug is added). Prices in
 * the override use the manifest sourceCurrency, like the demo files.
 */
function applyProductsOverride(demo: LoadedDemo, enProducts: DemoProduct[], file: string): void {
  const parsed = readJsonFile<unknown>(file);
  const list: DemoProduct[] = Array.isArray(parsed)
    ? (parsed as DemoProduct[])
    : Array.isArray((parsed as { products?: unknown }).products)
      ? ((parsed as { products: DemoProduct[] }).products)
      : typeof (parsed as DemoProduct).slug === "string"
        ? [parsed as DemoProduct]
        : fail(`Products override must be an array of products, { products: [...] }, or a single product: ${file}`);
  const bySlug = new Map(demo.products.map((p) => [p.slug, p]));
  for (const p of list) {
    if (!p || typeof p.slug !== "string" || !p.slug) fail(`Products override entry without a slug in ${file}`);
    bySlug.set(p.slug, replaceMediaTokens(clone(p)));
  }
  demo.products = [...bySlug.values()];
  void enProducts;
}

function resolveDemoDir(themeDir: string, dataDir?: string): { demoDir: string; overrideFile?: string } {
  if (!dataDir) return { demoDir: path.join(themeDir, "demo") };
  let stat: fs.Stats;
  try {
    stat = fs.statSync(dataDir);
  } catch {
    fail(`--data path not found: ${dataDir}`);
  }
  if (stat.isFile()) {
    if (!dataDir.toLowerCase().endsWith(".json")) fail(`--data file must be a .json file: ${dataDir}`);
    return { demoDir: path.join(themeDir, "demo"), overrideFile: dataDir };
  }
  // Directory: same demo/ layout inside it; accept the directory itself if it holds manifest.json.
  if (fs.existsSync(path.join(dataDir, "manifest.json"))) return { demoDir: dataDir };
  if (fs.existsSync(path.join(dataDir, "demo", "manifest.json"))) return { demoDir: path.join(dataDir, "demo") };
  fail(`--data directory has no demo package (expected manifest.json or demo/manifest.json inside): ${dataDir}`);
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS products (
  slug TEXT PRIMARY KEY, name TEXT NOT NULL, name_en TEXT, sku TEXT,
  price INTEGER NOT NULL, sale_price INTEGER, stock INTEGER,
  excerpt TEXT, excerpt_en TEXT, description TEXT, description_en TEXT,
  image_urls TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL DEFAULT 'active',
  layout TEXT, has_variants INTEGER NOT NULL DEFAULT 0,
  content_blocks TEXT, flat TEXT NOT NULL DEFAULT '{}',
  review_count INTEGER NOT NULL DEFAULT 0, avg_rating REAL NOT NULL DEFAULT 0,
  vendor TEXT, brand TEXT
);
CREATE TABLE IF NOT EXISTS variants (
  id TEXT PRIMARY KEY, product_slug TEXT NOT NULL REFERENCES products(slug),
  sku TEXT, attributes TEXT NOT NULL DEFAULT '{}',
  price INTEGER NOT NULL, sale_price INTEGER, stock INTEGER, status TEXT
);
CREATE TABLE IF NOT EXISTS collections (
  slug TEXT PRIMARY KEY, type TEXT NOT NULL DEFAULT 'product',
  name TEXT NOT NULL, name_en TEXT, parent TEXT,
  excerpt TEXT, excerpt_en TEXT, body TEXT, body_en TEXT,
  cover_image TEXT, seo TEXT, content_blocks TEXT
);
CREATE TABLE IF NOT EXISTS product_collections (
  product_slug TEXT NOT NULL REFERENCES products(slug),
  collection_slug TEXT NOT NULL REFERENCES collections(slug),
  PRIMARY KEY (product_slug, collection_slug)
);
CREATE TABLE IF NOT EXISTS terms (
  taxonomy TEXT NOT NULL, slug TEXT NOT NULL, name TEXT NOT NULL,
  excerpt TEXT, body TEXT, cover_image TEXT, PRIMARY KEY (taxonomy, slug)
);
CREATE TABLE IF NOT EXISTS record_terms (
  object_type TEXT NOT NULL, record_slug TEXT NOT NULL, taxonomy TEXT NOT NULL, term_slug TEXT NOT NULL,
  PRIMARY KEY (object_type, record_slug, taxonomy, term_slug)
);
CREATE TABLE IF NOT EXISTS posts (
  slug TEXT NOT NULL, type TEXT NOT NULL DEFAULT 'post',
  title TEXT NOT NULL, title_en TEXT, body TEXT, body_en TEXT,
  excerpt TEXT, excerpt_en TEXT, cover_image TEXT,
  status TEXT NOT NULL DEFAULT 'published', layout TEXT, categories TEXT NOT NULL DEFAULT '[]', published_at TEXT,
  PRIMARY KEY (slug, type)
);
CREATE TABLE IF NOT EXISTS menus (
  handle TEXT PRIMARY KEY, entity_id TEXT NOT NULL, name TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS menu_links (
  id TEXT NOT NULL, menu_handle TEXT NOT NULL REFERENCES menus(handle),
  label TEXT NOT NULL, url TEXT NOT NULL DEFAULT '/',
 sort_order INTEGER NOT NULL DEFAULT 0,
  parent_id TEXT, PRIMARY KEY (menu_handle, id)
);
CREATE TABLE IF NOT EXISTS product_reviews (
  id TEXT PRIMARY KEY, product_slug TEXT NOT NULL,
  customer_name TEXT, rating INTEGER NOT NULL DEFAULT 5,
  comment TEXT, comment_en TEXT, title TEXT, title_en TEXT, status TEXT NOT NULL DEFAULT 'approved',
  attachments TEXT
);
CREATE TABLE IF NOT EXISTS metafields (
  owner_type TEXT NOT NULL, owner_slug TEXT NOT NULL,
  namespace TEXT NOT NULL, key TEXT NOT NULL, value_json TEXT NOT NULL,
  PRIMARY KEY (owner_type, owner_slug, namespace, key)
);
CREATE TABLE IF NOT EXISTS pages (
  slug TEXT PRIMARY KEY, title TEXT NOT NULL,
  body TEXT, excerpt TEXT, cover_image TEXT,
  status TEXT NOT NULL DEFAULT 'published', layout TEXT
);
CREATE INDEX IF NOT EXISTS idx_variants_product ON variants(product_slug);
CREATE INDEX IF NOT EXISTS idx_pc_collection ON product_collections(collection_slug);
CREATE INDEX IF NOT EXISTS idx_reviews_product ON product_reviews(product_slug);
`;

function parseJson<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

const SORT_SQL: Record<string, string> = {
  "price-ascending": "effective_price ASC, p.name ASC",
  "price-descending": "effective_price DESC, p.name ASC",
  "price": "effective_price ASC, p.name ASC",
  "title-ascending": "p.name ASC",
  "title-descending": "p.name DESC",
  "name": "p.name ASC",
  "name-ascending": "p.name ASC",
  "name-descending": "p.name DESC",
  "newest": "p.rowid DESC",
  "relevance": "p.rowid ASC",
};

function clampInt(v: number | undefined, fallback: number, min: number, max: number): number {
  if (v == null || !Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(v)));
}

function escapeLike(q: string): string {
  return q.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}

export function openDemoStore(options: { themeDir: string; dataDir?: string; dbPath?: string }): DemoStore {
  const { themeDir } = options;
  if (!themeDir || !fs.existsSync(themeDir) || !fs.statSync(themeDir).isDirectory()) {
    fail(`Theme directory not found: ${themeDir}`);
  }
  const { demoDir, overrideFile } = resolveDemoDir(themeDir, options.dataDir);
  const demo = loadDemoDir(demoDir);
  const manifest = demo.manifest;
  if (overrideFile) {
    // English copy of the base products, for *_en fields of merged products.
    const enProducts = readJsonIfExists<DemoProduct[]>(path.join(demoDir, "content", "products.json"), []);
    applyProductsOverride(demo, replaceMediaTokens(enProducts), overrideFile);
  }
  const enBySlug = new Map<string, DemoProduct>();
  for (const p of readJsonIfExists<DemoProduct[]>(path.join(demoDir, "content", "products.json"), [])) enBySlug.set(p.slug, replaceMediaTokens(p));
  const enCatBySlug = new Map<string, DemoCategory>();
  for (const c of readJsonIfExists<DemoCategory[]>(path.join(demoDir, "content", "categories.json"), [])) enCatBySlug.set(`${c.type}:${c.slug}`, replaceMediaTokens(c));
  const enPostBySlug = new Map<string, DemoPost>();
  for (const p of readJsonIfExists<DemoPost[]>(path.join(demoDir, "content", "posts.json"), [])) enPostBySlug.set(`${p.type}:${p.slug}`, replaceMediaTokens(p));
  // English review copy for comment_en/title_en (base rows carry the vi overlay,
  // same split as products/categories/posts above; without this the PDP showed
  // Vietnamese reviews inside an English UI because comment_en was seeded null).
  const enReviewById = new Map<string, Record<string, unknown>>();
  for (const r of readJsonIfExists<DemoRecord[]>(path.join(demoDir, "content", "records", "product_reviews.json"), [])) {
    enReviewById.set(r.entityId, (r.data ?? {}) as Record<string, unknown>);
  }

  const db = new DatabaseSync(options.dbPath ?? ":memory:");
  db.exec("DROP TABLE IF EXISTS product_reviews; DROP TABLE IF EXISTS menu_links; DROP TABLE IF EXISTS menus; DROP TABLE IF EXISTS posts; DROP TABLE IF EXISTS pages; DROP TABLE IF EXISTS metafields; DROP TABLE IF EXISTS product_collections; DROP TABLE IF EXISTS variants; DROP TABLE IF EXISTS collections; DROP TABLE IF EXISTS products; DROP TABLE IF EXISTS terms; DROP TABLE IF EXISTS record_terms; DROP TABLE IF EXISTS meta;");
  db.exec(SCHEMA);

  const insertProduct = db.prepare(
    `INSERT INTO products (slug, name, name_en, sku, price, sale_price, stock, excerpt, excerpt_en, description, description_en, image_urls, status, layout, has_variants, content_blocks, flat, vendor, brand)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const insertVariant = db.prepare(
    `INSERT INTO variants (id, product_slug, sku, attributes, price, sale_price, stock, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const insertCollection = db.prepare(
    `INSERT INTO collections (slug, type, name, name_en, parent, excerpt, excerpt_en, body, body_en, cover_image, seo, content_blocks) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const insertProductCollection = db.prepare(`INSERT OR IGNORE INTO product_collections (product_slug, collection_slug) VALUES (?, ?)`);
  const insertTerm = db.prepare(`INSERT INTO terms (taxonomy, slug, name, excerpt, body, cover_image) VALUES (?, ?, ?, ?, ?, ?)`);
  const insertRecordTerm = db.prepare(`INSERT OR IGNORE INTO record_terms (object_type, record_slug, taxonomy, term_slug) VALUES (?, ?, ?, ?)`);
  const taxonomies = [...SYSTEM_TAXONOMIES, ...demo.taxonomies];
  const seedTerms = (objectType: string, record: string, custom: Record<string, string[]> | undefined) => {
    for (const [taxonomy, terms] of Object.entries(custom ?? {})) {
      for (const term of terms) insertRecordTerm.run(objectType, record, taxonomy, term);
    }
  };
  const insertPost = db.prepare(
    `INSERT INTO posts (slug, type, title, title_en, body, body_en, excerpt, excerpt_en, cover_image, status, layout, categories, published_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const insertMenu = db.prepare(`INSERT INTO menus (handle, entity_id, name) VALUES (?, ?, ?)`);
  const insertMenuLink = db.prepare(`INSERT INTO menu_links (id, menu_handle, label, url, sort_order, parent_id) VALUES (?, ?, ?, ?, ?, ?)`);
  const insertReview = db.prepare(
    `INSERT INTO product_reviews (id, product_slug, customer_name, rating, comment, comment_en, title, title_en, status, attachments) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const insertMetafield = db.prepare(
    `INSERT OR REPLACE INTO metafields (owner_type, owner_slug, namespace, key, value_json) VALUES (?, ?, ?, ?, ?)`,
  );
  const insertPage = db.prepare(
    `INSERT INTO pages (slug, title, body, excerpt, cover_image, status, layout) VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  const insertMeta = db.prepare(`INSERT INTO meta (key, value) VALUES (?, ?)`);

  /** Seed an optional demo `metafields` object ({ namespace: { key: value } }) into the metafields table. */
  const seedMetafields = (ownerType: string, ownerSlug: string, mf: Record<string, Record<string, unknown>> | undefined) => {
    if (!mf || typeof mf !== "object") return;
    for (const [ns, keys] of Object.entries(mf)) {
      if (!keys || typeof keys !== "object") continue;
      for (const [k, v] of Object.entries(keys as Record<string, unknown>)) {
        insertMetafield.run(ownerType, ownerSlug, ns, k, JSON.stringify(v ?? null));
      }
    }
  };

  db.exec("BEGIN");
  try {
    for (const c of demo.categories) {
      // A category whose type is a shop taxonomy is a term, never a collection.
      if (demo.taxonomies.some((t) => t.slug === c.type)) {
        insertTerm.run(c.type, c.slug, c.name, c.excerpt ?? null, c.body ?? null, c.coverImage ?? null);
        continue;
      }
      const en = enCatBySlug.get(`${c.type}:${c.slug}`);
      insertCollection.run(
        c.slug, c.type, c.name, en?.name ?? c.name, c.parent ?? null,
        c.excerpt, en?.excerpt ?? c.excerpt, c.body, en?.body ?? c.body,
        c.coverImage ?? null, JSON.stringify(c.seo ?? null), JSON.stringify(c.contentBlocks ?? null),
      );
      seedMetafields("collection", c.slug, c.metafields);
    }
    for (const p of demo.products) {
      const en = enBySlug.get(p.slug);
      const price = toVnd(p.price, manifest);
      if (price == null) fail(`Product '${p.slug}' has no valid price in ${demoDir}`);
      insertProduct.run(
        p.slug, p.name, en?.name ?? p.name, p.sku ?? null, price, toVnd(p.salePrice, manifest), p.stock ?? null,
        p.excerpt, en?.excerpt ?? p.excerpt, p.description, en?.description ?? p.description,
        JSON.stringify(p.imageUrls ?? []), p.status ?? "active", p.layout ?? null,
        p.hasVariants ? 1 : 0, JSON.stringify(p.contentBlocks ?? null), JSON.stringify(p.flat ?? {}), p.vendor ?? null, p.brand ?? null,
      );
      for (const v of p.variants ?? []) {
        const vPrice = toVnd(v.price, manifest);
        if (vPrice == null) fail(`Variant '${v.key}' of product '${p.slug}' has no valid price in ${demoDir}`);
        insertVariant.run(v.key, p.slug, v.sku ?? null, JSON.stringify(v.attributes ?? {}), vPrice, toVnd(v.salePrice, manifest), v.stock ?? null, v.status ?? "selling");
      }
      for (const slug of p.collections ?? []) insertProductCollection.run(p.slug, slug);
      seedTerms("product", p.slug, { ...p.taxonomies, collections: p.collections ?? [] });
      seedMetafields("product", p.slug, p.metafields);
    }
    for (const p of demo.posts) {
      const en = enPostBySlug.get(`${p.type}:${p.slug}`);
      insertPost.run(
        p.slug, p.type, p.title, en?.title ?? p.title, p.body, en?.body ?? p.body,
        p.excerpt, en?.excerpt ?? p.excerpt, p.coverImage ?? null, p.status ?? "published", p.layout ?? null,
        JSON.stringify(p.categories ?? []), p.publishedAt ?? null,
      );
      seedTerms("post", p.slug, { ...p.taxonomies, category: p.categories ?? [] });
      seedMetafields("article", p.slug, p.metafields);
    }
    for (const pg of demo.pages) {
      insertPage.run(
        pg.slug, pg.title, pg.body ?? null, pg.excerpt ?? null,
        pg.coverImage ?? null, pg.status ?? "published", pg.layout ?? null,
      );
    }
    for (const r of demo.menus) {
      const data = (r.data ?? {}) as Record<string, unknown>;
      const handle = String(data.handle ?? data.slug ?? r.entityId);
      insertMenu.run(handle, r.entityId, String(data.name ?? handle));
      const items = Array.isArray(data.items) ? (data.items as Array<Record<string, unknown>>) : [];
      for (const it of items) {
        insertMenuLink.run(String(it.id ?? `${handle}-${it.sortOrder ?? 0}`), handle, String(it.label ?? ""), String(it.url ?? "/"), Number(it.sortOrder ?? 0), it.parentId != null ? String(it.parentId) : null);
      }
    }
    for (const r of demo.reviews) {
      const data = (r.data ?? {}) as Record<string, unknown>;
      const productSlug = String(data.productSlug ?? "");
      if (!productSlug) continue;
      const attachmentUrls = Array.isArray(data.attachmentUrls)
        ? (data.attachmentUrls as unknown[]).map(String)
        : [];
      const enReview = enReviewById.get(r.entityId);
      insertReview.run(
        r.entityId, productSlug, data.customerName != null ? String(data.customerName) : null,
        Number(data.rating ?? 5), data.comment != null ? String(data.comment) : null,
        enReview?.comment != null ? String(enReview.comment) : null,
        data.title != null ? String(data.title) : null,
        enReview?.title != null ? String(enReview.title) : null,
        String(data.status ?? "approved"),
        JSON.stringify(attachmentUrls),
      );
    }
    // Rating aggregates from approved reviews only (same rule as production).
    db.exec(
      `UPDATE products SET review_count = (SELECT COUNT(*) FROM product_reviews r WHERE r.product_slug = products.slug AND r.status = 'approved'),
       avg_rating = COALESCE((SELECT AVG(r.rating) FROM product_reviews r WHERE r.product_slug = products.slug AND r.status = 'approved'), 0)`,
    );
    insertMeta.run("theme", manifest.theme);
    insertMeta.run("shop_slug", manifest.shop.slug);
    insertMeta.run("shop_name", manifest.shop.name);
    insertMeta.run("currency", "VND");
    insertMeta.run("content_hash", demo.contentHash);
    // theme-overrides.json is template-level (hero/tile images, section settings),
    // not record-level: store it media-resolved so the renderer (W1) can apply
    // it to theme templates. No demo record is mutated by it.
    insertMeta.run("theme_overrides", JSON.stringify(demo.themeOverrides));
    insertMeta.run("metaobjects", JSON.stringify(demo.metaobjects ?? {}));
    db.exec("COMMIT");
  } catch (err) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // Ignore rollback failure; the original error is reported.
    }
    db.close();
    throw err;
  }

  /** Nested metafields drop for one owner: { namespace: { key: { value } } }. */
  const getMetafields = (ownerType: string, ownerSlug: string): Record<string, Record<string, unknown>> => {
    const rows = db.prepare(`SELECT namespace, key, value_json FROM metafields WHERE owner_type = ? AND owner_slug = ?`).all(ownerType, ownerSlug) as Array<Record<string, unknown>>;
    const out: Record<string, Record<string, unknown>> = {};
    for (const r of rows) {
      const parsed = parseJson(String(r.value_json ?? "null"), null);
      if (parsed == null) continue;
      if (Array.isArray(parsed) && parsed.length === 0) continue;
      if (typeof parsed === "string" && parsed.trim() === "") continue;
      const ns = String(r.namespace);
      const wrapped = (typeof parsed === "object" && !Array.isArray(parsed) && "value" in (parsed as Record<string, unknown>))
        ? parsed
        : { value: parsed };
      (out[ns] ??= {})[String(r.key)] = wrapped;
    }
    return out;
  };

  const termName = (taxonomy: string, slug: string): string | null => {
    const row =
      taxonomy === "collections" || taxonomy === "category"
        ? db.prepare(`SELECT name FROM collections WHERE slug = ? AND type = ?`).get(slug, taxonomy === "category" ? "post" : "product")
        : db.prepare(`SELECT name FROM terms WHERE taxonomy = ? AND slug = ?`).get(taxonomy, slug);
    return row ? String((row as { name: unknown }).name) : null;
  };

  /** `product.taxonomies[slug]` / `article.taxonomies[slug]`, same shape as web-base. */
  const taxonomiesOf = (objectType: string, record: string): Record<string, Array<Record<string, string>>> => {
    const rows = db.prepare(`SELECT taxonomy, term_slug FROM record_terms WHERE object_type = ? AND record_slug = ? ORDER BY rowid`).all(objectType, record) as Array<{ taxonomy: string; term_slug: string }>;
    const out: Record<string, Array<Record<string, string>>> = {};
    for (const r of rows) {
      const title = termName(r.taxonomy, r.term_slug);
      if (title != null) (out[r.taxonomy] ??= []).push({ title, handle: r.term_slug, url: `/${r.taxonomy}/${r.term_slug}` });
    }
    return out;
  };

  const reviewRowToView = (r: Record<string, unknown>): Record<string, unknown> => ({
    id: String(r.id), product_slug: String(r.product_slug),
    customer_name: r.customer_name ?? null,
    // camelCase alias: themes read `rev.customerName` (like `attachmentUrls`
    // below); the snake_case field stays for APIs.
    customerName: r.customer_name ?? null, rating: Number(r.rating ?? 5),
    comment: r.comment ?? null, comment_en: r.comment_en ?? null,
    title: r.title ?? null, title_en: r.title_en ?? null, status: String(r.status),
    attachmentUrls: parseJson<string[]>(typeof r.attachments === "string" ? r.attachments : null, []),
  });

  const productRowToView = (row: Record<string, unknown>): Record<string, unknown> => {
    const slug = String(row.slug);
    const price = Number(row.price);
    const salePrice = row.sale_price != null ? Number(row.sale_price) : null;
    const effective = salePrice ?? price;
    const variants = db
      .prepare(`SELECT * FROM variants WHERE product_slug = ? ORDER BY rowid`)
      .all(slug) as Array<Record<string, unknown>>;
    const collections = (
      db.prepare(`SELECT collection_slug FROM product_collections WHERE product_slug = ? ORDER BY rowid`).all(slug) as Array<Record<string, unknown>>
    ).map((r) => String(r.collection_slug));
    // Shopify `product.collections` is an array of collection OBJECTS, not
    // slugs: themes read `product.collections.first.url/.title` for the PDP
    // breadcrumb and the category badges. Light objects on purpose (no
    // nested `products` — collectionRowToView already embeds products, and
    // nesting them here would recurse). Related-products reads
    // `recommendations.products` first, so its fallback does not need
    // products on these objects either.
    const collectionViews = collections.map((s) => {
      const cRow = db.prepare(`SELECT name, name_en, excerpt, excerpt_en FROM collections WHERE slug = ?`).get(s) as
        { name?: unknown; name_en?: unknown; excerpt?: unknown; excerpt_en?: unknown } | undefined;
      const title = String(cRow?.name ?? s);
      return {
        id: s, slug: s, handle: s, title, name: title,
        name_en: cRow?.name_en ?? null, excerpt: cRow?.excerpt ?? null, excerpt_en: cRow?.excerpt_en ?? null,
        url: `/collections/${s}`,
      };
    });
    const images = parseJson<string[]>(String(row.image_urls ?? "[]"), []);
    const variantViews = variants.map((v) => {
      const attrs = parseJson<Record<string, string>>(String(v.attributes ?? "{}"), {});
      const vPrice = Number(v.price);
      const vSale = v.sale_price != null ? Number(v.sale_price) : null;
      return {
        id: String(v.id), key: String(v.id), sku: v.sku ?? null, attributes: attrs,
        options: Object.values(attrs), title: Object.values(attrs).join(" / ") || "Default Title",
        price: vSale ?? vPrice, compare_at_price: vSale != null ? vPrice : null,
        sale_price: vSale, stock: v.stock ?? null, status: v.status ?? "selling",
        available: v.stock == null || Number(v.stock) > 0,
      };
    });
    // Shopify drops the variant picker reads: option names, their values and
    // the value of the preselected variant.
    // Products without variant rows still have Shopify's default variant:
    // themes put selected_or_first_available_variant.id into the add-to-cart
    // form, and an empty id makes every add silently fail.
    if (variantViews.length === 0) {
      variantViews.push({
        id: slug, key: slug, sku: row.sku ?? null, attributes: {}, options: [],
        title: "Default Title", price: effective,
        compare_at_price: salePrice != null ? price : null, sale_price: salePrice,
        stock: row.stock ?? null, status: "selling",
        available: row.stock == null || Number(row.stock) > 0,
      });
    }
    const selectedVariant = variantViews.find((v) => v.available) ?? variantViews[0] ?? null;
    const optionNames = [...new Set(variantViews.flatMap((v) => Object.keys(v.attributes)))];
    const optionsWithValues = optionNames.map((name, i) => ({
      name, position: i + 1,
      values: [...new Set(variantViews.map((v) => v.attributes[name]).filter(Boolean))],
      selected_value: selectedVariant?.attributes[name] ?? null,
    }));
    const reviewCount = Number(row.review_count ?? 0);
    const avgRating = Number(row.avg_rating ?? 0);
    const flat = parseJson<Record<string, unknown>>(String(row.flat ?? "{}"), {});
    const tags = Array.isArray(flat.tags) ? (flat.tags as unknown[]).map(String) : [];
    const approvedReviews = (
      db.prepare(`SELECT * FROM product_reviews WHERE product_slug = ? AND status = 'approved' ORDER BY rowid`).all(slug) as Array<Record<string, unknown>>
    ).map(reviewRowToView);
    // Metafields: seeded demo values, plus the `reviews` namespace computed
    // from approved reviews (same rule as production: rating + count).
    // Seeded values win when the demo defines the namespace itself.
    const seededMf = getMetafields("product", slug);
    const reviewsNs: Record<string, unknown> = { ...((seededMf["reviews"] as Record<string, unknown> | undefined) ?? {}) };
    if (avgRating > 0 || reviewCount > 0) {
      const rounded = Math.round(avgRating * 10) / 10;
      if (reviewsNs["rating"] == null) {
        reviewsNs["rating"] = { value: { rating: rounded, scale_min: 1, scale_max: 5 } };
      }
      if (reviewsNs["rating_count"] == null) {
        reviewsNs["rating_count"] = reviewCount;
      }
    }
    const metafields = Object.keys(reviewsNs).length > 0 ? { ...seededMf, reviews: reviewsNs } : seededMf;
    return {
      id: slug, slug, handle: slug, title: String(row.name), name: String(row.name), name_en: row.name_en ?? null,
      sku: row.sku ?? null, vendor: row.vendor ?? null, brand: row.brand ?? null,
      // Shopify semantics: `price` is the CURRENT price (the sale price when
      // on sale), `compare_at_price` the regular price. The view previously
      // exposed the regular price as `price`, so sale products rendered at
      // full price with no sale badge (compare_at_price == price). Variants
      // already did this correctly (`price: vSale ?? vPrice`); the product
      // level now matches. `sale_price` keeps the raw sale value.
      price: effective, sale_price: salePrice, effective_price: effective,
      compare_at_price: salePrice != null ? price : null, stock: row.stock ?? null,
      available: variantViews.length > 0 ? variantViews.some((v) => v.available) : row.stock == null || Number(row.stock) > 0,
      excerpt: row.excerpt ?? null, excerpt_en: row.excerpt_en ?? null,
      description: row.description ?? null, description_en: row.description_en ?? null,
      images, image_urls: images, featured_image: images[0] ?? null,
      status: row.status, layout: row.layout ?? null, has_variants: Number(row.has_variants) === 1,
      options_with_values: optionsWithValues, has_only_default_variant: optionNames.length === 0,
      selected_or_first_available_variant: selectedVariant,
      variants: variantViews, collections: collectionViews, content_blocks: parseJson(String(row.content_blocks ?? "null"), null),
      flat, tags,
      review_count: reviewCount, avg_rating: avgRating,
      // camelCase aliases the theme templates actually read (avgRating,
      // reviewCount, reviews) — the snake_case fields above stay for APIs.
      avgRating, reviewCount,
      reviews: approvedReviews,
      metafields,
      taxonomies: taxonomiesOf("product", slug),
      url: `/products/${slug}`,
    };
  };

  const collectionRowToView = (row: Record<string, unknown>): Record<string, unknown> => {
    const slug = String(row.slug);
    const count = db.prepare(`SELECT COUNT(*) AS c FROM product_collections WHERE collection_slug = ?`).get(slug) as { c: number };
    // Shopify-style collection drop: the view always carries its products, so
    // featured-collection sections and {% paginate collection.products %} work
    // without a second lookup. Demo data is small, so no cap is applied here.
    const products = db
      .prepare(`SELECT p.* FROM products p INNER JOIN product_collections pc ON pc.product_slug = p.slug WHERE pc.collection_slug = ? ORDER BY p.rowid`)
      .all(slug) as Array<Record<string, unknown>>;
    return {
      id: slug, slug, handle: slug, type: String(row.type), title: String(row.name), name: String(row.name),
      name_en: row.name_en ?? null, parent: row.parent ?? null,
      excerpt: row.excerpt ?? null, excerpt_en: row.excerpt_en ?? null,
      body: row.body ?? null, body_en: row.body_en ?? null,
      cover_image: row.cover_image ?? null, image: row.cover_image ?? null, featured_image: row.cover_image ?? null,
      seo: parseJson(String(row.seo ?? "null"), null),
      content_blocks: parseJson(String(row.content_blocks ?? "null"), null),
      metafields: getMetafields("collection", slug),
      products_count: Number(count?.c ?? 0), products: products.map(productRowToView), url: `/collections/${slug}`,
    };
  };

  const postRowToView = (row: Record<string, unknown>): Record<string, unknown> => {
    const categories = parseJson<string[]>(String(row.categories ?? "[]"), []);
    const blogHandle = categories[0] ?? "news";
    const day = 1 + ([...String(row.slug)].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 27);
    return {
      id: String(row.slug), slug: String(row.slug), handle: String(row.slug), type: String(row.type),
      title: String(row.title), title_en: row.title_en ?? null,
      body: row.body ?? null, body_en: row.body_en ?? null, content: row.body ?? null,
      excerpt: row.excerpt ?? null, excerpt_en: row.excerpt_en ?? null,
      cover_image: row.cover_image ?? null, image: row.cover_image ?? null, featured_image: row.cover_image ?? null,
      status: row.status, layout: row.layout ?? null,
      categories, tags: categories, blog_handle: blogHandle, blog: blogHandle,
      author: (db.prepare(`SELECT value FROM meta WHERE key = ?`).get("shop_name") as { value?: string } | undefined)?.value ?? "Editorial", published_at: (row.published_at as string | null) ?? `2026-12-${String(day).padStart(2, "0")}T08:00:00Z`,
      comments: [], comments_count: 0,
      metafields: getMetafields("article", String(row.slug)),
      taxonomies: taxonomiesOf("post", String(row.slug)),
      url: `/blogs/${blogHandle}/${String(row.slug)}`,
    };
  };

  const pageRowToView = (row: Record<string, unknown>): Record<string, unknown> => ({
    id: String(row.slug), slug: String(row.slug), handle: String(row.slug),
    title: String(row.title),
    body: row.body ?? null, excerpt: row.excerpt ?? null,
    cover_image: row.cover_image ?? null, image: row.cover_image ?? null, featured_image: row.cover_image ?? null,
    status: row.status, layout: row.layout ?? null,
    metafields: {},
    url: `/pages/${String(row.slug)}`,
  });

  const store: DemoStore = {
    listProducts(opts = {}) {
      const limit = clampInt(opts.limit, 50, 1, 100);
      const offset = clampInt(opts.offset, 0, 0, 100000);
      const sort = SORT_SQL[opts.sort ?? ""] ?? SORT_SQL.relevance;
      const select = `SELECT p.*, COALESCE(p.sale_price, p.price) AS effective_price FROM products p`;
      let rows: Array<Record<string, unknown>>;
      if (opts.collection) {
        rows = db
          .prepare(
            `${select} INNER JOIN product_collections pc ON pc.product_slug = p.slug WHERE pc.collection_slug = ? ORDER BY ${sort} LIMIT ? OFFSET ?`,
          )
          .all(opts.collection, limit, offset) as Array<Record<string, unknown>>;
      } else {
        rows = db.prepare(`${select} ORDER BY ${sort} LIMIT ? OFFSET ?`).all(limit, offset) as Array<Record<string, unknown>>;
      }
      return rows.map(productRowToView);
    },

    getProductBySlug(slug) {
      const row = db.prepare(`SELECT p.*, COALESCE(p.sale_price, p.price) AS effective_price FROM products p WHERE p.slug = ?`).get(slug) as Record<string, unknown> | undefined;
      return row ? productRowToView(row) : null;
    },

    listCollections() {
      const rows = db.prepare(`SELECT * FROM collections ORDER BY rowid`).all() as Array<Record<string, unknown>>;
      return rows.map(collectionRowToView);
    },

    getCollectionBySlug(slug) {
      const row = db.prepare(`SELECT * FROM collections WHERE slug = ?`).get(slug) as Record<string, unknown> | undefined;
      return row ? collectionRowToView(row) : null;
    },

    getTaxonomy(slug) {
      return taxonomies.find((t) => t.slug === slug) ?? null;
    },

    getTerm(taxonomy, slug) {
      const tax = taxonomies.find((t) => t.slug === taxonomy);
      const title = tax ? termName(taxonomy, slug) : null;
      if (!tax || title == null) return null;
      const row = (
        taxonomy === "collections" || taxonomy === "category"
          ? db.prepare(`SELECT excerpt, body FROM collections WHERE slug = ?`).get(slug)
          : db.prepare(`SELECT excerpt, body FROM terms WHERE taxonomy = ? AND slug = ?`).get(taxonomy, slug)
      ) as { excerpt?: unknown; body?: unknown };
      const ids = (db.prepare(`SELECT record_slug FROM record_terms WHERE taxonomy = ? AND term_slug = ? ORDER BY rowid`).all(taxonomy, slug) as Array<{ record_slug: string }>).map((r) => r.record_slug);
      const term: Record<string, unknown> = { id: slug, handle: slug, title, url: `/${taxonomy}/${slug}`, description: row.body ?? row.excerpt ?? "" };
      if (tax.objectType === "product") {
        const products = ids.map((id) => store.getProductBySlug(id)).filter(Boolean);
        return { ...term, products, products_count: products.length };
      }
      const articles = ids.map((id) => store.getPostBySlug(id)).filter(Boolean);
      return { ...term, articles, articles_count: articles.length };
    },

    searchProducts(q, opts = {}) {
      const limit = clampInt(opts.limit, 50, 1, 100);
      const offset = clampInt(opts.offset, 0, 0, 100000);
      const term = `%${escapeLike(q.trim().toLowerCase())}%`;
      const where = `WHERE lower(name) LIKE ? ESCAPE '\\' OR lower(name_en) LIKE ? ESCAPE '\\' OR lower(excerpt) LIKE ? ESCAPE '\\' OR lower(excerpt_en) LIKE ? ESCAPE '\\' OR lower(description) LIKE ? ESCAPE '\\' OR lower(description_en) LIKE ? ESCAPE '\\' OR lower(slug) LIKE ? ESCAPE '\\'`;
      const totalRow = db.prepare(`SELECT COUNT(*) AS c FROM products ${where}`).get(term, term, term, term, term, term, term) as { c: number };
      const rows = db
        .prepare(`SELECT p.*, COALESCE(p.sale_price, p.price) AS effective_price FROM products p ${where} ORDER BY p.rowid LIMIT ? OFFSET ?`)
        .all(term, term, term, term, term, term, term, limit, offset) as Array<Record<string, unknown>>;
      return { results: rows.map(productRowToView), total: Number(totalRow?.c ?? 0) };
    },

    listPosts() {
      const rows = db.prepare(`SELECT * FROM posts ORDER BY rowid`).all() as Array<Record<string, unknown>>;
      return rows.map(postRowToView);
    },

    getPostBySlug(slug) {
      const row = db.prepare(`SELECT * FROM posts WHERE slug = ?`).get(slug) as Record<string, unknown> | undefined;
      return row ? postRowToView(row) : null;
    },

    listPages() {
      const rows = db.prepare(`SELECT * FROM pages ORDER BY rowid`).all() as Array<Record<string, unknown>>;
      return rows.map(pageRowToView);
    },

    getPageBySlug(slug) {
      const row = db.prepare(`SELECT * FROM pages WHERE slug = ?`).get(slug) as Record<string, unknown> | undefined;
      return row ? pageRowToView(row) : null;
    },

    getMenu(handle) {
      const row = db.prepare(`SELECT * FROM menus WHERE handle = ?`).get(handle) as Record<string, unknown> | undefined;
      if (!row) return null;
      const links = db.prepare(`SELECT * FROM menu_links WHERE menu_handle = ? ORDER BY sort_order, rowid`).all(handle) as Array<Record<string, unknown>>;
      // Build a Shopify-style link tree: flat rows carry parent_id, but
      // themes read `link.title` and `link.links` (children). A link with
      // no children has levels = 1; each level of children adds 1.
      type MenuLink = Record<string, unknown> & { links: MenuLink[] };
      const byId = new Map<string, MenuLink>();
      for (const l of links) {
        const node: MenuLink = {
          id: String(l.id), label: String(l.label), title: String(l.label), url: String(l.url),
          sort_order: Number(l.sort_order ?? 0), parent_id: l.parent_id != null ? String(l.parent_id) : null,
          links: [], levels: 1, active: false, child_active: false, current: false,
        };
        byId.set(node.id as string, node);
      }
      const roots: MenuLink[] = [];
      for (const node of byId.values()) {
        const parentId = node.parent_id as string | null;
        if (parentId && byId.has(parentId)) {
          byId.get(parentId)!.links.push(node);
        } else {
          roots.push(node);
        }
      }
      const computeLevels = (node: MenuLink): number => {
        if (node.links.length === 0) {
          node.levels = 1;
          return 1;
        }
        const depth = Math.max(...node.links.map(computeLevels)) + 1;
        node.levels = depth;
        return depth;
      };
      roots.forEach(computeLevels);
      return {
        handle: String(row.handle), slug: String(row.handle), name: String(row.name),
        links: roots,
      };
    },

    listMenuHandles() {
      return (db.prepare(`SELECT handle FROM menus ORDER BY rowid`).all() as Array<{ handle: string }>).map((r) => String(r.handle));
    },

    listReviews(productSlug) {
      const rows = db
        .prepare(`SELECT * FROM product_reviews WHERE product_slug = ? AND status = 'approved' ORDER BY rowid`)
        .all(productSlug) as Array<Record<string, unknown>>;
      return rows.map(reviewRowToView);
    },

    addReview(productSlug, data) {
      const id = `review-${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 8)}`;
      const attachmentUrls = Array.isArray(data.attachmentUrls) ? data.attachmentUrls : [];
      insertReview.run(
        id, productSlug,
        data.customerName, Math.max(1, Math.min(5, Math.round(data.rating))),
        data.comment ?? null, null, null, null, "pending",
        JSON.stringify(attachmentUrls),
      );
      return {
        id, product_slug: productSlug, customer_name: data.customerName,
        rating: Math.max(1, Math.min(5, Math.round(data.rating))),
        comment: data.comment ?? null, comment_en: null, title: null, status: "pending",
        attachmentUrls,
      };
    },

    getShop() {
      const meta = new Map<string, string>();
      for (const r of db.prepare(`SELECT key, value FROM meta`).all() as Array<{ key: string; value: string }>) meta.set(r.key, r.value);
      return {
        name: meta.get("shop_name") ?? manifest.shop.name,
        slug: meta.get("shop_slug") ?? manifest.shop.slug,
        theme: manifest.theme,
        currency: "VND",
        currency_symbol: "₫",
        locales: [...manifest.locales],
        source_currency: manifest.sourceCurrency,
        vnd_per_unit: manifest.vndPerUnit,
        content_hash: meta.get("content_hash") ?? demo.contentHash,
        theme_overrides: parseJson(meta.get("theme_overrides") ?? "{}", {}),
        // Metaobjects from the optional demo content/metaobjects.json ({} when
        // the demo has none). Exposed as shop.metaobjects in Liquid.
        metaobjects: parseJson(meta.get("metaobjects") ?? "{}", {}),
        // Shop metafields: seeded only when the demo defines them (no demo
        // file carries any today); the drop always exists, empty by default.
        metafields: getMetafields("shop", "shop"),
      };
    },

    close() {
      db.close();
    },
  };
  return store;
}
