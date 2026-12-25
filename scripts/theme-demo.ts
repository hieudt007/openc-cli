/**
 * THEME-DEMO CLI — package / validate / import the demo tenant of a system theme.
 *
 *   npx tsx scripts/theme-demo.ts export   <theme> --tenant <shopSlug> [--max-products 12] [--currency USD|VND] [--rate 25000]
 *   npx tsx scripts/theme-demo.ts validate <theme>|--all [--todo]     (offline; --todo writes demo/i18n/vi.todo.json)
 *   npx tsx scripts/theme-demo.ts import   <theme> [--force]          (creates the <theme> tenant if missing, then imports)
 *   npx tsx scripts/theme-demo.ts pack     <theme> [--out file.zip]   (single portable zip of demo/)
 *
 * Authoring is English (content/*.json); i18n/vi.json is the Vietnamese overlay. See .agents/skills/theme-demo-package.
 */
import fs from "node:fs";
import path from "node:path";
import { platformDictionary } from "../src/platformDictionary.js";
import { demoShopSlug } from "../src/vendor/demo/demoSlug.js";
import {
  DEMO_DIR_NAME,
  computeDemoHash,
  getPath,
  listEntities,
  loadDemoPackage,
  packDemoZip,
  translatablePaths,
  type DemoOverlay,
} from "../src/vendor/demo/demoPackage.js";

const THEMES_ROOT = path.resolve(process.cwd(), "themes", "_system");
/** Section/template setting keys that carry shopper-facing English text. */
const TEXT_KEYS = new Set(["heading", "subheading", "title", "text", "description", "button_label", "label", "caption", "content", "subtitle", "eyebrow", "tagline", "cta_label", "button_text", "subtext", "message", "placeholder"]);

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const flag = (name: string) => process.argv.includes(`--${name}`);

function readJson<T>(file: string, fb: T): T {
  return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as T) : fb;
}

function themeDictionary(themeDir: string): Set<string> {
  const keys = new Set(Object.keys(platformDictionary("vi")));
  const themeVi = readJson<Record<string, unknown>>(path.join(themeDir, "locales", "vi.json"), {});
  for (const [k, v] of Object.entries(themeVi)) if (typeof v === "string" && v.trim()) keys.add(k);
  return keys;
}

function textNodes(value: string): string[] {
  const html = /<[a-z][\s\S]*>/i.test(value) ? value : `<x>${value}</x>`;
  return [...html.matchAll(/>([^<]+)</g)].map((m) => m[1].replace(/&amp;/g, "&").replace(/\s+/g, " ").trim()).filter((t) => /\p{L}/u.test(t));
}

function collectTemplateTexts(themeDir: string): Array<{ where: string; text: string }> {
  const out: Array<{ where: string; text: string }> = [];
  const files: string[] = [];
  const tdir = path.join(themeDir, "templates");
  if (fs.existsSync(tdir)) for (const f of fs.readdirSync(tdir)) if (f.endsWith(".json")) files.push(path.join(tdir, f));
  const sdir = path.join(themeDir, "sections");
  if (fs.existsSync(sdir)) for (const f of fs.readdirSync(sdir)) if (f.endsWith("-group.json")) files.push(path.join(sdir, f));
  const settingsData = path.join(themeDir, "config", "settings_data.json");
  if (fs.existsSync(settingsData)) files.push(settingsData);
  const walk = (v: any, where: string, key = "") => {
    if (typeof v === "string") {
      if (TEXT_KEYS.has(key) && /\p{L}/u.test(v) && !/^(https?:|\/|#|shopify:\/\/|[a-z0-9_-]+$)/i.test(v)) {
        for (const t of textNodes(v)) out.push({ where, text: t });
      }
    } else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${where}[${i}]`, key));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, where, k);
  };
  for (const f of files) walk(readJson<any>(f, {}), path.relative(themeDir, f).replace(/\\/g, "/"));
  return out;
}

function tagCount(s: string): number {
  return (s.match(/<[a-z][^>]*>/gi) ?? []).length;
}

interface Problem {
  msg: string;
}

function validateTheme(theme: string, writeTodo: boolean): Problem[] {
  const themeDir = path.join(THEMES_ROOT, theme);
  const demoDir = path.join(themeDir, DEMO_DIR_NAME);
  const problems: Problem[] = [];
  if (!fs.existsSync(path.join(demoDir, "manifest.json"))) return [{ msg: `${theme}: demo/manifest.json missing (run: npm run theme:demo -- export ${theme} --tenant <slug>)` }];

  const pkg = loadDemoPackage(demoDir);
  const m = pkg.manifest;
  if (m.shop.slug !== demoShopSlug(theme)) problems.push({ msg: `${theme}: manifest.shop.slug must be '${demoShopSlug(theme)}' (demo_url is <slug>.<APP_DOMAIN>)` });
  if (m.contentHash !== computeDemoHash(demoDir)) problems.push({ msg: `${theme}: manifest.contentHash is stale (re-run export or "npm run theme:demo -- rehash ${theme}")` });
  if (!m.locales.includes("vi") || !m.locales.includes("en")) problems.push({ msg: `${theme}: manifest.locales must include vi and en` });

  // Every shipped image needs a free-licence record (Unsplash/Pexels/own work).
  const licFile = path.join(demoDir, "media", "LICENSES.json");
  const lic = readJson<Record<string, { source?: string; author?: string; licence?: string; url?: string }>>(licFile, {});
  for (const f of pkg.media.keys()) {
    if (f === "LICENSES.json") continue;
    const e = lic[f];
    if (!e?.source || !e.author || !e.licence || !e.url) problems.push({ msg: `${theme}: media/${f} has no complete LICENSES.json entry (source, author, licence, url)` });
  }

  // Media tokens resolve to shipped files; no stray local theme-asset URLs.
  const raw = JSON.stringify([pkg.content]);
  for (const t of raw.matchAll(/@media\/([A-Za-z0-9._-]+)/g)) {
    if (!pkg.media.has(t[1])) problems.push({ msg: `${theme}: media file missing for token @media/${t[1]}` });
  }
  if (/\/themes\/assets\//.test(raw)) problems.push({ msg: `${theme}: content still references /themes/assets/ URLs (re-export to tokenise)` });

  // Naming rule: category names and the theme name are single concepts, never joined with "&", "and" or "và".
  const joiner = /(&|&amp;|sands|svàs)/i;
  for (const { key, kind, entity } of listEntities(pkg.content)) {
    if (kind !== "category") continue;
    const names = [String(entity.name ?? ""), String(pkg.vi[key]?.name ?? "")];
    for (const n of names) if (joiner.test(n)) problems.push({ msg: `${theme}: category name "${n}" (${key}) must not contain "&", "and" or "và"; use one concept per category` });
  }
  if (joiner.test(String(m.shop?.name ?? ""))) problems.push({ msg: `${theme}: shop/theme name "${m.shop.name}" must not contain "&", "and" or "và"` });

  // Shop taxonomies: declared, terms exist, a "one" taxonomy holds a single term.
  const taxonomies = new Map((pkg.content.taxonomies ?? []).map((t) => [t.slug, t]));
  const reserved = new Set(["collections", "category", "products", "product", "blog", "blogs", "pages", "p", "cart", "checkout", "account", "search", "brands"]);
  for (const t of taxonomies.values()) {
    if (reserved.has(t.slug) || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(t.slug)) problems.push({ msg: `${theme}: taxonomy slug "${t.slug}" is reserved or not kebab-case` });
    if (!t.name || !["product", "post"].includes(t.objectType) || !["one", "many"].includes(t.relation)) problems.push({ msg: `${theme}: taxonomy "${t.slug}" needs name, objectType product|post and relation one|many` });
  }
  const termKeys = new Set(pkg.content.categories.map((c) => `${c.type}:${c.slug}`));
  for (const c of pkg.content.categories) {
    if (c.type !== "product" && c.type !== "post" && !taxonomies.has(c.type)) problems.push({ msg: `${theme}: category ${c.slug} has undeclared taxonomy "${c.type}" (content/taxonomies.json)` });
  }
  for (const [objectType, records] of [["product", pkg.content.products], ["post", pkg.content.posts]] as const) {
    for (const r of records) {
      for (const [slug, terms] of Object.entries(r.taxonomies ?? {})) {
        const tax = taxonomies.get(slug);
        if (!tax || tax.objectType !== objectType) problems.push({ msg: `${theme}: ${objectType} ${r.slug} uses unknown ${objectType} taxonomy "${slug}"` });
        else if (tax.relation === "one" && terms.length > 1) problems.push({ msg: `${theme}: ${objectType} ${r.slug} has ${terms.length} terms in one-term taxonomy "${slug}"` });
        for (const term of terms) if (!termKeys.has(`${slug}:${term}`)) problems.push({ msg: `${theme}: ${objectType} ${r.slug} points to missing term ${slug}/${term}` });
      }
    }
  }

  // Vietnamese overlay completeness.
  const todo: DemoOverlay = {};
  for (const { key, kind, entity } of listEntities(pkg.content)) {
    const overlay = pkg.vi[key] ?? {};
    for (const p of translatablePaths(kind, entity)) {
      const en = String(getPath(entity, p));
      const vi = overlay[p];
      if (typeof vi !== "string" || !vi.trim()) {
        problems.push({ msg: `${theme}: missing vi for ${key} :: ${p}` });
        (todo[key] ??= {})[p] = en;
      } else if (en.split(/\s+/).length >= 6 && vi.trim() === en.trim()) {
        problems.push({ msg: `${theme}: vi is identical to English for ${key} :: ${p}` });
        (todo[key] ??= {})[p] = en;
      } else if (tagCount(en) !== tagCount(vi)) {
        problems.push({ msg: `${theme}: vi changes HTML structure for ${key} :: ${p} (${tagCount(en)} vs ${tagCount(vi)} tags)` });
      }
    }
  }
  const liveKeys = new Set(listEntities(pkg.content).map((e) => e.key));
  for (const k of Object.keys(pkg.vi)) if (!liveKeys.has(k)) problems.push({ msg: `${theme}: i18n/vi.json has orphan key ${k}` });
  fs.mkdirSync(path.join(demoDir, "i18n"), { recursive: true });
  const todoFile = path.join(demoDir, "i18n", "vi.todo.json");
  if (writeTodo && Object.keys(todo).length) fs.writeFileSync(todoFile, `${JSON.stringify(todo, null, 2)}\n`);
  else if (fs.existsSync(todoFile) && !Object.keys(todo).length) fs.rmSync(todoFile);

  // Dictionary coverage for DB menus (recursive items/children), taxonomies, and template/section/settings marketing text.
  const dict = themeDictionary(themeDir);
  const need = new Map<string, string>();
  const walkMenuItems = (items: unknown, where: string) => {
    if (!Array.isArray(items)) return;
    for (const it of items as Array<{ label?: string; title?: string; items?: unknown; children?: unknown; links?: unknown }>) {
      const txt = typeof it?.label === "string" ? it.label : typeof it?.title === "string" ? it.title : "";
      if (txt && /\p{L}/u.test(txt)) need.set(txt.trim(), where);
      walkMenuItems(it?.items, where);
      walkMenuItems(it?.children, where);
      walkMenuItems(it?.links, where);
    }
  };
  for (const r of pkg.content.records.menus ?? []) {
    walkMenuItems((r.data as any).items, `menu ${r.entityId}`);
    walkMenuItems((r.data as any).children, `menu ${r.entityId}`);
  }
  const hasViChars = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđĐ]/;
  for (const t of pkg.content.taxonomies ?? []) {
    if (t.name && /\p{L}/u.test(t.name) && !hasViChars.test(t.name)) need.set(t.name.trim(), `taxonomy ${t.slug}`);
  }
  for (const t of collectTemplateTexts(themeDir)) if (!hasViChars.test(t.text)) need.set(t.text, t.where);
  const missingDict = [...need.entries()].filter(([text]) => !dict.has(text));
  for (const [text, where] of missingDict) problems.push({ msg: `${theme}: no vi dictionary entry for "${text}" (${where}) — add to themes/_system/${theme}/locales/vi.json` });
  if (writeTodo && missingDict.length) {
    const f = path.join(demoDir, "i18n", "dictionary.todo.json");
    fs.writeFileSync(f, `${JSON.stringify(Object.fromEntries(missingDict.map(([t]) => [t, ""])), null, 2)}\n`);
  }
  return problems;
}

async function main() {
  const cmd = process.argv[2];
  const theme = process.argv[3] && !process.argv[3].startsWith("--") ? process.argv[3] : undefined;

  if (cmd === "validate") {
    const themes = flag("all")
      ? fs.readdirSync(THEMES_ROOT).filter((t) => fs.existsSync(path.join(THEMES_ROOT, t, DEMO_DIR_NAME, "manifest.json")))
      : theme
        ? [theme]
        : [];
    if (!themes.length) {
      console.log("validate:demo — no theme ships a demo/ package yet.");
      return;
    }
    let bad = 0;
    for (const t of themes) {
      const problems = validateTheme(t, flag("todo"));
      for (const p of problems) console.error(`✖ ${p.msg}`);
      bad += problems.length;
      if (!problems.length) console.log(`✔ ${t}: demo package valid (vi+en complete)`);
    }
    if (bad) process.exit(1);
    return;
  }

  if (!theme) throw new Error("theme slug required");
  const themeDir = path.join(THEMES_ROOT, theme);

  if (cmd === "rehash") {
    const f = path.join(themeDir, DEMO_DIR_NAME, "manifest.json");
    const m = readJson<any>(f, null);
    m.contentHash = computeDemoHash(path.join(themeDir, DEMO_DIR_NAME));
    fs.writeFileSync(f, `${JSON.stringify(m, null, 2)}\n`);
    console.log(`rehashed ${theme}: ${m.contentHash}`);
    return;
  }
  if (cmd === "pack") {
    const out = arg("out") ?? path.resolve(process.cwd(), "dist-demo", `${theme}.demo.zip`);
    packDemoZip(path.join(themeDir, DEMO_DIR_NAME), out);
    console.log(`packed → ${out}`);
    return;
  }
  if (cmd === "export") {
    const tenant = arg("tenant");
    if (!tenant) throw new Error("--tenant <shopSlug> required");
    throw new Error(
      "export is not available in openc-cli: demoExporter reads the demo tenant from the web-base Postgres database (Prisma + tenantStorage). Run `npm run theme:demo -- export ...` in a web-base checkout instead."
    );
  }
  if (cmd === "fetch-media") {
    const { fetchDemoMedia } = await import("../src/vendor/demo/mediaFetcher.js");
    console.log(await fetchDemoMedia(path.join(themeDir, DEMO_DIR_NAME)));
    return;
  }
  if (cmd === "import") {
    throw new Error(
      "import is not available in openc-cli: demoImporter creates/imports into a web-base Postgres tenant (Prisma + tenantStorage + CacheService). Run `npm run theme:demo -- import ...` in a web-base checkout instead."
    );
  }
  throw new Error(`unknown command '${cmd}' (export | validate | import | pack | rehash)`);
}

main()
  .then(() => process.exit(process.exitCode ?? 0))
  .catch((err) => {
    console.error("theme-demo:", err?.message ?? err);
    process.exit(1);
  });
