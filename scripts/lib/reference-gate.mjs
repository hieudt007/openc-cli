// Reference screenshots are evidence: a theme built from a site must have them on disk.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

export const REQUIRED_PAGES = ["index", "collection", "product", "cart", "search", "blog", "article", "page"];

// Hidden UI: captured by clicking it open.
export const REQUIRED_OVERLAYS = ["menu-mobile", "search-desktop", "cart-added-desktop", "filter-mobile"];

// A theme is being built until it is in HEAD: older themes have no reference evidence to keep.
export function isUnderBuild(themeDir) {
  const dir = resolve(themeDir);
  if (basename(dirname(dir)) !== "_system") return false;
  try {
    execFileSync("git", ["cat-file", "-e", "HEAD:./config/settings_schema.json"], { cwd: dir, stdio: "ignore" });
    return false;
  } catch (e) {
    return typeof e.status === "number"; // git ran and HEAD has no such theme
  }
}

export function referenceErrors(themeDir) {
  const ref = join(resolve(themeDir), ".cache", "ref");
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(join(ref, "manifest.json"), "utf8"));
  } catch {
    return ["no .cache/ref/manifest.json: run node scripts/capture-reference.mjs <theme-dir> --url <reference site>"];
  }
  // Built from a written style only: there is nothing to capture.
  if (manifest.source === "prompt") return [];
  const errors = [];
  const has = (file) => Boolean(file) && existsSync(join(ref, file)) && statSync(join(ref, file)).size > 0;
  for (const page of REQUIRED_PAGES) {
    const waiver = manifest.waived?.[page];
    if (waiver) continue;
    for (const viewport of ["desktop", "mobile"]) {
      if (!has(manifest.pages?.[page]?.[viewport])) errors.push(`${page}: missing ${viewport} reference screenshot`);
    }
  }
  for (const name of REQUIRED_OVERLAYS) {
    if (!manifest.waived?.[name] && !has(manifest.overlays?.[name])) errors.push(`${name}: missing reference screenshot of the opened UI`);
  }
  return errors;
}
