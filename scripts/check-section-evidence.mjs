#!/usr/bin/env node
// Hard gate: per-section/component acceptance evidence.
//
// Usage:
//   node scripts/check-section-evidence.mjs themes/_system/<slug>
//   node scripts/check-section-evidence.mjs themes/_system/<slug> --group <group>
//
// Full run (final acceptance): every sections/*.liquid needs one row in
// .cache/compare-progress.md with reference image, desktop + mobile
// screenshot files that exist, >= 3 numeric measurements incl. spacing,
// max deviation <= 7%, status pass. Missing/pending/>7% exits 1.
//
// --group run (coordinator accepting one subagent group): validates only
// that group's rows; an unknown/empty group exits 1. A group is accepted
// only when this exits 0 for it. The full run must also exit 0 before a
// theme is reported done, pushed, or deployed.

import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { checkSectionEvidence } from "./lib/section-evidence.mjs";

const args = process.argv.slice(2);
const themeArg = args.find((a) => !a.startsWith("--"));
const groupIdx = args.indexOf("--group");
const group = groupIdx >= 0 ? args[groupIdx + 1] : undefined;
if (!themeArg || (groupIdx >= 0 && !group)) {
  console.error("usage: node scripts/check-section-evidence.mjs themes/_system/<slug> [--group <group>]");
  process.exit(2);
}
const themeDir = resolve(themeArg);
if (!existsSync(themeDir)) {
  console.error(`theme dir not found: ${themeDir}`);
  process.exit(2);
}

const { failures, rows, sections } = checkSectionEvidence(themeDir, { group });
console.log(
  `section evidence gate: ${rows.length} row(s) checked${group ? ` in group "${group}"` : ""}, ${sections.length} section(s) in theme`,
);
if (failures.length > 0) {
  for (const f of failures) console.error(`FAIL ${f}`);
  console.error(`check-section-evidence: ${failures.length} failure(s) — evidence incomplete, do not accept/report done`);
  process.exit(1);
}
console.log("check-section-evidence: all section evidence accepted");
