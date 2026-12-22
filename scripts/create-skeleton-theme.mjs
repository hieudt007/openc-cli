#!/usr/bin/env node
// Scaffold a new theme by forking templates/skeleton ONLY.
//
// Skeleton sections carry only their machine contract (variables, content
// settings, plugin hooks, API, locale keys) in a header comment plus a
// minimal placeholder body. There is no sample-theme DOM to copy: DOM/CSS
// are coded from the reference site / Refero, and the JS plugin core that
// ships inside skeleton is kept as-is (hooks only, never rewritten).
//
// Usage:
//   node scripts/create-skeleton-theme.mjs <slug> [--out <dir>]
// Default out: themes/_system/<slug>. Refuses to overwrite.

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const skeletonDir = join(repoRoot, "templates", "skeleton");

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};
const slug = args.find((a) => !a.startsWith("--") && a !== opt("--out", ""));
if (!slug || !/^[a-z0-9][a-z0-9_-]*$/.test(slug) || args.includes("--from")) {
  console.error("usage: node scripts/create-skeleton-theme.mjs <slug> [--out <dir>]");
  console.error("skeleton is the only base; there is no --from sample theme");
  process.exit(2);
}
const outDir = resolve(opt("--out", join("themes/_system", slug)));
if (!existsSync(join(skeletonDir, "sections"))) {
  console.error(`skeleton not found: ${skeletonDir}`);
  process.exit(2);
}
if (existsSync(outDir)) {
  console.error(`refusing to overwrite existing dir: ${outDir}`);
  process.exit(2);
}

cpSync(skeletonDir, outDir, { recursive: true });

const display = slug.charAt(0).toUpperCase() + slug.slice(1);
const schemaFile = join(outDir, "config", "settings_schema.json");
const schema = JSON.parse(readFileSync(schemaFile, "utf8"));
for (const group of Array.isArray(schema) ? schema : [schema]) {
  if (group?.name === "theme_info") group.theme_name = display;
}
writeFileSync(schemaFile, `${JSON.stringify(schema, null, 2)}\n`);

const contractsFile = join(outDir, "section-contracts.json");
const contracts = JSON.parse(readFileSync(contractsFile, "utf8"));
contracts.theme = slug;
writeFileSync(contractsFile, `${JSON.stringify(contracts, null, 2)}\n`);

const readmeFile = join(outDir, "README.md");
if (existsSync(readmeFile)) {
  writeFileSync(
    readmeFile,
    readFileSync(readmeFile, "utf8").replace(/^# Skeleton\b/m, `# ${display}`),
  );
}

const sectionNames = readdirSync(join(outDir, "sections"))
  .filter((f) => f.endsWith(".liquid"))
  .map((f) => f.replace(/\.liquid$/, ""))
  .sort();
const sectionCount = sectionNames.length;

// Seed the hard acceptance evidence table: one pending row per section.
// check-section-evidence.mjs fails until every row carries a reference
// image, desktop+mobile screenshots, measurements, deviation <= 7% and
// status pass. Coordinator accepts a group only via --group exit 0.
const cacheDir = join(outDir, ".cache");
mkdirSync(join(cacheDir, "evidence"), { recursive: true });
const evidenceRows = sectionNames
  .map((name) => `| ${name} |  |  | evidence/${name}/desktop.png | evidence/${name}/mobile.png |  |  | pending |`)
  .join("\n");
writeFileSync(
  join(cacheDir, "compare-progress.md"),
  `# ${display} compare progress\n\n` +
    "Hard gate: node scripts/check-section-evidence.mjs themes/_system/" + slug + "\n" +
    "One row per section/component. Reference image = Refero/site link or local file; " +
    "desktop/mobile = local screenshots; measurements >= 3 key=value incl. spacing=; " +
    "max deviation <= 7%; status pass only. Pending/missing/>7% fails.\n\n" +
    "| Section/component | Group | Reference image | Desktop evidence | Mobile evidence | Measurements | Max deviation % | Status |\n" +
    "|---|---|---|---|---|---|---|---|\n" +
    evidenceRows +
    "\n",
);
console.log(`created skeleton theme '${slug}' at ${outDir}`);
console.log(`${sectionCount} contract-header sections, JS plugin core kept, tokens-only config`);
console.log("next: lock reference (site tham chiếu + Refero), code DOM/CSS per section, reorder templates JSON to match reference, fill .cache/compare-progress.md evidence per section, run check + check-section-evidence");
