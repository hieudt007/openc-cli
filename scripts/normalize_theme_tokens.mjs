/**
 * VENDORED from web-base `scripts/normalize_theme_tokens.mjs`
 * (hieudt007/web-base, master b10cc93b69c18fd6d756f49759f3e77ed698c971, blob c134f34a6a69d1d93b99d7ddb5db183b5a117abb). Fetched 2026-12-10 via GitHub MCP.
 * Copied verbatim except this header and the import rewires noted below.
 * Standalone except npm dep postcss.
 * See src/vendor/README.md.
 */
/**
 * NORMALIZE_THEME_TOKENS.MJS
 * Stage 3B/3C CSS Variable Renamer & Design Token Normalizer (AST-backed via postcss).
 *
 * Capabilities:
 *   1. --var-prefix <newPrefix> [--old-var-prefix <old>]: Synchronously renames CSS custom properties
 *      across assets/*.css, inline <style>, Liquid style="...", and JS getPropertyValue/setProperty/removeProperty.
 *      Protects system/library tokens (--swiper-*, --pswp-*, --os-*, --color*, --font*, --tw-*).
 *   2. --normalize-spacing: Rounds standalone static px (>= 8px) in padding/margin/gap props to 4px grid.
 *   3. --normalize-radius: Replaces static single border-radius values with var(--os-radius-*, fallback) tokens.
 *   4. --normalize-motion: Normalizes static cubic-bezier(...) and transition durations (>= 80ms) to motion tokens.
 *   5. --all: Enables --normalize-spacing + --normalize-radius + --normalize-motion together.
 *   6. --inject-tokens: Idempotently adds :root OS token definitions into snippets/theme-variables.liquid.
 *
 * Usage:
 *   node scripts/normalize_theme_tokens.mjs themes/_system/<slug> --var-prefix "--jn-" --dry-run
 *   node scripts/normalize_theme_tokens.mjs themes/_system/<slug> --var-prefix "--jn-" --all --inject-tokens --apply
 */
import fs from 'node:fs';
import path from 'node:path';
import postcss from 'postcss';

const VALUE_FLAGS = new Set(['var-prefix', 'old-var-prefix', 'var-map']);

function parseArgs() {
  const positionals = [];
  const flags = {};
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) {
      positionals.push(a);
      continue;
    }
    const eq = a.indexOf('=');
    if (eq !== -1) {
      flags[a.slice(2, eq)] = a.slice(eq + 1);
    } else {
      const key = a.slice(2);
      if (VALUE_FLAGS.has(key) && argv[i + 1] !== undefined) {
        flags[key] = argv[++i];
      } else if (argv[i + 1] && !argv[i + 1].startsWith('--')) {
        flags[key] = argv[++i];
      } else {
        flags[key] = true;
      }
    }
  }
  return { themeDir: positionals[0] || '', flags };
}

const PROTECTED_VAR_RE = /^--(os-|swiper-|pswp-|tw-|color|type|font|aspect-|page-width|btn-|card-|duration-|ease-)/i;

const SPACING_PROPS_RE = /^(padding(?:-(?:top|right|bottom|left|block|inline|block-start|block-end|inline-start|inline-end))?|margin(?:-(?:top|right|bottom|left|block|inline|block-start|block-end|inline-start|inline-end))?|gap|row-gap|column-gap)$/i;

function walkFiles(dir, extFilter) {
  if (!fs.existsSync(dir)) return [];
  const res = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) res.push(...walkFiles(p, extFilter));
    else if (extFilter(p)) res.push(p);
  }
  return res;
}

function normalizePrefix(raw) {
  if (!raw) return '';
  let p = String(raw).trim();
  if (!p.startsWith('--')) p = '--' + p.replace(/^-+/, '');
  if (!p.endsWith('-') && !p.endsWith('_')) p += '-';
  return p;
}

function collectVarsFromCss(cssText) {
  const vars = new Set();
  const root = postcss.parse(cssText);
  root.walkDecls((decl) => {
    if (decl.prop.startsWith('--')) vars.add(decl.prop);
    for (const m of decl.value.matchAll(/var\(\s*(--[A-Za-z0-9_-]+)/g)) {
      vars.add(m[1]);
    }
  });
  return vars;
}

function collectVarsFromLiquid(liquidText) {
  const staticVars = new Set();
  const dynamicVarPrefixes = new Set();

  for (const m of liquidText.matchAll(/style\s*=\s*(["'])([\s\S]*?)\1/gi)) {
    const body = m[2];
    for (const dm of body.matchAll(/(--[A-Za-z0-9_-]+)(?=\s*\{\{)/g)) {
      dynamicVarPrefixes.add(dm[1]);
    }
    const clean = body.replace(/\{\{[\s\S]*?\}\}|\{%[\s\S]*?%\}/g, '');
    for (const vm of clean.matchAll(/(--[A-Za-z0-9_-]+)\s*:/g)) staticVars.add(vm[1]);
    for (const vm of clean.matchAll(/var\(\s*(--[A-Za-z0-9_-]+)/g)) staticVars.add(vm[1]);
  }
  for (const sm of liquidText.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
    const css = sm[1];
    for (const dm of css.matchAll(/(--[A-Za-z0-9_-]+)(?=\s*\{\{)/g)) {
      dynamicVarPrefixes.add(dm[1]);
    }
    const clean = css.replace(/\{\{[\s\S]*?\}\}|\{%[\s\S]*?%\}/g, '0');
    for (const vm of clean.matchAll(/(--[A-Za-z0-9_-]+)\s*:/g)) staticVars.add(vm[1]);
    for (const vm of clean.matchAll(/var\(\s*(--[A-Za-z0-9_-]+)/g)) staticVars.add(vm[1]);
  }
  return { staticVars, dynamicVarPrefixes };
}

function collectVarsFromJs(jsText) {
  const jsVars = new Set();
  const dynamicJsVarPrefixes = new Set();
  const propCallRe = /\b(?:getPropertyValue|setProperty|removeProperty)\(\s*(["'])((?:\\.|(?!\1)[^\\])*)\1/g;
  for (const m of jsText.matchAll(propCallRe)) {
    if (m[2].startsWith('--')) jsVars.add(m[2]);
  }
  for (const m of jsText.matchAll(/\b(?:getPropertyValue|setProperty|removeProperty)\(\s*`(--[A-Za-z0-9_-]*)\$\{/g)) {
    dynamicJsVarPrefixes.add(m[1]);
  }
  return { jsVars, dynamicJsVarPrefixes };
}

function roundTo4pxSpacingValue(val) {
  if (/var\(|calc\(|clamp\(|min\(|max\(/i.test(val)) return { val, changed: false };
  let changed = false;
  const next = val.replace(/(^|\s)(-?\d+(?:\.\d+)?)px(?=\s|$)/g, (full, pre, numStr) => {
    const n = parseFloat(numStr);
    const abs = Math.abs(n);
    if (abs < 8) return full; // Keep 0, 1px, 2px, 4px, 6px micro details intact
    const rounded = Math.round(n / 4) * 4;
    if (rounded === n) return full;
    changed = true;
    return `${pre}${rounded}px`;
  });
  return { val: next, changed };
}

function normalizeRadiusValue(val) {
  const trimmed = val.trim();
  if (/var\(|calc\(|!important/i.test(trimmed)) return { val, changed: false };
  const m = trimmed.match(/^(\d+(?:\.\d+)?)px$/);
  if (!m) return { val, changed: false };
  const n = parseFloat(m[1]);
  if (n === 0) return { val, changed: false };
  if (n <= 6) return { val: `var(--os-radius-sm, ${n}px)`, changed: true };
  if (n <= 12) return { val: `var(--os-radius-md, ${n}px)`, changed: true };
  if (n <= 40) return { val: `var(--os-radius-lg, ${n}px)`, changed: true };
  return { val: `var(--os-radius-pill, ${n}px)`, changed: true };
}

function mapDurationMs(rawNum, unit) {
  const ms = unit.toLowerCase() === 's' ? rawNum * 1000 : rawNum;
  if (ms < 80) return null; // preserve 0s/0ms instant resets
  if (ms <= 220) return 'var(--os-t-fast, 180ms)';
  if (ms <= 450) return 'var(--os-t-base, 280ms)';
  return 'var(--os-t-slow, 450ms)';
}

function normalizeMotionDecl(prop, val) {
  if (/var\(/i.test(val)) return { val, changed: false };
  let next = val;
  let changed = false;

  if (/^transition-timing-function$/i.test(prop) || /^transition$/i.test(prop)) {
    const r = next.replace(/cubic-bezier\([^)]+\)/gi, 'var(--os-ease-standard, cubic-bezier(0.22, 1, 0.36, 1))');
    if (r !== next) {
      next = r;
      changed = true;
    }
  }
  if (/^transition-duration$/i.test(prop)) {
    const m = next.trim().match(/^(\d+(?:\.\d+)?)(ms|s)$/i);
    if (m) {
      const mapped = mapDurationMs(parseFloat(m[1]), m[2]);
      if (mapped) {
        next = mapped;
        changed = true;
      }
    }
  } else if (/^transition$/i.test(prop)) {
    // Only normalize standalone durations NOT adjacent to delay if single duration token before timing/end
    const parts = next.split(',');
    const mappedParts = parts.map((seg) => {
      const durMatches = [...seg.matchAll(/(?:^|\s)(\d+(?:\.\d+)?)(ms|s)(?=\s|$)/gi)];
      if (durMatches.length === 1) {
        const dm = durMatches[0];
        const mapped = mapDurationMs(parseFloat(dm[1]), dm[2]);
        if (mapped) {
          changed = true;
          return seg.replace(dm[0], (dm[0].startsWith(' ') ? ' ' : '') + mapped);
        }
      }
      return seg;
    });
    if (changed) next = mappedParts.join(',');
  }

  return { val: next, changed };
}

function transformCssPostcss(cssText, varMap, opts) {
  const root = postcss.parse(cssText);
  const counts = { vars: 0, spacing: 0, radius: 0, motion: 0 };

  root.walkDecls((decl) => {
    if (varMap.size > 0) {
      if (decl.prop.startsWith('--') && varMap.has(decl.prop)) {
        decl.prop = varMap.get(decl.prop);
        counts.vars++;
      }
      const nextVal = decl.value.replace(/var\(\s*(--[A-Za-z0-9_-]+)/g, (m, v) => {
        if (varMap.has(v)) {
          counts.vars++;
          return `var(${varMap.get(v)}`;
        }
        return m;
      });
      if (nextVal !== decl.value) decl.value = nextVal;
    }

    if (opts.normalizeSpacing && SPACING_PROPS_RE.test(decl.prop)) {
      const r = roundTo4pxSpacingValue(decl.value);
      if (r.changed) {
        decl.value = r.val;
        counts.spacing++;
      }
    }
    if (opts.normalizeRadius && /^border-radius$/i.test(decl.prop)) {
      const r = normalizeRadiusValue(decl.value);
      if (r.changed) {
        decl.value = r.val;
        counts.radius++;
      }
    }
    if (opts.normalizeMotion && /^transition(?:-(?:duration|timing-function))?$/i.test(decl.prop)) {
      const r = normalizeMotionDecl(decl.prop, decl.value);
      if (r.changed) {
        decl.value = r.val;
        counts.motion++;
      }
    }
  });

  return { css: root.toString(), counts, total: counts.vars + counts.spacing + counts.radius + counts.motion };
}

function rewriteLiquidVars(liquidSource, varMap) {
  if (varMap.size === 0) return { out: liquidSource, count: 0 };
  let count = 0;

  const replaceVarsInCssSnippet = (snippet) => {
    // Only rewrite exact var names NOT followed directly by {{ (dynamic interpolation)
    let res = snippet.replace(/(--[A-Za-z0-9_-]+)(?=\s*:)(?!\s*\{\{)/g, (m, v) => {
      if (varMap.has(v)) {
        count++;
        return varMap.get(v);
      }
      return m;
    });
    res = res.replace(/var\(\s*(--[A-Za-z0-9_-]+)/g, (m, v) => {
      if (varMap.has(v)) {
        count++;
        return `var(${varMap.get(v)}`;
      }
      return m;
    });
    return res;
  };

  let out = liquidSource.replace(/(\bstyle\s*=\s*)(["'])((?:(?!\2)[\s\S])*?)\2/gi, (full, head, q, body) => {
    const next = replaceVarsInCssSnippet(body);
    return next !== body ? `${head}${q}${next}${q}` : full;
  });

  out = out.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (full, open, body, close) => {
    const next = replaceVarsInCssSnippet(body);
    return next !== body ? `${open}${next}${close}` : full;
  });

  return { out, count };
}

function rewriteJsVars(jsSource, varMap) {
  if (varMap.size === 0) return { out: jsSource, count: 0 };
  let count = 0;
  const re = /(\b(?:getPropertyValue|setProperty|removeProperty)\(\s*)(["'])(--[A-Za-z0-9_-]+)\2/g;
  const out = jsSource.replace(re, (full, head, q, v) => {
    if (varMap.has(v)) {
      count++;
      return `${head}${q}${varMap.get(v)}${q}`;
    }
    return full;
  });
  return { out, count };
}

const TOKENS_BLOCK_START = '/* === OS-THEME-TOKENS:START === */';
const TOKENS_BLOCK_END = '/* === OS-THEME-TOKENS:END === */';

function injectTokensIntoThemeVariables(absTheme) {
  const tvPath = path.join(absTheme, 'snippets', 'theme-variables.liquid');
  const block = `${TOKENS_BLOCK_START}
  :root {
    --os-radius-sm: {{ settings.radius_sm | default: 6 | escape }}px;
    --os-radius-md: {{ settings.radius_md | default: 10 | escape }}px;
    --os-radius-lg: {{ settings.radius_lg | default: 16 | escape }}px;
    --os-radius-pill: 9999px;
    --os-ease-standard: cubic-bezier(0.22, 1, 0.36, 1);
    --os-t-fast: 180ms;
    --os-t-base: 280ms;
    --os-t-slow: 450ms;
  }
${TOKENS_BLOCK_END}`;

  if (!fs.existsSync(tvPath)) {
    fs.mkdirSync(path.dirname(tvPath), { recursive: true });
    fs.writeFileSync(tvPath, `<style data-os-theme-tokens>\n${block}\n</style>\n`, 'utf8');
    return 'created';
  }
  let raw = fs.readFileSync(tvPath, 'utf8');
  if (raw.includes(TOKENS_BLOCK_START) && raw.includes(TOKENS_BLOCK_END)) {
    raw = raw.replace(new RegExp(`${TOKENS_BLOCK_START.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s\\S]*?${TOKENS_BLOCK_END.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`), block);
    fs.writeFileSync(tvPath, raw, 'utf8');
    return 'updated';
  }
  const styleCloseIdx = raw.lastIndexOf('</style>');
  if (styleCloseIdx !== -1) {
    raw = raw.slice(0, styleCloseIdx) + `\n${block}\n` + raw.slice(styleCloseIdx);
  } else {
    raw = raw + `\n<style data-os-theme-tokens>\n${block}\n</style>\n`;
  }
  fs.writeFileSync(tvPath, raw, 'utf8');
  return 'appended';
}

function main() {
  const { themeDir, flags } = parseArgs();
  if (!themeDir) {
    console.error('Usage: node scripts/normalize_theme_tokens.mjs <themeDir> [--var-prefix "--os-"] [--old-var-prefix "--fox-"] [--normalize-spacing] [--normalize-radius] [--normalize-motion] [--all] [--inject-tokens] [--apply | --dry-run]');
    process.exit(1);
  }

  const absTheme = path.resolve(themeDir);
  if (!fs.existsSync(absTheme)) throw new Error(`Theme directory not found: ${absTheme}`);

  const apply = Boolean(flags.apply) && !flags['dry-run'];
  const allModes = Boolean(flags.all);
  const opts = {
    normalizeSpacing: allModes || Boolean(flags['normalize-spacing']),
    normalizeRadius: allModes || Boolean(flags['normalize-radius']),
    normalizeMotion: allModes || Boolean(flags['normalize-motion']),
    injectTokens: Boolean(flags['inject-tokens']),
  };
  const newVarPrefix = normalizePrefix(flags['var-prefix'] || '');
  const oldVarPrefix = flags['old-var-prefix'] ? normalizePrefix(flags['old-var-prefix']) : '';

  const cssFiles = walkFiles(path.join(absTheme, 'assets'), (p) => p.endsWith('.css'));
  const jsFiles = walkFiles(path.join(absTheme, 'assets'), (p) => p.endsWith('.js'));
  const liquidFiles = [
    ...walkFiles(path.join(absTheme, 'layout'), (p) => p.endsWith('.liquid')),
    ...walkFiles(path.join(absTheme, 'sections'), (p) => p.endsWith('.liquid')),
    ...walkFiles(path.join(absTheme, 'snippets'), (p) => p.endsWith('.liquid')),
  ];

  // Collect custom properties across all 3 layers
  const allCssVars = new Set();
  for (const f of cssFiles) {
    collectVarsFromCss(fs.readFileSync(f, 'utf8')).forEach((v) => allCssVars.add(v));
  }
  const dynamicVarPrefixes = new Set();
  for (const f of liquidFiles) {
    const raw = fs.readFileSync(f, 'utf8');
    const { staticVars, dynamicVarPrefixes: dyn } = collectVarsFromLiquid(raw);
    staticVars.forEach((v) => allCssVars.add(v));
    dyn.forEach((p) => dynamicVarPrefixes.add(p));
    for (const sm of raw.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
      const { jsVars, dynamicJsVarPrefixes } = collectVarsFromJs(sm[1]);
      jsVars.forEach((v) => allCssVars.add(v));
      dynamicJsVarPrefixes.forEach((p) => dynamicVarPrefixes.add(p));
    }
  }
  for (const f of jsFiles) {
    const { jsVars, dynamicJsVarPrefixes } = collectVarsFromJs(fs.readFileSync(f, 'utf8'));
    jsVars.forEach((v) => allCssVars.add(v));
    dynamicJsVarPrefixes.forEach((p) => dynamicVarPrefixes.add(p));
  }

  const varMap = new Map();
  const protectedSkipped = [];
  const dynamicSkipped = [];

  if (flags['var-map']) {
    const m = JSON.parse(fs.readFileSync(path.resolve(String(flags['var-map'])), 'utf8'));
    for (const [k, v] of Object.entries(m)) if (k.startsWith('--') && v.startsWith('--') && k !== v) varMap.set(k, v);
  } else if (newVarPrefix) {
    for (const v of allCssVars) {
      if (oldVarPrefix && !v.startsWith(oldVarPrefix)) continue;
      if (PROTECTED_VAR_RE.test(v)) {
        protectedSkipped.push(v);
        continue;
      }
      if ([...dynamicVarPrefixes].some((dp) => v.startsWith(dp))) {
        dynamicSkipped.push(v);
        continue;
      }
      const next = oldVarPrefix
        ? newVarPrefix + v.slice(oldVarPrefix.length)
        : v.startsWith(newVarPrefix) ? v : newVarPrefix + v.slice(2);
      if (next !== v) varMap.set(v, next);
    }
  }

  const summary = {
    mode: apply ? 'APPLY' : 'DRY_RUN',
    varMapCount: varMap.size,
    options: opts,
    totals: { vars: 0, spacing: 0, radius: 0, motion: 0, liquidVars: 0, jsVars: 0 },
    filesModified: [],
    protectedSkippedSample: protectedSkipped.slice(0, 15),
    dynamicSkippedSample: dynamicSkipped.slice(0, 15),
    varSample: Object.fromEntries([...varMap.entries()].slice(0, 20)),
    tokensSnippetAction: null,
  };

  for (const f of cssFiles) {
    const orig = fs.readFileSync(f, 'utf8');
    const res = transformCssPostcss(orig, varMap, opts);
    if (res.total > 0) {
      summary.totals.vars += res.counts.vars;
      summary.totals.spacing += res.counts.spacing;
      summary.totals.radius += res.counts.radius;
      summary.totals.motion += res.counts.motion;
      summary.filesModified.push(path.relative(absTheme, f).replace(/\\/g, '/'));
      if (apply) {
        postcss.parse(res.css);
        fs.writeFileSync(f, res.css, 'utf8');
      }
    }
  }

  for (const f of liquidFiles) {
    let raw = fs.readFileSync(f, 'utf8');
    let fileTouched = false;

    const lv = rewriteLiquidVars(raw, varMap);
    if (lv.count > 0) {
      raw = lv.out;
      summary.totals.liquidVars += lv.count;
      fileTouched = true;
    }

    if (varMap.size > 0) {
      raw = raw.replace(/(<script\b[^>]*>)([\s\S]*?)(<\/script>)/gi, (full, open, body, close) => {
        if (/type\s*=\s*["']application\/(?:json|ld\+json)["']/i.test(open)) return full;
        const jv = rewriteJsVars(body, varMap);
        if (jv.count > 0) {
          summary.totals.jsVars += jv.count;
          fileTouched = true;
          return `${open}${jv.out}${close}`;
        }
        return full;
      });
    }

    if (opts.normalizeSpacing || opts.normalizeRadius || opts.normalizeMotion) {
      raw = raw.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (full, open, body, close) => {
        if (/\{\{|\{%/.test(body)) return full;
        try {
          const res = transformCssPostcss(body, new Map(), opts);
          if (res.total > 0) {
            summary.totals.spacing += res.counts.spacing;
            summary.totals.radius += res.counts.radius;
            summary.totals.motion += res.counts.motion;
            fileTouched = true;
            return `${open}${res.css}${close}`;
          }
        } catch {
          return full;
        }
        return full;
      });
    }

    if (fileTouched) {
      summary.filesModified.push(path.relative(absTheme, f).replace(/\\/g, '/'));
      if (apply) fs.writeFileSync(f, raw, 'utf8');
    }
  }

  for (const f of jsFiles) {
    const orig = fs.readFileSync(f, 'utf8');
    const jv = rewriteJsVars(orig, varMap);
    if (jv.count > 0) {
      summary.totals.jsVars += jv.count;
      summary.filesModified.push(path.relative(absTheme, f).replace(/\\/g, '/'));
      if (apply) fs.writeFileSync(f, jv.out, 'utf8');
    }
  }

  if (apply && opts.injectTokens) {
    summary.tokensSnippetAction = injectTokensIntoThemeVariables(absTheme);
  }

  if (apply && varMap.size > 0) {
    // Post-apply cross-layer orphan verification for renamed custom properties
    const postVars = new Set();
    for (const f of cssFiles) collectVarsFromCss(fs.readFileSync(f, 'utf8')).forEach((v) => postVars.add(v));
    for (const f of liquidFiles) collectVarsFromLiquid(fs.readFileSync(f, 'utf8')).staticVars.forEach((v) => postVars.add(v));
    for (const f of jsFiles) collectVarsFromJs(fs.readFileSync(f, 'utf8')).jsVars.forEach((v) => postVars.add(v));
    const residualOldVars = [...varMap.keys()].filter((k) => postVars.has(k));
    summary.varSyncVerification = { residualOldVars, clean: residualOldVars.length === 0 };
  }

  const cacheDir = path.join(absTheme, '.cache');
  fs.mkdirSync(cacheDir, { recursive: true });
  fs.writeFileSync(path.join(cacheDir, 'normalize_tokens_plan.json'), JSON.stringify({ ...summary, fullVarMap: Object.fromEntries(varMap) }, null, 2), 'utf8');
  console.log(JSON.stringify(summary, null, 2));
}

main();
