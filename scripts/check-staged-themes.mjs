#!/usr/bin/env node
// Pre-commit gate: run `openc check` on every theme with staged changes, and
// validate its demo package (Vietnamese overlay included) when it ships one.
// A change to the contract validator re-checks the contracts of all tracked themes.
// Usage: node scripts/check-staged-themes.mjs
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean);
const themeOf = (file) => /^(templates\/skeleton|themes\/_system\/[^/]+)\//.exec(file)?.[1];
const themesIn = (files) => [...new Set(files.map(themeOf).filter(Boolean))].filter((t) => existsSync(join(root, t)));

const staged = git("diff", "--cached", "--name-only");
const changed = themesIn(staged);
const validatorChanged = staged.includes("src/vendor/validateThemeContracts.mjs");

function run(args) {
  return spawnSync(process.execPath, args, { cwd: root, stdio: "inherit", timeout: 5 * 60 * 1000 }).status === 0;
}

const failed = [];
for (const theme of changed) {
  if (!run(["bin/openc.mjs", "check", theme])) failed.push(theme);
  const slug = theme.startsWith("themes/_system/") ? theme.slice("themes/_system/".length) : null;
  if (slug && existsSync(join(root, theme, "demo", "manifest.json")) && !run(["--import", "tsx", "scripts/theme-demo.ts", "validate", slug])) {
    failed.push(`${theme} (demo)`);
  }
}
if (validatorChanged) {
  for (const theme of themesIn(git("ls-files", "templates/skeleton", "themes/_system"))) {
    if (!changed.includes(theme) && !run(["src/vendor/validateThemeContracts.mjs", theme, "--strict"])) failed.push(theme);
  }
}

if (failed.length) {
  console.error(`\ncheck-staged-themes: failed: ${failed.join(", ")}`);
  process.exit(1);
}
