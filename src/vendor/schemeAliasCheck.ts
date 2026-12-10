/**
 * VENDORED from web-base `src/services/themes/schemeAliasCheck.ts`
 * (hieudt007/web-base, master 3af0d596a). Copied verbatim except this header (node:fs + node:path only).
 * See src/vendor/README.md.
 */
import fs from "node:fs";
import path from "node:path";

/**
 * Theme co alias mau o :root (vd Tailwind `--color-bg: var(--color-background)`) ma khong khai bao lai trong khoi scheme
 * se bi chot theo scheme 1 -> doi scheme cua section khong doi mau chu/nen con. Tra ve danh sach alias bi thieu.
 */
export function findUnscopedColorAliases(themeDir: string): string[] {
  const varsFile = path.join(themeDir, "snippets", "theme-variables.liquid");
  const assetsDir = path.join(themeDir, "assets");
  if (!fs.existsSync(varsFile) || !fs.existsSync(assetsDir)) return [];
  const src = fs.readFileSync(varsFile, "utf8");
  const start = src.indexOf("for scheme in settings.color_schemes");
  if (start < 0) return [];
  const block = src.slice(start);
  const declared = new Set([...block.matchAll(/(--color-[a-z0-9-]+)\s*:/g)].map((m) => m[1]));
  const missing = new Set<string>();
  for (const file of fs.readdirSync(assetsDir).filter((f) => f.endsWith(".css"))) {
    const css = fs.readFileSync(path.join(assetsDir, file), "utf8");
    for (const m of css.matchAll(/(--color-[a-z0-9-]+)\s*:\s*var\(\s*(--color-[a-z0-9-]+)\s*\)/g)) {
      if (declared.has(m[2]) && !declared.has(m[1])) missing.add(`${m[1]} (-> ${m[2]}, ${file})`);
    }
  }
  return [...missing];
}

/**
 * Moi mau editor cho chinh trong color_schemes phai duoc theme-variables.liquid doc (`s.<id>`); neu khong user doi
 * ma storefront khong doi. Tra ve cac id bi khai bao ma khong dung.
 */
export function findDeadSchemeFields(themeDir: string): string[] {
  const schemaFile = path.join(themeDir, "config", "settings_schema.json");
  const varsFile = path.join(themeDir, "snippets", "theme-variables.liquid");
  if (!fs.existsSync(schemaFile) || !fs.existsSync(varsFile)) return [];
  let definition: Array<{ id?: string }> | undefined;
  const walk = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) return node.forEach(walk);
    const obj = node as Record<string, unknown>;
    if (obj.id === "color_schemes" && Array.isArray(obj.definition)) definition = obj.definition as Array<{ id?: string }>;
    Object.values(obj).forEach(walk);
  };
  walk(JSON.parse(fs.readFileSync(schemaFile, "utf8")));
  if (!definition) return [];
  const src = fs.readFileSync(varsFile, "utf8");
  const block = src.slice(src.indexOf("for scheme in settings.color_schemes"));
  return definition.map((d) => d.id).filter((id): id is string => !!id && !block.includes(`s.${id} `) && !block.includes(`s.${id}|`));
}

/**
 * Tailwind `@theme { --color-x: var(--color-x) }` compiles to `:root { --color-x: var(--color-x) }`, a self-reference
 * that is invalid at computed-value time. Every such variable must be declared again in the scheme block, otherwise
 * `bg-x` / `text-x` / `var(--color-x)` silently resolve to nothing. Returns the self-referencing variables not declared there.
 */
export function findCyclicThemeColors(themeDir: string): string[] {
  const varsFile = path.join(themeDir, "snippets", "theme-variables.liquid");
  const twFile = path.join(themeDir, "assets", "tailwind.min.css");
  if (!fs.existsSync(varsFile) || !fs.existsSync(twFile)) return [];
  const src = fs.readFileSync(varsFile, "utf8");
  const start = src.indexOf("for scheme in settings.color_schemes");
  if (start < 0) return [];
  const declared = new Set([...src.slice(start).matchAll(/(--color-[a-z0-9-]+)\s*:/g)].map((m) => m[1]));
  const css = fs.readFileSync(twFile, "utf8");
  const cyclic = new Set<string>();
  for (const m of css.matchAll(/(--color-[a-z0-9-]+)\s*:\s*var\(\s*(--color-[a-z0-9-]+)\s*\)/g)) {
    if (m[1] === m[2] && !declared.has(m[1])) cyclic.add(m[1]);
  }
  return [...cyclic];
}

/** Fixed-by-design colours: may stay literal / outside the scheme block. */
const FIXED_COLOR_VARS = /^--color-(success|warning|danger|info)(-bg)?$|^--color-(backdrop|white|white-rgb|chrome-foreground|ink|sale|gold|gold-ink)$|^--color-overlay-/;

/**
 * Colour variables that look scheme-driven but are not: (a) `--color-*` used by the theme, not declared in the
 * scheme block, whose :root value is a plain literal (never changes with the section scheme) and is not a fixed-by-design
 * colour; (b) `--color-*` declared at :root (css or the snippet's :root part) as a function of a scheme variable
 * but absent from the scheme block (frozen to scheme 1). Returns "--var (reason)" entries.
 */
export function findFrozenSchemeColors(themeDir: string): string[] {
  const varsFile = path.join(themeDir, "snippets", "theme-variables.liquid");
  if (!fs.existsSync(varsFile)) return [];
  const src = fs.readFileSync(varsFile, "utf8");
  const start = src.indexOf("for scheme in settings.color_schemes");
  if (start < 0) return [];
  const inScheme = new Set([...src.slice(start).matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]));
  const list = (dir: string, ext: string) =>
    fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(ext) && !f.endsWith(".min.css")).map((f) => path.join(dir, f)) : [];
  const cssFiles = list(path.join(themeDir, "assets"), ".css");
  const liquidFiles = ["sections", "snippets", "layout"].flatMap((d) => list(path.join(themeDir, d), ".liquid"));
  // :root declarations: css :root blocks + the snippet part before the scheme loop
  const rootVal = new Map<string, string>();
  const blocks = [src.slice(0, start), ...cssFiles.map((f) => fs.readFileSync(f, "utf8"))];
  for (const text of blocks) {
    const scopes = text === blocks[0] ? [text] : [...text.matchAll(/:root\s*\{([\s\S]*?)\n\}/g)].map((m) => m[1]);
    for (const sc of scopes) for (const d of sc.matchAll(/(--color-[a-z0-9-]+)\s*:\s*([^;]+);/g)) rootVal.set(d[1], d[2].trim());
  }
  const used = new Set<string>();
  for (const f of [...cssFiles.filter((f) => !/tokens\.css$/.test(f)), ...liquidFiles.filter((f) => f !== varsFile)])
    for (const m of fs.readFileSync(f, "utf8").matchAll(/var\(\s*(--color-[a-z0-9-]+)/g)) used.add(m[1]);
  const out: string[] = [];
  for (const v of used) {
    if (inScheme.has(v) || FIXED_COLOR_VARS.test(v)) continue;
    const val = rootVal.get(v);
    if (val === undefined) continue;
    const refs = [...val.matchAll(/var\(\s*(--[a-z0-9-]+)/g)].map((m) => m[1]);
    if (refs.some((r) => inScheme.has(r))) out.push(`${v} (dat o :root, bi chot theo scheme 1)`);
    else if (refs.length === 0) out.push(`${v} (gia tri cung, khong doi theo scheme)`);
  }
  return out;
}
