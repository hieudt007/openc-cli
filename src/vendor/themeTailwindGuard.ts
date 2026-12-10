/**
 * VENDORED from web-base `src/services/themes/themeTailwindGuard.ts`
 * (hieudt007/web-base, master b10cc93b6). Copied verbatim except this header (node:fs + node:path only).
 * See src/vendor/README.md.
 */
import fs from "node:fs";
import path from "node:path";

/** Theme duy nhat duoc dung Tailwind (build tailwind.min.css). Cac theme khac viet CSS thuan voi base.css + tokens. */
export const TAILWIND_ALLOWED_THEME = "openc";

/** Tra ve cac dau hieu Tailwind trong theme khong duoc phep (asset tailwind*, layout/snippet nhac toi tailwind). */
export function findTailwindLeaks(themeDir: string): string[] {
  if (path.basename(themeDir) === TAILWIND_ALLOWED_THEME) return [];
  const leaks: string[] = [];
  const assetsDir = path.join(themeDir, "assets");
  if (fs.existsSync(assetsDir)) {
    for (const f of fs.readdirSync(assetsDir)) if (/tailwind/i.test(f)) leaks.push(`assets/${f}`);
  }
  for (const sub of ["layout", "snippets"]) {
    const dir = path.join(themeDir, sub);
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".liquid"))) {
      if (/tailwind/i.test(fs.readFileSync(path.join(dir, f), "utf8"))) leaks.push(`${sub}/${f} (nhac toi tailwind)`);
    }
  }
  return leaks;
}
