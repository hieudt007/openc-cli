#!/usr/bin/env node
// Unified theme contract & acceptance gate runner.
// Runs in one command:
//   1. Section/snippet contract check (section-contract.mjs)
//   2. Free-theme gates: skeleton hash, content-only settings, rating object,
//      design DNA, and section evidence (check-free-theme.mjs)
//   3. Optional page-progress table check (.cache/page-progress.md)
//   4. Independent aesthetic judge verdict (check-aesthetic.mjs)
//
// Usage:
//   node scripts/check-theme.mjs themes/_system/<slug>
//   node scripts/check-theme.mjs themes/_system/<slug> --group <page>

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const args = process.argv.slice(2);
const themeArg = args.find((a) => !a.startsWith("--"));
const groupIdx = args.indexOf("--group");
const group = groupIdx >= 0 ? args[groupIdx + 1] : undefined;

if (!themeArg || (groupIdx >= 0 && !group)) {
  console.error("usage: node scripts/check-theme.mjs themes/_system/<slug> [--group <page>]");
  process.exit(2);
}

const themeDir = resolve(themeArg);
if (!existsSync(themeDir)) {
  console.error(`theme dir not found: ${themeDir}`);
  process.exit(2);
}

function runStep(label, scriptPath, scriptArgs) {
  console.log(`\n=== ${label} ===`);
  const res = spawnSync(process.execPath, [scriptPath, ...scriptArgs], { stdio: "inherit" });
  return (res.status ?? 1) === 0;
}

function checkPageProgress(dir, pageGroup) {
  const progressPath = join(dir, ".cache", "page-progress.md");
  if (!existsSync(progressPath)) {
    console.log("page progress: skipped (no .cache/page-progress.md)");
    return true;
  }
  const REQUIRED_HEADER = [
    "page",
    "order",
    "reference section/component",
    "skeleton contract",
    "state",
    "reference evidence",
    "theme evidence",
    "status",
  ];
  const PASS_STATUS = new Set(["pass", "passed", "accepted", "đạt", "dat"]);
  const lines = readFileSync(progressPath, "utf8").split(/\r?\n/);
  const rows = [];
  let inTable = false;
  for (const line of lines) {
    if (!line.trim().startsWith("|")) {
      inTable = false;
      continue;
    }
    const cells = line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
    if (cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c.replace(/\s/g, "")))) continue;
    const lower = cells.map((c) => c.toLowerCase());
    if (REQUIRED_HEADER.every((h, i) => lower[i] === h)) {
      inTable = true;
      continue;
    }
    if (!inTable || cells.length < REQUIRED_HEADER.length) continue;
    rows.push({
      page: cells[0],
      section: cells[2],
      contract: cells[3],
      state: cells[4].toLowerCase(),
      refEvidence: cells[5],
      themeEvidence: cells[6],
      status: cells[7].toLowerCase(),
    });
  }
  const target = pageGroup ? rows.filter((r) => r.page.toLowerCase() === pageGroup.toLowerCase()) : rows;
  const failures = [];
  if (rows.length === 0) failures.push("no valid rows in .cache/page-progress.md");
  else if (pageGroup && target.length === 0) failures.push(`no rows for page "${pageGroup}"`);
  for (const r of target) {
    if (!r.section || !r.contract) failures.push(`${r.page}/${r.section || "?"}: missing contract`);
    if (r.state === "pending" || r.state === "missing") failures.push(`${r.page}/${r.section}: state=${r.state}`);
    if (!r.refEvidence || !r.themeEvidence) failures.push(`${r.page}/${r.section}: missing evidence`);
    if (!PASS_STATUS.has(r.status)) failures.push(`${r.page}/${r.section}: status=${r.status || "empty"}`);
  }
  console.log(`page progress: ${target.length} row(s) checked, ${failures.length} failure(s)`);
  for (const f of failures) console.error(`FAIL ${f}`);
  return failures.length === 0;
}

let ok = runStep("0. Reference screenshots", "scripts/check-reference.mjs", [themeDir, "--always"]);
if (group) {
  ok = runStep("1. Section contracts", "scripts/section-contract.mjs", [themeDir]) && ok;
  ok = runStep(`2. Section evidence (${group})`, "scripts/check-section-evidence.mjs", [themeDir, "--group", group]) && ok;
  console.log("\n=== 3. Page progress ===");
  ok = checkPageProgress(themeDir, group) && ok;
  ok = runStep(`4. Aesthetic verdict (${group})`, "scripts/check-aesthetic.mjs", [themeDir, "--group", group]) && ok;
} else {
  ok = runStep("1. Section contracts", "scripts/section-contract.mjs", [themeDir]) && ok;
  ok = runStep("2. Free-theme & evidence gates", "scripts/check-free-theme.mjs", [themeDir]) && ok;
  console.log("\n=== 3. Page progress ===");
  ok = checkPageProgress(themeDir) && ok;
  ok = runStep("4. Aesthetic verdict", "scripts/check-aesthetic.mjs", [themeDir]) && ok;
}

if (!ok) {
  console.error("\ncheck-theme: FAILED");
  process.exit(1);
}
console.log("\ncheck-theme: ALL PASSED");
