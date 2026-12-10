#!/usr/bin/env node
/**
 * VENDORED from web-base `scripts/audit-banned-icons.mjs`
 * (hieudt007/web-base, master b10cc93b69c18fd6d756f49759f3e77ed698c971, blob 0829fb2acfa60ddc816c7d14468268351e176c82). Fetched 2026-12-10 via GitHub MCP.
 * Copied verbatim except this header and the import rewires noted below.
 * Standalone (node only). Git-grep scope themes/resources/src is web-base layout; harmless in openc-cli (no matches outside themes/).
 * See src/vendor/README.md.
 */

/**
 * BANNED ICON PRE-COMMIT GATEKEEPER
 *
 * Blocks commits if `icon-shopping-bag` appears anywhere in staged files,
 * untracked files, or tracked files under themes/resources/src, and also
 * blocks newly staged Lucide trapezoid shopping-bag SVGs (`lucide-shopping-bag`
 * / `M6 2 3 6v14`).
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const CHECK_EXTENSIONS = new Set(['.svg', '.liquid', '.html', '.htm', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.css', '.json']);

const BANNED_ICON_CLASS = ['icon', 'shopping', 'bag'].join('-');
const BANNED_LUCIDE_CLASS = ['lucide', 'shopping', 'bag'].join('-');
const BANNED_BAG_PATH_RE = /\bM\s*6\s+2\s+3\s+6\s*v\s*14/i;

function isRelevantFile(relPath) {
  const norm = relPath.replace(/\\/g, '/');
  if (norm === 'scripts/audit-banned-icons.mjs') return false;
  if (norm.endsWith('.md') || norm.includes('/.cache/') || norm.startsWith('.cache/')) return false;
  return CHECK_EXTENSIONS.has(path.extname(norm).toLowerCase());
}

function findLineAndSnippet(content, regex) {
  const match = regex.exec(content);
  if (!match) return null;
  const line = content.slice(0, match.index).split('\n').length;
  const snippet = (content.split('\n')[line - 1] || '').trim().slice(0, 140);
  return { line, snippet };
}

function getNullDelimitedGit(args) {
  try {
    const out = execFileSync('git', args, {
      cwd: ROOT_DIR,
      encoding: 'utf8',
      maxBuffer: 10 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return out.split('\0').map((s) => s.trim()).filter(Boolean);
  } catch {
    return [];
  }
}

function readStagedContent(relPath) {
  try {
    return execFileSync('git', ['show', `:${relPath}`], {
      cwd: ROOT_DIR,
      encoding: 'utf8',
      maxBuffer: 10 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    const full = path.join(ROOT_DIR, relPath);
    return fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : '';
  }
}

const violations = [];
const seenKeys = new Set();

function recordViolation(file, line, reason, snippet) {
  const key = `${file}:${line}:${reason}`;
  if (seenKeys.has(key)) return;
  seenKeys.add(key);
  violations.push({ file, line, reason, snippet });
}

// 1. Staged files: block icon-shopping-bag, lucide-shopping-bag, and trapezoid bag path
const stagedFiles = getNullDelimitedGit(['diff', '--cached', '--name-only', '--diff-filter=ACM', '-z']);
for (const rel of stagedFiles) {
  if (!isRelevantFile(rel)) continue;
  const content = readStagedContent(rel);
  if (!content) continue;

  const classHit = findLineAndSnippet(content, new RegExp(BANNED_ICON_CLASS, 'i'));
  if (classHit) recordViolation(rel, classHit.line, `Banned icon class "${BANNED_ICON_CLASS}"`, classHit.snippet);

  const lucideHit = findLineAndSnippet(content, new RegExp(BANNED_LUCIDE_CLASS, 'i'));
  if (lucideHit) recordViolation(rel, lucideHit.line, `Banned icon class "${BANNED_LUCIDE_CLASS}"`, lucideHit.snippet);

  const pathHit = findLineAndSnippet(content, BANNED_BAG_PATH_RE);
  if (pathHit) recordViolation(rel, pathHit.line, 'Banned Lucide shopping-bag SVG path (use sleek shopping-cart instead)', pathHit.snippet);
}

// 2. Fast tracked grep across themes/, resources/, src/ for icon-shopping-bag
try {
  const trackedOut = execFileSync('git', ['grep', '-n', '-I', '-i', BANNED_ICON_CLASS, '--', 'themes', 'resources', 'src'], {
    cwd: ROOT_DIR,
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  for (const row of trackedOut.split('\n').filter(Boolean)) {
    const m = row.match(/^([^:]+):(\d+):(.*)$/);
    if (!m || !isRelevantFile(m[1])) continue;
    recordViolation(m[1], Number(m[2]), `Banned icon class "${BANNED_ICON_CLASS}"`, m[3].trim().slice(0, 140));
  }
} catch {
  // exit code 1 from git grep means 0 matches
}

// 3. With --all, also scan untracked files under themes/, resources/, src/
if (process.argv.includes('--all')) {
  const untrackedFiles = getNullDelimitedGit(['ls-files', '--others', '--exclude-standard', '-z', '--', 'themes', 'resources', 'src']);
  const bannedClassRe = new RegExp(BANNED_ICON_CLASS, 'i');
  for (const rel of untrackedFiles) {
    if (!isRelevantFile(rel)) continue;
    const full = path.join(ROOT_DIR, rel);
    if (!fs.existsSync(full)) continue;
    const content = fs.readFileSync(full, 'utf8');
    const hit = findLineAndSnippet(content, bannedClassRe);
    if (hit) recordViolation(rel, hit.line, `Banned icon class "${BANNED_ICON_CLASS}"`, hit.snippet);
  }
}

if (violations.length > 0) {
  console.error(`\n[BLOCKED] Detected ${violations.length} banned "${BANNED_ICON_CLASS}" usage(s):`);
  for (const v of violations) {
    console.error(`  - ${v.file}:${v.line} -> ${v.reason}`);
    if (v.snippet) console.error(`    ${v.snippet}`);
  }
  console.error('\nCommit blocked. Use a sleek shopping-cart icon instead of shopping-bag.\n');
  process.exit(1);
}

console.log(`[lint:icons] OK — zero banned "${BANNED_ICON_CLASS}" usages found.`);
