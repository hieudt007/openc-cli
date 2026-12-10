/**
 * VENDORED from web-base `scripts/snapshot_dom_lock_diff.mjs`
 * (hieudt007/web-base, master b10cc93b69c18fd6d756f49759f3e77ed698c971, blob af569e0bc1d7d0cf09b104ebe786e7f1437f2e00). Fetched 2026-12-10 via GitHub MCP.
 * Copied verbatim except this header and the import rewires noted below.
 * Standalone (node only). Spawns `npx tsx scripts/validateCloneDomLock.ts --snapshot <themeDir>`; tsx is already a dependency of openc-cli.
 * See src/vendor/README.md.
 */
/**
 * SNAPSHOT_DOM_LOCK_DIFF.MJS
 * Bọc `validateCloneDomLock.ts --snapshot`: bắt buộc ghi lý do, in diff (section mất/thêm, class / data-attr / hook JS mất)
 * giữa khoá cũ và khoá mới, rồi ghi lịch sử vào `<theme>/.cache/dom_lock_history.jsonl`.
 *
 * Dùng:  node scripts/snapshot_dom_lock_diff.mjs themes/_system/<slug> --reason "gộp 9 rich-text thành 1"
 *        thêm --yes để chấp nhận khi có mất mát (class/hook bị mất); mặc định thoát mã 1 để người duyệt diff.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const args = process.argv.slice(2);
const themeDir = path.resolve(args.find((a) => !a.startsWith('--') && a !== args[args.indexOf('--reason') + 1]) || '');
const ri = args.indexOf('--reason');
const reason = ri >= 0 ? args[ri + 1] : '';
const yes = args.includes('--yes');
if (!fs.existsSync(path.join(themeDir, 'sections'))) { console.error('Cần đường dẫn theme: node scripts/snapshot_dom_lock_diff.mjs themes/_system/<slug> --reason "..."'); process.exit(2); }
if (!reason || reason.startsWith('--')) { console.error('Thiếu --reason "<lý do thay đổi cấu trúc>"'); process.exit(2); }

const lockPath = path.join(themeDir, '.cache', 'dom_lock.json');
const oldLock = fs.existsSync(lockPath) ? JSON.parse(fs.readFileSync(lockPath, 'utf8')) : null;

const r = spawnSync('npx', ['tsx', 'scripts/validateCloneDomLock.ts', '--snapshot', themeDir], { stdio: 'inherit', shell: true });
if (r.status !== 0) process.exit(r.status || 1);
const newLock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));

const collect = (sec) => {
  const classes = new Set(); const data = new Set(); const hooks = new Set();
  for (const sig of sec.signatures || []) {
    (sig.classes || []).forEach((c) => classes.add(c));
    Object.keys(sig.dataAttrs || {}).forEach((d) => data.add(d));
    (sig.jsHooks || []).forEach((h) => hooks.add(h));
  }
  (sec.requiredJsHooks || []).forEach((h) => hooks.add(h));
  return { classes, data, hooks };
};
const diffSet = (a, b) => [...a].filter((x) => !b.has(x));

const entry = { at: new Date().toISOString(), reason, removedSections: [], addedSections: [], lost: {} };
if (oldLock) {
  const o = oldLock.sections || {}; const n = newLock.sections || {};
  entry.removedSections = Object.keys(o).filter((k) => !n[k]);
  entry.addedSections = Object.keys(n).filter((k) => !o[k]);
  for (const k of Object.keys(o)) {
    if (!n[k]) continue;
    const a = collect(o[k]); const b = collect(n[k]);
    const lost = { classes: diffSet(a.classes, b.classes), dataAttrs: diffSet(a.data, b.data), jsHooks: diffSet(a.hooks, b.hooks) };
    if (lost.classes.length || lost.dataAttrs.length || lost.jsHooks.length) entry.lost[k] = lost;
  }
}
fs.appendFileSync(path.join(themeDir, '.cache', 'dom_lock_history.jsonl'), JSON.stringify(entry) + '\n');

console.log(`\n🔒 DOM lock diff — lý do: ${reason}`);
console.log(`  section bị xoá (${entry.removedSections.length}): ${entry.removedSections.join(', ') || '-'}`);
console.log(`  section thêm mới (${entry.addedSections.length}): ${entry.addedSections.join(', ') || '-'}`);
const lostKeys = Object.keys(entry.lost);
console.log(`  section bị mất class/data-attr/hook JS (${lostKeys.length}):`);
for (const k of lostKeys) {
  const l = entry.lost[k];
  console.log(`    - ${k}: class[${l.classes.slice(0, 8).join(' ')}] data[${l.dataAttrs.join(' ')}] hook[${l.jsHooks.join(' ')}]`);
}
if (lostKeys.length && !yes) {
  if (oldLock) fs.writeFileSync(lockPath, JSON.stringify(oldLock, null, 2));
  console.error('\n⚠️  Có mất mát cấu trúc: đã giữ nguyên khoá cũ. Xem lại diff rồi chạy lại với --yes để xác nhận khoá mới.');
  process.exit(1);
}
