#!/usr/bin/env node
// Prepare the theme being developed for jailed builders: fork skeleton into
// themes/_system/<slug> (if new) and put design.md + reference images +
// BRIEF + manifest inside that theme's .cache/.
//
// Usage:
//   node scripts/prepare-isolated-theme.mjs <slug> --design <design.md> \
//     [--reference <file|dir>]... [--demo <demo-dir>] [--refresh-inputs]
//
// Inputs pointing inside another theme are rejected (only its demo/ data
// package may be passed). Existing theme code is never overwritten.
// Builders then get ONLY themes/_system/<slug> and run via run-isolated.mjs.

import { resolve } from "node:path";
import { prepareIsolatedTheme, verifyIsolatedTheme } from "./lib/isolated-workspace.mjs";

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const opts = (name) => args.flatMap((a, i) => (a === name ? [args[i + 1]] : []));
const slug = args.find((a) => !a.startsWith("--") && a !== opt("--design") && a !== opt("--demo") && !opts("--reference").includes(a));
const design = opt("--design");
if (!slug || !design || args.includes("--from")) {
  console.error("usage: node scripts/prepare-isolated-theme.mjs <slug> --design <design.md> [--reference <file|dir>]... [--demo <demo-dir>] [--refresh-inputs]");
  console.error("skeleton is the only base; there is no --from sample theme");
  process.exit(2);
}
try {
  const { themeDir, manifest, fresh } = prepareIsolatedTheme({
    slug,
    designPath: resolve(design),
    referencePaths: opts("--reference").map((r) => resolve(r)),
    demoPath: opt("--demo") ? resolve(opt("--demo")) : undefined,
    refreshInputs: args.includes("--refresh-inputs"),
  });
  const failures = verifyIsolatedTheme(themeDir);
  if (failures.length) {
    for (const f of failures) console.error(`FAIL ${f}`);
    process.exit(1);
  }
  console.log(`${fresh ? "forked skeleton into" : "prepared"} themes/_system/${slug} (${themeDir})`);
  console.log(`${manifest.sections.length} sections, design + ${manifest.reference.length} reference file(s) in .cache/`);
  console.log("give builders ONLY this theme dir; run their shell commands via:");
  console.log(`  node scripts/run-isolated.mjs ${slug} -- <cmd...>`);
} catch (err) {
  console.error(`prepare-isolated-theme: ${err.message}`);
  process.exit(1);
}
