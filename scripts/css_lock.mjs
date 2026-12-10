/**
 * VENDORED from web-base `scripts/css_lock.mjs`
 * (hieudt007/web-base, master b10cc93b69c18fd6d756f49759f3e77ed698c971, blob b046cd4a3e93270474174039d87531c7cb70eda4). Fetched 2026-12-10 via GitHub MCP.
 * Copied verbatim except this header and the import rewires noted below.
 * Standalone (node only).
 * See src/vendor/README.md.
 */
/**
 * CSS_LOCK.MJS — khoá CSS theo section (bổ sung cho validate:dom-lock vốn chỉ khoá HTML/selector).
 *
 * Mỗi `assets/section-<tên>.css` được tách thành các rule (kèm @media/@supports bao ngoài), chuẩn hoá khai báo (sắp xếp,
 * bỏ khoảng trắng) và lưu vào `<theme>/.cache/css_lock.json`. Kiểm tra sẽ báo rule bị MẤT hoặc ĐỔI giá trị, file CSS biến mất.
 *
 * Dùng:
 *   node scripts/css_lock.mjs themes/_system/<slug>                              kiểm tra (mã 1 nếu có rule mất/đổi)
 *   node scripts/css_lock.mjs themes/_system/<slug> --snapshot --reason "..."   khoá mới; có mất/đổi thì cần thêm --yes
 *   --ack-section <tên[,tên]>   khi snapshot, chỉ cho phép mất/đổi trong các section này (ưu tiên hơn --yes)
 *
 * Quy ước: rule bị thay bằng setting (Liquid <style>) là mất mát CÓ CHỦ ĐÍCH — ghi lý do qua --reason, lịch sử ở
 * `.cache/css_lock_history.jsonl`.
 */
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const flag = (n) => argv.includes(n);
const val = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : ''; };
const themeDir = path.resolve(argv.find((a) => !a.startsWith('--') && a !== val('--reason') && a !== val('--ack-section')) || '');
if (!fs.existsSync(path.join(themeDir, 'assets'))) { console.error('Cần đường dẫn theme: node scripts/css_lock.mjs themes/_system/<slug> [--snapshot --reason "..."]'); process.exit(2); }
const assetsDir = path.join(themeDir, 'assets');
const cacheDir = path.join(themeDir, '.cache');
const lockPath = path.join(cacheDir, 'css_lock.json');

const normDecl = (body) => body.replace(/\/\*[\s\S]*?\*\//g, '').split(';').map((d) => d.trim().replace(/\s+/g, ' ')).filter(Boolean).sort().join(';');

/** Tách CSS thành Map<"@media…||selector", declarations> (hỗ trợ lồng @media/@supports). */
export function parseRules(css) {
  const src = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = new Map();
  const walk = (text, ctx) => {
    let i = 0;
    while (i < text.length) {
      const open = text.indexOf('{', i);
      if (open < 0) break;
      const head = text.slice(i, open).trim();
      let depth = 1; let j = open + 1;
      while (j < text.length && depth > 0) { if (text[j] === '{') depth++; else if (text[j] === '}') depth--; j++; }
      const inner = text.slice(open + 1, j - 1);
      if (head.startsWith('@media') || head.startsWith('@supports') || head.startsWith('@container') || head.startsWith('@layer')) {
        walk(inner, ctx + head.replace(/\s+/g, ' ') + ' ');
      } else if (head.startsWith('@')) {
        rules.set(ctx + head.replace(/\s+/g, ' '), normDecl(inner.replace(/[{}]/g, ';')));
      } else if (head) {
        for (const sel of head.split(',').map((x) => x.trim().replace(/\s+/g, ' ')).filter(Boolean)) {
          const key = ctx + '||' + sel;
          const decl = normDecl(inner);
          rules.set(key, rules.has(key) ? normDecl(rules.get(key) + ';' + decl) : decl);
        }
      }
      i = j;
    }
  };
  walk(src, '');
  return rules;
}

const collect = () => {
  const out = {};
  for (const f of fs.readdirSync(assetsDir).filter((x) => /^section-.*\.css$/.test(x))) {
    const name = f.replace(/^section-/, '').replace(/\.css$/, '');
    out[name] = Object.fromEntries(parseRules(fs.readFileSync(path.join(assetsDir, f), 'utf8')));
  }
  return out;
};

const compare = (oldSecs, newSecs) => {
  const removedFiles = []; const removed = {}; const changed = {}; const added = {};
  for (const [name, rules] of Object.entries(oldSecs)) {
    if (!newSecs[name]) { removedFiles.push(name); continue; }
    for (const [k, v] of Object.entries(rules)) {
      if (!(k in newSecs[name])) (removed[name] ??= []).push(k);
      else if (newSecs[name][k] !== v) (changed[name] ??= []).push(k);
    }
  }
  for (const [name, rules] of Object.entries(newSecs)) {
    const prev = oldSecs[name] || {};
    for (const k of Object.keys(rules)) if (!(k in prev)) (added[name] ??= []).push(k);
  }
  return { removedFiles, removed, changed, added };
};

const report = (d) => {
  const n = (o) => Object.values(o).reduce((s, a) => s + a.length, 0);
  console.log(`  file CSS mất: ${d.removedFiles.length} ${d.removedFiles.join(', ')}`);
  console.log(`  rule mất: ${n(d.removed)}   rule đổi giá trị: ${n(d.changed)}   rule thêm: ${n(d.added)}`);
  for (const [name, list] of Object.entries(d.removed)) console.log(`    - [${name}] mất: ${list.slice(0, 4).join(' | ')}${list.length > 4 ? ` … (+${list.length - 4})` : ''}`);
  for (const [name, list] of Object.entries(d.changed)) console.log(`    - [${name}] đổi: ${list.slice(0, 4).join(' | ')}${list.length > 4 ? ` … (+${list.length - 4})` : ''}`);
};

const cur = collect();
const lock = fs.existsSync(lockPath) ? JSON.parse(fs.readFileSync(lockPath, 'utf8')) : null;

if (!flag('--snapshot')) {
  if (!lock) { console.error(`Chưa có khoá CSS (${path.relative(process.cwd(), lockPath)}). Chạy với --snapshot --reason "..."`); process.exit(2); }
  const d = compare(lock.sections, cur);
  const bad = d.removedFiles.length + Object.keys(d.removed).length + Object.keys(d.changed).length;
  console.log(bad ? '❌ CSS LOCK FAILED' : `✅ CSS LOCK PASSED: ${Object.keys(lock.sections).length} section CSS khớp khoá`);
  if (bad) { report(d); process.exit(1); }
  process.exit(0);
}

const reason = val('--reason');
if (!reason) { console.error('Thiếu --reason "<lý do thay đổi CSS>"'); process.exit(2); }
const d = lock ? compare(lock.sections, cur) : { removedFiles: [], removed: {}, changed: {}, added: {} };
const lossSections = [...new Set([...d.removedFiles, ...Object.keys(d.removed), ...Object.keys(d.changed)])];
const ack = val('--ack-section').split(',').map((x) => x.trim()).filter(Boolean);
const allowed = flag('--yes') || (ack.length > 0 && lossSections.every((s) => ack.includes(s)));
console.log(`🔒 CSS lock — lý do: ${reason}`);
report(d);
if (lossSections.length && !allowed) {
  console.error('\n⚠️  Có rule CSS mất/đổi; khoá cũ được giữ nguyên. Thêm --yes hoặc --ack-section <tên,...> để xác nhận.');
  process.exit(1);
}
fs.mkdirSync(cacheDir, { recursive: true });
fs.writeFileSync(lockPath, JSON.stringify({ version: 1, createdAt: new Date().toISOString(), sections: cur }, null, 1));
fs.appendFileSync(path.join(cacheDir, 'css_lock_history.jsonl'), JSON.stringify({ at: new Date().toISOString(), reason, removedFiles: d.removedFiles, removed: d.removed, changed: d.changed, addedCount: Object.values(d.added).reduce((s, a) => s + a.length, 0) }) + '\n');
console.log(`🔒 Đã ghi ${path.relative(process.cwd(), lockPath)} (${Object.keys(cur).length} section CSS)`);
