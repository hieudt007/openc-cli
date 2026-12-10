/**
 * VENDORED from web-base `scripts/rename_theme_classes.mjs`
 * (hieudt007/web-base, master b10cc93b69c18fd6d756f49759f3e77ed698c971, blob 219edc2c233608a5336c730d227f03f22ced526e). Fetched 2026-12-10 via GitHub MCP.
 * Copied verbatim except this header and the import rewires noted below.
 * Standalone except npm deps postcss and jsdom.
 * See src/vendor/README.md.
 */
/**
 * RENAME_THEME_CLASSES.MJS
 * Safe, AST-backed CSS class renamer for Stage 3B de-branding without breaking UI/JS.
 *
 * Uses:
 *   - `postcss` CSS AST for assets/*.css & inline <style> blocks
 *   - `jsdom` + Liquid-aware `class="..."` token parser for *.liquid files (preserves Liquid syntax!)
 *   - Safe JS selector/classList literal updater + ambiguous JS string reference detector
 *   - Automatic protection for third-party libs (.swiper*, .pswp*), Web-Base hooks (.os-*),
 *     CSS wildcard prefixes ([class*="..."]), and Liquid interpolated classes (foo-{{ var }})
 *
 * Usage:
 *   node scripts/rename_theme_classes.mjs themes/_system/<slug> --prefix <newPrefix> [--source-prefix <oldPrefix>] [--dry-run]
 *   node scripts/rename_theme_classes.mjs themes/_system/<slug> --map path/to/map.json --apply
 */
import fs from 'node:fs';
import path from 'node:path';
import postcss from 'postcss';
import { JSDOM } from 'jsdom';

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
    } else if (argv[i + 1] && !argv[i + 1].startsWith('--')) {
      flags[a.slice(2)] = argv[++i];
    } else {
      flags[a.slice(2)] = true;
    }
  }
  return { themeDir: positionals[0] || '', flags };
}

const DEFAULT_PROTECTED_RE = /^(os-|swiper|pswp|no-js$|js$|visually-hidden$|skip-to-content-link$|shopify-|lucide|icon$|icon--|flag-icon|lazyload|placeholder-svg$|active$|open$|hidden$|disabled$|loading$|selected$|expanded$|scrolled-past-header$|is-(?:active|open|closed|loading|sticky|hidden|visible|selected|empty|expanded|collapsed)$|loaded$|error$|success$|block$|flex$|grid$|relative$|absolute$|fixed$|static$|w-full$|h-full$)/i;

// Extract class selector tokens from a single CSS selector string while preserving syntax, escaping, :where(), :not(), etc.
function visitCssSelectorClasses(selector, onClass) {
  let out = '';
  let i = 0;
  let inBracket = 0;
  let inQuote = null;

  while (i < selector.length) {
    const ch = selector[i];

    if (inQuote) {
      out += ch;
      if (ch === '\\' && i + 1 < selector.length) {
        out += selector[i + 1];
        i += 2;
        continue;
      }
      if (ch === inQuote) inQuote = null;
      i++;
      continue;
    }

    if (ch === '"' || ch === "'") {
      inQuote = ch;
      out += ch;
      i++;
      continue;
    }
    if (ch === '[') {
      inBracket++;
      out += ch;
      i++;
      continue;
    }
    if (ch === ']') {
      if (inBracket > 0) inBracket--;
      out += ch;
      i++;
      continue;
    }

    if (inBracket === 0 && ch === '.') {
      const prev = i > 0 ? selector[i - 1] : '';
      // Ignore numeric decimals like .5rem (wouldn't be in selector normally) or escaped \.
      if (prev === '\\') {
        out += ch;
        i++;
        continue;
      }
      let j = i + 1;
      let rawToken = '';
      let logicalToken = '';
      while (j < selector.length) {
        const c = selector[j];
        if (c === '\\' && j + 1 < selector.length) {
          rawToken += c + selector[j + 1];
          logicalToken += selector[j + 1];
          j += 2;
          continue;
        }
        if (/[A-Za-z0-9_-]/.test(c)) {
          rawToken += c;
          logicalToken += c;
          j++;
          continue;
        }
        break;
      }
      if (logicalToken) {
        const replacement = onClass(logicalToken, rawToken);
        out += '.' + (replacement ?? rawToken);
        i = j;
        continue;
      }
    }

    out += ch;
    i++;
  }
  return out;
}

function collectCssData(cssText) {
  const root = postcss.parse(cssText);
  const classes = new Set();
  const wildcardPrefixes = new Set();

  root.walkRules((rule) => {
    for (const sel of rule.selectors || [rule.selector]) {
      visitCssSelectorClasses(sel, (logical) => {
        classes.add(logical);
        return null;
      });
      for (const m of sel.matchAll(/\[class\s*([*^$|~]?=)\s*["']?([^"'\]]+)["']?\s*\]/gi)) {
        wildcardPrefixes.add(m[2]);
      }
    }
  });
  return { root, classes, wildcardPrefixes };
}

function rewriteCssWithPostcss(cssText, classMap) {
  const root = postcss.parse(cssText);
  let changes = 0;
  root.walkRules((rule) => {
    const updatedSelectors = (rule.selectors || [rule.selector]).map((sel) =>
      visitCssSelectorClasses(sel, (logical) => {
        if (classMap.has(logical)) {
          changes++;
          return classMap.get(logical);
        }
        return null;
      })
    );
    rule.selectors = updatedSelectors;
  });
  return { css: root.toString(), changes };
}

// Liquid-safe scanner/rewriter for class="..." and class='...' attributes
function processLiquidHtmlClasses(liquidSource, classMap = null) {
  const staticClasses = new Set();
  const dynamicPrefixes = new Set();
  let changes = 0;

  // Validate general HTML structure outside Liquid tags with jsdom during scan
  if (!classMap) {
    try {
      const sanitized = liquidSource
        .replace(/\{%-?[\s\S]*?-?%\}/g, ' ')
        .replace(/\{\{-?[\s\S]*?-?\}\}/g, 'LIQUID_EXPR');
      const dom = new JSDOM(`<body>${sanitized}</body>`);
      dom.window.document.querySelectorAll('[class]').forEach((el) => {
        for (const tok of String(el.getAttribute('class') || '').split(/\s+/)) {
          if (tok && !tok.includes('LIQUID_EXPR')) staticClasses.add(tok);
          if (tok && tok.includes('LIQUID_EXPR') && tok !== 'LIQUID_EXPR') {
            const pfx = tok.split('LIQUID_EXPR')[0];
            if (pfx && pfx.length >= 2) dynamicPrefixes.add(pfx);
          }
        }
      });
    } catch {
      // ignore invalid fragment if heavily templated
    }
  }

  // Mask {% schema %} ... {% endschema %} and {% javascript %} / <style> separately
  const schemaRe = /(\{%-?\s*schema\s*-?%\}[\s\S]*?\{%-?\s*endschema\s*-?%\})/;
  const parts = liquidSource.split(schemaRe);

  const rewritten = parts
    .map((part) => {
      if (schemaRe.test(part)) return part;

      // Also avoid modifying inside <script>...</script> tags during HTML class attr pass
      return part.replace(/(<script\b[\s\S]*?<\/script>)|(\bclass\s*=\s*)(["'])((?:(?!\3)[\s\S])*?)\3/gi, (full, scriptTag, attrHead, quote, attrBody) => {
        if (scriptTag) return scriptTag;

        // Split attrBody around Liquid {{ ... }} and {% ... %} tags
        const chunks = attrBody.split(/(\{\{[\s\S]*?\}\}|\{%[\s\S]*?%\})/g);
        let localChanged = false;
        const nextChunks = chunks.map((chunk, idx) => {
          if (chunk.startsWith('{{') || chunk.startsWith('{%')) return chunk;
          const prevChunk = idx > 0 ? chunks[idx - 1] : '';
          const nextChunk = idx + 1 < chunks.length ? chunks[idx + 1] : '';

          // Split preserving whitespace; track whether token touches {{ ... }} directly without space
          return chunk.replace(/([^\s]+)/g, (tok, _g, offset) => {
            const touchesLeftExpr = offset === 0 && prevChunk.startsWith('{{');
            const touchesRightExpr = offset + tok.length === chunk.length && nextChunk.startsWith('{{');
            if (touchesLeftExpr || touchesRightExpr) {
              if (touchesRightExpr && tok.length >= 2) dynamicPrefixes.add(tok);
              return tok;
            }
            staticClasses.add(tok);
            if (classMap && classMap.has(tok)) {
              changes++;
              localChanged = true;
              return classMap.get(tok);
            }
            return tok;
          });
        });

        return localChanged ? `${attrHead}${quote}${nextChunks.join('')}${quote}` : full;
      });
    })
    .join('');

  return { staticClasses, dynamicPrefixes, rewritten, changes };
}

function scanAndRewriteJs(jsSource, classMap = null, { allowAllStrings = false } = {}) {
  const selectorRefs = new Set();
  const ambiguousRefs = new Set();
  let changes = 0;

  // Safe selector calls: querySelector("..."), querySelectorAll("..."), closest("..."), matches("...")
  const selectorCallRe = /\b(querySelectorAll|querySelector|closest|matches)\(\s*(["'`])((?:\\.|(?!\2)[^\\])*)\2/g;
  let out = jsSource.replace(selectorCallRe, (full, fn, q, body) => {
    if (q === '`' && body.includes('${')) {
      for (const m of body.matchAll(/\.([A-Za-z][A-Za-z0-9_-]*)/g)) ambiguousRefs.add(m[1]);
      return full;
    }
    const nextSel = visitCssSelectorClasses(body, (logical) => {
      selectorRefs.add(logical);
      if (classMap && classMap.has(logical)) {
        changes++;
        return classMap.get(logical);
      }
      return null;
    });
    return `${fn}(${q}${nextSel}${q}`;
  });

  // Safe classList calls: classList.(add|remove|toggle|contains|replace)("foo", ...)
  const classListRe = /\bclassList\.(add|remove|toggle|contains|replace)\(([^)]*)\)/g;
  out = out.replace(classListRe, (full, method, inner) => {
    const nextInner = inner.replace(/(["'])([A-Za-z0-9_-]+)\1/g, (m, q, tok) => {
      selectorRefs.add(tok);
      if (classMap && classMap.has(tok)) {
        changes++;
        return `${q}${classMap.get(tok)}${q}`;
      }
      return m;
    });
    return `classList.${method}(${nextInner})`;
  });

  // Check if any target classes appear inside other arbitrary strings (e.g. selector config objects like { card: '.product-card' })
  if (!classMap) {
    // Only scan outside already-matched safe calls by running on remaining selector-like `.foo` or exact class strings
    const stripped = out
      .replace(selectorCallRe, ' ')
      .replace(classListRe, ' ');
    for (const m of stripped.matchAll(/(["'`])\.([A-Za-z][A-Za-z0-9_-]{2,})\1/g)) {
      ambiguousRefs.add(m[2]);
    }
    // Also detect selector strings with multiple classes in selector objects, e.g. `selectors={item:".old-a .old-b"}`
    for (const m of stripped.matchAll(/:\s*(["'])\s*\.([A-Za-z][A-Za-z0-9_-]{2,})(?:[^"']{0,60})\1/g)) {
      ambiguousRefs.add(m[2]);
    }
  } else if (allowAllStrings) {
    for (const [oldCls, newCls] of classMap.entries()) {
      const dotRe = new RegExp(`(["'\`])${oldCls.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\1`, 'g');
      out = out.replace(dotRe, (_m, q) => {
        changes++;
        return `${q}${newCls}${q}`;
      });
    }
  }

  return { selectorRefs, ambiguousRefs, out, changes };
}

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

function buildAutoClassName(oldCls, { newPrefix, sourcePrefix }) {
  if (sourcePrefix && oldCls.startsWith(sourcePrefix)) {
    return newPrefix + oldCls.slice(sourcePrefix.length);
  }
  if (oldCls.startsWith(newPrefix)) return oldCls;
  return `${newPrefix}${oldCls}`;
}

function main() {
  const { themeDir, flags } = parseArgs();
  if (!themeDir || (!flags.prefix && !flags.map)) {
    console.error('Usage: node scripts/rename_theme_classes.mjs <themeDir> (--prefix "hc-" | --map map.json) [--source-prefix "fox-"] [--apply | --dry-run] [--include-ambiguous-js]');
    process.exit(1);
  }

  const absTheme = path.resolve(themeDir);
  if (!fs.existsSync(absTheme)) throw new Error(`Theme directory not found: ${absTheme}`);

  const apply = Boolean(flags.apply) && !flags['dry-run'];
  const includeAmbiguousJs = Boolean(flags['include-ambiguous-js']);
  const newPrefix = flags.prefix ? (String(flags.prefix).endsWith('-') || String(flags.prefix).endsWith('_') ? String(flags.prefix) : `${flags.prefix}-`) : '';
  const sourcePrefix = flags['source-prefix'] ? String(flags['source-prefix']) : '';

  const cssFiles = walkFiles(path.join(absTheme, 'assets'), (p) => p.endsWith('.css'));
  const jsFiles = walkFiles(path.join(absTheme, 'assets'), (p) => p.endsWith('.js'));
  const liquidFiles = [
    ...walkFiles(path.join(absTheme, 'layout'), (p) => p.endsWith('.liquid')),
    ...walkFiles(path.join(absTheme, 'sections'), (p) => p.endsWith('.liquid')),
    ...walkFiles(path.join(absTheme, 'snippets'), (p) => p.endsWith('.liquid')),
  ];

  // Phase 1: Scan CSS, Liquid HTML, and JS
  const cssClasses = new Set();
  const wildcardPrefixes = new Set();
  for (const f of cssFiles) {
    const { classes, wildcardPrefixes: wp } = collectCssData(fs.readFileSync(f, 'utf8'));
    classes.forEach((c) => cssClasses.add(c));
    wp.forEach((w) => wildcardPrefixes.add(w));
  }

  const htmlClasses = new Set();
  const dynamicLiquidPrefixes = new Set();
  const inlineStylesCount = new Map();
  for (const f of liquidFiles) {
    const raw = fs.readFileSync(f, 'utf8');
    const { staticClasses, dynamicPrefixes } = processLiquidHtmlClasses(raw, null);
    staticClasses.forEach((c) => htmlClasses.add(c));
    dynamicPrefixes.forEach((p) => dynamicLiquidPrefixes.add(p));

    for (const sm of raw.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
      if (/\{\{|\{%/.test(sm[1])) continue;
      try {
        const { classes, wildcardPrefixes: wp } = collectCssData(sm[1]);
        classes.forEach((c) => cssClasses.add(c));
        wp.forEach((w) => wildcardPrefixes.add(w));
        inlineStylesCount.set(f, (inlineStylesCount.get(f) || 0) + 1);
      } catch {
        // Skip heavily templated inline styles
      }
    }
  }

  const ambiguousJsClasses = new Set();
  for (const f of jsFiles) {
    const { ambiguousRefs } = scanAndRewriteJs(fs.readFileSync(f, 'utf8'), null);
    ambiguousRefs.forEach((c) => ambiguousJsClasses.add(c));
  }
  for (const f of liquidFiles) {
    const raw = fs.readFileSync(f, 'utf8');
    for (const sm of raw.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
      const { ambiguousRefs } = scanAndRewriteJs(sm[1], null);
      ambiguousRefs.forEach((c) => ambiguousJsClasses.add(c));
    }
  }

  // Phase 2: Build safe classMap
  const classMap = new Map();
  const skipped = {
    protectedWhitelist: [],
    wildcardCssMatch: [],
    dynamicLiquidMatch: [],
    ambiguousJsMatch: [],
    escapedUtility: [],
  };

  if (flags.map) {
    const rawMap = JSON.parse(fs.readFileSync(path.resolve(String(flags.map)), 'utf8'));
    for (const [k, v] of Object.entries(rawMap)) {
      if (k && v && k !== v) classMap.set(k, v);
    }
  } else {
    // Only auto-rename classes explicitly scoped in CSS AND present in HTML (or matching sourcePrefix)
    for (const cls of cssClasses) {
      if (sourcePrefix && !cls.startsWith(sourcePrefix)) continue;
      if (!sourcePrefix && !htmlClasses.has(cls)) continue;
      if (cls.includes(':')) {
        skipped.escapedUtility.push(cls);
        continue;
      }
      if (DEFAULT_PROTECTED_RE.test(cls)) {
        skipped.protectedWhitelist.push(cls);
        continue;
      }
      const hitsWildcard = [...wildcardPrefixes].some((w) => cls.includes(w));
      if (hitsWildcard) {
        skipped.wildcardCssMatch.push(cls);
        continue;
      }
      const hitsDyn = [...dynamicLiquidPrefixes].some((p) => cls.startsWith(p));
      if (hitsDyn) {
        skipped.dynamicLiquidMatch.push(cls);
        continue;
      }
      if (!includeAmbiguousJs && ambiguousJsClasses.has(cls)) {
        skipped.ambiguousJsMatch.push(cls);
        continue;
      }
      const next = buildAutoClassName(cls, { newPrefix, sourcePrefix });
      if (next !== cls) classMap.set(cls, next);
    }
  }

  const cacheDir = path.join(absTheme, '.cache');
  fs.mkdirSync(cacheDir, { recursive: true });
  const planPath = path.join(cacheDir, 'rename_classes_plan.json');

  const stats = {
    mode: apply ? 'APPLY' : 'DRY_RUN',
    mappedClassesCount: classMap.size,
    cssReplacements: 0,
    liquidReplacements: 0,
    jsReplacements: 0,
    filesModified: [],
    skippedSummary: Object.fromEntries(Object.entries(skipped).map(([k, v]) => [k, v.length])),
    skippedSample: Object.fromEntries(Object.entries(skipped).map(([k, v]) => [k, v.slice(0, 12)])),
    wildcardPrefixesDetected: [...wildcardPrefixes],
    dynamicLiquidPrefixesDetected: [...dynamicLiquidPrefixes],
    sampleMap: Object.fromEntries([...classMap.entries()].slice(0, 25)),
  };

  if (apply && classMap.size > 0) {
    // Apply CSS via postcss AST + re-parse verification
    for (const f of cssFiles) {
      const orig = fs.readFileSync(f, 'utf8');
      const { css, changes } = rewriteCssWithPostcss(orig, classMap);
      if (changes > 0) {
        postcss.parse(css); // verifies zero CSS syntax corruption
        fs.writeFileSync(f, css, 'utf8');
        stats.cssReplacements += changes;
        stats.filesModified.push(path.relative(absTheme, f).replace(/\\/g, '/'));
      }
    }

    // Apply Liquid HTML attributes + clean inline <style> blocks
    for (const f of liquidFiles) {
      let raw = fs.readFileSync(f, 'utf8');
      let fileChanges = 0;

      const htmlRes = processLiquidHtmlClasses(raw, classMap);
      if (htmlRes.changes > 0) {
        raw = htmlRes.rewritten;
        fileChanges += htmlRes.changes;
        stats.liquidReplacements += htmlRes.changes;
      }

      raw = raw.replace(/<style\b([^>]*)>([\s\S]*?)<\/style>/gi, (full, attrs, cssBody) => {
        if (/\{\{|\{%/.test(cssBody)) return full;
        try {
          const { css, changes } = rewriteCssWithPostcss(cssBody, classMap);
          if (changes > 0) {
            postcss.parse(css);
            fileChanges += changes;
            stats.cssReplacements += changes;
            return `<style${attrs}>${css}</style>`;
          }
        } catch {
          return full;
        }
        return full;
      });

      raw = raw.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (full, attrs, jsBody) => {
        if (/type\s*=\s*["']application\/(?:json|ld\+json)["']/i.test(attrs)) return full;
        const { out, changes } = scanAndRewriteJs(jsBody, classMap, { allowAllStrings: includeAmbiguousJs });
        if (changes > 0) {
          fileChanges += changes;
          stats.jsReplacements += changes;
          return `<script${attrs}>${out}</script>`;
        }
        return full;
      });

      if (fileChanges > 0) {
        fs.writeFileSync(f, raw, 'utf8');
        stats.filesModified.push(path.relative(absTheme, f).replace(/\\/g, '/'));
      }
    }

    // Apply safe JS selector/classList updates
    for (const f of jsFiles) {
      const orig = fs.readFileSync(f, 'utf8');
      const { out, changes } = scanAndRewriteJs(orig, classMap, { allowAllStrings: includeAmbiguousJs });
      if (changes > 0) {
        fs.writeFileSync(f, out, 'utf8');
        stats.jsReplacements += changes;
        stats.filesModified.push(path.relative(absTheme, f).replace(/\\/g, '/'));
      }
    }

    // Post-apply orphan verification: check no renamed source class remains in CSS or Liquid class="..."
    const postCssClasses = new Set();
    for (const f of cssFiles) {
      collectCssData(fs.readFileSync(f, 'utf8')).classes.forEach((c) => postCssClasses.add(c));
    }
    const postHtmlClasses = new Set();
    for (const f of liquidFiles) {
      processLiquidHtmlClasses(fs.readFileSync(f, 'utf8'), null).staticClasses.forEach((c) => postHtmlClasses.add(c));
    }

    const residualOldInCss = [...classMap.keys()].filter((k) => postCssClasses.has(k));
    const residualOldInHtml = [...classMap.keys()].filter((k) => postHtmlClasses.has(k));
    stats.orphanVerification = {
      residualOldInCss,
      residualOldInHtml,
      clean: residualOldInCss.length === 0 && residualOldInHtml.length === 0,
    };
  }

  fs.writeFileSync(planPath, JSON.stringify({ ...stats, fullMap: Object.fromEntries(classMap) }, null, 2), 'utf8');
  console.log(JSON.stringify(stats, null, 2));
}

main();
