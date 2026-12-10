/**
 * Settings pipeline for the CLI: PORT of the pure parts of web-base
 * `src/services/themes/themeSettings.ts` (master b10cc93b6).
 *
 * The web-base module cannot be vendored whole: it imports tenant storage, CacheService and
 * ThemePathResolver. The functions below (applyGlobalColorsToFirstSchemes, colorObject,
 * fontObject, normalizeShopifySettings) are copied verbatim; only `resolveThemeSettings` is CLI
 * code and mirrors web-base `resolveSettings`: schema defaults, overlaid by saved values, then
 * global colours applied to schemes 1-2, then Shopify normalisation (color_schemes -> array,
 * fontObject for the two type fonts). Keep in sync with web-base when those functions change.
 */
import { loadThemeSettings } from "./liquid.js";

// Hai scheme dau (1, 2) bam theo mau Global: key cua scheme -> id mau Global. Scheme 3+ giu mau rieng.
export const GLOBAL_COLOR_FOR_SCHEME_KEY: Record<string, string> = {
  background: "color_background",
  surface: "color_surface",
  text: "color_text",
  text_secondary: "color_secondary",
  primary: "color_primary",
  primary_fg: "color_primary_foreground",
  border: "color_border",
  button: "color_primary",
  button_label: "color_primary_foreground",
};
export const GLOBAL_FOLLOWING_SCHEME_COUNT = 2;
// Scheme thu 2 la nen/be mat phu rieng (khac scheme 1): khong ep nen ve Global, neu khong 2 scheme giong het nhau.
export const OWN_SURFACE_KEYS_AFTER_FIRST = new Set(["background", "surface"]);

/** Hai scheme dau lay mau theo Global (chi key da co trong scheme, chi khi Global co gia tri). Tra ve object moi. */
export function applyGlobalColorsToFirstSchemes(values: Record<string, unknown>): Record<string, unknown> {
  const schemes = values.color_schemes;
  if (!schemes || typeof schemes !== "object" || Array.isArray(schemes)) return values;
  const next: Record<string, any> = {};
  Object.entries(schemes as Record<string, any>).forEach(([id, scheme], index) => {
    if (index >= GLOBAL_FOLLOWING_SCHEME_COUNT || !scheme || typeof scheme !== "object") {
      next[id] = scheme;
      return;
    }
    const settings: Record<string, unknown> = { ...(scheme.settings ?? {}) };
    for (const [schemeKey, globalId] of Object.entries(GLOBAL_COLOR_FOR_SCHEME_KEY)) {
      const globalValue = values[globalId];
      if (index > 0 && OWN_SURFACE_KEYS_AFTER_FIRST.has(schemeKey)) continue;
      if (schemeKey in settings && typeof globalValue === "string" && globalValue.trim() !== "") {
        settings[schemeKey] = globalValue;
      }
    }
    next[id] = { ...scheme, settings };
  });
  return { ...values, color_schemes: next };
}

function colorObject(value: unknown): Record<string, unknown> {
  const hex = typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : "#000000";
  const red = Number.parseInt(hex.slice(1, 3), 16);
  const green = Number.parseInt(hex.slice(3, 5), 16);
  const blue = Number.parseInt(hex.slice(5, 7), 16);
  return {
    red,
    green,
    blue,
    rgb: `${red}, ${green}, ${blue}`,
    hex,
    toString() {
      return hex;
    },
  };
}

const SYSTEM_FONTS = new Set([
  "system-ui",
  "-apple-system",
  "blinkmacsystemfont",
  "sans-serif",
  "serif",
  "monospace",
  "cursive",
  "fantasy",
  "arial",
  "helvetica",
  "times new roman",
  "times",
  "georgia",
  "courier new",
  "courier",
  "inherit",
  "initial",
]);

export function fontObject(value: unknown, defaultWeight = 400): Record<string, unknown> {
  if (value && typeof value === "object" && "family" in value) {
    const obj = value as Record<string, any>;
    const fam = String(obj.family || "system-ui").replace(/['"]/g, "").trim();
    const isSys = SYSTEM_FONTS.has(fam.toLowerCase());
    return {
      family: fam,
      fallback_families: obj.fallback_families || (fam.toLowerCase().includes("serif") ? "serif" : "sans-serif"),
      style: obj.style || "normal",
      weight: obj.weight || defaultWeight,
      "system?": isSys,
      system: isSys,
      toString() {
        return this.family;
      },
    };
  }

  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) {
    return {
      family: "Assistant",
      fallback_families: "sans-serif",
      style: "normal",
      weight: defaultWeight,
      "system?": false,
      system: false,
      toString() {
        return "Assistant";
      },
    };
  }

  // Handle Shopify handle format: e.g. "assistant_n4", "poppins_i7"
  const shopifyMatch = raw.match(/^([a-zA-Z0-9_\-]+)_(n|i)(\d)$/);
  if (shopifyMatch) {
    const rawName = shopifyMatch[1].replace(/_/g, " ");
    const family = rawName.replace(/\b\w/g, (c) => c.toUpperCase());
    const isItalic = shopifyMatch[2] === "i";
    const weight = Number(shopifyMatch[3]) * 100;
    const isSys = SYSTEM_FONTS.has(family.toLowerCase());
    return {
      family,
      fallback_families: family.toLowerCase().includes("serif") ? "serif" : "sans-serif",
      style: isItalic ? "italic" : "normal",
      weight,
      "system?": isSys,
      system: isSys,
      toString() {
        return this.family;
      },
    };
  }

  // Handle CSS font-family string: e.g. "'Poppins', sans-serif" or "system-ui, sans-serif"
  const parts = raw.split(",").map((p) => p.trim().replace(/^['"]|['"]$/g, ""));
  const family = parts[0] || "system-ui";
  const fallback_families = parts.length > 1 ? parts.slice(1).join(", ") : (family.toLowerCase().includes("serif") ? "serif" : "sans-serif");
  const isSys = SYSTEM_FONTS.has(family.toLowerCase());

  return {
    family,
    fallback_families,
    style: "normal",
    weight: defaultWeight,
    "system?": isSys,
    system: isSys,
    toString() {
      return this.family;
    },
  };
}

export function normalizeShopifySettings(settings: Record<string, unknown>): Record<string, unknown> {
  const normalized: Record<string, unknown> = { ...settings };

  if (normalized.color_schemes && typeof normalized.color_schemes === "object" && !Array.isArray(normalized.color_schemes)) {
    normalized.color_schemes = Object.entries(normalized.color_schemes as Record<string, any>).map(([id, scheme]) => {
      const rawSettings = scheme?.settings ?? {};
      // Giu moi khoa cua scheme (primary, surface, border...): chi bo qua 6 khoa Shopify cu thi theme moi mat mau da luu.
      const schemeSettings: Record<string, unknown> = { ...rawSettings };
      for (const key of ["background", "text", "button", "button_label", "secondary_button_label", "shadow"]) {
        schemeSettings[key] = colorObject(rawSettings[key]);
      }
      schemeSettings.background_gradient = rawSettings.background_gradient ?? "";
      return { id, settings: schemeSettings };
    });
  }

  normalized.type_body_font = fontObject(normalized.type_body_font, 400);
  normalized.type_header_font = fontObject(normalized.type_header_font, 600);

  const numericFallbacks: Record<string, number> = {
    media_padding: 0,
    media_border_opacity: 0,
    media_border_thickness: 0,
    media_radius: 0,
    media_shadow_opacity: 0,
    media_shadow_horizontal_offset: 0,
    media_shadow_vertical_offset: 0,
    media_shadow_blur: 0,
  };
  for (const [key, value] of Object.entries(numericFallbacks)) {
    if (normalized[key] === undefined || normalized[key] === null || normalized[key] === "") {
      normalized[key] = value;
    }
  }

  if (normalized.predictive_search_enabled === undefined) {
    normalized.predictive_search_enabled = true;
  }

  return normalized;
}


/** Values actually used when rendering: schema defaults overlaid by saved values (same order as web-base resolveSettings). */
export function resolveThemeSettings(themeDir: string): Record<string, unknown> {
  const { settingsData, settingsSchema } = loadThemeSettings(themeDir);
  const resolved: Record<string, unknown> = {};
  const groups = (settingsSchema as { groups?: unknown }).groups;
  if (Array.isArray(groups)) {
    for (const group of groups as Array<{ settings?: Array<{ id?: string; default?: unknown }> }>) {
      for (const setting of group?.settings ?? []) {
        if (setting?.id === undefined) continue;
        if (setting.default !== undefined) resolved[setting.id] = setting.default;
      }
    }
  }
  return normalizeShopifySettings(applyGlobalColorsToFirstSchemes({ ...resolved, ...settingsData }));
}
