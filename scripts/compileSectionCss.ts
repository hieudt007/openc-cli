/**
 * VENDORED from web-base `scripts/compileSectionCss.ts`
 * (hieudt007/web-base, master b10cc93b69c18fd6d756f49759f3e77ed698c971, blob f6e2beb5b86c930a8af319a8de7227406f1856c6). Fetched 2026-12-10 via GitHub MCP.
 * Copied verbatim except this header and the import rewires noted below.
 * Import rewired: ../src/services/validation/FrontendCodeValidator.js -> ../src/vendor/FrontendCodeValidator.js. Needs npm dep tailwindcss (compile).
 * Rewired imports: ../src/services/validation/FrontendCodeValidator.js -> ../src/vendor/FrontendCodeValidator.js.
 * See src/vendor/README.md.
 */
import fs from 'node:fs';
import path from 'node:path';
import { compile } from 'tailwindcss';
import { FrontendCodeValidator } from '../src/vendor/FrontendCodeValidator.js';

/**
 * SPEC: compileSectionCss (Tailwind -> Pure Theme CSS Compiler & Appender)
 * Nhận mapping các selector tường minh BEM và chuỗi class Tailwind.
 * Biên dịch qua engine Tailwind v4 @apply và chuẩn hóa 100% về Design Tokens của hệ thống.
 * Ghi hoặc viết nối dần (append) vào file CSS tương ứng (assets/sections/<name>.css).
 */

export interface CompileOptions {
  mode?: 'append' | 'replace' | 'stdout';
  themeSlug?: string;
  sectionName?: string;
  validate?: boolean;
  storefront?: boolean;
}

export function convertSpacingMultiplier(multiplierStr: string): string {
  const n = parseFloat(multiplierStr);
  const directTokens: Record<number, string> = {
    0: 'var(--space-0)',
    0.5: 'var(--space-0-5)',
    1: 'var(--space-1)',
    1.5: 'var(--space-1-5)',
    2: 'var(--space-2)',
    2.5: 'var(--space-2-5)',
    3: 'var(--space-3)',
    3.5: 'var(--space-3-5)',
    4: 'var(--space-4)',
    5: 'var(--space-5)',
    6: 'var(--space-6)',
    7: 'var(--space-7)',
    8: 'var(--space-8)',
    9: 'var(--space-9)',
    10: 'var(--space-10)',
    11: 'var(--space-11)',
    12: 'var(--space-12)',
    14: 'var(--space-14)',
    16: 'var(--space-16)',
    18: 'var(--space-18)',
    20: 'var(--space-20)',
    24: 'var(--space-24)',
    28: 'var(--space-28)',
    32: 'var(--space-32)',
  };
  if (n in directTokens) {
    return directTokens[n];
  }
  if (n === 4.5) return 'calc(var(--space-4) + var(--space-0-5))';
  if (n === 6.5) return 'calc(var(--space-6) + var(--space-0-5))';
  if (n === 48) return 'calc(var(--space-24) * 2)';
  if (n === 60) return 'calc(var(--space-20) * 3)';
  if (n === 64) return 'calc(var(--space-32) * 2)';
  if (n === 72) return 'calc(var(--space-24) * 3)';
  if (n === 80) return 'var(--max-w-xs)';
  return `calc(var(--space-1) * ${multiplierStr})`;
}

/**
 * Chuẩn hóa output CSS từ Tailwind v4:
 * 1. Khử toàn bộ Tailwind internal property & Houdini syntax
 * 2. Thay thế spacing thô bằng tokens var(--space-*)
 * 3. Thay thế font-size, border-radius, durations bằng theme tokens
 * 4. Chuyển breakpoint @media chuẩn: mobile (< 750px), tablet (750px), desktop (990px)
 */
export function normalizeCompiledCss(rawCss: string): string {
  let out = rawCss
    // Khử Tailwind Houdini @property & @layer
    .replace(/@property\s+--tw-[^{]+{[^}]+}/g, '')
    .replace(/@layer\s+properties\s*\{[\s\S]*?\}\s*\}\s*\}/g, '')
    .replace(/@keyframes\s+(spin|pulse)\s*\{[\s\S]*?\}\s*\}/g, '')
    .replace(/@keyframes\s+spin\s*\{[\s\S]*?\}/g, '')
    .replace(/@keyframes\s+pulse\s*\{[\s\S]*?\}/g, '')
    // Khử các biến nội bộ của Tailwind & giữ box-shadow token thật
    .replace(/box-shadow:\s*var\(--tw-inset-shadow\)[^;]+;/g, '')
    .replace(/--tw-shadow:\s*0 0 #0000;/g, '')
    .replace(/--tw-shadow:\s*(var\([^;]+?\));/g, 'box-shadow: $1;')
    .replace(/--tw-font-weight:\s*[^;]+;/g, '')
    .replace(/--tw-outline-style:\s*[^;]+;/g, '')
    .replace(/--tw-tracking:\s*[^;]+;/g, '')
    .replace(/--tw-translate-x:\s*([^;]+);\s*translate:\s*var\(--tw-translate-x\)\s*var\(--tw-translate-y\);/g, 'transform: translateX($1);')
    // Sửa các biến undefined nội bộ
    .replace(/border-style:\s*var\(--tw-border-style\);/g, 'border-style: solid;')
    .replace(/border-(top|bottom|left|right)-style:\s*var\(--tw-border-style\);/g, 'border-$1-style: solid;')
    .replace(/--tw-border-style:\s*none;/g, 'border-style: none;')
    .replace(/outline-style:\s*var\(--tw-outline-style\);/g, 'outline-style: solid;')
    .replace(/outline-offset:\s*2px;/g, 'outline-offset: var(--space-0-5);')
    // Line-height
    .replace(/line-height:\s*var\(--tw-leading,\s*var\(--text-[a-z0-9-]+--line-height\)\);/g, 'line-height: var(--line-height-normal);')
    .replace(/line-height:\s*var\(--tw-leading,\s*([^)]+)\);/g, 'line-height: $1;')
    .replace(/--tw-leading:\s*1;/g, 'line-height: var(--line-height-none, 1);')
    .replace(/--tw-leading:\s*calc\(var\(--spacing\)\s*\*\s*5\);/g, 'line-height: var(--line-height-snug, 1.25);')
    .replace(/--tw-leading:\s*var\(--leading-([a-z]+)\);/g, 'line-height: var(--line-height-$1);')
    // Transitions & animations
    .replace(/transition-timing-function:\s*var\(--tw-ease,\s*var\(--default-transition-timing-function\)\);/g, 'transition-timing-function: var(--ease-default);')
    .replace(/transition-duration:\s*var\(--tw-duration,\s*var\(--default-transition-duration\)\);/g, 'transition-duration: var(--duration-fast);')
    .replace(/--tw-duration:\s*200ms;/g, 'transition-duration: var(--duration-normal);')
    .replace(/transition-property:\s*color,\s*background-color,\s*border-color,\s*outline-color,\s*text-decoration-color,\s*fill,\s*stroke,\s*--tw-gradient-from,\s*--tw-gradient-via,\s*--tw-gradient-to;/g,
      'transition-property: color, background-color, border-color, outline-color, opacity, box-shadow, transform;')
    // Spacing
    .replace(/calc\(var\(--spacing\)\s*\*\s*([0-9]+(?:\.[0-9]+)?)\)/g, (_, num) => convertSpacingMultiplier(num))
    .replace(/var\(--spacing\)/g, 'var(--space-1)')
    // Borders & outlines
    .replace(/border-width:\s*0px;/g, 'border-width: var(--border-0);')
    .replace(/border-width:\s*1px;/g, 'border-width: var(--border-hairline);')
    .replace(/border-width:\s*2px;/g, 'border-width: var(--border-emphasis);')
    .replace(/border-(top|bottom|left|right)-width:\s*1px;/g, 'border-$1-width: var(--border-hairline);')
    .replace(/border-(top|bottom|left|right)-width:\s*2px;/g, 'border-$1-width: var(--border-emphasis);')
    .replace(/height:\s*1px;/g, 'height: var(--border-hairline);')
    .replace(/outline-width:\s*2px;/g, 'outline-width: var(--border-emphasis);')
    .replace(/outline-width:\s*1px;/g, 'outline-width: var(--border-hairline);')
    // Border radii
    .replace(/calc\(infinity\s*\*\s*1px\)/g, 'var(--radius-full)')
    .replace(/border-radius:\s*0\.25rem;/g, 'border-radius: var(--radius-sm);')
    .replace(/border-radius:\s*0\.375rem;/g, 'border-radius: var(--radius-md);')
    .replace(/border-radius:\s*0\.5rem;/g, 'border-radius: var(--radius-lg);')
    .replace(/border-radius:\s*0\.75rem;/g, 'border-radius: var(--radius-xl);')
    .replace(/border-radius:\s*1rem;/g, 'border-radius: var(--radius-2xl);')
    .replace(/border-radius:\s*9999px;/g, 'border-radius: var(--radius-full);')
    // Font sizes
    .replace(/font-size:\s*13px;/g, 'font-size: var(--font-size-sm);')
    .replace(/font-size:\s*11px;/g, 'font-size: var(--font-size-xs);')
    .replace(/font-size:\s*10px;/g, 'font-size: var(--font-size-2xs);')
    .replace(/font-size:\s*var\(--text-2xs\);/g, 'font-size: var(--font-size-2xs);')
    .replace(/font-size:\s*var\(--text-xs\);/g, 'font-size: var(--font-size-xs);')
    .replace(/font-size:\s*var\(--text-sm\);/g, 'font-size: var(--font-size-sm);')
    .replace(/font-size:\s*var\(--text-base\);/g, 'font-size: var(--font-size-base);')
    .replace(/font-size:\s*var\(--text-lg\);/g, 'font-size: var(--font-size-lg);')
    .replace(/font-size:\s*var\(--text-xl\);/g, 'font-size: var(--font-size-xl);')
    .replace(/font-size:\s*var\(--text-2xl\);/g, 'font-size: var(--font-size-2xl);')
    .replace(/font-size:\s*var\(--text-3xl\);/g, 'font-size: var(--font-size-3xl);')
    .replace(/font-size:\s*var\(--text-4xl\);/g, 'font-size: var(--font-size-4xl);')
    .replace(/font-size:\s*var\(--text-5xl\);/g, 'font-size: var(--font-size-5xl);')
    // Opacities & durations
    .replace(/opacity:\s*90%;/g, 'opacity: var(--opacity-90);')
    .replace(/opacity:\s*50%;/g, 'opacity: var(--opacity-50);')
    .replace(/opacity:\s*40%;/g, 'opacity: var(--opacity-40);')
    .replace(/opacity:\s*0\.5;/g, 'opacity: var(--opacity-50);')
    .replace(/transition-duration:\s*200ms;/g, 'transition-duration: var(--duration-normal);')
    .replace(/transition-duration:\s*150ms;/g, 'transition-duration: var(--duration-fast);')
    // Aspect ratios
    .replace(/aspect-ratio:\s*1\s*\/\s*1;/g, 'aspect-ratio: var(--aspect-square);')
    .replace(/aspect-ratio:\s*16\s*\/\s*9;/g, 'aspect-ratio: var(--aspect-video);')
    // Containers
    .replace(/max-width:\s*84rem;/g, 'max-width: var(--page-width);')
    // Breakpoints chuẩn đồng bộ Dawn & shopify-theme-dev
    .replace(/@media\s*\(width\s*>=\s*48rem\)/g, '@media screen and (min-width: 750px)')
    .replace(/@media\s*\(width\s*>=\s*64rem\)/g, '@media screen and (min-width: 990px)')
    .replace(/@media\s*\(min-width:\s*768px\)/g, '@media screen and (min-width: 750px)')
    .replace(/@media\s*\(min-width:\s*1024px\)/g, '@media screen and (min-width: 990px)')
    // Static colors
    .replace(/#0000/g, 'transparent')
    .replace(/#fff\b/g, 'var(--color-bg)')
    .replace(/--tw-ring-offset-color:\s*[^;]+;/g, '--tw-ring-offset-color: var(--color-bg);');

  // Dọn dẹp dòng trống thừa
  out = out.replace(/\n{3,}/g, '\n\n').trim();
  return out;
}

const STOREFRONT_THEME_TOKENS = `
@theme inline {
  --font-sans: var(--font-body-family);
  --font-heading: var(--font-heading-family);
  --container-container: var(--container-max-width);
  --container-narrow: var(--container-narrow-width);
  --color-bg: var(--color-background);
  --color-surface: var(--color-surface);
  --color-surface-hover: var(--color-surface-hover);
  --color-surface-active: var(--color-surface-active);
  --color-bubble: var(--color-bubble);
  --color-fg: var(--color-foreground);
  --color-fg-secondary: var(--color-foreground-secondary);
  --color-fg-muted: var(--color-foreground-muted);
  --color-primary: var(--color-primary);
  --color-primary-hover: var(--color-primary-hover);
  --color-primary-soft: var(--color-primary-soft);
  --color-primary-fg: var(--color-primary-foreground);
  --color-border: var(--color-border);
  --color-border-strong: var(--color-border-strong);
  --color-success: var(--color-success);
  --color-warning: var(--color-warning);
  --color-danger: var(--color-danger);
  --radius-surface: var(--surface-radius);
  --radius-card: var(--card-radius);
  --radius-control: var(--control-radius);
  --radius-button: var(--button-radius);
  --aspect-product: var(--card-media-aspect);
  --shadow-soft: var(--shadow-soft);
  --shadow-card: var(--shadow-card);
  --shadow-composer: var(--shadow-composer);
  --shadow-popup: var(--shadow-popup);
}
`;

/**
 * Biên dịch một tập hợp rules { selector: tailwindClasses } sang CSS thuần
 */
export async function compileTailwindRules(
  rules: Record<string, string>,
  options: { storefront?: boolean } = {}
): Promise<string> {
  const themePath = path.resolve('resources/js/opensale/styles/theme.css');
  const baseDir = path.dirname(themePath);
  const themeCss = fs.existsSync(themePath) ? fs.readFileSync(themePath, 'utf-8') : '@import "tailwindcss";';
  const storefrontBlock = options.storefront ? STOREFRONT_THEME_TOKENS : '';

  const marker = '/* __SECTION_COMPILER_START__ */';
  let applyBlock = `\n${marker}\n`;

  for (const [rawSelector, classString] of Object.entries(rules)) {
    const trimmedClasses = classString.trim();
    if (!trimmedClasses) continue;

    let sel = rawSelector.trim();
    if (!sel.startsWith('.') && !sel.startsWith('#') && !sel.startsWith('[') && !sel.includes(' ')) {
      sel = `.${sel}`;
    }

    applyBlock += `${sel} {\n  @apply ${trimmedClasses};\n}\n\n`;
  }

  const fullInput = `${themeCss}\n${storefrontBlock}\n${applyBlock}`;

  const compiler = await compile(fullInput, {
    base: baseDir,
    loadStylesheet: async (id: string, currentBase: string) => {
      if (id === 'tailwindcss' || id.startsWith('tailwindcss/')) {
        const twPath = path.resolve('node_modules/tailwindcss/index.css');
        if (fs.existsSync(twPath)) {
          return { content: fs.readFileSync(twPath, 'utf-8'), base: path.dirname(twPath) };
        }
      }
      const resolved = path.resolve(currentBase, id);
      if (fs.existsSync(resolved)) {
        return { content: fs.readFileSync(resolved, 'utf-8'), base: path.dirname(resolved) };
      }
      return { content: '', base: currentBase };
    },
  });

  const rawCompiled = compiler.build([]);
  
  // Cắt bỏ phần theme.css thừa phía trước, chỉ giữ lại các selector được yêu cầu
  let extracted = rawCompiled;
  const firstSelector = Object.keys(rules)[0]?.trim();
  if (firstSelector) {
    const cleanSel = firstSelector.startsWith('.') || firstSelector.startsWith('#') || firstSelector.startsWith('[')
      ? firstSelector
      : `.${firstSelector}`;
    const firstIdx = rawCompiled.indexOf(cleanSel);
    if (firstIdx !== -1) {
      extracted = rawCompiled.substring(firstIdx);
    }
  }

  return normalizeCompiledCss(extracted);
}

/**
 * Hàm ghi hoặc nối thêm CSS vào file đích
 */
export async function compileAndWriteSectionCss(
  targetFile: string,
  rules: Record<string, string>,
  options: CompileOptions = {}
): Promise<{ css: string; targetFile: string; isValid: boolean; errors: string[] }> {
  const isStorefront = options.storefront ?? /[\\/]themes[\\/]/i.test(path.resolve(targetFile));
  const compiledCss = await compileTailwindRules(rules, { storefront: isStorefront });
  const mode = options.mode || 'append';

  const resolvedPath = path.resolve(targetFile);
  fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });

  let finalFileContent = '';
  if (fs.existsSync(resolvedPath)) {
    const existingContent = fs.readFileSync(resolvedPath, 'utf-8');
    if (mode === 'append') {
      finalFileContent = existingContent.trim() ? `${existingContent.trim()}\n\n${compiledCss}\n` : `${compiledCss}\n`;
    } else {
      finalFileContent = `${compiledCss}\n`;
    }
  } else {
    finalFileContent = `/* ==========================================================================\n   SECTION COMPONENT STYLESHEET\n   Compiler-generated from Tailwind Utility Specs\n   ========================================================================== */\n\n${compiledCss}\n`;
  }

  fs.writeFileSync(resolvedPath, finalFileContent, 'utf-8');

  let isValid = true;
  let errors: string[] = [];

  if (options.validate !== false) {
    const validation = FrontendCodeValidator.validate(resolvedPath, finalFileContent, { isTheme: true });
    isValid = validation.ok;
    errors = validation.errors;
  }

  return {
    css: compiledCss,
    targetFile: resolvedPath,
    isValid,
    errors,
  };
}

// CLI Execution Entrypoint
async function runCli() {
  const args = process.argv.slice(2);
  let targetFile = '';
  let rulesJson = '';
  let mode: 'append' | 'replace' | 'stdout' = 'append';

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--target' || args[i] === '--file' || args[i] === '-f') {
      targetFile = args[++i];
    } else if (args[i] === '--rules' || args[i] === '-r') {
      rulesJson = args[++i];
    } else if (args[i] === '--input' || args[i] === '-i') {
      const inputPath = args[++i];
      if (fs.existsSync(inputPath)) {
        rulesJson = fs.readFileSync(inputPath, 'utf-8');
      }
    } else if (args[i] === '--mode' || args[i] === '-m') {
      mode = args[++i] as any;
    }
  }

  if (!rulesJson) {
    console.error('Usage: npx tsx scripts/compileSectionCss.ts --target <file.css> --rules \'{"selector": "tailwind classes"}\'');
    process.exit(1);
  }

  let rules: Record<string, string>;
  try {
    rules = JSON.parse(rulesJson);
  } catch (err: any) {
    console.error('Invalid JSON for --rules:', err.message);
    process.exit(1);
  }

  if (mode === 'stdout' || !targetFile) {
    const css = await compileTailwindRules(rules);
    console.log(css);
    return;
  }

  const result = await compileAndWriteSectionCss(targetFile, rules, { mode });
  console.log(`✅ [compileSectionCss] Successfully compiled & wrote CSS to: ${result.targetFile}`);
  console.log(`   Rules count: ${Object.keys(rules).length}`);
  console.log(`   Mode: ${mode}`);
  if (result.isValid) {
    console.log(`   Validation: PASS (100% Zero Magic Numbers)`);
  } else {
    console.warn(`   Validation Warnings:`, result.errors);
  }
}

// Run CLI when invoked directly
if (process.argv[1]?.replace(/\\/g, '/').endsWith('compileSectionCss.ts')) {
  runCli().catch((err) => {
    console.error('❌ Error executing compileSectionCss:', err);
    process.exit(1);
  });
}
