import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const BUNDLED_SKILLS_DIR = path.resolve(MODULE_DIR, "..", "..", "skills");

export function installBundledSkills(targetRoot: string): { targetDir: string; installed: string[] } {
  if (!fs.existsSync(BUNDLED_SKILLS_DIR)) {
    throw new Error(`Bundled skills directory not found: ${BUNDLED_SKILLS_DIR}`);
  }
  const resolvedRoot = path.resolve(targetRoot);
  const targetDir = resolvedRoot.endsWith(`${path.sep}skills`)
    ? resolvedRoot
    : path.join(resolvedRoot, ".agents", "skills");

  fs.mkdirSync(targetDir, { recursive: true });
  const installed: string[] = [];
  for (const entry of fs.readdirSync(BUNDLED_SKILLS_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const src = path.join(BUNDLED_SKILLS_DIR, entry.name);
    const dst = path.join(targetDir, entry.name);
    fs.cpSync(src, dst, { recursive: true, force: true });
    installed.push(entry.name);
  }
  installed.sort();
  return { targetDir, installed };
}
