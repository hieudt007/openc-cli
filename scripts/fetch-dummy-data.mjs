#!/usr/bin/env node
// Build demo data for a theme from https://dummyjson.com.
// Usage: node scripts/fetch-dummy-data.mjs <theme> [--category womens-dresses,mens-shirts] [--limit 24] [--package]
// Default (while coding the theme): .cache/dummy (remote images) and .cache/empty (no products):
//   openc serve themes/_system/<theme> --data themes/_system/<theme>/.cache/dummy
// --package (release): rewrites the theme's demo/ package with downloaded images and LICENSES.json.
// Vietnamese is not generated: fill what `theme-demo.ts validate <theme> --todo` lists.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const theme = args[0] && !args[0].startsWith("--") ? args[0] : "";
const limit = Number(option("--limit", 24));
const wanted = String(option("--category", "")).split(",").filter(Boolean);
const packaging = args.includes("--package");

const demo = join(root, "themes", "_system", theme, "demo");
if (!theme || !existsSync(demo) || !(limit > 0)) {
  console.error("usage: node scripts/fetch-dummy-data.mjs <theme with demo/> [--category a,b] [--limit 24] [--package]");
  process.exit(2);
}

async function get(path) {
  const response = await fetch(`https://dummyjson.com${path}`);
  if (!response.ok) throw new Error(`dummyjson ${path}: HTTP ${response.status}`);
  return response.json();
}

const lists = wanted.length
  ? await Promise.all(wanted.map((c) => get(`/products/category/${encodeURIComponent(c)}?limit=${limit}`)))
  : [await get(`/products?limit=${limit}`)];
const source = lists.flatMap((l) => l.products).slice(0, limit);
if (!source.length) {
  console.error("no products; see https://dummyjson.com/products/category-list for category names");
  process.exit(1);
}

const slug = (text) => String(text).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const title = (text) => text.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
const money = (n) => Math.round(n * 100) / 100;
const sizesFor = (category) => (category.includes("shoes") ? ["38", "39", "40", "41"]
  : /dresses|shirts|tops/.test(category) ? ["S", "M", "L", "XL"] : []);

const cache = join(root, "themes", "_system", theme, ".cache");
const out = packaging ? demo : join(cache, "dummy");
if (packaging) {
  // demo/ is hand-curated: only overwrite a state git can bring back.
  const dirty = execFileSync("git", ["status", "--porcelain", "--", demo], { cwd: root, encoding: "utf8" }).trim();
  if (dirty) {
    console.error(`demo/ has uncommitted changes, commit or stash them first:\n${dirty}`);
    process.exit(1);
  }
} else {
  rmSync(out, { recursive: true, force: true });
  cpSync(demo, out, { recursive: true });
  rmSync(join(out, "i18n"), { recursive: true, force: true }); // the overlay translates the old products
}

const read = (file) => JSON.parse(readFileSync(join(out, "content", file), "utf8"));
const write = (file, data) => {
  mkdirSync(dirname(join(out, "content", file)), { recursive: true });
  writeFileSync(join(out, "content", file), `${JSON.stringify(data, null, 2)}\n`);
};

// Keep the theme's own collection slugs so its templates stay filled; add the dummy categories next to them.
const categories = read("categories.json");
const collections = categories.filter((c) => c.type === "product").map((c) => c.slug);
const added = [...new Set(source.map((p) => p.category))].filter((c) => !collections.includes(c));
write("categories.json", [
  ...categories,
  ...added.map((c) => ({
    slug: c, type: "product", name: title(c), parent: null, excerpt: "", body: "",
    coverImage: source.find((p) => p.category === c).thumbnail,
  })),
]);

const products = source.map((p, i) => {
  const price = money(p.price);
  const salePrice = p.discountPercentage > 10 ? money(p.price * (1 - p.discountPercentage / 100)) : null;
  const sizes = sizesFor(p.category);
  const variants = sizes.map((size, n) => ({
    key: `v-${p.id}-${n}`, sku: `${p.sku}-${size}`, attributes: { Size: size }, price, salePrice,
    stock: n === sizes.length - 1 ? 0 : p.stock, // one sold-out size to exercise that state
    status: "selling",
  }));
  return {
    slug: slug(p.title), name: p.title, sku: p.sku, price, salePrice,
    stock: i === 3 ? 0 : p.stock, // one sold-out product
    excerpt: p.description, description: `<p>${p.description}</p>`, imageUrls: p.images,
    status: "active", hasVariants: variants.length > 0, flat: { brand: p.brand ?? "" },
    collections: [p.category, ...collections.filter((_, n) => (i + n) % 3 === 0)],
    ...(variants.length ? { variants } : {}),
  };
});
write("products.json", products);
write("records/product_reviews.json", source.flatMap((p) => (p.reviews ?? []).map((r, n) => ({
  entityId: `dummy-${p.id}-${n}`,
  data: { productSlug: slug(p.title), customerName: r.reviewerName, rating: r.rating, comment: r.comment, status: "approved" },
}))));

if (!packaging) {
  const empty = join(cache, "empty");
  rmSync(empty, { recursive: true, force: true });
  cpSync(out, empty, { recursive: true });
  for (const file of ["products.json", "records/product_reviews.json"]) writeFileSync(join(empty, "content", file), "[]\n");
  console.log(`${products.length} products written to ${out} (empty state: ${empty})`);
  console.log(`openc serve themes/_system/${theme} --data themes/_system/${theme}/.cache/dummy`);
} else {
  const media = join(out, "media");
  mkdirSync(media, { recursive: true });
  const licenceFile = join(media, "LICENSES.json");
  const licences = existsSync(licenceFile) ? JSON.parse(readFileSync(licenceFile, "utf8")) : {};
  const local = new Map();
  async function download(url) {
    if (local.has(url)) return local.get(url);
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    const ext = /\.(png|jpe?g|webp)$/i.exec(new URL(url).pathname)?.[0].toLowerCase() ?? ".webp";
    const name = `dummy-${String(local.size + 1).padStart(3, "0")}${ext}`;
    writeFileSync(join(media, name), Buffer.from(await response.arrayBuffer()));
    licences[name] = { source: "dummyjson", author: "DummyJSON", licence: "not stated by the source", url };
    local.set(url, `@media/${name}`);
    return local.get(url);
  }
  for (const p of products) p.imageUrls = await Promise.all(p.imageUrls.map(download));
  write("products.json", products);
  const saved = read("categories.json");
  for (const c of saved) if (c.coverImage?.startsWith("http")) c.coverImage = await download(c.coverImage);
  write("categories.json", saved);

  // Drop media nothing points at any more, and their licence entries.
  const files = (dir) => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && e.name.endsWith(".json")).map((e) => join(e.parentPath, e.name)) : []);
  const used = new Set([join(out, "content"), join(root, "themes", "_system", theme, "templates"), join(root, "themes", "_system", theme, "sections")]
    .flatMap(files).flatMap((f) => [...readFileSync(f, "utf8").matchAll(/(?:@media|demo-media)\/([A-Za-z0-9._-]+)/g)].map((m) => m[1])));
  for (const name of readdirSync(media)) {
    if (name === "LICENSES.json" || used.has(name)) continue;
    rmSync(join(media, name));
    delete licences[name];
  }
  writeFileSync(licenceFile, `${JSON.stringify(licences, null, 2)}\n`);

  // Keep only translations whose entity still exists.
  const overlayFile = join(out, "i18n", "vi.json");
  if (existsSync(overlayFile)) {
    const keys = new Set([
      ...products.map((p) => `product:${p.slug}`),
      ...read("categories.json").map((c) => `category:${c.type}:${c.slug}`),
      ...read("posts.json").map((p) => `post:${p.type}:${p.slug}`),
      ...read("records/product_reviews.json").map((r) => `record:product_reviews:${r.entityId}`),
    ]);
    const overlay = JSON.parse(readFileSync(overlayFile, "utf8"));
    writeFileSync(overlayFile, `${JSON.stringify(Object.fromEntries(Object.entries(overlay).filter(([k]) => keys.has(k))), null, 2)}\n`);
  }
  console.log(`${products.length} products, ${local.size} images packaged into ${out}`);
  console.log(`next: npx tsx scripts/theme-demo.ts validate ${theme} --todo   (translate, then: rehash ${theme}, validate ${theme})`);
}
