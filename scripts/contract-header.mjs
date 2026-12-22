#!/usr/bin/env node
// Generate a contract-header section from any existing section:
// header lists variables/content settings/hooks/API/locale keys,
// presentation schema dropped, DOM/CSS left empty for the agent to
// code from the reference site.
//
// Usage:
//   node scripts/contract-header.mjs <section.liquid> [--out <file>]
// Without --out, prints to stdout.

import { existsSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromeContractExtra, parseSection, renderContractSection } from "./lib/contract-header.mjs";

const args = process.argv.slice(2);
const outIdx = args.indexOf("--out");
const out = outIdx >= 0 ? args[outIdx + 1] : null;
const target = args.find((a, i) => !a.startsWith("--") && (outIdx < 0 || i !== outIdx + 1));
if (!target || !existsSync(resolve(target))) {
  console.error("usage: node scripts/contract-header.mjs <section.liquid> [--out <file>]");
  process.exit(2);
}
const { source, schema } = renderContractSection(parseSection(resolve(target)), {
  ...chromeContractExtra(target),
  // Snippets carry no schema; sections do.
  noSchema: /(^|\/)snippets\//.test(target),
});
if (out) {
  writeFileSync(resolve(out), source);
  console.log(`wrote ${out} (${schema.settings.length} content settings, ${(schema.blocks || []).length} blocks)`);
} else {
  process.stdout.write(source);
}
