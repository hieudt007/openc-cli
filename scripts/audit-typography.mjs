#!/usr/bin/env node
/**
 * VENDORED from web-base `scripts/audit-typography.mjs`
 * (hieudt007/web-base, master b10cc93b69c18fd6d756f49759f3e77ed698c971, blob f57eceba8c1d61e8b75dcdefe52b15fc079fb07d). Fetched 2026-12-10 via GitHub MCP.
 * Copied verbatim except this header and the import rewires noted below.
 * Standalone (node only). NOTE: hardcoded to scan resources/js/opensale (web-base app UI), NOT themes — copied verbatim per standalone rule; of limited use in openc-cli until retargeted.
 * See src/vendor/README.md.
 */

/**
 * 🛡️ OPENSALE TYPOGRAPHY & LETTER-SPACING GATEKEEPER
 *
 * Scans resources/js/opensale for:
 * 1. Inappropriate usage of `font-mono` on UI text (prices, call duration, ad/post IDs, phone numbers, cards).
 * 2. Cramped letter-spacing (tracking-tighter, tracking-tight on small text <= 13px).
 * 3. Raw negative letter-spacing inline styles.
 *
 * Enforces clean Inter typography with `tabular-nums` for numeric data.
 */

import fs from 'node:fs';
import path from 'node:path';

const TARGET_DIR = path.resolve(import.meta.dirname, '../resources/js/opensale');

// Files permitted to use font-mono for developer tools, code editors, or raw credentials
const DEV_OR_TECHNICAL_WHITELIST = [
  'pages/backoffice/developers/BackofficeDevelopersPage.tsx',
  'pages/backoffice/infrastructure/BackofficeLogsPage.tsx',
  'pages/backoffice/infrastructure/components/QueueJobDetailsModal.tsx',
  'pages/settings/mcp/CreateMcpTokenModal.tsx',
  'pages/settings/mcp/CreateOAuthClientModal.tsx',
  'pages/settings/mcp/McpSettingsPage.tsx',
  'pages/settings/members/InviteMemberModal.tsx',
  'pages/workflows/WorkflowNodeConfigPanel.tsx',
  'components/ui/ColorPicker.tsx',
  'components/data-table/field-types/color.tsx',
  'components/ui/OtpInput.tsx',
  'components/ui/MessageContent.tsx',
  'components/KeyboardShortcutsModal.tsx',
  'components/CommandPaletteContent.tsx',
  'components/layout/views/SidecarCanvasView.tsx',
  'components/record-editor/RecordSidePanel.tsx', // contains optional monospace prop for system identifier keys
  'components/record-form/blocks/AgentCapabilitiesModal.tsx', // tool identifier names (e.g. order_create)
  'components/record-form/blocks/MetadataEditor.tsx', // raw metadata key/value code editor
  'components/record-form/MetadataEditor.tsx',
  'components/studio/VisualStudioWorkspacePanel.tsx', // liquid template code editor
  'components/studio/StudioFileEditor.tsx', // code editor for theme liquid/css/json files
  'pages/settings/domains/DomainsSettingsPage.tsx', // DNS CNAME & ALIAS host records
  'pages/settings/general/GeneralSettingsPage.tsx', // Raw HTML head/footer tracking script textareas
];

function scanFiles(dir, extensions = ['.tsx', '.jsx', '.ts']) {
  const results = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...scanFiles(fullPath, extensions));
    } else if (extensions.includes(path.extname(entry.name))) {
      results.push(fullPath);
    }
  }
  return results;
}

function getLineAndSnippet(content, index) {
  const lines = content.slice(0, index).split('\n');
  const line = lines.length;
  const fullLines = content.split('\n');
  const snippet = (fullLines[line - 1] || '').trim();
  return { line, snippet };
}

const files = scanFiles(TARGET_DIR);
const violations = [];

for (const file of files) {
  const rel = path.relative(TARGET_DIR, file).replace(/\\/g, '/');
  const isWhitelisted = DEV_OR_TECHNICAL_WHITELIST.some((w) => rel.endsWith(w) || rel === w);
  const code = fs.readFileSync(file, 'utf8');

  // 1. BAN tracking-tighter across all files (causes illegible squished text)
  const trackingTighterMatches = [...code.matchAll(/\btracking-tighter\b/g)];
  for (const m of trackingTighterMatches) {
    const { line, snippet } = getLineAndSnippet(code, m.index);
    violations.push({
      type: 'BANNED_TRACKING_TIGHTER',
      severity: 'ERROR',
      file: rel,
      line,
      snippet,
      message: 'Class `tracking-tighter` bị cấm 100% vì làm chữ bị dính chùm, méo mó. Bỏ class này.',
    });
  }

  // 2. BAN tracking-tight on small text (< 14px: text-[9px..13px], text-xs)
  const smallTightMatches = [
    ...code.matchAll(/className=["'][^"']*\b(text-(?:\[(?:[89]|1[0-3])px\]|xs))\b[^"']*\btracking-tight\b[^"']*["']/g),
    ...code.matchAll(/className=["'][^"']*\btracking-tight\b[^"']*\b(text-(?:\[(?:[89]|1[0-3])px\]|xs))\b[^"']*["']/g),
  ];
  for (const m of smallTightMatches) {
    const { line, snippet } = getLineAndSnippet(code, m.index);
    violations.push({
      type: 'CRAMPED_TRACKING_ON_SMALL_TEXT',
      severity: 'ERROR',
      file: rel,
      line,
      snippet,
      message: '`tracking-tight` chỉ được dùng cho tiêu đề lớn (h1, h2, text-xl+). Cấm dùng trên cỡ chữ nhỏ (text-xs, text-[...px]). Bỏ tracking-tight.',
    });
  }

  // 3. BAN font-mono on currency, prices, or monetary calculations
  if (!isWhitelisted) {
    const fontMonoPriceMatches = [
      ...code.matchAll(/className=["'][^"']*\bfont-mono\b[^"']*["'][^>]*>(?:[^<]*?(?:[₫đ]|vnd|price|total|cost|amount))/gi),
      ...code.matchAll(/(?:[₫đ]|toLocaleString|price|totalCost)[^<]*?className=["'][^"']*\bfont-mono\b[^"']*["']/gi),
    ];
    for (const m of fontMonoPriceMatches) {
      const { line, snippet } = getLineAndSnippet(code, m.index);
      violations.push({
        type: 'FONT_MONO_ON_PRICE',
        severity: 'ERROR',
        file: rel,
        line,
        snippet,
        message: 'CẤM dùng `font-mono` cho giá tiền / số tiền. Dùng `tabular-nums font-semibold text-primary` hoặc `font-sans`.',
      });
    }
  }

  // 4. BAN font-mono in non-whitelisted consumer / CRM UI components
  if (!isWhitelisted) {
    const fontMonoMatches = [...code.matchAll(/\bfont-mono\b/g)];
    for (const m of fontMonoMatches) {
      const { line, snippet } = getLineAndSnippet(code, m.index);
      // Skip if this is inside an actual <pre>, <code> or <kbd> tag on that line
      if (/<(?:pre|code|kbd)\b/i.test(snippet)) {
        continue;
      }
      violations.push({
        type: 'UNAUTHORIZED_FONT_MONO',
        severity: 'ERROR',
        file: rel,
        line,
        snippet,
        message: 'Lạm dụng `font-mono` trên text giao diện CRM / Chat. Dùng Inter font-sans mặc định; nếu là số liệu cần thẳng cột thì thêm `tabular-nums`.',
      });
    }
  }
}

console.log('======================================================================');
console.log('   🛡️  OPENSALE TYPOGRAPHY & LETTER-SPACING GATEKEEPER               ');
console.log('======================================================================');
console.log(`Scanned ${files.length} UI files in ${TARGET_DIR}`);
console.log(`Violations found: ${violations.length}\n`);

if (violations.length > 0) {
  for (const v of violations) {
    console.error(`🚨 [${v.type}] ${v.file}:${v.line}`);
    console.error(`   Snippet: ${v.snippet}`);
    console.error(`   Hướng dẫn sửa: ${v.message}\n`);
  }
  console.error(`❌ Phát hiện ${violations.length} vi phạm typography lệch chuẩn.`);
  console.error('Bắt buộc sửa toàn bộ trước khi commit hoặc merge!\n');
  process.exit(1);
} else {
  console.log('✅ 100% Typography đạt chuẩn: Inter font-sans đồng bộ, không lạm dụng font-mono hay letter-spacing co cụm!\n');
  process.exit(0);
}
