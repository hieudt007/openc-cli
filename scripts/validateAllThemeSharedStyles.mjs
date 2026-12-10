#!/usr/bin/env node
/**
 * VENDORED from web-base `scripts/validateAllThemeSharedStyles.mjs`
 * (hieudt007/web-base, master b10cc93b69c18fd6d756f49759f3e77ed698c971, blob e5ce2d2491e255c98810558aa18a0e63ddf3bf5a). Fetched 2026-12-10 via GitHub MCP.
 * Copied verbatim except this header and the import rewires noted below.
 * Standalone (node only). Spawns validateThemeSharedStyles.mjs per theme in themes/_system (web-base layout; adapt path when wiring into openc-cli).
 * See src/vendor/README.md.
 */
/** Runs validateThemeSharedStyles.mjs on every theme in themes/_system. Exit 1 if any theme fails. */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..", "themes", "_system");
const themes = fs.readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith("."));
let failed = 0;
for (const t of themes) {
  console.log(`\n== ${t.name}`);
  const r = spawnSync(process.execPath, [path.join(here, "validateThemeSharedStyles.mjs"), path.join(root, t.name)], { stdio: "inherit" });
  if (r.status !== 0) failed++;
}
process.exit(failed ? 1 : 0);
