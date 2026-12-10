/**
 * Transpile-only syntax check for the TypeScript sources (mirrors the
 * verification level used for the web-base PRs: this is NOT a typecheck).
 * Usage: `npm run check` (requires devDependencies, i.e. `npm install`).
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require("typescript");

const roots = ["src/cli.ts", "src/theme-dev", "src/vendor"];
const files = [];
for (const root of roots) {
  const st = statSync(root);
  if (st.isFile()) files.push(root);
  else
    for (const f of readdirSync(root)) {
      const p = path.join(root, f);
      if (statSync(p).isFile() && p.endsWith(".ts")) files.push(p);
    }
}

let failed = 0;
for (const file of files.sort()) {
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
