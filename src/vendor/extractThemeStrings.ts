/**
 * VENDORED from web-base `scripts/extractThemeStrings.ts`
 * (hieudt007/web-base, master 09232c20). One adaptation vs the original,
 * documented below: the platform master dictionary is resolved from the
 * copy vendored with this package when the command is NOT run inside a
 * web-base checkout (see `platformLinguiPath`). Everything else — the
 * extraction regexes, the anti-pattern linter and the Lingui dictionary
 * logic — is verbatim. See src/vendor/README.md.
 */
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import path from "node:path";

/**
 * CLI Tool: Quét toàn bộ text hardcoded trong Theme Storefront (Chụp X-quang),
 * ĐÁNH GIÁ & LINT chống Anti-pattern đưa nhãn UI cơ bản vào Section Settings,
 * phân loại ranh giới giữa PLATFORM MASTER KEYS và THEME SPECIFIC KEYS,
 * và tự động cập nhật từ điển Lingui phẳng cho theme.
 *
 * Sử dụng (trong gói openc-cli này, qua lệnh `openc extract`):
 *   - Quét, kiểm tra linter và xem báo cáo phân loại:
 *       openc extract openc
 *   - Quét và tự động ghi các chuỗi theme mới vào locales của theme:
 *       openc extract openc --write
 * (Trong web-base gốc, lệnh tương đương là
 * `npx tsx scripts/extractThemeStrings.ts themes/_system/openc [--write]`.)
 */

// Danh sách các từ khóa thương mại điện tử phổ quát (Ưu tiên đưa vào Platform Core)
const UNIVERSAL_ECOMMERCE_PATTERNS = [
  /\b(cart|bag|checkout|subtotal|total|tax|shipping|order|discount|promo|coupon|notes?)\b/i,
  /\b(add|remove|update|increase|decrease|quantity|qty|clear|apply|view|buy|continue)\b/i,
  /\b(product|item|variant|stock|sold out|in stock|out of stock|price|regular|sale|unit)\b/i,
  /\b(search|find|results?|filter|sort|page|pagination|previous|next|browse)\b/i,
  /\b(login|sign in|register|create account|logout|sign out|password|email|customer|account)\b/i,
  /\b(close|menu|loading|subscribe|share|vendor|category|collection|brand)\b/i,
  /\b(free shipping|you may also like|special instructions|back to)\b/i
];

// Danh sách pattern nhận diện NHÃN GIAO DIỆN CƠ BẢN (UI_STATIC_LABEL)
// Các nhãn này TUYỆT ĐỐI CẤM đưa vào section settings / schema. Bắt buộc để text tĩnh trong Liquid để Lingui dịch.
const UI_STATIC_LABEL_PATTERNS = [
  /\b(sign in|sign out|log in|log out|register|create account|password|enter password)\b/i,
  /\b(one-time access code|verification code|phone number|phone number or email)\b/i,
  /\b(client services|client account|welcome back|total orders|total spent|order history|no orders yet)\b/i,
  /\b(cart|your cart|shopping cart|empty cart|subtotal|shipping|free shipping|discount|taxes and shipping)\b/i,
  /\b(checkout|payment method|delivery details|shipping address|billing address|order summary)\b/i,
  /\b(product|qty|quantity|price|total|placed|back to order history|back to journal|back to cart)\b/i
];

// Danh sách các id setting có dấu hiệu là nhãn UI cơ bản (Anti-Pattern)
const SUSPICIOUS_UI_SETTING_IDS = [
  /^col_/i,
  /^table_col_/i,
  /^back_label$/i,
  /^logout_label$/i,
  /^orders_count_label$/i,
  /^total_spent_label$/i,
  /^orders_heading$/i,
  /^empty_title$/i,
  /^empty_button_label$/i,
  /^password_label$/i,
  /^password_placeholder$/i,
  /^subtotal_label$/i,
  /^total_label$/i,
  /^shipping_label$/i,
  /^free_shipping_text$/i,
  /^discount_label$/i,
  /^items_title$/i,
  /^shipping_title$/i,
  /^payment_title$/i,
  /^placed_label$/i,
  /^title_prefix$/i,
  /.*_placeholder$/i,
  /.*_error$/i
];

// Danh sách từ/ký hiệu kỹ thuật được phép bỏ qua (không phải text giao diện cần dịch)
const ALLOWED_EXACT_STRINGS = new Set([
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
  "check", "close", "arrow-right", "arrow-left", "cart", "plus", "minus", "package-closed",
  "main-menu", "footer-menu", "page-width", "product-grid", "featured item"
]);

function isNaturalLanguageText(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 2) return false;
  // Bỏ qua nếu chỉ là số hoặc ký tự phân cách/toán tử/tiền tệ đơn thuần
  if (/^[\d\s.,:;!?+*\/\\%|&_\-()\[\]{}#$₫€£¥~<>="'`]+$/.test(trimmed)) return false;
  // Bỏ qua nếu là token whitelist
  if (ALLOWED_EXACT_STRINGS.has(trimmed.toLowerCase())) return false;
  // Bỏ qua nếu là HTML entity đơn lẻ (&times;, &#123;, v.v.)
  if (/^&[a-zA-Z0-9#]+;$/.test(trimmed)) return false;
  // Bỏ qua query filters kỹ thuật (filter.v.price.gte, filter.p.tag, v.v.)
  if (/^filter\.[a-z0-9_.]+/i.test(trimmed)) return false;
  // Phải chứa ít nhất 1 ký tự chữ cái (Latin hoặc Tiếng Việt)
  if (!/[a-zA-ZÀ-ỹ]/.test(trimmed)) return false;
  // Bỏ qua CSS variables, URLs, file paths
  if (/^(--[a-z0-9_-]+|\/|https?:\/\/|[a-z0-9_.-]+\.(css|js|png|jpg|svg|json|liquid))/i.test(trimmed)) return false;
  // Bỏ qua template helpers như forloop.index, item.key
  if (/^[a-zA-Z0-9_]+\.[a-zA-Z0-9_]+$/.test(trimmed)) return false;
  return true;
}

function collectFiles(dir: string, extensions: string[], fileList: string[] = []): string[] {
  if (!fs.existsSync(dir)) return fileList;
  const entries = fs.readdirSync(dir, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "node_modules" && entry.name !== ".git" && entry.name !== ".cache") {
        collectFiles(fullPath, extensions, fileList);
      }
    } else if (entry.isFile()) {
      if (extensions.some((ext) => entry.name.endsWith(ext))) {
        fileList.push(fullPath);
      }
    }
  }

  return fileList;
}

/**
 * Đánh giá vai trò của chuỗi:
 * - UI_STATIC_LABEL: Nhãn UI cơ bản, CẤM đưa vào setting, bắt buộc để text tĩnh trong Liquid cho Lingui dịch.
 * - MARKETING_DYNAMIC_SETTING: Nội dung marketing, tiêu đề section, banner... hợp lệ làm setting nếu cần.
 */
function evaluateTextRole(text: string): "UI_STATIC_LABEL" | "MARKETING_DYNAMIC_SETTING" {
  if (UI_STATIC_LABEL_PATTERNS.some((p) => p.test(text))) {
    return "UI_STATIC_LABEL";
  }
  return "MARKETING_DYNAMIC_SETTING";
}

interface AntiPatternIssue {
  file: string;
  line: number;
  type: "SCHEMA_SETTING" | "TEMPLATE_JSON";
  idOrKey: string;
  value: string;
  reason: string;
}

/**
 * Linter: Quét và phát hiện Anti-Pattern đưa nhãn UI cơ bản vào Section Settings hoặc Template JSON
 */
function lintAntiPatterns(liquidFiles: string[], jsonFiles: string[]): AntiPatternIssue[] {
  const issues: AntiPatternIssue[] = [];

  // 1. Quét schemas trong các file Liquid
  for (const file of liquidFiles) {
    const content = fs.readFileSync(file, "utf8");
    const schemaMatch = content.match(/\{%\s*schema\s*%\}([\s\S]*?)\{%\s*endschema\s*%\}/);
    if (!schemaMatch) continue;

    try {
      const schema = JSON.parse(schemaMatch[1]);
      const settings = Array.isArray(schema.settings) ? schema.settings : [];

      for (const setting of settings) {
        if (!setting || typeof setting !== "object") continue;
        const id = setting.id || "";
        const defaultVal = typeof setting.default === "string" ? setting.default : "";

        const isSuspiciousId = SUSPICIOUS_UI_SETTING_IDS.some((p) => p.test(id));
        const isUiLabelVal = evaluateTextRole(defaultVal) === "UI_STATIC_LABEL";

        if (isSuspiciousId || (isUiLabelVal && !id.includes("heading") && !id.includes("title"))) {
          issues.push({
            file,
            line: 1,
            type: "SCHEMA_SETTING",
            idOrKey: id,
            value: defaultVal,
            reason: `Khai báo id="${id}" (default: "${defaultVal}") là nhãn UI tĩnh. CẤM đưa vào schema settings, cần chuyển thành text tĩnh trong Liquid để Lingui tự động dịch.`
          });
        }
      }
    } catch {
      // Bỏ qua lỗi parse JSON schema nếu schema đang dùng cú pháp đặc thù
    }
  }

  // 2. Quét templates JSON
  for (const file of jsonFiles) {
    if (!file.includes("templates")) continue;
    try {
      const data = JSON.parse(fs.readFileSync(file, "utf8"));
      if (!data.sections) continue;

      for (const [secKey, secVal] of Object.entries<any>(data.sections)) {
        if (!secVal || !secVal.settings) continue;
        for (const [settingKey, settingVal] of Object.entries<any>(secVal.settings)) {
          if (typeof settingVal !== "string") continue;
          const isSuspiciousId = SUSPICIOUS_UI_SETTING_IDS.some((p) => p.test(settingKey));
          if (isSuspiciousId) {
            issues.push({
              file,
              line: 1,
              type: "TEMPLATE_JSON",
              idOrKey: `${secKey}.${settingKey}`,
              value: settingVal,
              reason: `Template gán cứng nhãn UI tĩnh "${settingKey}": "${settingVal}". Cần dọn sạch khỏi file JSON.`
            });
          }
        }
      }
    } catch {}
  }

  return issues;
}

function extractStringsFromLiquid(filePath: string): Map<string, { file: string; line: number; type: string }[]> {
  const results = new Map<string, { file: string; line: number; type: string }[]>();
  const content = fs.readFileSync(filePath, "utf8");
  const lines = content.split("\n");

  let inSchema = false;
  let inComment = false;
  let inScript = false;
  let inStyle = false;

  function addOccurrence(text: string, line: number, type: string) {
    const trimmed = text.trim();
    if (!isNaturalLanguageText(trimmed)) return;
    if (!results.has(trimmed)) {
      results.set(trimmed, []);
    }
    results.get(trimmed)!.push({ file: filePath, line, type });
  }

  for (let i = 0; i < lines.length; i++) {
    const lineNum = i + 1;
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    // Quản lý block trạng thái
    if (trimmed.includes("{% schema %}")) { inSchema = true; continue; }
    if (trimmed.includes("{% endschema %}")) { inSchema = false; continue; }
    if (trimmed.includes("{% comment %}")) inComment = true;
    if (trimmed.includes("{% endcomment %}")) { inComment = false; continue; }
    if (trimmed.includes("<script")) inScript = true;
    if (trimmed.includes("</script>")) { inScript = false; continue; }
    if (trimmed.includes("<style") || trimmed.includes("{% style %}")) inStyle = true;
    if (trimmed.includes("</style>") || trimmed.includes("{% endstyle %}")) { inStyle = false; continue; }

    if (inComment || inScript || inStyle) continue;

    // Khi trong schema: quét các giá trị default
    if (inSchema) {
      const defaultSchemaMatches = rawLine.matchAll(/"default"\s*:\s*"([^"]{2,})"/g);
      for (const m of defaultSchemaMatches) {
        addOccurrence(m[1], lineNum, "schema_default");
      }
      continue;
    }

    // 1. Quét các lời gọi | t với text tự nhiên: {{ 'Add to Bag' | t }}
    const tCallMatches = rawLine.matchAll(/['"]([a-zA-ZÀ-ỹ0-9\s_-]{2,})['"]\s*\|\s*t\b/g);
    for (const m of tCallMatches) {
      addOccurrence(m[1], lineNum, "filter_t");
    }

    // 2. Quét Liquid Fallback: | default: 'Some English Text'
    const defaultMatches = rawLine.matchAll(/\|\s*default:\s*['"]([A-Za-zÀ-ỹ0-9\s_.,!?-]{2,})['"]/g);
    for (const m of defaultMatches) {
      addOccurrence(m[1], lineNum, "liquid_default");
    }

    // 3. Quét thuộc tính UI: placeholder, aria-label, title
    const attrMatches = rawLine.matchAll(/\b(placeholder|aria-label|title)=["']([^"'{%]+)["']/gi);
    for (const m of attrMatches) {
      addOccurrence(m[2], lineNum, `attr_${m[1].toLowerCase()}`);
    }

    // 4. Quét Text Nodes HTML nằm giữa >...<
    const textNodeMatches = rawLine.matchAll(/>([^<>{%]+)</g);
    for (const m of textNodeMatches) {
      const cleaned = m[1].replace(/\{\{[\s\S]*?\}\}/g, "").replace(/\{%[\s\S]*?%\}/g, "").trim();
      addOccurrence(cleaned, lineNum, "html_text_node");
    }
  }

  return results;
}

function extractStringsFromJson(filePath: string): Map<string, { file: string; line: number; type: string }[]> {
  const results = new Map<string, { file: string; line: number; type: string }[]>();
  const content = fs.readFileSync(filePath, "utf8");

  function addOccurrence(text: string, type: string) {
    const stripped = text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    if (!isNaturalLanguageText(stripped)) return;
    if (!results.has(stripped)) {
      results.set(stripped, []);
    }
    results.get(stripped)!.push({ file: filePath, line: 1, type });
  }

  try {
    const data = JSON.parse(content);
    function traverse(obj: any) {
      if (!obj) return;
      if (typeof obj === "string") {
        addOccurrence(obj, "json_setting");
      } else if (Array.isArray(obj)) {
        for (const item of obj) traverse(item);
      } else if (typeof obj === "object") {
        for (const [key, val] of Object.entries(obj)) {
          if (["type", "id", "name", "category", "order", "block_order"].includes(key)) continue;
          traverse(val);
        }
      }
    }
    traverse(data);
  } catch {}

  return results;
}

function loadJson(filePath: string): Record<string, string> {
  if (!fs.existsSync(filePath)) return {};
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return {};
  }
}

// -----------------------------------------------------------------------------
// CLI Execution
// -----------------------------------------------------------------------------
const args = process.argv.slice(2);
const shouldWrite = args.includes("--write");
const targetArgs = args.filter((a) => !a.startsWith("--"));

const targetTheme = targetArgs[0] || "themes/_system/openc";
const resolvedThemeDir = path.resolve(process.cwd(), targetTheme);

if (!fs.existsSync(resolvedThemeDir)) {
  console.error(`❌ Không tìm thấy thư mục theme: ${targetTheme}`);
  process.exit(1);
}

// 1. Nạp từ điển Platform Core. Trong checkout web-base thì dùng chính từ
// điển của repo đó; còn khi chạy standalone thì dùng bản copy kèm theo gói
// này (src/vendor/locales/lingui.vi.json, copy từ web-base master 09232c20).
// `loadJson` trả {} khi file không tồn tại nên lệnh vẫn chạy được nếu cả hai
// đều vắng — chỉ là các chuỗi platform sẽ bị xếp vào "chưa dịch".
const cwdPlatformPath = path.resolve(process.cwd(), "src", "services", "themes", "locales", "lingui.vi.json");
const vendorPlatformPath = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "locales",
  "lingui.vi.json",
);
const platformLinguiPath = fs.existsSync(cwdPlatformPath) ? cwdPlatformPath : vendorPlatformPath;
const platformDict = loadJson(platformLinguiPath);

// 2. Nạp từ điển Theme Specific (nếu có)
const themeLocalesDir = path.join(resolvedThemeDir, "locales");
const themeLinguiPath = path.join(themeLocalesDir, "lingui.vi.json");
const themeDict = loadJson(themeLinguiPath);

// 3. Thu thập toàn bộ file Liquid và file JSON cấu hình của theme (bỏ qua settings_schema.json nội bộ)
const liquidFiles = collectFiles(resolvedThemeDir, [".liquid"]);
const jsonFiles = collectFiles(resolvedThemeDir, [".json"]).filter((f) => !f.includes("locales") && !f.includes("settings_schema.json"));

console.log("\n================================================================================");
console.log(`🔍 THEME TEXT EXTRACTION & LINTER TOOL (CHỤP X-QUANG & ĐÁNH GIÁ TEXT)`);
console.log(`📁 Theme: \x1b[36m${targetTheme}\x1b[0m (${liquidFiles.length} file Liquid, ${jsonFiles.length} file JSON)`);
console.log(`📚 Platform Dictionary: ${Object.keys(platformDict).length} keys`);
console.log(`🎨 Theme Dictionary: ${Object.keys(themeDict).length} keys`);
console.log("================================================================================\n");

// 4. KIỂM TRA LINTER ANTI-PATTERN: Nhãn UI cơ bản bị biến thành setting
const antiPatterns = lintAntiPatterns(liquidFiles, jsonFiles);
if (antiPatterns.length > 0) {
  console.log("--------------------------------------------------------------------------------");
  console.log(`🚨 \x1b[31;1mCẢNH BÁO ANTI-PATTERN: PHÁT HIỆN ${antiPatterns.length} NHÃN UI CƠ BẢN BỊ ĐƯA VÀO SETTING\x1b[0m`);
  console.log("   Quy chuẩn: Các nhãn giao diện (Sign In, Password, Subtotal, Back, Product, Qty...)");
  console.log("   phải là TEXT TĨNH trong Liquid để Lingui tự động dịch, TUYỆT ĐỐI CẤM đưa vào schema/template!");
  console.log("--------------------------------------------------------------------------------");
  for (const issue of antiPatterns) {
    const relFile = path.relative(process.cwd(), issue.file);
    console.log(`   \x1b[31m[${issue.type}]\x1b[0m ${relFile}: \x1b[1m${issue.idOrKey}\x1b[0m`);
    console.log(`     └─ \x1b[33m${issue.reason}\x1b[0m`);
  }
  console.log("--------------------------------------------------------------------------------\n");
} else {
  console.log(`✅ \x1b[32;1mLINTER CHUẨN: 0 phát hiện Anti-Pattern nhãn UI tĩnh trong Section Settings / Templates!\x1b[0m\n`);
}

// 5. Quét và tổng hợp tất cả các chuỗi
const allDiscoveredStrings = new Map<string, { file: string; line: number; type: string }[]>();

for (const file of liquidFiles) {
  const fileStrings = extractStringsFromLiquid(file);
  for (const [str, occurrences] of fileStrings) {
    if (!allDiscoveredStrings.has(str)) {
      allDiscoveredStrings.set(str, []);
    }
    allDiscoveredStrings.get(str)!.push(...occurrences);
  }
}

for (const file of jsonFiles) {
  const jsonStrings = extractStringsFromJson(file);
  for (const [str, occurrences] of jsonStrings) {
    if (!allDiscoveredStrings.has(str)) {
      allDiscoveredStrings.set(str, []);
    }
    allDiscoveredStrings.get(str)!.push(...occurrences);
  }
}

// 6. Phân loại và Đánh giá vai trò kiến trúc
interface StringItem {
  text: string;
  category: "PLATFORM_COVERED" | "THEME_COVERED" | "UNTRANSLATED_PLATFORM" | "UNTRANSLATED_THEME";
  role: "UI_STATIC_LABEL" | "MARKETING_DYNAMIC_SETTING";
  occurrences: number;
  sampleLocation: string;
}

const categorized: StringItem[] = [];

for (const [text, occurrences] of allDiscoveredStrings) {
  const sample = `${path.relative(process.cwd(), occurrences[0].file)}:${occurrences[0].line}`;
  const role = evaluateTextRole(text);

  if (platformDict[text]) {
    categorized.push({ text, category: "PLATFORM_COVERED", role, occurrences: occurrences.length, sampleLocation: sample });
  } else if (themeDict[text]) {
    categorized.push({ text, category: "THEME_COVERED", role, occurrences: occurrences.length, sampleLocation: sample });
  } else {
    // Chưa được dịch: Phân loại xem nên vào Platform hay Theme
    const isUniversal = UNIVERSAL_ECOMMERCE_PATTERNS.some((p) => p.test(text));
    if (isUniversal || role === "UI_STATIC_LABEL") {
      categorized.push({ text, category: "UNTRANSLATED_PLATFORM", role, occurrences: occurrences.length, sampleLocation: sample });
    } else {
      categorized.push({ text, category: "UNTRANSLATED_THEME", role, occurrences: occurrences.length, sampleLocation: sample });
    }
  }
}

// Thống kê
const platformCovered = categorized.filter((c) => c.category === "PLATFORM_COVERED");
const themeCovered = categorized.filter((c) => c.category === "THEME_COVERED");
const untranslatedPlatform = categorized.filter((c) => c.category === "UNTRANSLATED_PLATFORM");
const untranslatedTheme = categorized.filter((c) => c.category === "UNTRANSLATED_THEME");

const totalStrings = categorized.length;
const totalCovered = platformCovered.length + themeCovered.length;
const coveragePercent = totalStrings > 0 ? ((totalCovered / totalStrings) * 100).toFixed(1) : "100";

console.log("--------------------------------------------------------------------------------");
console.log(`📊 BÁO CÁO PHÂN LOẠI & ĐÁNH GIÁ CHUỖI VĂN BẢN:`);
console.log(`   - Tổng số chuỗi văn bản tự nhiên: \x1b[1m${totalStrings}\x1b[0m`);
console.log(`   - Đã được dịch (Coverage):         \x1b[32m${totalCovered} (${coveragePercent}%)\x1b[0m`);
console.log(`     ├─ Phủ bởi Platform Master:     \x1b[36m${platformCovered.length}\x1b[0m`);
console.log(`     └─ Phủ bởi Theme Specific:      \x1b[36m${themeCovered.length}\x1b[0m`);
console.log(`   - Chưa dịch:                      \x1b[33m${untranslatedPlatform.length + untranslatedTheme.length}\x1b[0m`);
console.log(`     ├─ Đề xuất vào Platform:        \x1b[33m${untranslatedPlatform.length}\x1b[0m (Từ vựng e-commerce chung)`);
console.log(`     └─ Đề xuất vào Theme:           \x1b[33m${untranslatedTheme.length}\x1b[0m (Copy marketing riêng)`);
console.log("--------------------------------------------------------------------------------\n");

// Hiển thị chi tiết các từ chưa dịch kèm đánh giá vai trò
if (untranslatedPlatform.length > 0) {
  console.log(`🌐 \x1b[33mCÁC TỪ CHƯA DỊCH CẦN BỔ SUNG VÀO PLATFORM MASTER\x1b[0m (${path.relative(process.cwd(), platformLinguiPath) || platformLinguiPath}):`);
  for (const item of untranslatedPlatform) {
    const roleBadge = item.role === "UI_STATIC_LABEL" 
      ? "\x1b[35m[UI_STATIC_LABEL: CẤM LÀM SETTING]\x1b[0m" 
      : "\x1b[34m[MARKETING_DYNAMIC]\x1b[0m";
    console.log(`   • "\x1b[1m${item.text}\x1b[0m" ${roleBadge} (${item.occurrences} lần, ví dụ: ${item.sampleLocation})`);
  }
  console.log("");
}

if (untranslatedTheme.length > 0) {
  console.log("🎨 \x1b[35mCÁC TỪ CHƯA DỊCH THUỘC VỀ RIÊNG THEME\x1b[0m (themes/<slug>/locales/lingui.vi.json):");
  for (const item of untranslatedTheme) {
    const roleBadge = item.role === "UI_STATIC_LABEL" 
      ? "\x1b[35m[UI_STATIC_LABEL: CẤM LÀM SETTING]\x1b[0m" 
      : "\x1b[34m[MARKETING_DYNAMIC]\x1b[0m";
    console.log(`   • "\x1b[1m${item.text}\x1b[0m" ${roleBadge} (${item.occurrences} lần, ví dụ: ${item.sampleLocation})`);
  }
  console.log("");
}

// Nếu có cờ --write: tự động cập nhật vào theme locales
if (shouldWrite && untranslatedTheme.length > 0) {
  fs.mkdirSync(themeLocalesDir, { recursive: true });
  const updatedThemeDict = { ...themeDict };
  for (const item of untranslatedTheme) {
    if (!updatedThemeDict[item.text]) {
      updatedThemeDict[item.text] = item.text; // Để text tiếng Anh làm placeholder, dev/AI dịch sau
    }
  }
  fs.writeFileSync(themeLinguiPath, JSON.stringify(updatedThemeDict, null, 2), "utf8");
  console.log(`💾 \x1b[32mĐÃ TỰ ĐỘNG GHI ${untranslatedTheme.length} CHUỖI VÀO: ${path.relative(process.cwd(), themeLinguiPath)}\x1b[0m\n`);
} else if (!shouldWrite && (untranslatedPlatform.length > 0 || untranslatedTheme.length > 0)) {
  console.log(`💡 Mẹo: Chạy lại với cờ \x1b[1m--write\x1b[0m để tự động ghi các chuỗi riêng vào locales của theme.`);
}
