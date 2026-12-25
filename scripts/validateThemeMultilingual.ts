/**
 * VENDORED from web-base `scripts/validateThemeMultilingual.ts`
 * (hieudt007/web-base, master b10cc93b69c18fd6d756f49759f3e77ed698c971, blob 9defee67790d532556ba22ce65d2a998de3c76b1). Fetched 2026-12-10 via GitHub MCP.
 * Copied verbatim except this header and the import rewires noted below.
 * Standalone (node:fs/path only).
 * See src/vendor/README.md.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "node:url";

/**
 * CLI Tool: Quét và kiểm định Theme Storefront theo quy chuẩn "100% Đa Ngôn Ngữ (Zero Hardcoded Text)".
 *
 * Kiểm tra các vi phạm:
 * 1. Hardcoded HTML Text Nodes: Text trần kẹp giữa các thẻ HTML (<span>, <p>, <a>, <button>, <label>, <h1-6>, <li>, etc.)
 *    mà không được bọc filter | t hoặc biến Liquid.
 * 2. Hardcoded thuộc tính giao diện: placeholder, aria-label, title, data-*-message, data-*-error.
 * 3. Fallback mặc định chưa chuẩn hóa: {{ settings.xxx | default: 'English Text' }} thay vì bọc | t.
 * 4. Key dịch không tồn tại: {{ 'missing.key' | t }} mà không có trong Platform Master Locales hoặc Theme Locales.
 *
 * Sử dụng:
 *   - Quét toàn bộ theme:   npm run validate:multilingual
 *   - Quét 1 theme cụ thể:  npx tsx scripts/validateThemeMultilingual.ts templates/skeleton
 *   - Quét 1 file cụ thể:   npx tsx scripts/validateThemeMultilingual.ts templates/skeleton/sections/cart-drawer.liquid
 */

interface Violation {
  file: string;
  line: number;
  rule: string;
  snippet: string;
  suggestion: string;
  severity: "error" | "warning";
}

// Danh sách từ/ký hiệu kỹ thuật được phép bỏ qua (không phải text giao diện cần dịch)
const allowedExactStrings = new Set([
  "true", "false", "null", "nil", "none", "auto", "default", "small", "medium", "large", "xlarge",
  "left", "right", "center", "top", "bottom", "all", "get", "post", "submit", "button",
  "text", "number", "email", "tel", "search", "radio", "checkbox", "hidden", "grid", "slider", "carousel",
  "desktop", "mobile", "portrait", "landscape", "square", "wide", "ultrawide", "widescreen",
  "cover", "contain", "index", "overlay", "under", "solid", "outline", "primary", "secondary", "tertiary",
  "fixed", "flexible", "fade", "slide", "white_3col", "standard", "compact",
  "roboto condensed", "roboto mono", "cormorant garamond", "playfair display", "inter", "dm sans", "plus jakarta sans",
  "x", "+", "-", "*", "/", "%", "&", "|", ">", "<", "=", ":", ";", ",", ".", "!", "?",
  "0", "1", "2", "3", "4", "5", "6", "7", "8", "9",
  "px", "rem", "em", "vh", "vw", "deg", "s", "ms",
  "&times;", "&bull;", "&nbsp;", "&copy;", "&reg;", "&trade;", "&mdash;", "&ndash;", "&hellip;",
  "usd", "vnd", "eur", "gbp", "jpy", "cny", "₫", "$", "€", "£", "¥",
  "check", "close", "arrow-right", "arrow-left", "cart", "plus", "minus", "package-closed"
]);

function isNaturalLanguageText(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 2) return false;
  // Bỏ qua nếu chỉ là số hoặc ký tự phân cách/toán tử/tiền tệ đơn thuần
  if (/^[\d\s.,:;!?+*\/\\%|&_\-()\[\]{}#$₫€£¥~<>="'`]+$/.test(trimmed)) return false;
  // Bỏ qua nếu là token whitelist
  if (allowedExactStrings.has(trimmed.toLowerCase())) return false;
  // Bỏ qua nếu là HTML entity đơn lẻ (&times;, &#123;, v.v.)
  if (/^&[a-zA-Z0-9#]+;$/.test(trimmed)) return false;
  // Phải chứa ít nhất 1 ký tự chữ cái (Latin hoặc Tiếng Việt)
  if (!/[a-zA-ZÀ-ỹ]/.test(trimmed)) return false;
  // Bỏ qua CSS variables, URLs, file paths
  if (/^(--[a-z0-9_-]+|\/|https?:\/\/|[a-z0-9_.-]+\.(css|js|png|jpg|svg|json|liquid))/i.test(trimmed)) return false;
  // Bỏ qua template helpers như forloop.index, item.key
  if (/^[a-zA-Z0-9_]+\.[a-zA-Z0-9_]+$/.test(trimmed)) return false;
  return true;
}

function flattenKeys(obj: Record<string, unknown>, prefix = "", res: Set<string> = new Set()): Set<string> {
  for (const [k, v] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      flattenKeys(v as Record<string, unknown>, fullKey, res);
    } else {
      res.add(fullKey);
    }
  }
  return res;
}

const VIETNAMESE_CHAR_RE = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđĐ]/;

function isVietnameseText(text: string): boolean {
  return VIETNAMESE_CHAR_RE.test(text);
}

function loadPlatformKeys(): Set<string> {
  const keys = new Set<string>();
  const localesDir = path.resolve(process.cwd(), "src", "services", "themes", "locales");
  const candidates = ["vi.json", "en.default.json", "lingui.vi.json"];

  for (const file of candidates) {
    const full = path.join(localesDir, file);
    if (fs.existsSync(full)) {
      try {
        const json = JSON.parse(fs.readFileSync(full, "utf8"));
        flattenKeys(json, "", keys);
      } catch (err) {
        console.warn(`[Cảnh báo] Lỗi đọc Platform Locales: ${file}`, err);
      }
    }
  }

  // openc-cli adaptation: the vendored platform dictionary lives next to
  // this package (src/vendor/locales/lingui.vi.json), not under
  // src/services/themes/locales (web-base layout). Load it too so platform
  // keys resolve the same way they do in web-base.
  const vendoredLocalesDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "..",
    "src",
    "vendor",
    "locales",
  );
  for (const file of candidates) {
    const full = path.join(vendoredLocalesDir, file);
    if (fs.existsSync(full)) {
      try {
        const json = JSON.parse(fs.readFileSync(full, "utf8"));
        flattenKeys(json, "", keys);
      } catch (err) {
        console.warn(`[Cảnh báo] Lỗi đọc Platform Locales (vendored): ${file}`, err);
      }
    }
  }

  const adminLingui = path.resolve(process.cwd(), "resources", "js", "locales", "vi.json");
  if (fs.existsSync(adminLingui)) {
    try {
      const json = JSON.parse(fs.readFileSync(adminLingui, "utf8"));
      flattenKeys(json, "", keys);
    } catch {}
  }

  return keys;
}

function collectLiquidFiles(dir: string, fileList: string[] = []): string[] {
  if (!fs.existsSync(dir)) return fileList;
  const entries = fs.readdirSync(dir, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "node_modules" && entry.name !== ".git" && entry.name !== ".cache") {
        collectLiquidFiles(fullPath, fileList);
      }
    } else if (entry.isFile() && entry.name.endsWith(".liquid")) {
      fileList.push(fullPath);
    }
  }

  return fileList;
}

function loadThemeKeys(themeDir: string): Set<string> {
  const keys = new Set<string>();
  const localesDir = path.join(themeDir, "locales");
  if (!fs.existsSync(localesDir)) return keys;

  const files = fs.readdirSync(localesDir).filter((f) => f.endsWith(".json"));
  for (const f of files) {
    try {
      const json = JSON.parse(fs.readFileSync(path.join(localesDir, f), "utf8"));
      flattenKeys(json, "", keys);
    } catch {}
  }
  return keys;
}

function analyzeLiquidFile(filePath: string, validKeys: Set<string>): Violation[] {
  const violations: Violation[] = [];
  const content = fs.readFileSync(filePath, "utf8");
  const lines = content.split("\n");

  let inSchema = false;
  let inComment = false;
  let inScript = false;
  let inStyle = false;

  for (let i = 0; i < lines.length; i++) {
    const lineNum = i + 1;
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    // Quản lý block trạng thái
    if (trimmed.includes("{% schema %}")) inSchema = true;
    if (trimmed.includes("{% endschema %}")) { inSchema = false; continue; }
    if (trimmed.includes("{% comment %}")) inComment = true;
    if (trimmed.includes("{% endcomment %}")) { inComment = false; continue; }
    if (trimmed.includes("<script")) inScript = true;
    if (trimmed.includes("</script>")) { inScript = false; continue; }
    if (trimmed.includes("<style") || trimmed.includes("{% style %}")) inStyle = true;
    if (trimmed.includes("</style>") || trimmed.includes("{% endstyle %}")) { inStyle = false; continue; }

    if (inSchema || inComment || inScript || inStyle) continue;

    // RULE 1: Hardcoded Vietnamese trong | default: 'Text...' (tiếng Anh được translateHtmlWithLingui dịch tự nhiên)
    const defaultRawMatch = rawLine.match(/\|\s*default:\s*['"]([^'"]{2,})['"]/);
    if (defaultRawMatch) {
      const matchedText = defaultRawMatch[1].trim();
      if (!allowedExactStrings.has(matchedText.toLowerCase()) && isVietnameseText(matchedText) && !rawLine.includes("| t")) {
        violations.push({
          file: filePath,
          line: lineNum,
          rule: "HARDCODED_VIETNAMESE_FALLBACK",
          snippet: defaultRawMatch[0],
          suggestion: `Chuyển fallback sang tiếng Anh tự nhiên để Lingui dịch tự động (vd: | default: 'Example heading')`,
          severity: "error",
        });
      }
    }

    // RULE 2: placeholder="Text..." — tiếng Anh tự nhiên được translateHtmlWithLingui dịch tự động; chỉ chặn tiếng Việt cứng
    for (const placeholderMatch of rawLine.matchAll(/placeholder=["']([^"'{%]+)["']/g)) {
      const val = placeholderMatch[1].trim();
      if (isNaturalLanguageText(val) && isVietnameseText(val)) {
        violations.push({
          file: filePath,
          line: lineNum,
          rule: "HARDCODED_VIETNAMESE_PLACEHOLDER",
          snippet: placeholderMatch[0],
          suggestion: `Đổi sang tiếng Anh tự nhiên: placeholder="Search..." để Lingui tự dịch`,
          severity: "error",
        });
      }
    }

    // RULE 3: aria-label="Text..." — tiếng Anh tự nhiên được translateHtmlWithLingui dịch tự động; chỉ chặn tiếng Việt cứng
    for (const ariaLabelMatch of rawLine.matchAll(/aria-label=["']([^"'{%]+)["']/g)) {
      const val = ariaLabelMatch[1].trim();
      if (isNaturalLanguageText(val) && isVietnameseText(val)) {
        violations.push({
          file: filePath,
          line: lineNum,
          rule: "HARDCODED_VIETNAMESE_ARIA_LABEL",
          snippet: ariaLabelMatch[0],
          suggestion: `Đổi sang tiếng Anh tự nhiên: aria-label="Close" để Lingui tự dịch`,
          severity: "error",
        });
      }
    }

    // RULE 4: data-*-error / data-*-message (bị translateHtmlWithLingui bỏ qua nên vẫn cần | t bằng tiếng Anh)
    for (const dataMessageMatch of rawLine.matchAll(/data-[a-z0-9_-]*(?:error|message)=["']([^"'{%]+)["']/gi)) {
      const val = dataMessageMatch[1].trim();
      if (isNaturalLanguageText(val)) {
        violations.push({
          file: filePath,
          line: lineNum,
          rule: "HARDCODED_DATA_MESSAGE",
          snippet: dataMessageMatch[0],
          suggestion: `Bọc flat Message-as-Key tiếng Anh qua | t: ${dataMessageMatch[0].split("=")[0]}="{{ '${isVietnameseText(val) ? "Invalid input" : val}' | t }}"`,
          severity: "error",
        });
      }
    }

    // RULE 5: HTML Text Nodes kẹp trong thẻ — chỉ báo lỗi khi chứa tiếng Việt cứng (tiếng Anh tự nhiên hợp lệ với Lingui)
    const htmlTagMatches = rawLine.matchAll(/<(span|p|a|button|label|h[1-6]|small|strong|b|em|i|td|th|caption|legend|li|summary|div|dt|dd|option|figcaption)(?:\s+[^>]*)?>([\s\S]*?)<\/\1>/gi);
    for (const match of htmlTagMatches) {
      const tag = match[1];
      const innerHtml = match[2];

      const stripped = innerHtml
        .replace(/\{\{[\s\S]*?\}\}/g, "")
        .replace(/\{%[\s\S]*?%\}/g, "")
        .replace(/<[^>]+>/g, "")
        .trim();

      if (isNaturalLanguageText(stripped) && isVietnameseText(stripped)) {
        violations.push({
          file: filePath,
          line: lineNum,
          rule: "HARDCODED_VIETNAMESE_HTML_TEXT",
          snippet: match[0].length > 80 ? match[0].slice(0, 80) + "..." : match[0],
          suggestion: `Đổi chữ trong <${tag}> sang tiếng Anh tự nhiên (vd: Checkout, Log in, Your cart) để Lingui tự dịch`,
          severity: "error",
        });
      }
    }

    // RULE 6: Text Nodes tự do >Text< — chỉ báo lỗi khi chứa tiếng Việt cứng
    const textNodeMatches = rawLine.matchAll(/>([^<>{%]+)</g);
    for (const match of textNodeMatches) {
      const nodeText = match[1]
        .replace(/\{\{[\s\S]*?\}\}/g, "")
        .replace(/\{%[\s\S]*?%\}/g, "")
        .trim();

      if (isNaturalLanguageText(nodeText) && isVietnameseText(nodeText)) {
        const alreadyReported = violations.some((v) => v.line === lineNum && v.snippet.includes(nodeText));
        if (!alreadyReported) {
          violations.push({
            file: filePath,
            line: lineNum,
            rule: "HARDCODED_VIETNAMESE_RAW_TEXT",
            snippet: `>${nodeText}<`,
            suggestion: `Đổi chữ sang tiếng Anh tự nhiên để Lingui tự dịch`,
            severity: "error",
          });
        }
      }
    }

    // RULE 7: Nested key kiểu cũ (sections.x.y) không tồn tại trong từ điển
    const tKeyMatches = rawLine.matchAll(/['"]([a-zA-Z0-9_.-]+)['"]\s*\|\s*t\b/g);
    for (const match of tKeyMatches) {
      const key = match[1];
      const restOfTag = rawLine.slice(match.index! + match[0].length);
      const hasDefaultArg = /:\s*(default:\s*)?['"]/.test(restOfTag);
      if (key.includes(".") && !hasDefaultArg && !validKeys.has(key)) {
        const rootNamespace = key.split(".")[0];
        if (!["general", "sections", "products", "templates", "customer", "blogs", "checkout", "localization", "accessibility", "newsletter", "onboarding"].includes(rootNamespace)) {
          violations.push({
            file: filePath,
            line: lineNum,
            rule: "UNRESOLVED_NESTED_KEY",
            snippet: match[0],
            suggestion: `Tránh dùng nested key '${key}', hãy dùng câu tiếng Anh tự nhiên`,
            severity: "warning",
          });
        }
      }
    }

    // RULE 8: Chữ hoặc biến Liquid dính dấu câu trước thẻ inline (<span>, <strong>...) làm regex tách text node HTML hụt key
    const withoutAttrs = rawLine.replace(/\b[a-zA-Z0-9_:-]+\s*=\s*(?:"[^"]*"|'[^']*')/g, "");
    const withoutFlowTags = withoutAttrs.replace(/\{%-?[\s\S]*?-?%\}/g, "");
    const concatVarMatch = withoutFlowTags.match(/\}\}\s*[,(:;\-–—]+\s*<(?:span|strong|em|b|small|i|a)\b/i);
    const concatTextMatch = withoutFlowTags.match(/>[^<>{%]*[A-Za-zÀ-ỹ][^<>{%]*[,(:;]+\s*<(?:span|strong|em|b|small|i|a)\b/i);
    const concatHit = concatVarMatch || concatTextMatch;
    if (concatHit) {
      violations.push({
        file: filePath,
        line: lineNum,
        rule: "INLINE_CONCAT_BEFORE_TAG",
        snippet: concatHit[0].trim(),
        suggestion: `Bọc biến/chữ đứng trước dấu nối trong thẻ <span>...</span> riêng để HTML Lingui không bị dính dấu câu`,
        severity: "error",
      });
    }

    // RULE 9: Tránh in thẳng biến trạng thái thô financial_status_label / fulfillment_status_label chưa map
    if (
      !rawLine.includes("{% else %}") &&
      /\{\{[^}]*\b(?:financial_status_label|fulfillment_status_label)\b[^}]*\}\}/.test(withoutAttrs)
    ) {
      violations.push({
        file: filePath,
        line: lineNum,
        rule: "RAW_STATUS_LABEL_VAR",
        snippet: rawLine.trim().slice(0, 80),
        suggestion: `Map tường minh bằng {% case order.financial_status %} ra chữ tiếng Anh chuẩn (Paid, Payment pending...) để Lingui dịch đúng`,
        severity: "error",
      });
    }
  }

  return violations;
}

// -----------------------------------------------------------------------------
// CLI Execution
// -----------------------------------------------------------------------------
const args = process.argv.slice(2);
const isStrict = args.includes("--strict");
const targetArgs = args.filter((a) => !a.startsWith("--"));

let targetFiles: string[] = [];
const platformKeys = loadPlatformKeys();

if (targetArgs.length > 0) {
  for (const arg of targetArgs) {
    const resolved = path.resolve(process.cwd(), arg);
    if (!fs.existsSync(resolved)) {
      console.warn(`[Cảnh báo] Không tìm thấy đường dẫn: ${arg}`);
      continue;
    }
    const stat = fs.statSync(resolved);
    if (stat.isDirectory()) {
      targetFiles.push(...collectLiquidFiles(resolved));
    } else if (stat.isFile() && resolved.endsWith(".liquid")) {
      targetFiles.push(resolved);
    }
  }
} else {
  const defaultThemeDir = path.resolve(process.cwd(), "templates", "skeleton");
  if (fs.existsSync(defaultThemeDir)) {
    targetFiles = collectLiquidFiles(defaultThemeDir);
  } else {
    targetFiles = collectLiquidFiles(path.resolve(process.cwd(), "themes"));
  }
}

console.log("\n================================================================================");
console.log("🌐 STOREFRONT MULTILINGUAL VALIDATOR (Zero Hardcoded Text Quality Gate)");
console.log(`📚 Đã nạp ${platformKeys.size} translation keys từ Master Platform Locales`);
console.log(`🔍 Đang quét ${targetFiles.length} file Liquid...`);
console.log("================================================================================\n");

let totalErrors = 0;
let totalWarnings = 0;
const fileViolationsMap = new Map<string, Violation[]>();

for (const file of targetFiles) {
  const parts = file.split(path.sep);
  const themeIndex = parts.indexOf("themes");
  let themeKeys = new Set<string>();
  if (themeIndex !== -1 && parts.length > themeIndex + 2) {
    const themeDir = parts.slice(0, themeIndex + 3).join(path.sep);
    themeKeys = loadThemeKeys(themeDir);
  }

  const combinedKeys = new Set([...platformKeys, ...themeKeys]);
  const violations = analyzeLiquidFile(file, combinedKeys);

  if (violations.length > 0) {
    fileViolationsMap.set(file, violations);
    for (const v of violations) {
      if (v.severity === "error") totalErrors++;
      else totalWarnings++;
    }
  }
}

if (fileViolationsMap.size === 0) {
  console.log("✅ TUYỆT VỜI: 100% file Liquid tuân thủ nghiêm ngặt chuẩn Đa Ngôn Ngữ! (0 vi phạm)\n");
  process.exit(0);
} else {
  for (const [file, violations] of fileViolationsMap) {
    const relPath = path.relative(process.cwd(), file);
    console.log(`📄 \x1b[36m${relPath}\x1b[0m (${violations.length} vi phạm):`);
    for (const v of violations) {
      const color = v.severity === "error" ? "\x1b[31m[LỖI]\x1b[0m" : "\x1b[33m[CẢNH BÁO]\x1b[0m";
      console.log(`   line ${v.line} ${color} \x1b[1m${v.rule}\x1b[0m: ${v.snippet}`);
      console.log(`     👉 Gợi ý: \x1b[32m${v.suggestion}\x1b[0m`);
    }
    console.log("");
  }

  console.log("--------------------------------------------------------------------------------");
  console.log(`📊 TỔNG KẾT: ${fileViolationsMap.size} file vi phạm | \x1b[31m${totalErrors} LỖI\x1b[0m | \x1b[33m${totalWarnings} CẢNH BÁO\x1b[0m`);
  console.log("--------------------------------------------------------------------------------\n");

  if (isStrict && totalErrors > 0) {
    process.exit(1);
  } else {
    process.exit(totalErrors > 0 ? 1 : 0);
  }
}
