// Restore demo media from LICENSES.json (text already in git) instead of
// committing .webp binaries. Sources: openverse (photoId), wikimedia-commons (title).
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const UA = "openc-cli demo-media restore (https://github.com/hieudt007/openc-cli)";

async function directUrl(entry) {
  if (entry.source === "openverse") {
    const r = await fetch(`https://api.openverse.org/v1/images/${entry.photoId}/`, { headers: { "user-agent": UA } });
    if (!r.ok) throw new Error(`openverse ${r.status}`);
    return (await r.json()).url;
  }
  if (entry.source === "wikimedia-commons") {
    const file = entry.title.replace(/^File:/, "");
    return `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=1600`;
  }
  throw new Error(`unknown source ${entry.source}`);
}

export async function restoreDemoMedia(themeDir, { only = null, outDir = null } = {}) {
  const mediaDir = outDir ?? path.join(themeDir, "demo", "media");
  const licences = JSON.parse(fs.readFileSync(path.join(themeDir, "demo", "media", "LICENSES.json"), "utf8"));
  const planFile = path.join(themeDir, "demo", "media-plan.json");
  const plan = fs.existsSync(planFile) ? JSON.parse(fs.readFileSync(planFile, "utf8")) : {};
  fs.mkdirSync(mediaDir, { recursive: true });
  let fetched = 0, kept = 0; const failed = [];
  for (const [file, entry] of Object.entries(licences)) {
    if (only && !only.includes(file)) continue;
    const out = path.join(mediaDir, file);
    if (!outDir && fs.existsSync(out)) { kept++; continue; }
    try {
      const url = await directUrl(entry);
      const res = await fetch(url, { headers: { "user-agent": UA }, redirect: "follow" });
      if (!res.ok) throw new Error(`download ${res.status}`);
      const width = plan[file]?.width ?? 1400;
      const height = plan[file]?.height;
      await sharp(Buffer.from(await res.arrayBuffer()))
        .resize(height ? { width, height, fit: "cover" } : { width, withoutEnlargement: true })
        .webp({ quality: 78 })
        .toFile(out);
      fetched++; console.log(`  ${file} <- ${entry.source}`);
      if (entry.source === "openverse") await new Promise(r => setTimeout(r, 350));
    } catch (e) { failed.push(`${file}: ${e.message}`); }
  }
  return { fetched, kept, failed };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const theme = process.argv[2];
  if (!theme) { console.error("usage: node scripts/fetch-demo-media.mjs <theme>"); process.exit(2); }
  const dir = path.resolve("themes/_system", theme);
  const r = await restoreDemoMedia(dir);
  console.log(`fetched ${r.fetched}, kept ${r.kept}, failed ${r.failed.length}`);
  r.failed.forEach(f => console.error("  FAIL", f));
  process.exit(r.failed.length ? 1 : 0);
}
