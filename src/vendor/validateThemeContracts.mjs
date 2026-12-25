/**
 * VENDORED from web-base `scripts/validateThemeContracts.mjs`
 * (hieudt007/web-base, master 09232c20). Copied verbatim except this header.
 * Self-contained (node:fs + node:path only); run as
 * `node src/vendor/validateThemeContracts.mjs <themeDir> --strict`.
 * See src/vendor/README.md.
 */
/**
 * Theme W3C Data-Attribute, Schema & Liquid Contract Validator
 *
 * Enforces:
 *   1. All sections/<name>.liquid have valid JSON schema, color_scheme, Motion & Effects header,
 *      color-{{ ... }} wrapper, and no invalid LiquidJS parentheses inside {% if/elsif/unless %}.
 *   2. All declared contracts in section-contracts.json preserve required custom elements,
 *      W3C data-* hooks, schema settings/block settings, and Liquid variables.
 *   3. Bidirectional JS -> Liquid hook check: every [data-*] selector queried by plugin-*.js /
 *      customer-chat.js exists in the theme's Liquid files (excluding declared runtime dynamic states).
 *
 * Usage:
 *   node scripts/validateThemeContracts.mjs [themeDir] [--strict]
 */
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const strictMode = args.includes('--strict');
const dirArg = args.find((a) => !a.startsWith('-')) || 'templates/skeleton';
const themeDir = path.resolve(process.cwd(), dirArg);
const contractPath = path.join(themeDir, 'section-contracts.json');

if (!fs.existsSync(themeDir)) {
  console.error(`❌ Theme directory not found: ${dirArg}`);
  process.exit(1);
}

if (!fs.existsSync(contractPath)) {
  console.error(`❌ Missing contract registry: ${path.relative(process.cwd(), contractPath)}`);
  process.exit(1);
}

const manifest = JSON.parse(fs.readFileSync(contractPath, 'utf8'));
const rules = { ...(manifest.globalSectionRules || {}) };
// Contract-header / free themes: design tokens live once in
// config/settings_schema.json and effects live in code, so every
// presentation rule is off regardless of globalSectionRules. Hook,
// variable and content-setting gates below stay fully enforced.
const freeTheme = manifest.freeTheme === true || manifest.skeletonTheme === true || manifest.contractTheme === true; // contractTheme: legacy flag (pre-skeleton rename)
if (freeTheme) {
  rules.requireColorSchemeSetting = false;
  rules.requireMotionEffectsHeader = false;
  rules.requireRevealSetting = false;
  rules.requireConditionalHoverSettings = false;
  rules.requireColorWrapperInMarkup = false;
}
const PRESENTATION_SETTING_TYPES = new Set([
  'color', 'color_scheme', 'color_scheme_group', 'font_picker', 'range',
]);
const PRESENTATION_SETTING_ID_RE =
  /(^|_)(color|colors|scheme|layout|motion|reveal|hover|alignment|align|columns|column|spacing|padding|margin|font|radius|ratio|position|display|style|width|height|size|sticky_header_type|menu_type|image_position|text_position|overlay_opacity|animation|effect|variant_style|card_style|button_style)(_|$)/;
function isPresentationSettingId(id) {
  return PRESENTATION_SETTING_ID_RE.test(String(id || ''));
}
const runtimeDynamic = new Set([
  ...(manifest.runtimeDynamicDataAttrs || []),
  ...(manifest.optionalTriggerDataAttrs || []),
]);
const fileContracts = manifest.files || {};

const errors = [];
const warnings = [];

function fail(file, msg) {
  errors.push({ file, msg });
}

function warn(file, msg) {
  warnings.push({ file, msg });
}

function stripJsonAndComments(raw) {
  return raw
    .replace(/\{%-?\s*schema\s*-?%\}[\s\S]*?\{%-?\s*endschema\s*-?%\}/g, '')
    .replace(/\{%-?\s*comment\s*-?%\}[\s\S]*?\{%-?\s*endcomment\s*-?%\}/g, '');
}

function checkLiquidConditionParentheses(relPath, raw) {
  const cleaned = stripJsonAndComments(raw);
  const tagRegex = /\{%-?\s*(?:if|elsif|unless)\b([^%]*?)%\}/g;
  let m;
  while ((m = tagRegex.exec(cleaned)) !== null) {
    // Strip quoted strings before checking for parentheses
    const expr = m[1].replace(/'[^']*'|"[^"]*"/g, '');
    if (expr.includes('(') || expr.includes(')')) {
      const line = cleaned.slice(0, m.index).split('\n').length;
      fail(relPath, `Line ${line}: LiquidJS forbids '(' or ')' inside {% if/elsif/unless %} conditions (${m[0].trim()}).`);
    }
  }
}

const VALID_SETTING_TYPES = new Set([
  'header', 'paragraph', 'checkbox', 'select', 'radio', 'text', 'textarea',
  'richtext', 'inline_richtext', 'url', 'number', 'range', 'color',
  'image_picker', 'image_point', 'color_scheme', 'color_scheme_group',
  'font_picker', 'collection', 'link_list', 'product', 'page', 'blog',
  'article', 'metaobject', 'icon', 'icon_picker', 'liquid', 'video', 'video_url', 'html',
]);
const VALID_SCHEMA_TAGS = new Set(['section', 'header', 'footer', 'aside', 'article', 'nav', 'div']);

function validateSettingSpecs(relPath, settingList, scopeLabel, knownImageScopeIds = new Set()) {
  const seenIds = new Set();
  const localIds = new Set(settingList.map((s) => s?.id).filter(Boolean));
  const mergedImageIds = new Set([...knownImageScopeIds, ...localIds]);
  const numberedGroups = new Map();

  for (const st of settingList) {
    if (!st || typeof st !== 'object') {
      fail(relPath, `${scopeLabel}: setting entry must be an object.`);
      continue;
    }
    if (!st.type || !VALID_SETTING_TYPES.has(st.type)) {
      fail(relPath, `${scopeLabel}: invalid setting type "${st.type || '(missing)'}" on "${st.id || st.content || st.label || '?'}".`);
    }
    if (st.type === 'header' || st.type === 'paragraph') {
      if (!st.content || typeof st.content !== 'string' || !st.content.trim()) {
        fail(relPath, `${scopeLabel}: "${st.type}" entry missing non-empty "content".`);
      }
      continue;
    }

    if (!st.id || typeof st.id !== 'string') {
      fail(relPath, `${scopeLabel}: setting (${st.type}) missing non-empty "id".`);
      continue;
    }
    if (seenIds.has(st.id)) {
      fail(relPath, `${scopeLabel}: duplicate setting id "${st.id}".`);
    }
    seenIds.add(st.id);

    if (!st.label || typeof st.label !== 'string' || !st.label.trim()) {
      fail(relPath, `${scopeLabel}: setting "${st.id}" missing non-empty "label".`);
    }

    if (st.type === 'select' || st.type === 'radio') {
      if (!Array.isArray(st.options) || st.options.length === 0) {
        fail(relPath, `${scopeLabel}: ${st.type} "${st.id}" missing non-empty "options" array.`);
      } else {
        const optVals = new Set();
        for (const opt of st.options) {
          if (!opt || opt.value === undefined || !opt.label) {
            fail(relPath, `${scopeLabel}: ${st.type} "${st.id}" has invalid option entry (requires value & label).`);
            continue;
          }
          const key = String(opt.value);
          if (optVals.has(key)) fail(relPath, `${scopeLabel}: ${st.type} "${st.id}" has duplicate option value "${key}".`);
          optVals.add(key);
        }
        if (st.default !== undefined && !optVals.has(String(st.default))) {
          fail(relPath, `${scopeLabel}: ${st.type} "${st.id}" default "${st.default}" does not match any option value.`);
        }
      }
    }

    if (st.type === 'range') {
      if (
        typeof st.min !== 'number' || typeof st.max !== 'number' || typeof st.step !== 'number' ||
        !Number.isFinite(st.min) || !Number.isFinite(st.max) || !Number.isFinite(st.step) ||
        st.min >= st.max || st.step <= 0
      ) {
        fail(relPath, `${scopeLabel}: range "${st.id}" must define finite min < max and step > 0.`);
      } else if (st.default !== undefined && (typeof st.default !== 'number' || st.default < st.min || st.default > st.max)) {
        fail(relPath, `${scopeLabel}: range "${st.id}" default (${st.default}) outside [${st.min}, ${st.max}].`);
      }
    }

    if (st.type === 'number' && st.default !== undefined && (typeof st.default !== 'number' || !Number.isFinite(st.default))) {
      fail(relPath, `${scopeLabel}: number "${st.id}" default must be a finite number.`);
    }

    if (st.type === 'checkbox' && st.default !== undefined && typeof st.default !== 'boolean') {
      fail(relPath, `${scopeLabel}: checkbox "${st.id}" default must be boolean.`);
    }

    if (st.type === 'image_point') {
      if (!st.x_id || typeof st.x_id !== 'string') {
        fail(relPath, `${scopeLabel}: image_point "${st.id}" missing "x_id".`);
      }
      const imgRef = st.image_id || st.image_fallback_id;
      if (!imgRef || !mergedImageIds.has(imgRef)) {
        fail(relPath, `${scopeLabel}: image_point "${st.id}" references missing image setting "${imgRef || '(none)'}".`);
      }
    }

    const numMatch = st.id.match(/^([a-z][a-z0-9_]*?)_([1-9]\d?)(?:_[a-z0-9_]+)?$/i);
    if (numMatch && !/^icon$/i.test(numMatch[1])) {
      const prefix = numMatch[1].toLowerCase();
      if (!numberedGroups.has(prefix)) numberedGroups.set(prefix, new Set());
      numberedGroups.get(prefix).add(st.id);
    }
  }

  for (const [prefix, ids] of numberedGroups.entries()) {
    if (ids.size >= 3) {
      fail(relPath, `${scopeLabel}: numbered sibling settings "${prefix}_1..N" (${ids.size} items) violate OS 2.0 blocks standard — convert to section.blocks.`);
    }
  }
  return seenIds;
}

function collectSettingRefs(markup, rootName, snippetMap) {
  const used = new Set();
  const directRe = new RegExp(`\\b${rootName}\\.settings\\.([a-zA-Z0-9_]+)`, 'g');
  for (const m of markup.matchAll(directRe)) used.add(m[1]);

  const aliasRe = new RegExp(`(?:assign|capture)\\s+([a-zA-Z0-9_]+)\\s*=\\s*${rootName}\\.settings(?!\\.)\\b`, 'g');
  for (const am of markup.matchAll(aliasRe)) {
    const aliasVar = am[1];
    const propRe = new RegExp(`\\b${aliasVar}\\.([a-zA-Z0-9_]+)`, 'g');
    for (const pm of markup.matchAll(propRe)) used.add(pm[1]);
  }

  // Also scan snippets invoked with the section/block object or settings object
  const renderRe = /\{%-?\s*(?:render|include)\s+['"]([a-zA-Z0-9_-]+)['"]([^%]*?)%\}/g;
  for (const rm of markup.matchAll(renderRe)) {
    const argsStr = rm[2] || '';
    const passesRoot =
      (rootName === 'section' && /\b(?:section:\s*section|section_settings:\s*section\.settings)\b/.test(argsStr)) ||
      (rootName === 'block' && /\b(?:block:\s*block|block_settings:\s*block\.settings)\b/.test(argsStr));
    if (!passesRoot) continue;
    const snip = snippetMap.get(`snippets/${rm[1]}.liquid`);
    if (snip) {
      for (const m of stripJsonAndComments(snip.content).matchAll(directRe)) used.add(m[1]);
    }
  }
  return used;
}

function validateJsonInstance(fileLabel, instanceLabel, inst, schemasByType) {
  if (!inst || typeof inst !== 'object' || !inst.type) {
    fail(fileLabel, `${instanceLabel}: missing "type".`);
    return;
  }
  const schema = schemasByType.get(inst.type);
  if (!schema) {
    fail(fileLabel, `${instanceLabel}: references unknown section type "${inst.type}".`);
    return;
  }
  const validSectionIds = new Set((schema.settings || []).flatMap((s) => [s.id, s.type === "image_point" ? s.x_id : null]).filter(Boolean));
  for (const key of Object.keys(inst.settings || {})) {
    if (!validSectionIds.has(key)) {
      fail(fileLabel, `${instanceLabel} (${inst.type}): unknown setting "${key}" not declared in section schema.`);
    }
  }
  const blockMap = new Map(
    (schema.blocks || []).map((b) => [b.type, new Set((b.settings || []).flatMap((bs) => [bs.id, bs.type === "image_point" ? bs.x_id : null]).filter(Boolean))]),
  );
  const blockEntries = Array.isArray(inst.blocks)
    ? inst.blocks.map((b, i) => [`[${i}]`, b])
    : Object.entries(inst.blocks || {});
  for (const [bKey, bInst] of blockEntries) {
    if (!bInst || typeof bInst !== 'object') continue;
    const validBlockIds = blockMap.get(bInst.type);
    if (!validBlockIds) {
      fail(fileLabel, `${instanceLabel} (${inst.type}) block "${bKey}": unknown block type "${bInst.type}".`);
      continue;
    }
    for (const bSetKey of Object.keys(bInst.settings || {})) {
      if (!validBlockIds.has(bSetKey)) {
        fail(fileLabel, `${instanceLabel} (${inst.type}) block "${bKey}" (${bInst.type}): unknown block setting "${bSetKey}".`);
      }
    }
  }
}

function readJsonFilesRecursive(subDir) {
  const fullSub = path.join(themeDir, subDir);
  if (!fs.existsSync(fullSub)) return [];
  const results = [];
  function walk(dir, relPrefix) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(dir, ent.name);
      const rel = `${relPrefix}/${ent.name}`;
      if (ent.isDirectory()) walk(full, rel);
      else if (ent.isFile() && ent.name.endsWith('.json')) {
        results.push({ relPath: rel, content: fs.readFileSync(full, 'utf8') });
      }
    }
  }
  walk(fullSub, subDir);
  return results;
}

function readLiquidFiles(subDir) {
  const fullSub = path.join(themeDir, subDir);
  if (!fs.existsSync(fullSub)) return [];
  return fs
    .readdirSync(fullSub)
    .filter((f) => f.endsWith('.liquid'))
    .sort()
    .map((f) => ({
      relPath: `${subDir}/${f}`,
      absPath: path.join(fullSub, f),
      content: fs.readFileSync(path.join(fullSub, f), 'utf8'),
    }));
}

const layoutFiles = readLiquidFiles('layout');
const sectionFiles = readLiquidFiles('sections');
const snippetFiles = readLiquidFiles('snippets');
const templateFiles = readLiquidFiles('templates');
const allLiquidFiles = [...layoutFiles, ...sectionFiles, ...snippetFiles, ...templateFiles];
const liquidByRelPath = new Map(allLiquidFiles.map((f) => [f.relPath, f]));

// 1. Validate ALL sections/*.liquid against globalSectionRules, Schema Specs, Dead/Ghost Settings & Skill Rules
const schemasByType = new Map();
let totalSectionSettings = 0;
let totalBlockSettings = 0;

for (const sec of sectionFiles) {
  if (rules.forbidParenthesesInLiquidConditions !== false) {
    checkLiquidConditionParentheses(sec.relPath, sec.content);
  }

  const schemaMatch = sec.content.match(/\{%-?\s*schema\s*-?%\}([\s\S]*?)\{%-?\s*endschema\s*-?%\}/);
  if (!schemaMatch) {
    if (rules.requireValidSchemaJson !== false) {
      fail(sec.relPath, 'Missing {% schema %}...{% endschema %} block.');
    }
    continue;
  }

  let schema;
  try {
    schema = JSON.parse(schemaMatch[1]);
  } catch (err) {
    fail(sec.relPath, `Invalid schema JSON: ${err.message}`);
    continue;
  }

  const secType = path.basename(sec.relPath, '.liquid');
  schemasByType.set(secType, schema);
  const markup = stripJsonAndComments(sec.content);
  const settings = Array.isArray(schema.settings) ? schema.settings : [];
  const blocks = Array.isArray(schema.blocks) ? schema.blocks : [];

  if (rules.requireUniqueValidSchemaFields !== false) {
    if (!schema.name || typeof schema.name !== 'string' || !schema.name.trim()) {
      fail(sec.relPath, 'Schema missing non-empty "name".');
    }
    if (schema.tag !== undefined && !VALID_SCHEMA_TAGS.has(String(schema.tag).toLowerCase())) {
      fail(sec.relPath, `Schema "tag" must be one of [${[...VALID_SCHEMA_TAGS].join(', ')}], got "${schema.tag}".`);
    }
  }

  if (freeTheme) {
    for (const st of settings) {
      if (st?.id && (PRESENTATION_SETTING_TYPES.has(st.type) || isPresentationSettingId(st.id))) {
        fail(sec.relPath, `Presentation setting "${st.id}" (${st.type}) not allowed in skeleton/free theme: tokens live in config/settings_schema.json, effects in code.`);
      }
    }
    for (const blk of blocks) {
      for (const st of (blk.settings || [])) {
        if (st?.id && (PRESENTATION_SETTING_TYPES.has(st.type) || isPresentationSettingId(st.id))) {
          fail(sec.relPath, `Presentation block setting "${blk.type}.${st.id}" (${st.type}) not allowed in skeleton/free theme.`);
        }
      }
    }
  }

  const sectionSettingIds =
    rules.requireUniqueValidSchemaFields !== false
      ? validateSettingSpecs(sec.relPath, settings, 'schema.settings')
      : new Set(settings.map((s) => s?.id).filter(Boolean));
  totalSectionSettings += sectionSettingIds.size;

  const blockTypesSeen = new Set();
  const blockSettingIdsByType = new Map();
  const allBlockSettingIds = new Set();
  for (const blk of blocks) {
    if (!blk || typeof blk !== 'object' || !blk.type) {
      fail(sec.relPath, 'Block schema entry missing "type".');
      continue;
    }
    if (blockTypesSeen.has(blk.type)) {
      fail(sec.relPath, `Duplicate block type "${blk.type}" in {% schema %}.`);
    }
    blockTypesSeen.add(blk.type);
    if (blk.type !== '@app' && rules.requireUniqueValidSchemaFields !== false && (!blk.name || typeof blk.name !== 'string')) {
      fail(sec.relPath, `Block "${blk.type}" missing non-empty "name".`);
    }
    const blkIds =
      rules.requireUniqueValidSchemaFields !== false
        ? validateSettingSpecs(sec.relPath, Array.isArray(blk.settings) ? blk.settings : [], `block "${blk.type}"`, sectionSettingIds)
        : new Set((blk.settings || []).map((s) => s?.id).filter(Boolean));
    blockSettingIdsByType.set(blk.type, blkIds);
    for (const bs of (Array.isArray(blk.settings) ? blk.settings : [])) { if (bs && bs.type === "image_point" && bs.x_id) allBlockSettingIds.add(bs.x_id); }
    for (const id of blkIds) allBlockSettingIds.add(id);
    totalBlockSettings += blkIds.size;
  }

  // Mandatory Skill Rules (SKILL.md §4 & §5)
  if (rules.requireColorSchemeSetting !== false) {
    const cs = settings.find((s) => s?.id === 'color_scheme');
    if (!cs) fail(sec.relPath, 'Schema missing required "color_scheme" setting.');
    else if (cs.type !== 'color_scheme') fail(sec.relPath, '"color_scheme" setting must have type "color_scheme".');
  }

  if (
    rules.requireMotionEffectsHeader !== false &&
    !settings.some((s) => s?.type === 'header' && /motion/i.test(String(s.content || '')))
  ) {
    fail(sec.relPath, 'Schema missing mandatory "Motion & Effects" header.');
  }

  if (rules.requireColorWrapperInMarkup !== false && !markup.includes('color-{{')) {
    fail(sec.relPath, 'Markup missing "color-{{ ... }}" color scheme wrapper class.');
  }

  if (rules.requireRevealSetting !== false) {
    const rev = settings.find((s) => s?.id === 'reveal');
    if (!rev || rev.type !== 'select') {
      fail(sec.relPath, 'Schema missing required "reveal" select setting (Motion & Effects).');
    } else if (!Array.isArray(rev.options) || !rev.options.some((o) => String(o?.value) === 'inherit')) {
      fail(sec.relPath, 'Schema "reveal" setting must include "inherit" option.');
    }
    if (!/\bdata-reveal\b/.test(markup) || !/\bdata-reveal-override\b/.test(markup)) {
      fail(sec.relPath, 'Markup missing "data-reveal" / "data-reveal-override" attribute wiring for reveal setting.');
    }
  }

  if (rules.requireConditionalHoverSettings !== false) {
    const hasButtonUi = /class=["'][^"']*\bbutton\b/.test(markup);
    const hasCardUi = /(?:product-card|article-card|collection-card|\bdata-product-card\b)/.test(markup);
    const hasBannerUi = /\bdata-banner\b/.test(markup);

    if (hasButtonUi && !sectionSettingIds.has('button_hover')) {
      fail(sec.relPath, 'Section renders ".button" CTA but lacks "button_hover" override setting (SKILL.md §4.2).');
    }
    if (sectionSettingIds.has('button_hover') && !/\bdata-(?:hover|button-hover-override)\b/.test(markup)) {
      fail(sec.relPath, 'Section declares "button_hover" setting without wiring data-hover / data-button-hover-override in markup.');
    }
    if (hasCardUi && !sectionSettingIds.has('card_hover')) {
      fail(sec.relPath, 'Section renders cards but lacks "card_hover" override setting (SKILL.md §4.2).');
    }
    if (sectionSettingIds.has('card_hover') && !/(?:card_hover:|data-(?:hover|card-hover-override)\b)/.test(markup)) {
      fail(sec.relPath, 'Section declares "card_hover" setting without wiring it to card snippet or data-card-hover-override.');
    }
    if (hasBannerUi && !sectionSettingIds.has('banner_hover')) {
      fail(sec.relPath, 'Section renders [data-banner] media but lacks "banner_hover" override setting (SKILL.md §4.2).');
    }
    if (sectionSettingIds.has('banner_hover') && !/\bdata-(?:hover|banner-hover-override)\b/.test(markup)) {
      fail(sec.relPath, 'Section declares "banner_hover" setting without wiring data-hover / data-banner-hover-override in markup.');
    }
  }

  if (rules.forbidDuplicateSectionWrapper !== false) {
    if (
      /^\s*<section\b/i.test(markup.trim()) ||
      /<(?:section|div|aside|header|footer|article|nav)\b[^>]*\bid\s*=\s*["'](?:os|shopify)-section-\{\{\s*section\.id\s*\}\}["']/i.test(markup)
    ) {
      fail(sec.relPath, 'Section must NOT wrap itself in outer <section> or id="os-section-{{ section.id }}" (themeRenderer renders wrapper from schema.tag/class).');
    }
  }

  if (blocks.length > 0 && /\bsection\.blocks\b/.test(markup) && !/\bblock\.shopify_attributes\b/.test(markup)) {
    fail(sec.relPath, 'Section iterates section.blocks without emitting {{ block.shopify_attributes }} on block items.');
  }

  // Dead & Ghost Settings Check (Schema <-> Liquid bidirectional parity)
  const usedSectionIds = collectSettingRefs(markup, 'section', liquidByRelPath);
  for (const st of settings) {
    if (st?.type === 'image_point' && st.x_id) usedSectionIds.add(st.x_id);
  }
  const usedBlockIds = collectSettingRefs(markup, 'block', liquidByRelPath);
  for (const blk of blocks) {
    for (const bs of (blk.settings || [])) {
      if (bs?.type === 'image_point' && bs.x_id) usedBlockIds.add(bs.x_id);
    }
  }

  if (rules.forbidDeadSectionSettings !== false) {
    for (const id of sectionSettingIds) {
      if (!usedSectionIds.has(id)) {
        fail(sec.relPath, `Dead section setting "${id}": declared in {% schema %} but never read via section.settings.${id} in markup.`);
      }
    }
    for (const [bType, blkIds] of blockSettingIdsByType.entries()) {
      for (const id of blkIds) {
        if (!usedBlockIds.has(id)) {
          fail(sec.relPath, `Dead block setting "${bType}.${id}": declared in {% schema %} but never read via block.settings.${id} in markup.`);
        }
      }
    }
  }

  if (rules.forbidGhostSectionSettings !== false) {
    for (const usedId of usedSectionIds) {
      if (!sectionSettingIds.has(usedId)) {
        fail(sec.relPath, `Ghost section setting "section.settings.${usedId}": used in markup but missing from {% schema %}.`);
      }
    }
    for (const usedBId of usedBlockIds) {
      if (!allBlockSettingIds.has(usedBId)) {
        fail(sec.relPath, `Ghost block setting "block.settings.${usedBId}": used in markup but missing from all schema.blocks.`);
      }
    }
  }

  // Preset integrity against this section's own schema
  if (rules.requireUniqueValidSchemaFields !== false && Array.isArray(schema.presets)) {
    for (const preset of schema.presets) {
      validateJsonInstance(
        sec.relPath,
        `preset "${preset?.name || '?'}"`,
        { type: secType, settings: preset?.settings, blocks: preset?.blocks },
        schemasByType,
      );
    }
  }
}

// 1b. Validate templates/**/*.json & sections/*.json against live section schemas
let verifiedJsonCount = 0;
if (rules.validateTemplateAndGroupJson !== false) {
  const jsonFiles = [...readJsonFilesRecursive('templates'), ...readJsonFilesRecursive('sections')];
  for (const jf of jsonFiles) {
    let parsed;
    try {
      parsed = JSON.parse(jf.content);
    } catch (err) {
      fail(jf.relPath, `Invalid JSON: ${err.message}`);
      continue;
    }
    verifiedJsonCount++;
    for (const [instKey, inst] of Object.entries(parsed.sections || {})) {
      validateJsonInstance(jf.relPath, `sections.${instKey}`, inst, schemasByType);
    }
  }
}

// 2. Check Liquid condition parentheses on layout, snippets, templates too
for (const file of [...layoutFiles, ...snippetFiles, ...templateFiles]) {
  if (rules.forbidParenthesesInLiquidConditions !== false) {
    checkLiquidConditionParentheses(file.relPath, file.content);
  }
}

// 2b. A language <select> only works inside a localization form: core JS calls
// `select.form.submit()` and the server reads `locale_code` and `return_to`.
for (const file of [...layoutFiles, ...sectionFiles, ...snippetFiles]) {
  const code = file.content.replace(/\{%-?\s*(comment|schema)\b[\s\S]*?\{%-?\s*end\1\s*-?%\}/g, '');
  const forms = code.match(/\{%-?\s*form\s+['"]localization['"][\s\S]*?\{%-?\s*endform|<form\b[^>]*action=['"]\/localization['"][\s\S]*?<\/form>/g) || [];
  // Each character has one way to match (liquid tag, lone brace, plain), so no backtracking blow-up.
  const selects = code.match(/<select\b(?:\{%[\s\S]*?%\}|\{\{[\s\S]*?\}\}|\{(?![%{])|[^>{])*>/g) || [];
  for (const tag of selects.filter((t) => /\bdata-locale-select\b/.test(t))) {
    const form = forms.find((f) => f.includes(tag));
    if (!form) fail(file.relPath, "Language switcher is dead: put <select data-locale-select> inside {% form 'localization' %}.");
    else if (!/name=['"]return_to['"]/.test(form)) fail(file.relPath, 'Language switcher form needs a hidden input name="return_to".');
    if (!/\bname=['"]locale_code['"]/.test(tag)) fail(file.relPath, 'Language <select> needs name="locale_code".');
  }
}

// 3. Enforce per-file contracts from section-contracts.json
let verifiedContractCount = 0;
for (const [relPath, contract] of Object.entries(fileContracts)) {
  const entry = liquidByRelPath.get(relPath);
  if (!entry) {
    fail(relPath, 'Contract references missing file.');
    continue;
  }
  verifiedContractCount++;
  const markup = stripJsonAndComments(entry.content);

  // Every block type is coded, whether or not the shipped template uses it. A fork may not keep the stub.
  for (const type of contract.requiredBlocks || []) {
    const schema = entry.content.match(/\{%-?\s*schema\s*-?%\}([\s\S]*?)\{%-?\s*endschema/);
    if (!schema || !JSON.parse(schema[1]).blocks?.some((b) => b.type === type)) {
      fail(relPath, `Missing block type "${type}" in {% schema %}.`);
    }
    if (freeTheme || contract.requiredBlocks.length < 2) continue;
    const handled = new RegExp(`(\\{%-?\\s*when\\b[^%]*|block\\.type\\s*==\\s*)['"]${type}['"]`);
    // One type may be the `else` branch once every other type is tested by name.
    const viaElse = /\{%-?\s*else\b/.test(markup) && contract.requiredBlocks.length === 2
      && contract.requiredBlocks.some((t) => t !== type && new RegExp(`(==|when)\\s*['"]${t}['"]`).test(markup));
    if (!handled.test(markup) && !viaElse) fail(relPath, `Block "${type}" is declared but never rendered (when / block.type ==).`);
    if (manifest.theme !== 'skeleton' && markup.includes(`data-contract-block="${type}"`)) {
      fail(relPath, `Block "${type}" is still the skeleton stub: write its markup.`);
    }
  }

  for (const tag of contract.requiredElements || []) {
    const tagRe = new RegExp(`<${tag}\\b`, 'i');
    if (!tagRe.test(markup)) {
      fail(relPath, `Missing required custom element <${tag}>.`);
    }
  }

  for (const attr of contract.requiredDataAttrs || []) {
    const attrRe = new RegExp(`\\b${attr}(?=[=\\s>{])`);
    if (!attrRe.test(markup)) {
      fail(relPath, `Missing required W3C attribute "${attr}".`);
    }
  }

  for (const varName of contract.requiredVariables || []) {
    const varRe = new RegExp(`\\b${varName}\\b`);
    if (!varRe.test(markup)) {
      fail(relPath, `Missing required Liquid variable/reference "${varName}".`);
    }
  }

  if ((contract.requiredSchemaSettings && contract.requiredSchemaSettings.length > 0) || contract.requiredBlockSettings) {
    const sm = entry.content.match(/\{%-?\s*schema\s*-?%\}([\s\S]*?)\{%-?\s*endschema\s*-?%\}/);
    if (!sm) {
      fail(relPath, 'Contract requires schema settings but {% schema %} is missing.');
      continue;
    }
    try {
      const schema = JSON.parse(sm[1]);
      const settingIds = new Set((schema.settings || []).map((s) => s.id).filter(Boolean));
      for (const reqId of contract.requiredSchemaSettings || []) {
        if (freeTheme && isPresentationSettingId(reqId)) continue;
        if (!settingIds.has(reqId)) {
          fail(relPath, `Schema missing required setting "${reqId}".`);
        }
      }

      if (contract.requiredBlockSettings) {
        const blocksByType = new Map((schema.blocks || []).map((b) => [b.type, b]));
        for (const [bType, bSettingIds] of Object.entries(contract.requiredBlockSettings)) {
          const blk = blocksByType.get(bType);
          if (!blk) {
            fail(relPath, `Schema missing required block type "${bType}".`);
            continue;
          }
          const blkIds = new Set((blk.settings || []).map((s) => s.id).filter(Boolean));
          for (const reqBId of bSettingIds) {
            if (freeTheme && isPresentationSettingId(reqBId)) continue;
            if (!blkIds.has(reqBId)) {
              fail(relPath, `Block "${bType}" schema missing required setting "${reqBId}".`);
            }
          }
        }
      }
    } catch {
      // Schema JSON syntax already flagged above
    }
  }
}

// 4. Reverse JS -> Liquid Hook Audit: every [data-*] selector queried in assets JS must exist in Liquid
const assetsDir = path.join(themeDir, 'assets');
const combinedMarkup = allLiquidFiles.map((f) => stripJsonAndComments(f.content)).join('\n');
const allStaticLiquidAttrs = new Set([...combinedMarkup.matchAll(/\bdata-[a-z0-9-]+/g)].map((m) => m[0]));

const jsFiles = fs.existsSync(assetsDir)
  ? fs
      .readdirSync(assetsDir)
      .filter((f) => (f.startsWith('plugin-') || f === 'customer-chat.js') && f.endsWith('.js'))
      .sort()
  : [];

const queriedJsHooks = new Set();
const allowedApiPrefixes = Array.isArray(manifest.allowedApiPrefixes) ? manifest.allowedApiPrefixes : [];
let checkedApiCalls = 0;

for (const jf of jsFiles) {
  const jsSrc = fs.readFileSync(path.join(assetsDir, jf), 'utf8');
  for (const dm of jsSrc.matchAll(/(?:querySelectorAll|querySelector|closest|matches)\(\s*(['"`])([\s\S]*?)\1/g)) {
    const sel = dm[2].trim();
    if (/(?:^|[\s,>])\.[a-zA-Z_-]/.test(sel)) {
      const msg = `JS file assets/${jf} queries CSS class selector "${sel}" instead of a pure W3C [data-*] or custom element hook.`;
      if (strictMode) fail(`assets/${jf}`, msg);
      else warn(`assets/${jf}`, msg);
    }
  }
  for (const m of jsSrc.matchAll(/\[([a-z0-9-]*data-[a-z0-9-]+|data-[a-z0-9-]+)(?:[~|^$*=]|\])/g)) {
    const attr = m[1];
    if (!attr.startsWith('data-')) continue;
    queriedJsHooks.add(attr);
    if (!allStaticLiquidAttrs.has(attr) && !runtimeDynamic.has(attr)) {
      const msg = `JS file assets/${jf} queries selector "[${attr}]" which is missing from all Liquid templates/sections/snippets (add it back or mark in runtimeDynamicDataAttrs).`;
      if (strictMode) fail(`assets/${jf}`, msg);
      else warn(`assets/${jf}`, msg);
    }
  }

  if (allowedApiPrefixes.length > 0) {
    for (const m of jsSrc.matchAll(/(?:fetch|requestJson)\(\s*['"`](\/(?:api|cart)\/[^'"`?${\s]+|\/api\/cart|\/cart\.(?:js|json)|\/contact|\/localization|\/search\/suggest|\/recommendations\/products|\/products\/[^'"`?${\s]+\/reviews)/g)) {
      const apiPath = m[1];
      checkedApiCalls++;
      const ok = allowedApiPrefixes.some((p) => apiPath === p || apiPath.startsWith(p));
      if (!ok) {
        const msg = `JS file assets/${jf} calls unverified endpoint "${apiPath}" not listed in section-contracts.json -> allowedApiPrefixes.`;
        if (strictMode) fail(`assets/${jf}`, msg);
        else warn(`assets/${jf}`, msg);
      }
    }
  }
}

if (warnings.length > 0) {
  console.warn(`\n⚠️  Theme Contract Warnings (${warnings.length}):`);
  for (const w of warnings) {
    console.warn(`   - [${w.file}] ${w.msg}`);
  }
}

if (errors.length > 0) {
  console.error(`\n❌ THEME CONTRACT VIOLATIONS DETECTED (${errors.length}):\n`);
  for (const e of errors) {
    console.error(`   • [${e.file}] ${e.msg}`);
  }
  console.error(`\n👉 Fix the missing W3C data-* attributes, schema settings, or Liquid syntax before committing.\n`);
  process.exit(1);
}

console.log(
  `✅ Theme Contracts OK (${sectionFiles.length} sections, ${totalSectionSettings} section settings, ${totalBlockSettings} block settings, ${verifiedJsonCount} template/group JSONs, ${verifiedContractCount} file contracts, ${queriedJsHooks.size} JS data-* hooks, ${checkedApiCalls} JS API calls verified cleanly).`,
);
process.exit(0);
