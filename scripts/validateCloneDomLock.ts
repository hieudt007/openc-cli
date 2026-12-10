/**
 * VENDORED from web-base `scripts/validateCloneDomLock.ts`
 * (hieudt007/web-base, master b10cc93b69c18fd6d756f49759f3e77ed698c971, blob a3c8f57bd6c16186a43f8b3f8ca64ebdc7295d60). Fetched 2026-12-10 via GitHub MCP.
 * Copied verbatim except this header and the import rewires noted below.
 * Standalone except npm dep jsdom.
 * See src/vendor/README.md.
 */
import fs from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";

/**
 * CLONE DOM LOCK SNAPSHOT & VALIDATOR
 * ====================================
 * Mechanically prevents Liquidization / standardization from silently altering
 * cloned HTML wrappers, layout `data-*` flags, `js-*` runtime hooks, `.lus-s-*`
 * extracted style tokens, or non-`:where()` CSS scoping.
 *
 * Usage:
 *   Snapshot (run right after clone extraction):
 *     npx tsx scripts/validateCloneDomLock.ts --snapshot themes/_system/<slug>
 *   Verify (run before/after Liquidization & Stage 4 QA):
 *     npx tsx scripts/validateCloneDomLock.ts themes/_system/<slug>
 */

export interface NodeSignature {
  tag: string;
  classes: string[];
  lusClasses: string[];
  dataAttrs: Record<string, string>;
  jsHooks: string[];
}

export interface SectionDomLock {
  sectionName: string;
  rootCount: number;
  resolvedVariantSnippets?: string[];
  signatures: NodeSignature[];
  requiredJsHooks: string[];
  requiredDataKeys: string[];
  requiredLusClasses: string[];
  requiredWrapperClasses?: string[];
  criticalLayoutAttrs: Array<{ selector: string; attrs: Record<string, string> }>;
}

export interface ThemeDomLockFile {
  version: number;
  createdAt: string;
  themeDir: string;
  runtimeIconWrappers: string[];
  sections: Record<string, SectionDomLock>;
}

const TRANSIENT_CLASSES = new Set([
  "swiper-initialized",
  "swiper-horizontal",
  "swiper-pointer-events",
  "swiper-backface-hidden",
  "swiper-button-disabled",
  "swiper-slide-active",
  "swiper-slide-next",
  "swiper-slide-prev",
  "swiper-slide-visible",
  "swiper-watch-progress",
  "scroll-container-initialized",
  "is-visible",
  "visible",
  "loaded",
  "lazyload",
]);

const CRITICAL_LAYOUT_DATA_ATTRS = new Set([
  "data-section-type",
  "data-gallery-width",
  "data-gallery-width-mobile",
  "data-gallery-style",
  "data-products-per-view",
  "data-mobile-products-per-view",
  "data-collection-columns",
  "data-mobile-collection-columns",
  "data-enable-mobile-slider",
  "data-enable-sticky-container",
  "data-enable-filtering",
  "data-layout-type",
  "data-is-full-product",
  "data-loop-mobile-carousel",
]);

function collectTemplateVariantSnippets(themeDir?: string): Map<string, string[]> {
  const bySectionType = new Map<string, Set<string>>();
  if (!themeDir) return new Map();
  const tplDir = path.join(themeDir, "templates");
  if (!fs.existsSync(tplDir)) return new Map();

  for (const f of fs.readdirSync(tplDir)) {
    if (!f.endsWith(".json")) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(path.join(tplDir, f), "utf8"));
      const sectionsObj = parsed?.sections;
      if (!sectionsObj || typeof sectionsObj !== "object") continue;
      for (const sec of Object.values(sectionsObj) as Array<Record<string, unknown>>) {
        const type = typeof sec?.type === "string" ? sec.type : "";
        const settings = (sec?.settings && typeof sec.settings === "object" ? sec.settings : {}) as Record<string, unknown>;
        const inst = typeof settings.instance_snippet === "string" ? settings.instance_snippet : "";
        if (type && inst) {
          if (!bySectionType.has(type)) bySectionType.set(type, new Set());
          bySectionType.get(type)!.add(inst);
        }
      }
    } catch {
      // ignore malformed json templates
    }
  }

  const out = new Map<string, string[]>();
  for (const [k, v] of bySectionType.entries()) {
    out.set(k, [...v].sort());
  }
  return out;
}

function expandSectionSnippets(
  sectionName: string,
  raw: string,
  themeDir?: string,
  variantMap?: Map<string, string[]>,
): { combinedRaw: string; resolvedVariantSnippets: string[] } {
  if (!themeDir) return { combinedRaw: raw, resolvedVariantSnippets: [] };
  const snippetsDir = path.join(themeDir, "snippets");
  if (!fs.existsSync(snippetsDir)) return { combinedRaw: raw, resolvedVariantSnippets: [] };

  const namesToInline = new Set<string>();
  const literalRe = /\{%-?\s*(?:include|render)\s+['"](inst-[a-z0-9_-]+)['"][^%]*%\}/gi;
  let m: RegExpExecArray | null;
  while ((m = literalRe.exec(raw)) !== null) {
    namesToInline.add(m[1]);
  }

  if (/section\.settings\.instance_snippet/.test(raw) && variantMap?.has(sectionName)) {
    for (const s of variantMap.get(sectionName)!) namesToInline.add(s);
  }

  const resolvedVariantSnippets: string[] = [];
  const parts = [raw];
  for (const snip of [...namesToInline].sort()) {
    const snipPath = path.join(snippetsDir, `${snip}.liquid`);
    if (fs.existsSync(snipPath)) {
      resolvedVariantSnippets.push(snip);
      parts.push(`\n<!-- RESOLVED_SNIPPET:${snip} -->\n${fs.readFileSync(snipPath, "utf8")}`);
    }
  }
  return { combinedRaw: parts.join("\n"), resolvedVariantSnippets };
}

function isWrapperContainerClass(cls: string): boolean {
  return (
    cls === "section" ||
    cls === "section-inner" ||
    cls === "swiper" ||
    cls === "swiper-wrapper" ||
    cls.endsWith("__inner") ||
    cls.endsWith("__wrapper") ||
    cls.endsWith("__container") ||
    cls.endsWith("__grid")
  );
}

function stripLiquidForDom(raw: string): string {
  // Remove schema, style tags, script tags first, then strip Liquid control tags & output expressions
  // while keeping HTML elements across all Liquid branches visible for structural inspection.
  let out = raw
    .replace(/\{%-?\s*schema\s*-?%\}[\s\S]*?\{%-?\s*endschema\s*-?%\}/g, "")
    .replace(/\{%-?\s*comment\s*-?%\}[\s\S]*?\{%-?\s*endcomment\s*-?%\}/g, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");

  // Replace {% icon 'name' %} with a synthetic icon marker preserving any parent classes
  out = out.replace(/\{%-?\s*icon\s+['"][^'"]+['"][^%]*%\}/g, `<span data-liquid-icon="1"></span>`);

  // Strip Liquid control tags ({% ... %}) and replace attribute Liquid outputs cleanly
  out = out
    .replace(/\{%-?[\s\S]*?-?%\}/g, " ")
    .replace(/\{\{-?[\s\S]*?-?\}\}/g, "LIQUID_EXPR");

  return out;
}

function extractSectionFingerprint(
  sectionName: string,
  rawLiquid: string,
  themeDir?: string,
  variantMap?: Map<string, string[]>,
): SectionDomLock {
  const { combinedRaw, resolvedVariantSnippets } = expandSectionSnippets(sectionName, rawLiquid, themeDir, variantMap);
  const html = stripLiquidForDom(combinedRaw);
  const dom = new JSDOM(`<body>${html}</body>`);
  const doc = dom.window.document;

  const signatures: NodeSignature[] = [];
  const jsHooks = new Set<string>();
  const dataKeys = new Set<string>();
  const lusClasses = new Set<string>();
  const wrapperClasses = new Set<string>();
  const criticalLayoutAttrs: Array<{ selector: string; attrs: Record<string, string> }> = [];

  const elements = [...doc.body.querySelectorAll("*")];
  for (const el of elements) {
    const tag = el.tagName.toLowerCase();
    if (tag === "span" && el.getAttribute("data-liquid-icon") === "1") continue;

    const rawClasses = (el.getAttribute("class") || "")
      .split(/\s+/)
      .filter((c) => c && !c.includes("LIQUID_EXPR") && !TRANSIENT_CLASSES.has(c));

    const elLus = rawClasses.filter((c) => /^[a-z]{2,4}-s-[a-f0-9]+$/.test(c));
    elLus.forEach((c) => lusClasses.add(c));
    rawClasses.filter(isWrapperContainerClass).forEach((c) => wrapperClasses.add(c));

    const elData: Record<string, string> = {};
    const elJsHooks: string[] = [];
    const elCrit: Record<string, string> = {};

    for (const attr of [...el.attributes]) {
      if (attr.name.startsWith("js-")) {
        elJsHooks.push(attr.name);
        jsHooks.add(attr.name);
      } else if (attr.name.startsWith("data-")) {
        dataKeys.add(attr.name);
        elData[attr.name] = attr.value;
        if (CRITICAL_LAYOUT_DATA_ATTRS.has(attr.name) && !attr.value.includes("LIQUID_EXPR")) {
          elCrit[attr.name] = attr.value;
        }
      }
    }

    if (Object.keys(elCrit).length > 0 && rawClasses.length > 0) {
      criticalLayoutAttrs.push({
        selector: `${tag}.${rawClasses.slice(0, 2).join(".")}`,
        attrs: elCrit,
      });
    }

    // Record compact structural fingerprints for nodes with key classes or JS/data hooks
    if (rawClasses.length > 0 || elJsHooks.length > 0 || Object.keys(elCrit).length > 0) {
      signatures.push({
        tag,
        classes: rawClasses.filter((c) => !/^[a-z]{2,4}-s-/.test(c)),
        lusClasses: elLus,
        dataAttrs: elData,
        jsHooks: elJsHooks,
      });
    }
  }

  return {
    sectionName,
    rootCount: doc.body.children.length,
    ...(resolvedVariantSnippets.length > 0 ? { resolvedVariantSnippets } : {}),
    signatures: signatures.slice(0, 250),
    requiredJsHooks: [...jsHooks].sort(),
    requiredDataKeys: [...dataKeys].filter((k) => CRITICAL_LAYOUT_DATA_ATTRS.has(k) || k.startsWith("data-gallery") || k.startsWith("data-enable")).sort(),
    requiredLusClasses: [...lusClasses].sort(),
    requiredWrapperClasses: [...wrapperClasses].sort(),
    criticalLayoutAttrs,
  };
}

function detectRuntimeIconWrappers(themeDir: string): string[] {
  const layoutPath = path.join(themeDir, "layout/theme.liquid");
  if (!fs.existsSync(layoutPath)) return [];
  const raw = fs.readFileSync(layoutPath, "utf8");
  const wrappers: string[] = [];
  for (const name of ["chevron", "close", "zoom"]) {
    if (raw.includes(`icon-${name}`) || raw.includes(`'${name}.svg'`)) {
      const hasSpanIcon = new RegExp(`<span[^>]*class="[^"]*\\bicon\\b[^"]*icon-${name}[^"]*"[\\s\\S]{0,120}${name}\\.svg`).test(raw);
      if (hasSpanIcon) wrappers.push(`icon-${name}`);
    }
  }
  return wrappers;
}

export function createDomLockSnapshot(themeDir: string): ThemeDomLockFile {
  const absDir = path.resolve(themeDir);
  const sectionsDir = path.join(absDir, "sections");
  if (!fs.existsSync(sectionsDir)) {
    throw new Error(`Sections directory not found: ${sectionsDir}`);
  }

  const variantMap = collectTemplateVariantSnippets(absDir);
  const sections: Record<string, SectionDomLock> = {};
  for (const file of fs.readdirSync(sectionsDir).sort()) {
    if (!file.endsWith(".liquid")) continue;
    const secName = path.basename(file, ".liquid");
    const raw = fs.readFileSync(path.join(sectionsDir, file), "utf8");
    sections[secName] = extractSectionFingerprint(secName, raw, absDir, variantMap);
  }

  const lockData: ThemeDomLockFile = {
    version: 1,
    createdAt: new Date().toISOString(),
    themeDir: path.relative(process.cwd(), absDir).replace(/\\/g, "/"),
    runtimeIconWrappers: detectRuntimeIconWrappers(absDir),
    sections,
  };

  const cacheDir = path.join(absDir, ".cache");
  fs.mkdirSync(cacheDir, { recursive: true });
  fs.writeFileSync(path.join(cacheDir, "dom_lock.json"), JSON.stringify(lockData, null, 2), "utf8");
  return lockData;
}

export function unlockDomLock(themeDir: string): { unlocked: boolean; lockPath: string } {
  const absDir = path.resolve(themeDir);
  const cacheDir = path.join(absDir, ".cache");
  const lockPath = path.join(cacheDir, "dom_lock.json");

  if (!fs.existsSync(lockPath)) {
    return { unlocked: false, lockPath };
  }

  fs.unlinkSync(lockPath);
  if (fs.existsSync(cacheDir) && fs.readdirSync(cacheDir).length === 0) {
    fs.rmdirSync(cacheDir);
  }
  return { unlocked: true, lockPath };
}

export interface DomValidationOptions {
  requireLock?: boolean;
  files?: string[];
}

export interface DomValidationResult {
  passed: boolean;
  unlocked?: boolean;
  errors: string[];
  warnings: string[];
  checkedSections: number;
}

export function validateThemeAgainstDomLock(
  themeDir: string,
  options: DomValidationOptions = {}
): DomValidationResult {
  const absDir = path.resolve(themeDir);
  const lockPath = path.join(absDir, ".cache/dom_lock.json");
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!fs.existsSync(lockPath)) {
    if (options.requireLock) {
      return {
        passed: false,
        errors: [`Missing DOM lock file: ${lockPath}. Run with --snapshot ${themeDir} immediately after extraction.`],
        warnings,
        checkedSections: 0,
      };
    }
    return {
      passed: true,
      unlocked: true,
      errors: [],
      warnings: [`No active DOM lock found at ${lockPath} (theme is unlocked).`],
      checkedSections: 0,
    };
  }

  const lock: ThemeDomLockFile = JSON.parse(fs.readFileSync(lockPath, "utf8"));
  const sectionsDir = path.join(absDir, "sections");
  const variantMap = collectTemplateVariantSnippets(absDir);
  let checkedSections = 0;

  const fileFilter = options.files && options.files.length > 0
    ? new Set(options.files.map((f) => path.basename(f.trim()).replace(/\.liquid$/i, "")))
    : null;

  for (const [secName, expected] of Object.entries(lock.sections)) {
    if (fileFilter && !fileFilter.has(secName)) continue;
    const secPath = path.join(sectionsDir, `${secName}.liquid`);
    if (!fs.existsSync(secPath)) {
      errors.push(`[sections/${secName}.liquid] Locked section file is missing!`);
      continue;
    }
    checkedSections++;
    const raw = fs.readFileSync(secPath, "utf8");
    const actual = extractSectionFingerprint(secName, raw, absDir, variantMap);
    const { combinedRaw } = expandSectionSnippets(secName, raw, absDir, variantMap);
    const actualJsSet = new Set(actual.requiredJsHooks);
    const actualDataSet = new Set(actual.requiredDataKeys);
    const actualLusSet = new Set(actual.requiredLusClasses);
    const actualWrapperSet = new Set(actual.requiredWrapperClasses ?? []);

    // 1. Check JS behavior hooks (e.g. js-slider-container, js-carousel-navigation-button)
    for (const hook of expected.requiredJsHooks) {
      if (!actualJsSet.has(hook)) {
        errors.push(`[sections/${secName}.liquid] Dropped JS runtime hook attribute: "${hook}"`);
      }
    }

    // 2. Check critical data-* layout/grid flags
    for (const key of expected.requiredDataKeys) {
      if (!actualDataSet.has(key)) {
        errors.push(`[sections/${secName}.liquid] Dropped layout/behavior attribute: "${key}"`);
      }
    }

    // 2b. Check core semantic container wrapper classes (.section, .section-inner, .swiper, *__inner, *__grid...)
    for (const cls of expected.requiredWrapperClasses ?? []) {
      if (!actualWrapperSet.has(cls)) {
        errors.push(`[sections/${secName}.liquid] Dropped core structural container class: ".${cls}"`);
      }
    }

    // 3. Check exact layout values on key containers (e.g. data-gallery-width="xlarge")
    const dom = new JSDOM(`<body>${stripLiquidForDom(combinedRaw)}</body>`).window.document;
    for (const item of expected.criticalLayoutAttrs) {
      let node: Element | null = null;
      try {
        node = dom.querySelector(item.selector);
      } catch {}
      if (!node) {
        errors.push(`[sections/${secName}.liquid] Missing locked layout container "${item.selector}"`);
        continue;
      }
      for (const [attrName, attrVal] of Object.entries(item.attrs)) {
        const curVal = node.getAttribute(attrName);
        if (curVal !== attrVal && curVal !== "LIQUID_EXPR") {
          errors.push(
            `[sections/${secName}.liquid] Layout attribute mismatch on "${item.selector}": expected ${attrName}="${attrVal}", found ${curVal === null ? "<missing>" : `"${curVal}"`}`
          );
        }
      }
    }

    // 4. Warn if extracted .lus-s-* tokens were dropped without inline replacement
    for (const lusCls of expected.requiredLusClasses) {
      if (!actualLusSet.has(lusCls) && !combinedRaw.includes(lusCls)) {
        warnings.push(`[sections/${secName}.liquid] Locked style token "${lusCls}" not referenced in section HTML.`);
      }
    }

    // 5. Check section-*.css for unsafe specificity inflation (must use :where(.<sec>-section))
    const cssPath = path.join(absDir, `assets/section-${secName}.css`);
    if (fs.existsSync(cssPath)) {
      const css = fs.readFileSync(cssPath, "utf8");
      const escaped = `.${secName}-section`.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const bareScopeRe = new RegExp(`(?<!:where\\()${escaped}\\s+`, "m");
      if (bareScopeRe.test(css)) {
        errors.push(
          `[assets/section-${secName}.css] Non-zero-specificity scope prefix ".${secName}-section " found; must wrap in ":where(.${secName}-section)" to preserve original CSS cascade.`
        );
      }
    }
  }

  // 6. Check runtime icon wrappers in layout/theme.liquid
  if (lock.runtimeIconWrappers.length > 0) {
    const layoutPath = path.join(absDir, "layout/theme.liquid");
    if (fs.existsSync(layoutPath)) {
      const layoutRaw = fs.readFileSync(layoutPath, "utf8");
      for (const iconCls of lock.runtimeIconWrappers) {
        if (!layoutRaw.includes(iconCls)) {
          errors.push(`[layout/theme.liquid] Runtime JS icon config lost required wrapper class "${iconCls}" (e.g. <span class="icon icon-new ${iconCls}">).`);
        }
      }
    }
  }

  return {
    passed: errors.length === 0,
    errors,
    warnings,
    checkedSections,
  };
}

// CLI execution when run directly
const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]).toLowerCase() === path.resolve("scripts/validateCloneDomLock.ts").toLowerCase();

if (isDirectRun) {
  const args = process.argv.slice(2);
  const snapIdx = args.indexOf("--snapshot");
  if (snapIdx !== -1) {
    const targetDir = args[snapIdx + 1];
    if (!targetDir) {
      console.error("Usage: npx tsx scripts/validateCloneDomLock.ts --snapshot <themeDir>");
      process.exit(1);
    }
    const lock = createDomLockSnapshot(targetDir);
    console.log(`🔒 Created DOM lock snapshot at ${targetDir}/.cache/dom_lock.json (${Object.keys(lock.sections).length} sections, icons: [${lock.runtimeIconWrappers.join(", ")}])`);
    process.exit(0);
  }

  const unlockIdx = args.indexOf("--unlock");
  if (unlockIdx !== -1) {
    const targetDir = args[unlockIdx + 1];
    if (!targetDir) {
      console.error("Usage: npx tsx scripts/validateCloneDomLock.ts --unlock <themeDir>");
      process.exit(1);
    }
    const res = unlockDomLock(targetDir);
    if (res.unlocked) {
      console.log(`🔓 Removed DOM lock at ${res.lockPath} — theme is now unlocked for free customization.`);
    } else {
      console.log(`ℹ️ No active DOM lock found at ${res.lockPath} — theme is already unlocked.`);
    }
    process.exit(0);
  }

  const requireLock = args.includes("--require-lock");
  let filesArg: string[] | undefined;
  const fIdx = args.indexOf("--files");
  if (fIdx !== -1 && args[fIdx + 1]) {
    filesArg = args[fIdx + 1].split(",").map((s) => s.trim()).filter(Boolean);
  }
  const positional: string[] = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--files") { i++; continue; }
    if (!args[i].startsWith("--")) positional.push(args[i]);
  }
  const themeDir = positional[0] || "themes/_system/openc";
  const res = validateThemeAgainstDomLock(themeDir, { requireLock, files: filesArg });
  if (res.warnings.length > 0) {
    console.warn(`\n⚠️ Warnings (${res.warnings.length}):`);
    res.warnings.slice(0, 10).forEach((w) => console.warn(`  - ${w}`));
  }
  if (!res.passed) {
    console.error(`\n❌ DOM LOCK VALIDATION FAILED (${res.errors.length} violations across ${res.checkedSections} sections):`);
    res.errors.forEach((e) => console.error(`  - ${e}`));
    process.exit(1);
  }
  if (res.unlocked) {
    console.log(`\n🔓 DOM LOCK SKIPPED: ${themeDir} has no active lock file (unlocked).`);
    process.exit(0);
  }
  console.log(`\n✅ DOM LOCK PASSED: ${res.checkedSections} sections & CSS specificity verified cleanly against ${themeDir}/.cache/dom_lock.json`);
  process.exit(0);
}
