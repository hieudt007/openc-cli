/**
 * VENDORED from web-base `src/services/themes/demo/mediaFetcher.ts`
 * (hieudt007/web-base, master, fetch 2026-12-10; blob SHA 31cafc9e761c69d7ba16fe31d1199176473266a7).
 * Copied verbatim except this header. See src/vendor/README.md.
 * NOTE: requires the `sharp` dependency (not yet in openc-cli package.json)
 * and UNSPLASH_ACCESS_KEY at runtime. Pure fetch + image convert — no tenant/DB.
 */
/**
 * Fetch demo images from Unsplash (official API, free licence) into `demo/media/` and record each in `demo/media/LICENSES.json`.
 * Input: `demo/media-plan.json` = { "<file>.webp": { query, orientation?, pick? } }. Existing files are kept (idempotent).
 * Needs UNSPLASH_ACCESS_KEY. Pexels is intentionally not wired (API key issuance is paused).
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

export interface MediaPlanItem {
  query: string;
  orientation?: "landscape" | "portrait" | "squarish";
  /** index into the search results (default 0) */
  pick?: number;
  /** output width in px (default 1400) */
  width?: number;
}
export type MediaPlan = Record<string, MediaPlanItem>;
export interface LicenseEntry {
  source: "unsplash";
  photoId: string;
  url: string;
  author: string;
  authorUrl: string;
  licence: "Unsplash License";
  licenceUrl: string;
  query: string;
}
export type LicenseMap = Record<string, LicenseEntry>;

const API = "https://api.unsplash.com";
const UTM = "utm_source=leadbase_theme_demo&utm_medium=referral";

async function api(pathAndQuery: string, key: string): Promise<any> {
  const res = await fetch(`${API}${pathAndQuery}`, { headers: { Authorization: `Client-ID ${key}`, "Accept-Version": "v1" } });
  if (!res.ok) throw new Error(`Unsplash ${res.status} on ${pathAndQuery.split("?")[0]}`);
  return res.json();
}

export async function fetchDemoMedia(demoDir: string): Promise<{ fetched: number; kept: number }> {
  const key = process.env.UNSPLASH_ACCESS_KEY;
  if (!key) throw new Error("UNSPLASH_ACCESS_KEY missing in .env");
  const planFile = path.join(demoDir, "media-plan.json");
  if (!fs.existsSync(planFile)) throw new Error(`${planFile} missing`);
  const plan = JSON.parse(fs.readFileSync(planFile, "utf8")) as MediaPlan;
  const mediaDir = path.join(demoDir, "media");
  fs.mkdirSync(mediaDir, { recursive: true });
  const licFile = path.join(mediaDir, "LICENSES.json");
  const licences: LicenseMap = fs.existsSync(licFile) ? JSON.parse(fs.readFileSync(licFile, "utf8")) : {};
  const usedIds = new Set(Object.values(licences).map((l) => l.photoId));
  const searchCache = new Map<string, any>();
  let fetched = 0;
  let kept = 0;

  for (const [file, item] of Object.entries(plan)) {
    const out = path.join(mediaDir, file);
    if (fs.existsSync(out) && licences[file]) {
      kept++;
      continue;
    }
    const q = new URLSearchParams({ query: item.query, per_page: "20", content_filter: "high" });
    if (item.orientation) q.set("orientation", item.orientation);
    // Same query + orientation reuses one search call; used photo ids are skipped, so repeats yield the next photo.
    const cacheKey = q.toString();
    let data = searchCache.get(cacheKey);
    if (!data) {
      data = await api(`/search/photos?${q}`, key);
      searchCache.set(cacheKey, data);
    }
    const candidates = (data.results as any[]).filter((r) => !usedIds.has(r.id));
    let photo = candidates[item.pick ?? 0];
    if (!photo) {
      // Orientation filter + de-duplication can exhaust a narrow query: retry unfiltered.
      const q2 = new URLSearchParams({ query: item.query, per_page: "30", content_filter: "high" });
      const more = await api(`/search/photos?${q2}`, key);
      photo = (more.results as any[]).filter((r) => !usedIds.has(r.id))[0];
    }
    if (!photo) throw new Error(`no Unsplash result for "${item.query}" (${file})`);

    const raw = await fetch(`${photo.urls.raw}&w=${item.width ?? 1400}&q=80&fm=jpg&fit=max`);
    if (!raw.ok) throw new Error(`download failed ${raw.status} (${file})`);
    const webp = await sharp(Buffer.from(await raw.arrayBuffer())).webp({ quality: 78 }).toBuffer();
    fs.writeFileSync(out, webp);
    // Unsplash API guideline: report the download.
    await fetch(`${photo.links.download_location}`, { headers: { Authorization: `Client-ID ${key}` } }).catch(() => {});

    licences[file] = {
      source: "unsplash",
      photoId: photo.id,
      url: `${photo.links.html}?${UTM}`,
      author: photo.user.name,
      authorUrl: `${photo.user.links.html}?${UTM}`,
      licence: "Unsplash License",
      licenceUrl: "https://unsplash.com/license",
      query: item.query,
    };
    usedIds.add(photo.id);
    fetched++;
    console.log(`  ${file} ← ${photo.user.name} (${photo.id})`);
    fs.writeFileSync(licFile, `${JSON.stringify(licences, null, 2)}\n`);
  }
  return { fetched, kept };
}
