/**
 * Ported to openc-cli (verbatim except this note): downloads the 12 Vietnamese
 * system fonts from Google Fonts into ./assets/fonts (+ fonts-catalog.json).
 * Pure download — no R2 upload and no credentials involved. The R2 upload step
 * lives outside this script (web-base ops); the catalog it writes is the input
 * for `src/config/systemFonts.ts` (vendored in openc-cli as src/vendor/systemFonts.ts).
 */
import fs from "node:fs/promises";
import path from "node:path";

const FONTS = [
  {
    id: "be-vietnam-pro",
    name: "Be Vietnam Pro",
    label: "Be Vietnam Pro (Hiện đại & Chuẩn Tiếng Việt)",
    category: "sans-serif",
    fallback: "sans-serif",
    weights: [400, 600, 700],
  },
  {
    id: "inter",
    name: "Inter",
    label: "Inter (Sắc nét & Công nghệ)",
    category: "sans-serif",
    fallback: "sans-serif",
    weights: [400, 600, 700],
  },
  {
    id: "plus-jakarta-sans",
    name: "Plus Jakarta Sans",
    label: "Plus Jakarta Sans (Thời thượng & Geometric)",
    category: "sans-serif",
    fallback: "sans-serif",
    weights: [400, 600, 700],
  },
  {
    id: "playfair-display",
    name: "Playfair Display",
    label: "Playfair Display (Sang trọng & Quý phái)",
    category: "serif",
    fallback: "serif",
    weights: [400, 600, 700],
  },
  {
    id: "lora",
    name: "Lora",
    label: "Lora (Trang nhã & Tinh tế)",
    category: "serif",
    fallback: "serif",
    weights: [400, 600, 700],
  },
  {
    id: "cormorant-garamond",
    name: "Cormorant Garamond",
    label: "Cormorant Garamond (Cổ điển & Hoàng gia)",
    category: "serif",
    fallback: "serif",
    weights: [400, 600, 700],
  },
  {
    id: "quicksand",
    name: "Quicksand",
    label: "Quicksand (Bo tròn & Thân thiện)",
    category: "sans-serif",
    fallback: "sans-serif",
    weights: [400, 600, 700],
  },
  {
    id: "nunito",
    name: "Nunito",
    label: "Nunito (Ấm áp & Dễ đọc)",
    category: "sans-serif",
    fallback: "sans-serif",
    weights: [400, 600, 700],
  },
  {
    id: "outfit",
    name: "Outfit",
    label: "Outfit (Trẻ trung & Tinh gọn)",
    category: "sans-serif",
    fallback: "sans-serif",
    weights: [400, 600, 700],
  },
  {
    id: "montserrat",
    name: "Montserrat",
    label: "Montserrat (Vững chãi & Đẳng cấp)",
    category: "sans-serif",
    fallback: "sans-serif",
    weights: [400, 600, 700],
  },
  {
    id: "oswald",
    name: "Oswald",
    label: "Oswald (Mạnh mẽ & Condensed)",
    category: "sans-serif",
    fallback: "sans-serif",
    weights: [400, 600, 700],
  },
  {
    id: "merriweather",
    name: "Merriweather",
    label: "Merriweather (Uy tín & Truyền thống)",
    category: "serif",
    fallback: "serif",
    weights: [400, 700],
  },
];

const USER_AGENT = "Mozilla/5.0 (Windows NT 6.1; WOW64; rv:39.0) Gecko/20100101 Firefox/39.0";

async function downloadFontFile(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
  const buffer = Buffer.from(await res.arrayBuffer());

  // Validate WOFF2 Magic Bytes: "wOF2" (0x77 0x4F 0x46 0x32)
  if (buffer.length < 4 || buffer.toString("utf8", 0, 4) !== "wOF2") {
    throw new Error(`File at ${url} is not a valid WOFF2 font.`);
  }

  return buffer;
}

async function main() {
  console.log("=============================================================");
  console.log("  🚀 LEADBASE R2 SYSTEM FONTS DOWNLOADER (12 VIETNAMESE FONTS)  ");
  console.log("=============================================================\n");

  const assetsFontsDir = path.join(process.cwd(), "assets", "fonts");

  await fs.mkdir(assetsFontsDir, { recursive: true });

  const catalog = [];

  for (const font of FONTS) {
    console.log(`📦 Đang xử lý: ${font.name} (${font.id})...`);
    const cssUrl = `https://fonts.googleapis.com/css?family=${encodeURIComponent(font.name)}:${font.weights.join(",")}&subset=vietnamese,latin-ext,latin`;
    
    const res = await fetch(cssUrl, { headers: { "User-Agent": USER_AGENT } });
    if (!res.ok) {
      console.error(`  ❌ Lỗi khi tải CSS cho ${font.name}: HTTP ${res.status}`);
      continue;
    }

    const cssText = await res.text();
    // Parse weight and woff2 url
    const blocks = cssText.split("@font-face");
    const weightMap = new Map();

    for (const b of blocks) {
      const weightMatch = b.match(/font-weight:\s*(\d+)/);
      const urlMatch = b.match(/url\((https:[^)]+\.woff2)\)/);
      if (weightMatch && urlMatch) {
        const w = Number(weightMatch[1]);
        if (!weightMap.has(w)) {
          weightMap.set(w, urlMatch[1]);
        }
      }
    }

    const variants = [];
    const fontTargetDir = path.join(assetsFontsDir, font.id);
    await fs.mkdir(fontTargetDir, { recursive: true });

    for (const w of font.weights) {
      const fontUrl = weightMap.get(w);
      if (!fontUrl) {
        console.warn(`  ⚠️ Không tìm thấy URL cho weight ${w} của font ${font.name}`);
        continue;
      }

      const filename = `${font.id}-${w}.woff2`;
      const targetPath = path.join(fontTargetDir, filename);

      try {
        const buffer = await downloadFontFile(fontUrl);
        await fs.writeFile(targetPath, buffer);
        console.log(`  ✅ [${w}] ${filename} (${(buffer.length / 1024).toFixed(1)} KB)`);
        variants.push({
          weight: w,
          style: "normal",
          file: filename,
        });
      } catch (err) {
        console.error(`  ❌ Lỗi tải weight ${w} (${fontUrl}):`, err.message);
      }
    }

    catalog.push({
      id: font.id,
      family: font.name,
      label: font.label,
      category: font.category,
      fallback: font.fallback,
      variants,
    });
    console.log("");
  }

  console.log(`🎉 Đã tải hoàn tất ${catalog.length}/${FONTS.length} font chữ vào:`);
  console.log(`   - Thư mục chuẩn bị upload R2: ${assetsFontsDir}\n`);

  // Lưu file metadata JSON
  const catalogJsonPath = path.join(assetsFontsDir, "fonts-catalog.json");
  await fs.writeFile(catalogJsonPath, JSON.stringify(catalog, null, 2), "utf8");
  console.log(`📝 Đã ghi catalog metadata ra: ${catalogJsonPath}`);
}

main().catch((err) => {
  console.error("FATAL ERROR:", err);
  process.exit(1);
});
