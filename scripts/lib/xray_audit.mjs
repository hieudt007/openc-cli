/**
 * VENDORED from web-base `scripts/lib/xray_audit.mjs`
 * (hieudt007/web-base, master b10cc93b69c18fd6d756f49759f3e77ed698c971, blob 7c346fec554a8c6de531596305981a915abe08c2). Fetched 2026-12-10 via GitHub MCP.
 * Copied verbatim except this header and the import rewires noted below.
 * Standalone (node only). Imported by scripts/xray_theme_sections.mjs.
 * See src/vendor/README.md.
 */
/**
 * Audit bổ sung cho xray_theme_sections.mjs:
 *  - auditSectionCss: CSS riêng section có id theo instance / biến CSS chỉ khai trong CSS / scope class lệch.
 *  - auditPrint: {{ }} in dữ liệu chưa escape (theo kiểu setting và theo nguồn dữ liệu).
 */
import fs from 'node:fs';
import path from 'node:path';

const ESC_SETTING_TYPES = new Set(['text', 'textarea', 'url', 'color', 'select', 'range', 'number', 'radio']);
const RAW_SETTING_TYPES = new Set(['richtext', 'inline_richtext', 'html']);
const DATA_PREFIX = /^(product|prod|variant|cur_variant|option|value|article|related|result|collection|col|item|item_key|hp|link|child|grand|paginate|part|cart|search|customer|shop|request|routes|page|blog)\b/;
const RAW_FIELD = /(\.description|\.content|\.body|\.excerpt|shopify_attributes)\b/;
const INSTANCE_ID = /template--\d{6,}|(?:image|advanced|slide|menu|collection|hotspot|question|logo|column)_[A-Za-z0-9]{5,}|[._-][a-z0-9]*_[A-Za-z0-9]{6}\b/;
const SCHEMA_RE = /\{%-?\s*schema\s*-?%\}([\s\S]*?)\{%-?\s*endschema\s*-?%\}/;

export function parseSchemaFull(raw) {
  const m = raw.match(SCHEMA_RE);
  if (!m) return null;
  try { return JSON.parse(m[1]); } catch { return null; }
}

export function auditSectionCss(assetsDir, name, raw) {
  const cssPath = path.join(assetsDir, 'section-' + name + '.css');
  if (!fs.existsSync(cssPath)) return null;
  const css = fs.readFileSync(cssPath, 'utf8');
  const selectors = (css.match(/[^{}]*\{/g) || []).map((x) => x.replace(/\/\*[\s\S]*?\*\//g, '').trim());
  const instanceSelectors = [...new Set(selectors.filter((x) => INSTANCE_ID.test(x)))].slice(0, 10);
  const declaredVars = [...new Set([...css.matchAll(/(--[a-z0-9-]+)\s*:/gi)].map((m) => m[1]))];
  const varsOnlyInCss = declaredVars.filter((v) => !raw.includes(v));
  const scopeClasses = [...new Set([...css.matchAll(/:where\(\.([a-z0-9_-]+)\)/gi)].map((m) => m[1]))];
  const schema = parseSchemaFull(raw);
  const scopeMismatch = scopeClasses.filter((c) => !(schema && schema.class === c) && !raw.includes(c));
  return { bytes: css.length, instanceSelectors, varsOnlyInCss, scopeMismatch };
}

export function auditPrint(raw) {
  const schema = parseSchemaFull(raw);
  const all = schema ? [...(schema.settings || []), ...(schema.blocks || []).flatMap((b) => b.settings || [])] : [];
  const typeById = {};
  for (const st of all) if (st.id) (typeById[st.id] ??= new Set()).add(st.type);
  const body = raw.includes('{% schema %}') ? raw.slice(0, raw.indexOf('{% schema %}')) : raw;
  const unescapedSettings = [];
  const unescapedData = [];
  for (const mm of body.matchAll(/\{\{-?\s*([^}]*?)\s*-?\}\}/g)) {
    const inner = mm[1];
    if (/\|\s*(escape|json|stylesheet_tag|asset_url|raw)\b/.test(inner)) continue;
    const first = inner.split('|')[0].trim();
    const sm = first.match(/^(?:section\.settings|block\.settings|s|b)\.([A-Za-z0-9_]+)$/);
    if (sm) {
      const ts = typeById[sm[1]] || new Set();
      if ([...ts].some((t) => ESC_SETTING_TYPES.has(t)) && ![...ts].some((t) => RAW_SETTING_TYPES.has(t))) {
        unescapedSettings.push(sm[1] + ' (' + [...ts].join('/') + ')');
      }
      continue;
    }
    if (DATA_PREFIX.test(first) && !RAW_FIELD.test(first)) unescapedData.push(first);
  }
  const settingTypes = Object.fromEntries(Object.entries(typeById).map(([id, ts]) => [id, [...ts]]));
  return { unescapedSettings: [...new Set(unescapedSettings)], unescapedData: [...new Set(unescapedData)].slice(0, 15), settingTypes };
}

const STYLE_ONLY_ID_RE = /^(color_scheme|color_background|color_text|color_accent|padding_top|padding_bottom|padding_left|padding_right|margin_top|margin_bottom|section_padding_top|section_padding_bottom|container|container_width|custom_class|custom_id|animations|animation|enable_animation|divider|show_divider)$/i;
const STYLE_ONLY_TYPE_RE = /^(color|color_scheme|range|header|paragraph)$/;
const DOMAIN_LOOP_RE = /\b(collection\.products|collections\[|blog\.articles|blogs\[|product\.variants|product\.media|product\.images|cart\.items|search\.results|recommendations\.products|linklists\[|\.links)\b/;

export function auditSchemaQuality(raw) {
  const schema = parseSchemaFull(raw);
  const body = raw.includes('{% schema %}') ? raw.slice(0, raw.indexOf('{% schema %}')) : raw;
  const fakeBlockSettings = [];
  let cssOnlySettings = false;

  if (schema) {
    const settings = Array.isArray(schema.settings) ? schema.settings : [];
    const blocks = Array.isArray(schema.blocks) ? schema.blocks : [];

    // 1. Detect >= 3 numbered sibling settings in section.settings (e.g. heading_1, heading_2, heading_3)
    const groups = new Map();
    for (const st of settings) {
      if (!st || !st.id) continue;
      if (st.type === 'header' || st.type === 'paragraph') continue;
      const m = st.id.match(/^([a-z][a-z0-9_]*?)_([1-9]\d?)(?:_[a-z0-9_]+)?$/i);
      if (m) {
        const key = m[1].toLowerCase();
        if (!groups.has(key)) groups.set(key, new Set());
        groups.get(key).add(st.id);
      }
    }
    for (const [prefix, ids] of groups.entries()) {
      if (ids.size >= 3 && !/^icon$/.test(prefix)) {
        fakeBlockSettings.push(`${prefix}_1..N (${ids.size} items)`);
      }
    }

    // 2. Detect sections that only expose styling/padding controls while body holds static content
    const inputSettings = settings.filter((st) => st && st.id && st.type !== 'header' && st.type !== 'paragraph');
    if (inputSettings.length > 0 && blocks.length === 0 && !DOMAIN_LOOP_RE.test(body)) {
      const hasContentControl = inputSettings.some((st) => {
        if (['text', 'textarea', 'richtext', 'inline_richtext', 'image_picker', 'url', 'product', 'collection', 'link_list', 'blog', 'article', 'page', 'video', 'video_url'].includes(st.type)) {
          return true;
        }
        return !STYLE_ONLY_ID_RE.test(st.id) && !STYLE_ONLY_TYPE_RE.test(st.type || '');
      });
      const hasVisibleContent = /<(?:h[1-6]|img|p|a|video)\b/i.test(body);
      if (!hasContentControl && hasVisibleContent) {
        cssOnlySettings = true;
      }
    }
  }

  // 3. Distinguish OS 2.0 onboarding placeholders (placeholder_svg_tag / placeholder_image / Example product title) from fake hardcoded brand data
  const usesPlaceholderSvg = /placeholder_svg_tag|\bplaceholder_image\b|Example product title/i.test(body) || /['"]onboarding\.[^'"]+['"]\s*\|\s*t\b/.test(body);
  const staticFakeElse = [];
  for (const mm of body.matchAll(/\{%-?\s*else\s*-?%\}([\s\S]*?)(?:\{%-?\s*(?:endif|elsif|when|else)\b)/g)) {
    const branch = mm[1];
    if (/placeholder_svg_tag|\bplaceholder_image\b|Example product title|onboarding\./i.test(branch)) continue;
    const hasFakeMediaOrUrl =
      /(?:themes\/assets\/|\|\s*asset_url)/.test(branch) && /<img\b/i.test(branch);
    const hasFakeHardcodedRoute = /href=["']\/(?:products|collections|blogs|pages)\/[a-z0-9_-]+/i.test(branch);
    if (hasFakeMediaOrUrl || hasFakeHardcodedRoute) {
      staticFakeElse.push(branch.replace(/\s+/g, ' ').trim().slice(0, 90));
    }
  }

  // 4. Detect self-wrapping <section|div|aside|header|footer id="os-section-{{ section.id }}"> (themeRenderer already provides the single outer wrapper from schema.tag/schema.class)
  const duplicateSectionWrapper = /<(section|div|aside|header|footer|article|nav)\b[^>]*\bid\s*=\s*["'](?:os|shopify)-section-\{\{\s*section\.id\s*\}\}["']/i.test(body);

  return {
    fakeBlockSettings,
    cssOnlySettings,
    usesPlaceholderSvg,
    staticFakeElse: staticFakeElse.slice(0, 5),
    duplicateSectionWrapper,
  };
}
