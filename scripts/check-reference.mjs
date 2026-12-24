#!/usr/bin/env node
// Gate: fail when a theme under build lacks reference screenshots.
// Usage: node scripts/check-reference.mjs <theme-dir> [--always]
import { isUnderBuild, referenceErrors } from "./lib/reference-gate.mjs";

const args = process.argv.slice(2);
const themeDir = args.find((a) => !a.startsWith("--"));
if (!themeDir) {
  console.error("usage: node scripts/check-reference.mjs <theme-dir> [--always]");
  process.exit(2);
}
if (!args.includes("--always") && !isUnderBuild(themeDir)) {
  console.log("reference: not required (committed theme, no build in progress)");
  process.exit(0);
}
const errors = referenceErrors(themeDir);
for (const error of errors) console.error(`FAIL reference ${error}`);
if (errors.length) process.exit(1);
console.log("reference: OK");
