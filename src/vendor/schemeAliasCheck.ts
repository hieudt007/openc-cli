/**
 * VENDORED from web-base `src/services/themes/schemeAliasCheck.ts`
 * (hieudt007/web-base, master b10cc93b6). Copied verbatim except this header (node:fs + node:path only).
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
