// Hard acceptance gate for section/component evidence.
//
// A theme is not "matching the reference" because a skill says to compare.
// It matches when .cache/compare-progress.md carries one accepted row per
// section/component with a reference image, desktop + mobile screenshots
// that exist on disk, numeric measurements, a max deviation <= 7%, and a
// pass status. Missing rows, pending rows, missing images, missing
// measurements, or deviation > 7% are failures.
//
// Required table (exact header, one row per sections/*.liquid basename;
// extra rows for components/hidden states are validated the same way):
//
// | Section/component | Group | Reference image | Desktop evidence | Mobile evidence | Measurements | Max deviation % | Status |
// |---|---|---|---|---|---|---|---|
// | hero-banner | home | https://images.refero.design/..._preview.jpg | evidence/hero-banner/desktop.png | evidence/hero-banner/mobile.png | spacing=96px; button=32px; icon=24px; title=72px | 3.5 | pass |
//
// Evidence paths resolve relative to the theme dir, the theme .cache dir,
// the compare-progress.md dir, or cwd; sandbox://workspace/... and ~/...
// are understood. Reference image may be an http(s) URL or a local file;
// desktop/mobile evidence must be local image files (proof a screenshot
// was actually taken). Measurements need >= 3 numeric key=value entries
// and must include spacing. Status must be pass/passed/accepted/đạt.

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { extname, isAbsolute, join, resolve } from "node:path";

export const EVIDENCE_HEADER = [
  "section/component",
  "group",
  "reference image",
  "desktop evidence",
  "mobile evidence",
  "measurements",
  "max deviation %",
  "status",
];

const IMAGE_EXT = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif"]);
const PASS_STATUS = new Set(["pass", "passed", "accepted", "đạt", "dat"]);
export const MAX_DEVIATION = 7;

function splitRow(line) {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  const cells = [];
  let cur = "";
  for (let i = 0; i < trimmed.length; i += 1) {
    if (trimmed[i] === "\\" && trimmed[i + 1] === "|") {
      cur += "|";
      i += 1;
    } else if (trimmed[i] === "|") {
      cells.push(cur.trim());
      cur = "";
    } else {
      cur += trimmed[i];
    }
  }
  cells.push(cur.trim());
  return cells;
}

function isSeparatorRow(cells) {
  return cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c.replace(/\s/g, "")));
}

// Extract the first link target / bare path from a cell.
export function cellTarget(cell) {
  if (!cell) return "";
  const md = cell.match(/\]\(([^)]+)\)/);
  if (md) return md[1].trim().replace(/^<|>$/g, "");
  const url = cell.match(/https?:\/\/[^\s|)]+/);
  if (url) return url[0];
  const tick = cell.match(/`([^`]+)`/);
  if (tick) return tick[1].trim();
  return cell.trim().split(/\s+/)[0] ?? "";
}

function resolveLocal(target, bases) {
  if (!target) return null;
  let p = target;
  if (p.startsWith("sandbox://workspace/")) p = join(homedir(), "workspace", p.slice("sandbox://workspace/".length));
  else if (p.startsWith("~/")) p = join(homedir(), p.slice(2));
  if (isAbsolute(p)) return existsSync(p) ? p : null;
  for (const base of bases) {
    const cand = resolve(base, p);
    if (existsSync(cand)) return cand;
  }
  return null;
}

function checkImageCell({ label, cell, bases, allowUrl, failures, rowName }) {
  const target = cellTarget(cell);
  if (!target) {
    failures.push(`${rowName}: missing ${label}`);
    return;
  }
  if (/^https?:\/\//.test(target)) {
    if (!allowUrl) {
      failures.push(`${rowName}: ${label} must be a local screenshot file, not a URL (${target})`);
    }
    return;
  }
  const found = resolveLocal(target, bases);
  if (!found) {
    failures.push(`${rowName}: ${label} file not found (${target})`);
    return;
  }
  if (!IMAGE_EXT.has(extname(found).toLowerCase())) {
    failures.push(`${rowName}: ${label} is not an image file (${target})`);
    return;
  }
  if (statSync(found).size === 0) {
    failures.push(`${rowName}: ${label} image is empty (${target})`);
  }
}

export function parseEvidenceTable(markdown) {
  const lines = markdown.split(/\r?\n/);
  let headerIdx = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if (!lines[i].trim().startsWith("|")) continue;
    const cells = splitRow(lines[i]).map((c) => c.toLowerCase());
    if (cells.length === EVIDENCE_HEADER.length && cells.every((c, j) => c === EVIDENCE_HEADER[j])) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx < 0) return null;
  const rows = [];
  for (let i = headerIdx + 1; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line.startsWith("|")) {
      if (rows.length > 0) break;
      continue;
    }
    const cells = splitRow(line);
    if (isSeparatorRow(cells)) continue;
    rows.push(cells);
  }
  return rows;
}

/**
 * @param {string} themeDir
 * @param {{ group?: string }} [opts] group: only validate rows of that
 *   group (coordinator accepting one subagent group at a time). Section
 *   coverage is still reported for the group; unknown group fails.
 * @returns {{ failures: string[], rows: object[], sections: string[] }}
 */
export function checkSectionEvidence(themeDir, opts = {}) {
  const failures = [];
  const cacheDir = join(themeDir, ".cache");
  const progressPath = join(cacheDir, "compare-progress.md");
  const sectionsDir = join(themeDir, "sections");
  const sections = existsSync(sectionsDir)
    ? readdirSync(sectionsDir).filter((f) => f.endsWith(".liquid")).map((f) => f.replace(/\.liquid$/, "")).sort()
    : [];

  if (!existsSync(progressPath)) {
    failures.push("missing .cache/compare-progress.md (per-section evidence table required)");
    return { failures, rows: [], sections };
  }
  const markdown = readFileSync(progressPath, "utf8");
  const rawRows = parseEvidenceTable(markdown);
  if (!rawRows) {
    failures.push(
      "compare-progress.md has no evidence table with header: | Section/component | Group | Reference image | Desktop evidence | Mobile evidence | Measurements | Max deviation % | Status |",
    );
    const pending = (markdown.match(/\|\s*pending\s*\|/gi) ?? []).length;
    if (pending > 0) {
      failures.push(`compare-progress.md still has ${pending} pending row(s) and no accepted evidence rows`);
    }
    for (const section of sections) {
      failures.push(`section "${section}" has no evidence row in compare-progress.md`);
    }
    return { failures, rows: [], sections };
  }

  const bases = [themeDir, cacheDir, process.cwd()];
  const rows = [];
  const seen = new Map();
  for (const cells of rawRows) {
    if (cells.length !== EVIDENCE_HEADER.length) {
      failures.push(`evidence row has ${cells.length} cells, expected ${EVIDENCE_HEADER.length}: ${cells.join(" | ")}`);
      continue;
    }
    const [name, group, reference, desktop, mobile, measurements, deviation, status] = cells;
    const row = { name, group, reference, desktop, mobile, measurements, deviation, status };
    rows.push(row);
    if (!name) {
      failures.push("evidence row with empty Section/component name");
      continue;
    }
    if (seen.has(name)) failures.push(`duplicate evidence row for "${name}"`);
    seen.set(name, row);
  }

  const groupFilter = opts.group?.trim();
  const scoped = groupFilter ? rows.filter((r) => r.group === groupFilter) : rows;
  if (groupFilter && scoped.length === 0) {
    failures.push(`no evidence rows for group "${groupFilter}" (coordinator cannot accept an empty group)`);
  }

  // Coverage: every section needs its own row. A grouped row such as
  // "announcement/header/footer" does not cover any of them. With a group
  // filter, coverage is judged on the sections that group claims; sections
  // with no row at all still fail so a group cannot hide unclaimed work
  // from the final gate — but during group acceptance only the group's own
  // rows are judged, so unclaimed sections are reported by the full run.
  if (!groupFilter) {
    for (const section of sections) {
      if (!seen.has(section)) {
        failures.push(`section "${section}" has no evidence row in compare-progress.md`);
      }
    }
  }

  for (const row of scoped) {
    const label = row.name || "(unnamed)";
    if (!row.group) failures.push(`${label}: missing Group (coordinator accepts evidence per group)`);
    checkImageCell({ label: "reference image", cell: row.reference, bases, allowUrl: true, failures, rowName: label });
    checkImageCell({ label: "desktop evidence", cell: row.desktop, bases, allowUrl: false, failures, rowName: label });
    checkImageCell({ label: "mobile evidence", cell: row.mobile, bases, allowUrl: false, failures, rowName: label });

    const entries = [...row.measurements.matchAll(/([a-z][a-z0-9_-]*)\s*=\s*(-?\d+(?:\.\d+)?)\s*(px|%|rem|em)?/gi)]
      .map((m) => ({ key: m[1].toLowerCase(), value: Number(m[2]), unit: m[3] ?? "" }));
    if (entries.length < 3) {
      failures.push(`${label}: measurements need >= 3 numeric key=value entries (got ${entries.length}: "${row.measurements}")`);
    }
    if (!entries.some((e) => e.key.includes("spacing"))) {
      failures.push(`${label}: measurements missing spacing=... (section-pair spacing is mandatory)`);
    }
    for (const e of entries) {
      if ((e.key.includes("deviation") || e.key.includes("lech")) && e.value > MAX_DEVIATION) {
        failures.push(`${label}: measurement ${e.key}=${e.value}% exceeds ${MAX_DEVIATION}% deviation`);
      }
    }

    const dev = Number(String(row.deviation).replace("%", "").trim());
    if (!Number.isFinite(dev)) {
      failures.push(`${label}: Max deviation % is not a number ("${row.deviation}")`);
    } else if (dev > MAX_DEVIATION) {
      failures.push(`${label}: max deviation ${dev}% exceeds ${MAX_DEVIATION}% — fix and re-measure`);
    }

    const status = row.status.trim().toLowerCase();
    if (!PASS_STATUS.has(status)) {
      failures.push(`${label}: status "${row.status}" is not pass (pending/fail/missing evidence cannot be accepted)`);
    }
  }

  return { failures, rows: scoped, sections };
}
