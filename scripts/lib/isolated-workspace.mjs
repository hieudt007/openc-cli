// Builder isolation: a section-building subagent is jailed inside the ONE
// theme directory being developed (forked from templates/skeleton), which
// carries its own design.md + reference images under .cache/. Commands run
// through scripts/run-isolated.mjs (bubblewrap) see only that theme dir,
// mounted at /work: the repo, themes/_system siblings and /home do not
// exist in the sandbox. There is no separate skeleton workspace and no
// import step — builders edit the real theme, jailed.
//
// This exists because deleting one sample theme was not enough — builders
// went and read another theme to copy its structure. Isolation removes the
// path, not just the instruction.

import { createHash } from "node:crypto";
import {
  cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync,
  realpathSync, writeFileSync,
} from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const skeletonDir = join(repoRoot, "templates", "skeleton");
export const themesDir = join(repoRoot, "themes", "_system");

export function sha256File(p) {
  return createHash("sha256").update(readFileSync(p)).digest("hex");
}

export function walkFiles(dir, base = dir, out = []) {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    const st = lstatSync(p);
    if (st.isSymbolicLink()) out.push({ path: relative(base, p), symlink: true });
    else if (st.isDirectory()) walkFiles(p, base, out);
    else out.push({ path: relative(base, p), symlink: false });
  }
  return out;
}

// Builder inputs must never come from another theme. The one exception is
// an existing theme's demo/ package — data, not code/structure.
export function assertNotThemeCode(inputPath, label, ownSlug) {
  const real = realpathSync(inputPath);
  const rel = relative(themesDir, real);
  if (rel && !rel.startsWith("..") && !rel.startsWith(sep)) {
    const parts = rel.split(sep);
    const isOwn = parts[0] === ownSlug;
    const isDemo = parts.length >= 2 && parts[1] === "demo";
    if (!isOwn && !isDemo) {
      throw new Error(
        `${label} points inside themes/_system/${parts[0]} — builder inputs may not come from another theme (only its demo/ data package is allowed)`,
      );
    }
  }
  const relTemplates = relative(join(repoRoot, "templates"), real);
  if (relTemplates && !relTemplates.startsWith("..") && !relTemplates.startsWith(sep)) {
    throw new Error(`${label} points inside templates/ — skeleton is forked by the script, never passed in`);
  }
}

function copyNoSymlinks(src, dest, label) {
  const st = lstatSync(src);
  if (st.isSymbolicLink()) throw new Error(`${label} is a symlink: ${src}`);
  if (st.isDirectory()) {
    for (const f of walkFiles(src)) {
      if (f.symlink) throw new Error(`${label} contains a symlink: ${join(src, f.path)}`);
    }
  }
  cpSync(src, dest, { recursive: true, dereference: false });
}

// Fork skeleton into themes/_system/<slug> if needed, then put the approved
// design.md + reference images + brief + manifest INSIDE that theme's
// .cache/. Existing theme code is never overwritten; --refresh-inputs only
// re-copies design/reference and rewrites the manifest.
export function prepareIsolatedTheme({ slug, designPath, referencePaths = [], demoPath, refreshInputs = false }) {
  if (!/^[a-z0-9][a-z0-9_-]*$/.test(slug)) throw new Error(`bad slug: ${slug}`);
  if (!existsSync(join(skeletonDir, "sections"))) throw new Error(`skeleton not found: ${skeletonDir}`);
  if (!designPath || !existsSync(designPath)) throw new Error(`design.md not found: ${designPath}`);
  assertNotThemeCode(designPath, "--design", slug);
  for (const r of referencePaths) {
    if (!existsSync(r)) throw new Error(`reference not found: ${r}`);
    assertNotThemeCode(r, "--reference", slug);
  }
  if (demoPath) {
    if (!existsSync(demoPath)) throw new Error(`demo not found: ${demoPath}`);
    assertNotThemeCode(demoPath, "--demo", slug);
    if (basename(resolve(demoPath)) !== "demo") throw new Error(`--demo must be a demo/ directory, got: ${demoPath}`);
  }

  const themeDir = join(themesDir, slug);
  const cacheDir = join(themeDir, ".cache");
  const manifestPath = join(cacheDir, "isolation-manifest.json");
  const fresh = !existsSync(themeDir);
  if (!fresh && existsSync(manifestPath) && !refreshInputs) {
    throw new Error(`${themeDir} already prepared (use --refresh-inputs to re-copy design/reference)`);
  }

  if (fresh) {
    mkdirSync(themesDir, { recursive: true });
    copyNoSymlinks(skeletonDir, themeDir, "skeleton");
    const display = slug.charAt(0).toUpperCase() + slug.slice(1);
    const schemaFile = join(themeDir, "config", "settings_schema.json");
    const schema = JSON.parse(readFileSync(schemaFile, "utf8"));
    for (const group of Array.isArray(schema) ? schema : [schema]) {
      if (group?.name === "theme_info") group.theme_name = display;
    }
    writeFileSync(schemaFile, `${JSON.stringify(schema, null, 2)}\n`);
    const contractsFile = join(themeDir, "section-contracts.json");
    const contracts = JSON.parse(readFileSync(contractsFile, "utf8"));
    contracts.theme = slug;
    writeFileSync(contractsFile, `${JSON.stringify(contracts, null, 2)}\n`);
    if (demoPath && !existsSync(join(themeDir, "demo"))) {
      copyNoSymlinks(demoPath, join(themeDir, "demo"), "--demo");
    }
  } else if (!existsSync(join(themeDir, "sections"))) {
    throw new Error(`${themeDir} exists but has no sections/ — not a theme dir`);
  }

  mkdirSync(join(cacheDir, "reference"), { recursive: true });
  mkdirSync(join(cacheDir, "evidence"), { recursive: true });
  cpSync(designPath, join(cacheDir, "design.md"));
  const refNames = [];
  for (const r of referencePaths) {
    const name = basename(resolve(r));
    if (refNames.includes(name)) throw new Error(`duplicate reference name: ${name}`);
    refNames.push(name);
    copyNoSymlinks(r, join(cacheDir, "reference", name), "--reference");
  }

  const sectionNames = readdirSync(join(themeDir, "sections"))
    .filter((f) => f.endsWith(".liquid"))
    .map((f) => f.replace(/\.liquid$/, ""))
    .sort();
  const progressPath = join(cacheDir, "compare-progress.md");
  if (!existsSync(progressPath)) {
    const rows = sectionNames
      .map((name) => `| ${name} |  |  | evidence/${name}/desktop.png | evidence/${name}/mobile.png |  |  | pending |`)
      .join("\n");
    writeFileSync(
      progressPath,
      `# ${slug} compare progress\n\n` +
        "Hard gate: check-section-evidence.mjs — one row per section/component: " +
        "reference image from .cache/reference, desktop+mobile screenshots, " +
        ">= 3 measurements incl. spacing=, deviation <= 7%, status pass. Pending fails.\n\n" +
        "| Section/component | Group | Reference image | Desktop evidence | Mobile evidence | Measurements | Max deviation % | Status |\n" +
        "|---|---|---|---|---|---|---|---|\n" + rows + "\n",
    );
  }

  writeFileSync(
    join(cacheDir, "BRIEF.md"),
    `# Builder brief — ${slug} (jailed in this theme directory)\n\n` +
      "You are building ONE section group of THIS theme. Your entire world is this\n" +
      "directory (mounted at `/work` when run through run-isolated):\n\n" +
      "- `sections/`, `snippets/`, `assets/`, `templates/`, `config/`, `locales/` — skeleton fork, contract headers only; write DOM/CSS fresh.\n" +
      "- `.cache/design.md` — approved survey: reference structure, benchmarks, hidden states.\n" +
      "- `.cache/reference/` — reference images. Every section you accept cites one of these.\n" +
      "- `demo/` — demo data (if present). Data only, never a structure source.\n\n" +
      "Other themes and the repo do not exist in your sandbox. Do not ask for them,\n" +
      "do not reconstruct a sample theme from memory, do not invent UI the\n" +
      "reference lacks.\n\n" +
      "Per section: read the contract header first, code Liquid/CSS from the\n" +
      "reference image (`assets/sections/<section>.css`), keep JS plugin-core\n" +
      "hooks, settings content-only, then fill its row in\n" +
      "`.cache/compare-progress.md` with reference image + desktop/mobile\n" +
      "screenshots under `.cache/evidence/` + >= 3 measurements incl. spacing +\n" +
      "deviation <= 7% + status pass.\n",
  );

  const manifest = {
    slug,
    themeDir: `themes/_system/${slug}`,
    forkedFrom: "templates/skeleton",
    design: { file: ".cache/design.md", sha256: sha256File(join(cacheDir, "design.md")) },
    reference: walkFiles(join(cacheDir, "reference")).map((f) => ({
      file: f.path,
      sha256: sha256File(join(cacheDir, "reference", f.path)),
    })),
    sections: sectionNames,
  };
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  return { themeDir, manifest, fresh };
}

export function resolveThemeDir(arg) {
  // Accept a slug or a path; the result must be themes/_system/<slug>.
  const candidate = arg.includes("/") ? resolve(arg) : join(themesDir, arg);
  const rel = relative(themesDir, candidate);
  if (!rel || rel.startsWith("..") || rel.includes(sep)) {
    throw new Error(`not a theme dir under themes/_system: ${arg}`);
  }
  return candidate;
}

export function verifyIsolatedTheme(themeDir) {
  const failures = [];
  if (!existsSync(themeDir)) return [`theme dir not found: ${themeDir}`];
  try {
    resolveThemeDir(themeDir);
  } catch (err) {
    failures.push(err.message);
  }
  const cacheDir = join(themeDir, ".cache");
  for (const required of ["sections", ".cache/design.md", ".cache/reference", ".cache/BRIEF.md", ".cache/isolation-manifest.json", ".cache/compare-progress.md"]) {
    if (!existsSync(join(themeDir, required))) failures.push(`missing: ${required}`);
  }
  if (failures.length) return failures;

  const manifest = JSON.parse(readFileSync(join(cacheDir, "isolation-manifest.json"), "utf8"));
  if (sha256File(join(cacheDir, "design.md")) !== manifest.design.sha256) {
    failures.push(".cache/design.md changed after prepare");
  }
  const refNow = walkFiles(join(cacheDir, "reference"));
  const refManifest = new Map(manifest.reference.map((r) => [r.file, r.sha256]));
  for (const f of refNow) {
    if (f.symlink) failures.push(`reference symlink: ${f.path}`);
    else if (!refManifest.has(f.path)) failures.push(`reference file not in manifest: ${f.path}`);
    else if (sha256File(join(cacheDir, "reference", f.path)) !== refManifest.get(f.path)) {
      failures.push(`reference file changed: ${f.path}`);
    }
  }
  for (const file of refManifest.keys()) {
    if (!existsSync(join(cacheDir, "reference", file))) failures.push(`reference file deleted: ${file}`);
  }
  for (const f of walkFiles(themeDir)) {
    if (f.symlink) failures.push(`theme symlink (escape hatch): ${f.path}`);
    const parts = f.path.split(sep);
    if (parts.includes("_system")) failures.push(`nested theme tree inside theme: ${f.path}`);
  }
  return failures;
}
