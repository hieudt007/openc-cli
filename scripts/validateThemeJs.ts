/**
 * VENDORED from web-base `scripts/validateThemeJs.ts`
 * (hieudt007/web-base, master b10cc93b69c18fd6d756f49759f3e77ed698c971, blob 9b5fad582ee7a87c427827a46f11460a8e256bac). Fetched 2026-12-10 via GitHub MCP.
 * Copied verbatim except this header and the import rewires noted below.
 * Standalone (node:fs/path/vm only).
 * See src/vendor/README.md.
 */
import fs from "fs";
import path from "path";
import vm from "vm";

/**
 * CLI Tool: Quét và kiểm tra cú pháp toàn bộ các file JavaScript của Theme.
 *
 * Sử dụng:
 *   - Quét toàn bộ themes:  npm run validate:js
 *   - Quét theme cụ thể:   npx tsx scripts/validateThemeJs.ts themes/skeleton
 *   - Quét file cụ thể:    npx tsx scripts/validateThemeJs.ts themes/skeleton/assets/components/quick-view.js
 */

function collectJsFiles(dir: string, fileList: string[] = []): string[] {
  if (!fs.existsSync(dir)) return fileList;
  const entries = fs.readdirSync(dir, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "node_modules" && entry.name !== ".git") {
        collectJsFiles(fullPath, fileList);
      }
    } else if (entry.isFile() && entry.name.endsWith(".js") && !entry.name.endsWith(".min.js")) {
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
      targetFiles.push(...collectJsFiles(resolved));
    } else if (stat.isFile() && resolved.endsWith(".js")) {
      targetFiles.push(resolved);
    }
  }
} else {
  const themesDir = path.resolve(process.cwd(), "themes");
  targetFiles = collectJsFiles(themesDir);
}

if (targetFiles.length === 0) {
  console.log("Không tìm thấy file JS nào để kiểm tra.");
  process.exit(0);
}

console.log(`\n🔍 Đang kiểm tra cú pháp ${targetFiles.length} file JavaScript của Theme...\n`);

let hasErrors = false;
let errorCount = 0;

for (const filePath of targetFiles) {
  const relativePath = path.relative(process.cwd(), filePath).replace(/\\/g, "/");
  try {
    const code = fs.readFileSync(filePath, "utf8");
    new vm.Script(code, { filename: relativePath });
  } catch (err: any) {
    hasErrors = true;
    errorCount++;
    console.error(`❌ ${relativePath}:`);
    if (err.stack) {
      const lines = err.stack.split("\n");
      // Hiển thị snippet lỗi cú pháp từ vm.Script
      console.error(`   ${lines.slice(0, 3).join("\n   ")}`);
    } else {
      console.error(`   ${err.message}`);
    }
    console.error("");
  }
}

if (hasErrors) {
  console.error(`❌ PHÁT HIỆN LỖI: Có ${errorCount} file JS bị lỗi cú pháp.`);
  process.exit(1);
} else {
  console.log(`✅ TUYỆT VỜI: Tất cả ${targetFiles.length} file JS đều chuẩn cú pháp, không có lỗi SyntaxError!\n`);
  process.exit(0);
}

