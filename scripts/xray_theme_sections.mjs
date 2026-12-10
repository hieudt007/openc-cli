/**
 * VENDORED from web-base `scripts/xray_theme_sections.mjs`
 * (hieudt007/web-base, master b10cc93b69c18fd6d756f49759f3e77ed698c971, blob fc8f56b123ed66d0ebdee6629dfa62cefb3a9475). Fetched 2026-12-10 via GitHub MCP.
 * Copied verbatim except this header and the import rewires noted below.
 * Standalone (node only). Imports ./profile_section_slots.mjs and ./lib/xray_audit.mjs, both copied alongside.
 * See src/vendor/README.md.
 */
/**
 * XRAY_THEME_SECTIONS.MJS
 * Runs `profile_section_slots.mjs` across all sections (and `inst-*` variant snippets)
 * of a theme and writes an audit snapshot + structural inventory under `<theme>/.cache/section_xray.json`.
 *
 * Usage:
 *   node scripts/xray_theme_sections.mjs themes/_system/openc
 */
import fs from 'node:fs';
import path from 'node:path';
import { profileSection } from './profile_section_slots.mjs';
import { auditSectionCss as auditCss, auditPrint, auditSchemaQuality } from './lib/xray_audit.mjs';

const themeDir = path.resolve(process.argv[2] || 'themes/_system/openc');
const sectionsDir = path.join(themeDir, 'sections');
const snippetsDir = path.join(themeDir, 'snippets');
const cacheDir = path.join(themeDir, '.cache');
fs.mkdirSync(cacheDir, { recursive: true });

function parseSchemaStats(raw) {
  const m = raw.match(/\{%-?\s*schema\s*-?%\}([\s\S]*?)\{%-?\s*endschema\s*-?%\}/);
  if (!m) return { hasSchema: false, settingsCount: 0, blocksCount: 0, settingIds: [] };
  try {
    const parsed = JSON.parse(m[1]);
    const settings = Array.isArray(parsed.settings) ? parsed.settings : [];
    const blocks = Array.isArray(parsed.blocks) ? parsed.blocks : [];
    return {
      hasSchema: true,
      settingsCount: settings.length,
      blocksCount: blocks.length,
      settingIds: settings.map((s) => s.id).filter(Boolean),
    };
  } catch {
    return { hasSchema: false, invalidJson: true, settingsCount: 0, blocksCount: 0, settingIds: [] };
  }
}

function runProfiler(filePath, raw) {
  const d = profileSection(raw, { filePath });
  return {
    domainSectionName: d.domainAudit?.sectionName ?? null,
    missingDomainFeatures: (d.domainAudit?.features || []).filter((f) => !f.isPresent).map((f) => f.id),
    presentDomainFeatures: (d.domainAudit?.features || []).filter((f) => f.isPresent).map((f) => f.id),
    siblingMatrixCount: (d.siblingMatrices || []).length,
    siblingConditionalCount: (d.siblingMatrices || []).reduce(
      (acc, m) => acc + (m.features || []).filter((f) => f.isConditional).length,
      0
    ),
    slotCount: Array.isArray(d.slots) ? d.slots.length : Array.isArray(d.atomicSlots) ? d.atomicSlots.length : 0,
    semanticSlotCount: Array.isArray(d.semanticSlots) ? d.semanticSlots.length : 0,
  };
}

const sectionFiles = fs.existsSync(sectionsDir)
  ? fs.readdirSync(sectionsDir).filter((f) => f.endsWith('.liquid')).sort()
  : [];

const instFiles = fs.existsSync(snippetsDir)
  ? fs.readdirSync(snippetsDir).filter((f) => f.startsWith('inst-') && f.endsWith('.liquid')).sort()
  : [];


function parseArgValue(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1];
  const eq = process.argv.find((a) => a.startsWith(flag + '='));
  return eq ? eq.slice(flag.length + 1) : '';
}

const filesFilterRaw = parseArgValue('--files');
const filesFilter = filesFilterRaw
  ? new Set(
      filesFilterRaw
        .split(',')
        .map((f) => path.basename(f.trim()).replace(/\.liquid$/, '') + '.liquid')
        .filter((f) => f !== '.liquid')
    )
  : null;

const selectedSectionFiles = filesFilter
  ? sectionFiles.filter((f) => filesFilter.has(f))
  : sectionFiles;

const assetsDir = path.join(themeDir, 'assets');

const report = {
  generatedAt: new Date().toISOString(),
  themeDir: path.relative(process.cwd(), themeDir).replace(/\\/g, '/'),
  totals: {
    sections: selectedSectionFiles.length,
    variantSnippets: instFiles.length,
    sectionsZeroSettings: 0,
    sectionsOnlyInstanceSnippet: 0,
    sectionsWithBlocks: 0,
    sectionsWithStaticElse: 0,
    sectionsWithStaticFakeElse: 0,
    sectionsWithOnboardingPlaceholder: 0,
    sectionsWithFakeBlockSettings: 0,
    sectionsWithCssOnlySettings: 0,
    sectionsWithInstanceCss: 0,
    sectionsWithCssOnlyVars: 0,
    sectionsWithUnescapedOutput: 0,
    sectionsWithDuplicateWrapper: 0,
  },
  sections: {},
  variantSnippets: {},
};

for (const file of selectedSectionFiles) {
  const fullPath = path.join(sectionsDir, file);
  const raw = fs.readFileSync(fullPath, 'utf8');
  const schema = parseSchemaStats(raw);
  const xray = runProfiler(fullPath, raw);
  const usesSectionSettings = /section\.settings\./.test(raw);
  const usesSectionBlocks = /section\.blocks/.test(raw);
  const hasStaticElse = /\{%-?\s*else\s*-?%\}/.test(raw);
  const hardcodedUrls = [...new Set((raw.match(/\/(?:collections|products|blogs|pages)\/[a-z0-9_-]+/gi) || []))];

  if (schema.settingsCount === 0 && schema.blocksCount === 0) report.totals.sectionsZeroSettings++;
  if (schema.settingIds.length === 1 && schema.settingIds[0] === 'instance_snippet') {
    report.totals.sectionsOnlyInstanceSnippet++;
  }
  if (schema.blocksCount > 0) report.totals.sectionsWithBlocks++;
  if (hasStaticElse) report.totals.sectionsWithStaticElse++;

  const sectionName = file.replace(/\.liquid$/, '');
  const cssAudit = auditCss(assetsDir, sectionName, raw);
  const printAudit = auditPrint(raw);
  const schemaQuality = auditSchemaQuality(raw);
  if (cssAudit && cssAudit.instanceSelectors.length) report.totals.sectionsWithInstanceCss++;
  if (cssAudit && cssAudit.varsOnlyInCss.length) report.totals.sectionsWithCssOnlyVars++;
  if (printAudit.unescapedSettings.length || printAudit.unescapedData.length) report.totals.sectionsWithUnescapedOutput++;
  if (schemaQuality.fakeBlockSettings.length) report.totals.sectionsWithFakeBlockSettings++;
  if (schemaQuality.cssOnlySettings) report.totals.sectionsWithCssOnlySettings++;
  if (schemaQuality.usesPlaceholderSvg) report.totals.sectionsWithOnboardingPlaceholder++;
  if (schemaQuality.staticFakeElse.length) report.totals.sectionsWithStaticFakeElse++;
  if (schemaQuality.duplicateSectionWrapper) report.totals.sectionsWithDuplicateWrapper++;

  report.sections[sectionName] = {
    cssAudit,
    printAudit,
    schemaQuality,
    schema,
    usesSectionSettings,
    usesSectionBlocks,
    hasStaticElse,
    hardcodedUrlSample: hardcodedUrls.slice(0, 12),
    hardcodedUrlCount: hardcodedUrls.length,
    xray,
  };
}

for (const file of instFiles) {
  const fullPath = path.join(snippetsDir, file);
  const raw = fs.readFileSync(fullPath, 'utf8');
  const xray = runProfiler(fullPath, raw);
  const hardcodedUrls = [...new Set((raw.match(/\/(?:collections|products|blogs|pages)\/[a-z0-9_-]+/gi) || []))];
  report.variantSnippets[file.replace(/\.liquid$/, '')] = {
    hardcodedUrlSample: hardcodedUrls.slice(0, 12),
    hardcodedUrlCount: hardcodedUrls.length,
    xray,
  };
}

const outPath = path.join(cacheDir, 'section_xray.json');
fs.writeFileSync(outPath, JSON.stringify(report, null, 2), 'utf8');
const warn = [];
for (const [n, sec] of Object.entries(report.sections)) {
  if (sec.cssAudit?.instanceSelectors.length) warn.push(`CSS theo instance  ${n}: ${sec.cssAudit.instanceSelectors.slice(0, 2).join(' | ')}`);
  if (sec.cssAudit?.varsOnlyInCss.length) warn.push(`Biến CSS chỉ khai trong CSS  ${n}: ${sec.cssAudit.varsOnlyInCss.join(', ')}`);
  if (sec.cssAudit?.scopeMismatch.length) warn.push(`Scope class lệch  ${n}: ${sec.cssAudit.scopeMismatch.join(', ')}`);
  if (sec.printAudit.unescapedSettings.length) warn.push(`Setting chưa escape  ${n}: ${sec.printAudit.unescapedSettings.join(', ')}`);
  if (sec.printAudit.unescapedData.length) warn.push(`Dữ liệu chưa escape  ${n}: ${sec.printAudit.unescapedData.slice(0, 5).join(', ')}`);
  if (sec.schemaQuality?.fakeBlockSettings?.length) warn.push(`Setting đánh số giả block (hãy chuyển sang blocks)  ${n}: ${sec.schemaQuality.fakeBlockSettings.join(', ')}`);
  if (sec.schemaQuality?.cssOnlySettings) warn.push(`Schema chỉ có setting CSS/spacing mà thiếu setting nội dung  ${n}`);
  if (sec.schemaQuality?.staticFakeElse?.length) warn.push(`Nhánh {% else %} chứa dữ liệu giả cứng thay vì placeholder_svg_tag  ${n}`);
  if (sec.schemaQuality?.duplicateSectionWrapper) warn.push(`Section tự bọc trùng id="os-section-{{ section.id }}" (khai báo tag/class trong {% schema %} để engine bọc 1 lớp chuẩn)  ${n}`);
}
if (warn.length) console.log('⚠️  Audit:\n  ' + warn.join('\n  '));
if (process.argv.includes('--strict') && warn.length) { process.exitCode = 1; }
console.log(
  `🩻 Saved X-ray snapshot to ${path.relative(process.cwd(), outPath).replace(/\\/g, '/')}:`,
  JSON.stringify(report.totals)
);
