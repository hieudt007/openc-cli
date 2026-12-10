/**
 * Head font tags for the CLI preview. Mirrors the font part of web-base
 * `publicPageRenderer.ts` (usedFontFamilies -> generateThemeFontFaceCss, preconnect, custom_font_*).
 *
 * Covers the R2 system-font catalog (`vendor/systemFonts.ts`) and `custom_font_family/url`.
 * NOT covered: fonts uploaded into the theme's own `assets/fonts/` (web-base scans them per tenant).
 * The R2 CDN is public, so the preview needs network access to show those fonts.
 */
import { SYSTEM_FONTS, getSystemR2FontUrl } from "../vendor/systemFonts.js";
import { fontObject } from "./settings.js";

const GENERIC_FAMILIES = new Set(["system-ui", "sans-serif", "serif", "monospace", "inherit"]);

/** Families referenced by font settings, lowercased (same rules as web-base publicPageRenderer). */
export function collectUsedFontFamilies(settings: Record<string, unknown>): Set<string> {
  const used = new Set<string>();
  for (const [key, val] of Object.entries(settings)) {
    if (typeof val === "string" && (key.includes("font") || key.endsWith("_font"))) {
      const family = val.trim() ? String(fontObject(val).family).toLowerCase() : "";
      if (family && !GENERIC_FAMILIES.has(family)) used.add(family);
    } else if (val && typeof val === "object" && (val as { family?: unknown }).family) {
      used.add(String((val as { family: unknown }).family).toLowerCase());
    }
  }
  return used;
}

/** `@font-face` rules for the used R2 system fonts. */
export function systemFontFaceCss(used: Set<string>): string {
  if (used.size === 0) return "";
  const rules: string[] = [];
  for (const sf of SYSTEM_FONTS) {
    if (!used.has(sf.family.toLowerCase())) continue;
    for (const v of sf.variants) {
      rules.push(
        `@font-face {\n  font-family: '${sf.family}';\n  src: url('${getSystemR2FontUrl(sf.id, v.file)}') format('woff2');\n  font-weight: ${v.weight};\n  font-style: ${v.style};\n  font-display: swap;\n}`,
      );
    }
  }
  return rules.join("\n");
}

function customFontTags(settings: Record<string, unknown>): string[] {
  const family = typeof settings.custom_font_family === "string" ? settings.custom_font_family.trim() : "";
  const url = typeof settings.custom_font_url === "string" ? settings.custom_font_url.trim() : "";
  if (!family || !url) return [];
  const cleanFam = family.replace(/['"]/g, "").replace(/[<>&]/g, "");
  const cleanUrl = url.replace(/["'<>]/g, "");
  if (cleanUrl.endsWith(".css") || cleanUrl.includes("api.fontshare.com") || cleanUrl.includes("use.typekit.net")) {
    return [`<link rel="stylesheet" href="${cleanUrl}">`];
  }
  const format = cleanUrl.endsWith(".woff") ? "woff" : cleanUrl.endsWith(".ttf") ? "truetype" : "woff2";
  return [
    `<style>@font-face { font-family: '${cleanFam}'; src: url('${cleanUrl}') format('${format}'); font-weight: 100 900; font-style: normal; font-display: swap; }</style>`,
  ];
}

/** HTML to insert before `</head>`; empty string when no font needs loading. */
export function buildFontHeadHtml(settings: Record<string, unknown>): string {
  const parts: string[] = [];
  const css = systemFontFaceCss(collectUsedFontFamilies(settings));
  if (css) {
    const origin = new URL(getSystemR2FontUrl("x", "x")).origin;
    parts.push(`<link rel="preconnect" href="${origin}" crossorigin>`);
    parts.push(`<style id="theme-custom-fonts">\n${css}\n</style>`);
  }
  parts.push(...customFontTags(settings));
  return parts.join("\n");
}
