/**
 * VENDORED from web-base `src/config/systemFonts.ts`
 * (hieudt007/web-base, master b10cc93b6). Copied verbatim except this header and the getAppDomain import (replaced by the local function below).
 * See src/vendor/README.md.
 */
/** Adaptation: web-base resolves this through utils/platformDomains.ts (tenant/env coupled); the CLI only needs APP_DOMAIN or the production default. */
function getAppDomain(): string {
  return (process.env.APP_DOMAIN || "leadbase.vn").toLowerCase().trim().replace(/^\.+|\.+$/g, "");
}
/**
 * System Font Catalog & Cloudflare R2 Font Integration
 * Định nghĩa danh mục phông chữ hệ thống lưu trữ trên Cloudflare R2 CDN dùng chung cho mọi tenant.
 */

export interface SystemFontVariant {
  weight: number;
  style: "normal" | "italic";
  file: string; // Tên file .woff2, ví dụ: "Inter-Regular.woff2"
}

export interface SystemFontFamily {
  id: string; // "inter"
  family: string; // "Inter"
  label: string; // "Inter (Sans-serif)"
  category: "sans-serif" | "serif" | "display" | "monospace";
  fallback: string; // "sans-serif"
  variants: SystemFontVariant[];
}

/**
 * Danh sách Font hệ thống trên Cloudflare R2 (Dùng chung cho toàn bộ shop).
 */
export const SYSTEM_FONTS: SystemFontFamily[] = [
  {
    id: "be-vietnam-pro",
    family: "Be Vietnam Pro",
    label: "Be Vietnam Pro (Hiện đại & Chuẩn Tiếng Việt)",
    category: "sans-serif",
    fallback: "sans-serif",
    variants: [
      { weight: 400, style: "normal", file: "be-vietnam-pro-400.woff2" },
      { weight: 600, style: "normal", file: "be-vietnam-pro-600.woff2" },
      { weight: 700, style: "normal", file: "be-vietnam-pro-700.woff2" },
    ],
  },
  {
    id: "inter",
    family: "Inter",
    label: "Inter (Sắc nét & Công nghệ)",
    category: "sans-serif",
    fallback: "sans-serif",
    variants: [
      { weight: 400, style: "normal", file: "inter-400.woff2" },
      { weight: 600, style: "normal", file: "inter-600.woff2" },
      { weight: 700, style: "normal", file: "inter-700.woff2" },
    ],
  },
  {
    id: "plus-jakarta-sans",
    family: "Plus Jakarta Sans",
    label: "Plus Jakarta Sans (Thời thượng & Geometric)",
    category: "sans-serif",
    fallback: "sans-serif",
    variants: [
      { weight: 400, style: "normal", file: "plus-jakarta-sans-400.woff2" },
      { weight: 600, style: "normal", file: "plus-jakarta-sans-600.woff2" },
      { weight: 700, style: "normal", file: "plus-jakarta-sans-700.woff2" },
    ],
  },
  {
    id: "playfair-display",
    family: "Playfair Display",
    label: "Playfair Display (Sang trọng & Quý phái)",
    category: "serif",
    fallback: "serif",
    variants: [
      { weight: 400, style: "normal", file: "playfair-display-400.woff2" },
      { weight: 600, style: "normal", file: "playfair-display-600.woff2" },
      { weight: 700, style: "normal", file: "playfair-display-700.woff2" },
    ],
  },
  {
    id: "lora",
    family: "Lora",
    label: "Lora (Trang nhã & Tinh tế)",
    category: "serif",
    fallback: "serif",
    variants: [
      { weight: 400, style: "normal", file: "lora-400.woff2" },
      { weight: 600, style: "normal", file: "lora-600.woff2" },
      { weight: 700, style: "normal", file: "lora-700.woff2" },
    ],
  },
  {
    id: "cormorant-garamond",
    family: "Cormorant Garamond",
    label: "Cormorant Garamond (Cổ điển & Hoàng gia)",
    category: "serif",
    fallback: "serif",
    variants: [
      { weight: 400, style: "normal", file: "cormorant-garamond-400.woff2" },
      { weight: 600, style: "normal", file: "cormorant-garamond-600.woff2" },
      { weight: 700, style: "normal", file: "cormorant-garamond-700.woff2" },
    ],
  },
  {
    id: "quicksand",
    family: "Quicksand",
    label: "Quicksand (Bo tròn & Thân thiện)",
    category: "sans-serif",
    fallback: "sans-serif",
    variants: [
      { weight: 400, style: "normal", file: "quicksand-400.woff2" },
      { weight: 600, style: "normal", file: "quicksand-600.woff2" },
      { weight: 700, style: "normal", file: "quicksand-700.woff2" },
    ],
  },
  {
    id: "nunito",
    family: "Nunito",
    label: "Nunito (Ấm áp & Dễ đọc)",
    category: "sans-serif",
    fallback: "sans-serif",
    variants: [
      { weight: 400, style: "normal", file: "nunito-400.woff2" },
      { weight: 600, style: "normal", file: "nunito-600.woff2" },
      { weight: 700, style: "normal", file: "nunito-700.woff2" },
    ],
  },
  {
    id: "outfit",
    family: "Outfit",
    label: "Outfit (Trẻ trung & Tinh gọn)",
    category: "sans-serif",
    fallback: "sans-serif",
    variants: [
      { weight: 400, style: "normal", file: "outfit-400.woff2" },
      { weight: 600, style: "normal", file: "outfit-600.woff2" },
      { weight: 700, style: "normal", file: "outfit-700.woff2" },
    ],
  },
  {
    id: "montserrat",
    family: "Montserrat",
    label: "Montserrat (Vững chãi & Đẳng cấp)",
    category: "sans-serif",
    fallback: "sans-serif",
    variants: [
      { weight: 400, style: "normal", file: "montserrat-400.woff2" },
      { weight: 600, style: "normal", file: "montserrat-600.woff2" },
      { weight: 700, style: "normal", file: "montserrat-700.woff2" },
    ],
  },
  {
    id: "oswald",
    family: "Oswald",
    label: "Oswald (Mạnh mẽ & Condensed)",
    category: "sans-serif",
    fallback: "sans-serif",
    variants: [
      { weight: 400, style: "normal", file: "oswald-400.woff2" },
      { weight: 600, style: "normal", file: "oswald-600.woff2" },
      { weight: 700, style: "normal", file: "oswald-700.woff2" },
    ],
  },
  {
    id: "merriweather",
    family: "Merriweather",
    label: "Merriweather (Uy tín & Truyền thống)",
    category: "serif",
    fallback: "serif",
    variants: [
      { weight: 400, style: "normal", file: "merriweather-400.woff2" },
      { weight: 700, style: "normal", file: "merriweather-700.woff2" },
    ],
  },
];

/**
 * Lấy URL CDN công khai của font R2.
 */
export function getSystemR2FontUrl(familyId: string, filename: string): string {
  const publicUrl = (
    process.env.SYSTEM_R2_PUBLIC_URL ||
    process.env.R2_PUBLIC_URL ||
    `https://cdn.${getAppDomain()}`
  ).trim().replace(/\/+$/, "");

  return `${publicUrl}/assets/fonts/${familyId}/${filename}`;
}
