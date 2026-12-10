/**
 * VENDORED from web-base `scripts/audit-atomic-ui.mjs`
 * (hieudt007/web-base, master b10cc93b69c18fd6d756f49759f3e77ed698c971, blob ce48af3bf751e92bdb6b63ba0223b002155b0b6a). Fetched 2026-12-10 via GitHub MCP.
 * Copied verbatim except this header and the import rewires noted below.
 * Standalone (node only). NOTE: hardcoded to scan resources/js/opensale (web-base app UI), NOT themes — copied verbatim per standalone rule; of limited use in openc-cli until retargeted.
 * See src/vendor/README.md.
 */
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve('resources/js/opensale');
const files = [];

function walk(dir) {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) {
      walk(p);
    } else if (/\.(tsx|jsx)$/.test(f)) {
      files.push(p);
    }
  }
}
walk(root);

console.log('======================================================');
console.log('   🛡️  OPENSALE ATOMIC UI & DESIGN SYSTEM GATEKEEPER  ');
console.log('======================================================');
console.log(`Scanning directory: ${root}`);
console.log(`Total component files: ${files.length}\n`);

function getLineAndSnippet(content, index) {
  const lines = content.slice(0, index).split('\n');
  const line = lines.length;
  const fullLines = content.split('\n');
  const snippet = (fullLines[line - 1] || '').trim();
  return { line, snippet };
}

const violations = [];

// Whitelist rules for specialized contexts
const AUTH_DIR = 'components/auth/';
const CANVAS_TITLE_FILE = 'components/record-form/blocks/CanvasEditorBlock.tsx';
const METADATA_EDITOR_FILE = 'components/record-form/MetadataEditor.tsx';

for (const file of files) {
  const rel = path.relative(root, file).replace(/\\/g, '/');
  const isUiPrimitive = rel.startsWith('components/ui/');
  const code = fs.readFileSync(file, 'utf8');

  // Skip ui primitives directory for self-checks
  if (isUiPrimitive) continue;

  // 1. Direct lucide-react imports outside icons.ts
  if (!rel.endsWith('icons.ts')) {
    const lucideMatches = [...code.matchAll(/from\s+['"]lucide-react['"]/g)];
    for (const m of lucideMatches) {
      const { line, snippet } = getLineAndSnippet(code, m.index);
      violations.push({
        type: 'DIRECT_LUCIDE',
        severity: 'ERROR',
        file: rel,
        line,
        snippet,
        message: 'Import trực tiếp từ lucide-react bị cấm. Dùng <Icon name="..." /> từ components/ui/Icon.',
      });
    }
  }

  // 2. Twenty legacy imports
  const twentyMatches = [...code.matchAll(/from\s+['"][^'"]*twenty[^'"]*['"]/gi)];
  for (const m of twentyMatches) {
    const { line, snippet } = getLineAndSnippet(code, m.index);
    violations.push({
      type: 'TWENTY_IMPORT',
      severity: 'ERROR',
      file: rel,
      line,
      snippet,
      message: 'Import legacy từ Twenty bị cấm. Toàn bộ UI phải dùng linh kiện OpenSale SPA.',
    });
  }

  // 3. Raw <select> tag ban
  const selectMatches = [...code.matchAll(/<select[\s>]/g)];
  for (const m of selectMatches) {
    const { line, snippet } = getLineAndSnippet(code, m.index);
    violations.push({
      type: 'RAW_SELECT',
      severity: 'ERROR',
      file: rel,
      line,
      snippet,
      message: 'Thẻ HTML <select> trần bị cấm 100%. Bắt buộc dùng linh kiện nguyên tử <Select> từ components/ui.',
    });
  }

  // 4. Raw <textarea> tag ban
  const textareaMatches = [...code.matchAll(/<textarea[\s>]/g)];
  for (const m of textareaMatches) {
    const { line, snippet } = getLineAndSnippet(code, m.index);
    violations.push({
      type: 'RAW_TEXTAREA',
      severity: 'ERROR',
      file: rel,
      line,
      snippet,
      message: 'Thẻ HTML <textarea> trần bị cấm. Bắt buộc dùng linh kiện nguyên tử <Textarea> từ components/ui.',
    });
  }

  // 5. Raw <input> tag ban (excludes file uploads and documented special cases)
  const isSpecialInputAllowed =
    rel.startsWith(AUTH_DIR) ||
    rel.includes(CANVAS_TITLE_FILE) ||
    rel.includes(METADATA_EDITOR_FILE);

  if (!isSpecialInputAllowed) {
    const inputMatches = [...code.matchAll(/<input([^>]*?)>/g)].filter(
      (m) =>
        !m[1].includes('type="file"') &&
        !m[1].includes('type="range"') &&
        !m[1].includes('type="color"'),
    );
    for (const m of inputMatches) {
      const { line, snippet } = getLineAndSnippet(code, m.index);
      violations.push({
        type: 'RAW_INPUT',
        severity: 'ERROR',
        file: rel,
        line,
        snippet,
        message: 'Thẻ HTML <input> trần bị cấm. Bắt buộc dùng linh kiện nguyên tử <Input> từ components/ui.',
      });
    }
  }

  // 5.1. Anti-pattern: Native date/time picker on <Input> (must use <DatePicker>)
  // Catches static type="date", type="datetime-local" AND dynamic expressions like type={... 'date' ...}
  const nativeDateMatches = [
    ...code.matchAll(/<Input[^>]*\btype=(?:["'](date|datetime-local)["']|\{[^}]*['"](date|datetime-local)['"][^}]*\})/g),
  ];
  for (const m of nativeDateMatches) {
    const matchedType = m[1] || m[2];
    const { line, snippet } = getLineAndSnippet(code, m.index);
    violations.push({
      type: 'NATIVE_DATE_INPUT',
      severity: 'ERROR',
      file: rel,
      line,
      snippet,
      message: `Dùng <Input type="${matchedType}"> (kể cả qua biểu thức điều kiện) bị cấm. Bắt buộc dùng linh kiện nguyên tử <DatePicker> từ components/ui.`,
    });
  }

  // 6. Anti-pattern: Non-standard rounded border on form controls (must be rounded-md 6px)
  const distortedPillMatches = [
    ...code.matchAll(/<(?:Input|input|Select|DatePicker|Combobox|Textarea)[^>]*className=["'][^"']*\b(rounded-(?:lg|xl|2xl))\b[^"']*["']/g),
  ];
  for (const m of distortedPillMatches) {
    const { line, snippet } = getLineAndSnippet(code, m.index);
    violations.push({
      type: 'DISTORTED_PILL_INPUT',
      severity: 'WARNING',
      file: rel,
      line,
      snippet,
      message: `Phát hiện bo góc lệch chuẩn ${m[1]} trên ô nhập liệu. Form controls (Input, Select, DatePicker, Combobox) bắt buộc đồng bộ 'rounded-md' (6px).`,
    });
  }

  // 7. Anti-pattern: Faint/Blurry borders on form controls (border-border/80, 70, 60, border-border-strong/...)
  const faintBorderMatches = [
    ...code.matchAll(/<(?:Input|input|Select|DatePicker|Combobox|Textarea)[^>]*className=["'][^"']*\b(border-border(?:-strong)?\/\d+)\b[^"']*["']/g),
  ];
  for (const m of faintBorderMatches) {
    const { line, snippet } = getLineAndSnippet(code, m.index);
    violations.push({
      type: 'FAINT_BORDER_INPUT',
      severity: 'WARNING',
      file: rel,
      line,
      snippet,
      message: `Phát hiện viền mờ nhạt '${m[1]}' trên ô nhập liệu. Form controls bắt buộc dùng 'border-border-strong' để đồng bộ sắc nét.`,
    });
  }

  // 8. Anti-pattern: Local Component Re-invention (const PanelInput, CustomSelect...)
  const localReinventionMatches = [
    ...code.matchAll(/const\s+(?:Panel|Custom)(?:Input|Textarea|Select|Button)\b/g),
  ];
  for (const m of localReinventionMatches) {
    const { line, snippet } = getLineAndSnippet(code, m.index);
    violations.push({
      type: 'LOCAL_REINVENTION',
      severity: 'ERROR',
      file: rel,
      line,
      snippet,
      message: 'Cấm tự chế component form cục bộ. Tái sử dụng trực tiếp <Input>, <Select>, <Textarea> từ components/ui.',
    });
  }

  // 9. Raw <img> tag ban (should use <Image>)
  const imgMatches = [...code.matchAll(/<img[\s>]/g)];
  for (const m of imgMatches) {
    const { line, snippet } = getLineAndSnippet(code, m.index);
    violations.push({
      type: 'RAW_IMG',
      severity: 'INFO',
      file: rel,
      line,
      snippet,
      message: 'Thẻ <img> trần nên được thay bằng <Image> từ components/ui (hỗ trợ skeleton & fallback).',
    });
  }

  // 10. Raw <button> tag scan (should use <Button> or <IconButton>)
  const isAuthOrComposer = rel.startsWith(AUTH_DIR) || rel.includes('ChatComposer.tsx');
  if (!isAuthOrComposer) {
    const buttonMatches = [...code.matchAll(/<button[\s>]/g)];
    for (const m of buttonMatches) {
      const { line, snippet } = getLineAndSnippet(code, m.index);
      violations.push({
        type: 'RAW_BUTTON',
        severity: 'INFO',
        file: rel,
        line,
        snippet,
        message: 'Thẻ <button> trần nên được thay thế bằng <Button> hoặc <IconButton> từ components/ui.',
      });
    }
  }

  // 11. Pseudo-buttons ban: <div role="button"> or <span role="button">
  // Bắt buộc dùng <Button>, <IconButton>, <Tabs> từ components/ui/ thay vì tự chế div role="button"
  const isDatePicker = rel.endsWith('DatePicker.tsx');
  if (!isDatePicker) {
    const roleButtonMatches = [...code.matchAll(/<(?:div|span|p|a)[^>]*\brole=["']button["']/g)];
    for (const m of roleButtonMatches) {
      const { line, snippet } = getLineAndSnippet(code, m.index);
      violations.push({
        type: 'PSEUDO_BUTTON',
        severity: 'ERROR',
        file: rel,
        line,
        snippet,
        message: 'Cấm tự chế pseudo-button bằng <div/span role="button">. Bắt buộc dùng linh kiện nguyên tử <Button>, <IconButton> hoặc <Tabs> từ components/ui.',
      });
    }
  }
}

// Group violations by severity
const errors = violations.filter((v) => v.severity === 'ERROR');
const warnings = violations.filter((v) => v.severity === 'WARNING');
const infos = violations.filter((v) => v.severity === 'INFO');

console.log('------------------------------------------------------');
console.log(`KẾT QUẢ QUÉT KIỂM DUYỆT GIAO DIỆN (AUDIT REPORT):`);
console.log(`🔴 LỖI NGHIÊM TRỌNG (ERROR): ${errors.length}`);
console.log(`🟡 CẢNH BÁO VI PHẠM STYLE (WARNING): ${warnings.length}`);
console.log(`🔵 GỢI Ý CHUẨN HÓA (INFO): ${infos.length}`);
console.log('------------------------------------------------------\n');

if (errors.length > 0 || warnings.length > 0) {
  console.log('CHI TIẾT CÁC ĐIỂM VI PHẠM CẦN XỬ LÝ:\n');
  const highPriority = [...errors, ...warnings];
  for (const v of highPriority) {
    const icon = v.severity === 'ERROR' ? '❌' : '⚠️';
    console.log(`${icon} [${v.type}] ${v.file}:${v.line}`);
    console.log(`   Đoạn code: "${v.snippet}"`);
    console.log(`   👉 ${v.message}\n`);
  }
}

if (infos.length > 0) {
  console.log(`Gợi ý chuẩn hóa các thẻ trần còn lại (${infos.length} vị trí):`);
  const groupedInfo = {};
  for (const v of infos) {
    groupedInfo[v.file] = (groupedInfo[v.file] || 0) + 1;
  }
  for (const [file, count] of Object.entries(groupedInfo)) {
    console.log(`  • ${file}: ${count} thẻ thô (<button> hoặc <img>)`);
  }
  console.log('');
}

if (errors.length > 0) {
  console.log('❌ THẤT BẠI: Phát hiện linh kiện HTML trần hoặc tự chế vi phạm kiến trúc UI!');
  console.log('Vui lòng thay thế bằng linh kiện nguyên tử trong components/ui/ trước khi commit/push.\n');
  process.exit(1);
} else {
  console.log('✔ XUẤT SẮC: Toàn bộ form controls (input, select, textarea) đã tuân thủ 100% linh kiện nguyên tử!');
  process.exit(0);
}
