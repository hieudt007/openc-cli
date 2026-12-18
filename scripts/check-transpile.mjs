/**
 * Transpile-only syntax check for the TypeScript sources (mirrors the
 * verification level used for the web-base PRs: this is NOT a typecheck),
 * plus `node --check` for the plain-JavaScript (.mjs) scripts.
 * Usage: `npm run check` (requires devDependencies, i.e. `npm install`).
 */
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require("typescript");

// Roots scanned recursively: CLI sources, vendored helpers, and the
// ported theme scripts (validators, gates, E2E, demo tooling).
const roots = ["src/cli.ts", "src/theme-dev", "src/ui-library", "src/vendor", "scripts"];

function walk(root, out) {
  const st = statSync(root);
  if (st.isFile()) {
    out.push(root);
    return;
  }
  for (const f of readdirSync(root)) {
    const p = path.join(root, f);
    const fst = statSync(p);
    if (fst.isDirectory()) {
      if (f === "node_modules") continue;
      walk(p, out);
    } else if (fst.isFile() && (p.endsWith(".ts") || p.endsWith(".mjs"))) {
      out.push(p);
    }
  }
}

const files = [];
for (const root of roots) walk(root, files);

let failed = 0;
for (const file of files.sort()) {
  if (file.endsWith(".mjs")) {
    try {
      execFileSync(process.execPath, ["--check", file], { stdio: "pipe" });
      console.log(`OK ${file}`);
    } catch (err) {
      failed += 1;
      const detail = String(err.stderr ?? err.message ?? "").trim().split("\n")[0];
      console.error(`${file}: ${detail || "node --check failed"}`);
    }
    continue;
  }
  const source = readFileSync(file, "utf8");
  const out = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    reportDiagnostics: true,
    fileName: file,
  });
  const errors = (out.diagnostics ?? []).filter((d) => d.category === ts.DiagnosticCategory.Error);
  if (errors.length > 0) {
    failed += 1;
    for (const e of errors) {
      console.error(`${file}: ${ts.flattenDiagnosticMessageText(e.messageText, " ")}`);
    }
  } else {
    console.log(`OK ${file}`);
  }
}

if (failed > 0) {
  console.error(`transpile check FAILED for ${failed} file(s)`);
  process.exit(1);
}
console.log(`transpile check passed for ${files.length} file(s) (transpile-only, not a typecheck)`);
