/**
 * VENDORED from web-base `scripts/validateThemeJs.ts`
 * (hieudt007/web-base, master b10cc93b69c18fd6d756f49759f3e77ed698c971, blob 9b5fad582ee7a87c427827a46f11460a8e256bac). Fetched 2026-12-10 via GitHub MCP.
 * Copied verbatim except this header and the import rewires noted below.
 * Standalone (node:fs/path/vm only).
 * See src/vendor/README.md.
 */
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import vm from "vm";

const CORE_KERNEL_FILES = new Set([
  "base-core.js",
  "customer-chat.js",
  "plugin-account.js",
  "plugin-cart.js",
  "plugin-checkout.js",
  "plugin-commerce.js",
  "plugin-engagement.js",
  "plugin-preloader.js",
  "plugin-reveal.js",
  "plugin-reviews.js",
  "plugin-slider.js",
  "plugin-ui.js",
]);

const SKELETON_ASSETS_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "templates",
  "skeleton",
  "assets",
);

function sha256File(filePath: string): string {
  const norm = fs.readFileSync(filePath, "utf8").replace(/\r\n/g, "\n");
  return crypto.createHash("sha256").update(norm).digest("hex");
}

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
      if (entry.name !== "node_modules" && entry.name !== ".git" && entry.name !== ".cache" && entry.name !== "demo") {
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

const TAILWIND_JS_RE = /\b(?:flex-1|min-w-0|items-center|justify-center|justify-between|text-fg-muted|text-xs|text-sm|tabular-nums|shrink-0|pointer-events-none|bottom-5|right-5|z-\[)\b/;

for (const filePath of targetFiles) {
  const relativePath = path.relative(process.cwd(), filePath).replace(/\\/g, "/");
  const baseName = path.basename(filePath);
  try {
    const code = fs.readFileSync(filePath, "utf8");
    new vm.Script(code, { filename: relativePath });

    // 1. Canonical W3C Core Kernel Lock: kernel JS files must match templates/skeleton/assets/* verbatim
    if (CORE_KERNEL_FILES.has(baseName)) {
      const canonicalPath = path.join(SKELETON_ASSETS_DIR, baseName);
      if (fs.existsSync(canonicalPath) && path.resolve(filePath) !== canonicalPath) {
        if (sha256File(filePath) !== sha256File(canonicalPath)) {
          hasErrors = true;
          errorCount++;
          console.error(`❌ ${relativePath}:`);
          console.error(`   Core kernel JS bị chỉnh sửa hoặc dùng bản cũ lệch với templates/skeleton/assets/${baseName}.`);
          console.error(`   👉 Dùng bản core chuẩn tại templates/skeleton/assets/${baseName}; mọi logic riêng viết vào assets/theme-custom.js.`);
          console.error("");
        }
      }
    }

    // 2. Forbid Tailwind / utility classes inside theme JS
    if (TAILWIND_JS_RE.test(code)) {
      hasErrors = true;
      errorCount++;
      console.error(`❌ ${relativePath}:`);
      console.error(`   Phát hiện Tailwind/utility class trong JS — dùng data-* attribute và [hidden] thay thế.`);
      console.error("");
    }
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

