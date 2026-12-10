/**
 * VENDORED from web-base `scripts/validateThemeLiquid.ts`
 * (hieudt007/web-base, master b10cc93b69c18fd6d756f49759f3e77ed698c971, blob 1fb64720dc85f7903995d4bf1c01a4748454c64d). Fetched 2026-12-10 via GitHub MCP.
 * Copied verbatim except this header and the import rewires noted below.
 * Import rewired: ../src/services/validation/FrontendCodeValidator.js -> ../src/vendor/FrontendCodeValidator.js.
 * Rewired imports: ../src/services/validation/FrontendCodeValidator.js -> ../src/vendor/FrontendCodeValidator.js.
 * See src/vendor/README.md.
 */
import fs from "fs";
import path from "path";
import { FrontendCodeValidator } from "../src/vendor/FrontendCodeValidator.js";

/**
 * CLI Tool: Quét và kiểm tra các file Liquid của Theme theo chuẩn "Zero Inline SVG".
 * Toàn bộ icon bắt buộc phải lưu thành file riêng tại assets/icons/<name>.svg và gọi qua {% icon '<name>' %}.
 *
 * Sử dụng:
 *   - Quét toàn bộ theme:  npm run validate:liquid
 *   - Quét theme cụ thể:   npx tsx scripts/validateThemeLiquid.ts themes/skeleton
 *   - Quét file cụ thể:    npx tsx scripts/validateThemeLiquid.ts themes/skeleton/sections/header.liquid
 */

function collectLiquidFiles(dir: string, fileList: string[] = []): string[] {
  if (!fs.existsSync(dir)) return fileList;
  const entries = fs.readdirSync(dir, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "node_modules") {
        collectLiquidFiles(fullPath, fileList);
      }
    } else if (entry.isFile() && entry.name.endsWith(".liquid")) {
      fileList.push(fullPath);
    }
  }

  return fileList;
}

const args = process.argv.slice(2);
let targetFiles: string[] = [];

if (args.length > 0) {
  for (const arg of args) {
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
  const themesDir = path.resolve(process.cwd(), "themes");
  targetFiles = collectLiquidFiles(themesDir);
}

if (targetFiles.length === 0) {
  console.log("Không tìm thấy file Liquid nào để kiểm tra.");
  process.exit(0);
}

console.log(`\n🔍 Đang kiểm tra ${targetFiles.length} file Liquid của Theme theo chuẩn Zero Inline SVG...\n`);

let totalErrors = 0;
let failedFilesCount = 0;

for (const file of targetFiles) {
  const relPath = path.relative(process.cwd(), file).replace(/\\/g, "/");
  const content = fs.readFileSync(file, "utf-8");

  const validation = FrontendCodeValidator.validate(relPath, content, {
    isTheme: true,
  });

  const svgErrors = validation.errors.filter((e) => e.includes("[Cấm Inline SVG]"));

  if (svgErrors.length > 0) {
    failedFilesCount++;
    console.error(`❌ ${relPath}:`);
    for (const err of svgErrors) {
      console.error(`   ${err}`);
      totalErrors++;
    }
    console.error("");
  }
}

if (totalErrors === 0) {
  console.log(`✅ TUYỆT VỜI: Tất cả ${targetFiles.length} file Liquid đều tuân thủ 100% chuẩn Zero Inline SVG!\n`);
  process.exit(0);
} else {
  console.error(`❌ PHÁT HIỆN VI PHẠM: Có ${totalErrors} vi phạm Inline SVG trên ${failedFilesCount}/${targetFiles.length} file Liquid.`);
  console.error(`👉 Bắt buộc lưu toàn bộ icon SVG vào assets/icons/<name>.svg và gọi qua {% icon '<name>' %}.\n`);
  process.exit(1);
}
