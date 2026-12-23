/**
 * Platform fallback translations, built the way web-base builds them
 * (rust/crates/domain/liquid-rs/src/lingui_translator.rs): the flat
 * `lingui.<locale>.json` plus English -> locale pairs taken from
 * `en.default.json` and `<locale>.json`. The theme's `locales/<locale>.json`
 * overrides this layer. Files are copies of web-base `themes/_locales`.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "vendor", "locales");
const cache = new Map<string, Record<string, string>>();

function readObject(file: string): Record<string, unknown> {
  try {
    return JSON.parse(fs.readFileSync(path.join(DIR, file), "utf8")) as Record<string, unknown>;
  } catch {
    return {};
  }
}

const clean = (s: string) => s.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, "{$1}").trim();
const usable = (key: string, value: string) => key !== "" && value !== "" && !/<[a-zA-Z]/.test(key);

function pair(en: Record<string, unknown>, target: Record<string, unknown>, out: Record<string, string>): void {
  for (const [k, ev] of Object.entries(en)) {
    const tv = target[k];
    if (typeof ev === "string" && typeof tv === "string") {
      const key = clean(ev);
      if (!k.endsWith("_html") && usable(key, clean(tv)) && !(key in out)) out[key] = clean(tv);
    } else if (ev && tv && typeof ev === "object" && typeof tv === "object") {
      pair(ev as Record<string, unknown>, tv as Record<string, unknown>, out);
    }
  }
}

export function platformDictionary(locale: string): Record<string, string> {
  const lang = locale.toLowerCase().split(/[-_]/)[0];
  let out = cache.get(lang);
  if (out) return out;
  out = Object.create(null) as Record<string, string>;
  if (lang !== "en") {
    for (const [k, v] of Object.entries(readObject(`lingui.${lang}.json`))) {
      if (!k.endsWith("_html") && typeof v === "string" && usable(clean(k), clean(v))) out[clean(k)] = clean(v);
    }
    pair(readObject("en.default.json"), readObject(`${lang}.json`), out);
  }
  cache.set(lang, out);
  return out;
}
