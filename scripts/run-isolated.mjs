#!/usr/bin/env node
// Run a builder command jailed inside ONE theme directory (bubblewrap).
// Only themes/_system/<slug> is bound, at /work. The repo, sibling themes
// and /home do not exist in the sandbox; env is cleared. System dirs
// (/usr, /bin, /lib, /lib64) are read-only so node/sh/coreutils work.
// (--unshare-net is unusable on this VM — bwrap loopback setup fails — so
// network is not namespace-blocked; --clearenv drops the host proxy env.)
// If bwrap is unavailable this fails closed: never run a builder on the host.
//
// Usage:
//   node scripts/run-isolated.mjs <slug|themes/_system/<slug>> -- <cmd...>

import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolveThemeDir, verifyIsolatedTheme } from "./lib/isolated-workspace.mjs";

const args = process.argv.slice(2);
const sep = args.indexOf("--");
const themeArg = args[0];
const cmd = sep >= 0 ? args.slice(sep + 1) : [];
if (!themeArg || cmd.length === 0) {
  console.error("usage: node scripts/run-isolated.mjs <slug> -- <cmd...>");
  process.exit(2);
}
let themeDir;
try {
  themeDir = resolveThemeDir(themeArg);
} catch (err) {
  console.error(`run-isolated: ${err.message}`);
  process.exit(1);
}
const failures = verifyIsolatedTheme(themeDir);
if (failures.length) {
  for (const f of failures) console.error(`FAIL ${f}`);
  console.error("run-isolated: theme failed isolation verification, refusing to run");
  process.exit(1);
}
if (!existsSync("/usr/bin/bwrap")) {
  console.error("run-isolated: bwrap not found — failing closed, builders must not run on the host");
  process.exit(1);
}

const binds = ["/usr", "/bin", "/lib", "/lib64"].filter((d) => existsSync(d));
const res = spawnSync("/usr/bin/bwrap", [
  ...binds.flatMap((d) => ["--ro-bind", d, d]),
  "--proc", "/proc",
  "--dev", "/dev",
  "--tmpfs", "/tmp",
  "--bind", themeDir, "/work",
  "--chdir", "/work",
  "--unshare-pid",
  "--unshare-ipc",
  "--unshare-uts",
  "--die-with-parent",
  "--clearenv",
  "--setenv", "HOME", "/work",
  "--setenv", "PATH", "/usr/bin:/bin",
  "--setenv", "TMPDIR", "/tmp",
  "--",
  ...cmd,
], { stdio: "inherit" });
if (res.error) {
  console.error(`run-isolated: ${res.error.message}`);
  process.exit(1);
}
process.exit(res.status ?? 1);
