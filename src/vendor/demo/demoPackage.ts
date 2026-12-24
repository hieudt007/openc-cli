/**
 * VENDORED from web-base `src/services/themes/demo/demoPackage.ts`
 * (hieudt007/web-base, master, fetch 2026-12-10; blob SHA 711a6f931e9b681491c9aa396f8ade3e59e19e5b).
 * Copied verbatim except this header. See src/vendor/README.md.
 * NOTE: requires the `adm-zip` dependency (not yet in openc-cli package.json).
 */
/**
 * Theme demo package: a self-contained, reviewable snapshot of one demo tenant that ships inside
 * `themes/_system/<theme>/demo/` and is unpacked on deploy (see demoImporter.ts).
 *
 * Authoring language is English (`content/*.json`). `i18n/vi.json` holds the Vietnamese overlay;
 * the importer writes vi as the base data and en as translation records (baseLocale = vi).
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import AdmZip from "adm-zip";

export const DEMO_DIR_NAME = "demo";
export const DEMO_PACKAGE_VERSION = 1;
export const MEDIA_TOKEN_PREFIX = "@media/";
export const PRODUCT_TOKEN_PREFIX = "@product:";
export const COLLECTION_TOKEN_PREFIX = "@collection:";

/** CustomObject slugs whose records are packaged verbatim (entityId + data). */
/** What a booking theme displays. Booking rows hold customer data and are never packaged. */
export const BOOKING_RESOURCE_OBJECTS = ["course_lessons", "hotel_room_types", "restaurant_slots"] as const;
export const PACKAGED_RECORD_OBJECTS = ["menus", "product_reviews", ...BOOKING_RESOURCE_OBJECTS] as const;

export interface DemoManifest {
  version: number;
  theme: string;
  shop: { slug: string; name: string };
  sourceLocale: "en";
  baseLocale: "vi";
  locales: string[];
  /** Currency the English content prices are written in; importer converts to base VND. */
  sourceCurrency: "USD" | "VND";
  /** VND per 1 unit of sourceCurrency (only used when sourceCurrency != VND). */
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
  /** Category (type=product) slugs; mapped to the flat `collection_ids` metafield on import. */
  collections: string[];
  /** Flat custom-record data of the product (collection_ids excluded). */
  flat: Record<string, unknown>;
  /** Terms of shop-defined taxonomies: { <taxonomy slug>: [term slug] }. */
  taxonomies?: Record<string, string[]>;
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
}
/** A shop-defined taxonomy. Its terms are categories whose `type` is this slug. */
export interface DemoTaxonomy {
  slug: string;
  name: string;
  objectType: "product" | "post";
  relation: "one" | "many";
}
export interface DemoRecord {
  entityId: string;
  data: Record<string, unknown>;
}
export interface DemoContent {
  taxonomies?: DemoTaxonomy[];
  categories: DemoCategory[];
  products: DemoProduct[];
  posts: DemoPost[];
  records: Record<string, DemoRecord[]>;
  options: Record<string, unknown>;
  /** theme file (relative) -> { dotted path -> value }; values may use `@media/<file>` tokens (home hero/tile images). */
  themeOverrides: Record<string, Record<string, unknown>>;
}
/** entityKey -> { dottedPath -> Vietnamese text } */
export type DemoOverlay = Record<string, Record<string, string>>;

export interface LoadedDemoPackage {
  manifest: DemoManifest;
  content: DemoContent;
  vi: DemoOverlay;
  /** relative media path (as used in `@media/<rel>`) -> bytes */
  media: Map<string, Buffer>;
}

export function productKey(slug: string): string {
  return `product:${slug}`;
}
export function categoryKey(c: { type: string; slug: string }): string {
  return `category:${c.type}:${c.slug}`;
}
export function postKey(p: { type: string; slug: string }): string {
  return `post:${p.type}:${p.slug}`;
}
export function recordKey(objectSlug: string, entityId: string): string {
  return `record:${objectSlug}:${entityId}`;
}

/** Translatable dotted paths of an entity (only paths that currently hold natural-language text). */
export function translatablePaths(kind: string, entity: any): string[] {
  const out: string[] = [];
  const add = (p: string, v: unknown) => {
    if (typeof v === "string" && /\p{L}/u.test(v) && v.trim().length > 0) out.push(p);
  };
  if (kind === "product") {
    add("name", entity.name);
    add("excerpt", entity.excerpt);
    add("description", entity.description);
  } else if (kind === "category") {
    add("name", entity.name);
    add("excerpt", entity.excerpt);
    add("body", entity.body);
  } else if (kind === "post") {
    add("title", entity.title);
    add("excerpt", entity.excerpt);
    add("body", entity.body);
  } else if (BOOKING_RESOURCE_OBJECTS.some((o) => kind === `record:${o}`)) {
    add("data.name", entity.data?.name);
    add("data.description", entity.data?.description);
    add("data.chapter", entity.data?.chapter);
  } else if (kind === "record:product_reviews") {
    add("data.comment", entity.data?.comment);
    add("data.title", entity.data?.title);
  }
  return out;
}

export function getPath(obj: any, dotted: string): unknown {
  return dotted.split(".").reduce((acc, k) => (acc == null ? undefined : acc[k]), obj);
}
export function setPath(obj: any, dotted: string, value: unknown): void {
  const parts = dotted.split(".");
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (cur[parts[i]] == null || typeof cur[parts[i]] !== "object") cur[parts[i]] = {};
    cur = cur[parts[i]];
  }
  cur[parts[parts.length - 1]] = value;
}

/** Every entity in the content with its key and kind, for overlay generation and validation. */
export function listEntities(content: DemoContent): Array<{ key: string; kind: string; entity: any }> {
  const out: Array<{ key: string; kind: string; entity: any }> = [];
  for (const p of content.products) out.push({ key: productKey(p.slug), kind: "product", entity: p });
  for (const c of content.categories) out.push({ key: categoryKey(c), kind: "category", entity: c });
  for (const p of content.posts) out.push({ key: postKey(p), kind: "post", entity: p });
  for (const r of content.records.product_reviews ?? []) {
    out.push({ key: recordKey("product_reviews", r.entityId), kind: "record:product_reviews", entity: r });
  }
  for (const o of BOOKING_RESOURCE_OBJECTS) {
    for (const r of content.records[o] ?? []) out.push({ key: recordKey(o, r.entityId), kind: `record:${o}`, entity: r });
  }
  return out;
}

export function hashPackageParts(parts: Array<string | Buffer>): string {
  const h = crypto.createHash("sha256");
  for (const p of parts) h.update(p);
  return h.digest("hex").slice(0, 16);
}

export function demoDirOf(themeDir: string): string {
  return path.join(themeDir, DEMO_DIR_NAME);
}

const EMPTY_CONTENT: DemoContent = { categories: [], products: [], posts: [], records: {}, options: {}, themeOverrides: {} };

function readJson<T>(file: string, fallback: T): T {
  if (!fs.existsSync(file)) return fallback;
  return JSON.parse(fs.readFileSync(file, "utf8")) as T;
}

function walkFiles(dir: string, base = dir): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) out.push(...walkFiles(full, base));
    else out.push(path.relative(base, full).replace(/\\/g, "/"));
  }
  return out;
}

/** Load a package from a directory (`demo/`) or a `.zip` produced by `packDemoZip`. */
export function loadDemoPackage(src: string): LoadedDemoPackage {
  if (src.toLowerCase().endsWith(".zip")) {
    const zip = new AdmZip(src);
    const files = new Map<string, Buffer>();
    for (const e of zip.getEntries()) {
      if (e.isDirectory) continue;
      const name = path.posix.normalize(e.entryName.replace(/\\/g, "/"));
      if (name.startsWith("..") || path.posix.isAbsolute(name)) throw new Error(`Unsafe zip entry: ${e.entryName}`);
      files.set(name, e.getData());
    }
    return buildLoaded((rel) => files.get(rel) ?? null, [...files.keys()]);
  }
  return buildLoaded((rel) => {
    const f = path.join(src, rel);
    return fs.existsSync(f) ? fs.readFileSync(f) : null;
  }, walkFiles(src));
}

function buildLoaded(read: (rel: string) => Buffer | null, names: string[]): LoadedDemoPackage {
  const json = <T,>(rel: string, fb: T): T => {
    const b = read(rel);
    return b ? (JSON.parse(b.toString("utf8")) as T) : fb;
  };
  const manifest = json<DemoManifest | null>("manifest.json", null);
  if (!manifest) throw new Error("demo package has no manifest.json");
  if (manifest.version !== DEMO_PACKAGE_VERSION) throw new Error(`Unsupported demo package version ${manifest.version}`);
  const content: DemoContent = {
    taxonomies: json("content/taxonomies.json", []),
    categories: json("content/categories.json", EMPTY_CONTENT.categories),
    products: json("content/products.json", EMPTY_CONTENT.products),
    posts: json("content/posts.json", EMPTY_CONTENT.posts),
    records: {},
    options: json("content/options.json", EMPTY_CONTENT.options),
    themeOverrides: json("content/theme-overrides.json", EMPTY_CONTENT.themeOverrides),
  };
  for (const o of PACKAGED_RECORD_OBJECTS) content.records[o] = json(`content/records/${o}.json`, []);
  const media = new Map<string, Buffer>();
  for (const n of names) {
    if (n.startsWith("media/") && !n.endsWith("LICENSES.json")) media.set(n.slice("media/".length), read(n) as Buffer);
  }
  return { manifest, content, vi: json("i18n/vi.json", {}), media };
}

/** Pack a package directory into one portable .zip. */
export function packDemoZip(demoDir: string, outFile: string): void {
  const zip = new AdmZip();
  for (const rel of walkFiles(demoDir)) {
    const dir = path.posix.dirname(rel);
    zip.addFile(rel, fs.readFileSync(path.join(demoDir, rel)));
    void dir;
  }
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  zip.writeZip(outFile);
}

const DEMO_TEXT_EXT = /\.(json|txt|md|csv|svg)$/i;

/** Hash of every content/i18n/media byte (LF-normalized for text); importer re-imports only when this changes. */
export function computeDemoHash(demoDir: string): string {
  const parts: Array<string | Buffer> = [];
  for (const rel of walkFiles(demoDir).sort()) {
    if (rel === "manifest.json" || rel.endsWith(".todo.json")) continue;
    const raw = fs.readFileSync(path.join(demoDir, rel));
    parts.push(
      rel,
      DEMO_TEXT_EXT.test(rel) ? Buffer.from(raw.toString("utf8").replace(/\r\n/g, "\n"), "utf8") : raw
    );
  }
  return hashPackageParts(parts);
}
