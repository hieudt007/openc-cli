#!/usr/bin/env node
/**
 * `openc` launcher.
 *
 * The CLI itself is TypeScript (src/cli.ts) and runs on tsx, which is a
 * runtime dependency of this package. This tiny launcher resolves the tsx
 * CLI entrypoint through normal Node module resolution (so it works whether
 * tsx is nested under this package or hoisted to a parent node_modules,
 * e.g. in a global install) and execs it with the CLI source.
 */
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

function resolveTsxCli() {
  const require = createRequire(import.meta.url);
  try {
    return require.resolve("tsx/cli");
  } catch {
    const pkgJson = require.resolve("tsx/package.json");
    return path.join(path.dirname(pkgJson), "dist", "cli.mjs");
  }
}

const cliTs = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "cli.ts");

const result = spawnSync(process.execPath, [resolveTsxCli(), cliTs, ...process.argv.slice(2)], {
  stdio: "inherit",
});

process.exit(result.status ?? 1);
