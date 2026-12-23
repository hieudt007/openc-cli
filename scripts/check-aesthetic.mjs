#!/usr/bin/env node
// Gate on the independent judge's verdict (.claude/agents/theme-aesthetic-judge.md).
// Usage: node scripts/check-aesthetic.mjs themes/_system/<slug> [--group <page>]
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const args = process.argv.slice(2);
const group = args.includes("--group") ? args[args.indexOf("--group") + 1] : undefined;
const root = join(resolve(args[0] || "."), ".cache", "evidence", "judge");
const dir = group && existsSync(join(root, group, "manifest.json")) ? join(root, group) : root;
const fail = (message) => { console.error(`FAIL ${message}`); process.exitCode = 1; };
const load = (name) => (existsSync(join(dir, name)) ? JSON.parse(readFileSync(join(dir, name), "utf8")) : null);

const manifest = load("manifest.json");
const verdict = load("verdict.json");
if (!manifest) fail("aesthetic: no manifest.json (run scripts/capture-theme-states.mjs)");
else if (!verdict) fail("aesthetic: no verdict.json (run the theme-aesthetic-judge agent)");
else if (verdict.run !== manifest.run) fail(`aesthetic: verdict is for run ${verdict.run}, screenshots are run ${manifest.run}`);
else {
  const judged = new Map(verdict.shots.map((s) => [s.file, s]));
  const shots = manifest.shots.filter((s) => !group || s.page === group);
  if (!shots.length) fail(`aesthetic: no screenshot for "${group}"`);
  // a hidden state that exists but was never captured cannot count as passed
  for (const s of manifest.skipped || []) if (!s.absent && (!group || s.page === group)) fail(`aesthetic: state ${s.state} (${s.viewport}) not captured: ${s.reason}`);
  for (const n of manifest.nested || []) if (!group || n.page === group) fail(`aesthetic: box in box on ${n.shot}: ${n.pair}`);
  const found = [];
  const ideas = [];
  for (const shot of shots) {
    const path = join(dir, shot.file);
    if (!existsSync(path) || createHash("sha256").update(readFileSync(path)).digest("hex") !== shot.sha256) { fail(`aesthetic: ${shot.file} changed or missing`); continue; }
    const result = judged.get(shot.file);
    if (!result) fail(`aesthetic: ${shot.file} not judged`);
    else if (result.result !== "pass" || result.defects?.length) {
      for (const d of result.defects?.length ? result.defects : [{ where: "?", what: result.result }]) found.push({ ...d, file: shot.file });
    }
    for (const s of result?.suggestions || []) ideas.push(`${shot.file}: [${s.type}] ${s.where}: ${s.idea}`);
  }
  // worst first; a defect without a level counts as critical
  const level = (d) => (d.severity === "major" ? "major" : "critical");
  for (const d of found.sort((a, b) => level(a).localeCompare(level(b)))) fail(`[${level(d)}] ${d.file}: ${d.where}: ${d.what}`);
  for (const idea of ideas) console.log(`SUGGEST ${idea}`);
  console.log(`aesthetic: ${shots.length} screenshot(s) checked, ${process.exitCode ? "FAILED" : "passed"}`);
}
