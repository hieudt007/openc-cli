/**
 * VENDORED from web-base `scripts/validateThemeCss.ts`
 * (hieudt007/web-base, master b10cc93b69c18fd6d756f49759f3e77ed698c971, blob aa6c56230364454afe086f68bf8a6db5e923e25d). Fetched 2026-12-10 via GitHub MCP.
 * Copied verbatim except this header and the import rewires noted below.
 * Imports rewired to ../src/vendor/: schemeAliasCheck.js, themeTailwindGuard.js, FrontendCodeValidator.js.
 * Rewired imports: ../src/services/themes/schemeAliasCheck.js -> ../src/vendor/schemeAliasCheck.js; ../src/services/themes/themeTailwindGuard.js -> ../src/vendor/themeTailwindGuard.js; ../src/services/validation/FrontendCodeValidator.js -> ../src/vendor/FrontendCodeValidator.js.
 * See src/vendor/README.md.
 */
import fs from "fs";
import path from "path";
import { findDeadSchemeFields, findUnscopedColorAliases } from "../src/vendor/schemeAliasCheck.js";
import { findTailwindLeaks } from "../src/vendor/themeTailwindGuard.js";
import { FrontendCodeValidator } from "../src/vendor/FrontendCodeValidator.js";

/**
 * CLI Tool: Quét và kiểm tra các file CSS của Theme theo chuẩn "Zero Magic Numbers".
 * Sử dụng:
 *   - Quét toàn bộ theme: npm run validate:theme
 *   - Quét file cụ thể:   npm run validate:theme themes/skeleton/assets/base.css
 */

function collectCssFiles(dir: string, fileList: string[] = []): string[] {
  if (!fs.existsSync(dir)) return fileList;
  const entries = fs.readdirSync(dir, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "node_modules") {
        collectCssFiles(fullPath, fileList);
      }
    } else if (entry.isFile() && entry.name.endsWith(".css")) {
      // Bỏ qua các file CSS bundle do Tailwind/Vite biên dịch tự động
      if (!entry.name.endsWith(".min.css")) {
        fileList.push(fullPath);
      }
    }
  }

  return fileList;
}

const args = process.argv.slice(2);
let targetFiles: string[] = [];

if (args.length > 0) {
  // Người dùng truyền file hoặc thư mục cụ thể
  for (const arg of args) {
    const resolved = path.resolve(process.cwd(), arg);
    if (!fs.existsSync(resolved)) {
      console.warn(`[Cảnh báo] Không tìm thấy đường dẫn: ${arg}`);
      continue;
    }
    const stat = fs.statSync(resolved);
    if (stat.isDirectory()) {
      targetFiles.push(...collectCssFiles(resolved));
    } else if (stat.isFile() && (resolved.endsWith(".css") || resolved.endsWith(".liquid"))) {
      targetFiles.push(resolved);
    }
  }
} else {
  // Mặc định quét thư mục themes/ (loại trừ dawn)
  const themesDir = path.resolve(process.cwd(), "themes");
  targetFiles = collectCssFiles(themesDir);
}

if (targetFiles.length === 0) {
  console.log("Không tìm thấy file CSS nào để kiểm tra.");
  process.exit(0);
}

console.log(`\n🔍 Đang kiểm tra ${targetFiles.length} file CSS của Theme theo chuẩn Zero Magic Numbers...\n`);

// Kiểm tra vi phạm SVG Icon trong thư mục assets
function checkSvgAssets(dir: string): string[] {
  const svgViolations: string[] = [];
  if (!fs.existsSync(dir)) return svgViolations;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "node_modules") {
        svgViolations.push(...checkSvgAssets(fullPath));
      }
    } else if (entry.isFile() && entry.name.endsWith(".svg")) {
      const rel = path.relative(process.cwd(), fullPath).replace(/\\/g, "/");
      if (rel.includes("/assets/") && !rel.includes("/assets/icons/")) {
        svgViolations.push(
          `❌ ${rel}:\n   [Vi phạm quy chuẩn SVG Icon] File SVG (${entry.name}) nằm ngoài thư mục assets/icons/. Toàn bộ icon vector bắt buộc phải đặt tại assets/icons/<name>.svg và gọi qua {% icon '<name>' %}.`
        );
      }
    }
  }
  return svgViolations;
}

let totalErrors = 0;
let failedFilesCount = 0;

const rawTarget = args.length > 0 ? path.resolve(process.cwd(), args[0]) : path.resolve(process.cwd(), "themes");
const svgScanTarget = fs.existsSync(rawTarget) && fs.statSync(rawTarget).isFile() ? path.dirname(rawTarget) : rawTarget;
const svgErrors = checkSvgAssets(svgScanTarget);
if (svgErrors.length > 0) {
  for (const err of svgErrors) {
    console.error(err);
    console.error("");
    totalErrors++;
  }
}

for (const file of targetFiles) {
  const relPath = path.relative(process.cwd(), file).replace(/\\/g, "/");
  const content = fs.readFileSync(file, "utf-8");

  const validation = FrontendCodeValidator.validate(relPath, content, {
    isTheme: true,
    allowModifyTokens: true,
  });

  if (!validation.ok) {
    failedFilesCount++;
    console.error(`❌ ${relPath}:`);
    for (const err of validation.errors) {
      console.error(`   ${err}`);
      totalErrors++;
    }
    console.error("");
  }
}


// Alias mau o :root phai duoc khai bao lai trong khoi scheme, neu khong doi scheme cua section khong doi mau chu/nen con.
const systemThemesDir = path.resolve(process.cwd(), "themes", "_system");
if (args.length === 0 && fs.existsSync(systemThemesDir)) {
  for (const name of fs.readdirSync(systemThemesDir)) {
    const missing = findUnscopedColorAliases(path.join(systemThemesDir, name));
    if (missing.length > 0) {
      failedFilesCount++;
      console.error(`❌ themes/_system/${name}/snippets/theme-variables.liquid: alias mau chua khai bao lai trong khoi scheme (doi scheme se khong doi mau):`);
      for (const m of missing) {
        console.error(`   ${m}`);
        totalErrors++;
      }
      console.error("");
    }
    const tw = findTailwindLeaks(path.join(systemThemesDir, name));
    if (tw.length > 0) {
      failedFilesCount++;
      console.error(`❌ themes/_system/${name}: chi theme openc duoc dung Tailwind, theme nay phai CSS thuan: ${tw.join(", ")}`);
      totalErrors += tw.length;
      console.error("");
    }
    const dead = findDeadSchemeFields(path.join(systemThemesDir, name));
    if (dead.length > 0) {
      failedFilesCount++;
      console.error(`❌ themes/_system/${name}: editor cho chinh mau scheme nhung theme-variables.liquid khong dung (doi khong co tac dung): ${dead.join(", ")}`);
      totalErrors += dead.length;
      console.error("");
    }
  }
}

if (totalErrors === 0) {
  console.log(`✅ TUYỆT VỜI: Tất cả ${targetFiles.length} file CSS đều tuân thủ 100% chuẩn Zero Magic Numbers và Design Tokens!\n`);
  process.exit(0);
} else {
  console.error(`❌ PHÁT HIỆN VI PHẠM: Có ${totalErrors} lỗi trên ${failedFilesCount}/${targetFiles.length} file CSS.`);
  console.error(`👉 Vui lòng sửa lại các thông số magic numbers bằng Design Tokens trước khi bàn giao.\n`);
  process.exit(1);
}
