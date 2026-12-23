#!/usr/bin/env node
// Copy openc-cli themes/_system/* into web-base: existing themes are overwritten, missing ones created.
// openc-cli is the only place system themes are built: uncommitted edits to them in web-base are overwritten.
// Usage: node scripts/sync-system-themes.mjs [theme...] [--to ../web-base] [--dry-run] [--prune]
//   theme...   only these themes (default: all)
//   --dry-run  list what would change, write nothing
//   --prune    also delete files a synced theme has in web-base but not here
// Themes that exist only in web-base are never touched.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
let target = join(root, "..", "web-base");
const only = [];
const flags = new Set();
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--to") target = args[++i] ?? "";
  else if (["--dry-run", "--prune"].includes(args[i])) flags.add(args[i]);
  else if (args[i].startsWith("--")) die(`unknown option ${args[i]}`);
  else only.push(args[i]);
}

function die(message) {
  console.error(`sync-system-themes: ${message}`);
  process.exit(1);
}

const SKIP = new Set([".cache", "node_modules", ".DS_Store"]);
function files(dir, base = dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (SKIP.has(entry.name)) return [];
    const path = join(dir, entry.name);
    return entry.isDirectory() ? files(path, base) : [relative(base, path)];
  });
}

// Text files that differ only in CRLF/LF count as identical.
function same(a, b) {
  const [x, y] = [readFileSync(a), readFileSync(b)];
  if (x.equals(y)) return true;
  if (x.includes(0) || y.includes(0)) return false;
  const lf = (buffer) => buffer.toString("latin1").replace(/\r\n/g, "\n");
  return lf(x) === lf(y);
}

const source = join(root, "themes", "_system");
const destination = join(resolve(target), "themes", "_system");
if (!target || !existsSync(destination)) die(`no themes/_system in "${resolve(target || ".")}" (pass --to <web-base folder>)`);

const all = readdirSync(source, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
const unknown = only.filter((name) => !all.includes(name));
if (unknown.length) die(`not in themes/_system: ${unknown.join(", ")} (have: ${all.join(", ")})`);

const plans = (only.length ? only : all).map((name) => {
  const from = join(source, name);
  const to = join(destination, name);
  const wanted = files(from);
  const present = files(to);
  const add = wanted.filter((f) => !existsSync(join(to, f)));
  const change = wanted.filter((f) => existsSync(join(to, f)) && !same(join(from, f), join(to, f)));
  const extra = present.filter((f) => !wanted.includes(f));
  return { name, from, to, isNew: !existsSync(to), add, change, extra };
});

for (const p of plans) {
  const state = p.isNew ? "new theme" : p.add.length + p.change.length ? "update" : "up to date";
  const extra = p.extra.length ? `, ${p.extra.length} only in web-base${flags.has("--prune") ? " (delete)" : " (kept)"}` : "";
  console.log(`${p.name}: ${state}: ${p.add.length} add, ${p.change.length} overwrite${extra}`);
}

if (flags.has("--dry-run")) {
  console.log("dry run: nothing written");
  process.exit(0);
}

for (const p of plans) {
  for (const f of [...p.add, ...p.change]) {
    mkdirSync(dirname(join(p.to, f)), { recursive: true });
    copyFileSync(join(p.from, f), join(p.to, f));
  }
  if (flags.has("--prune")) for (const f of p.extra) rmSync(join(p.to, f));
}
console.log("done");
