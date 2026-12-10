/**
 * VENDORED from web-base `src/services/validation/FrontendCodeValidator.ts`
 * (hieudt007/web-base, master b10cc93b69c18fd6d756f49759f3e77ed698c971, blob a727c184da9f603e9e274b6212666b4625be6605). Fetched 2026-12-10 via GitHub MCP.
 * Copied verbatim except this header and the import rewires noted below.
 * Imports rewired: ../themes/themeSchema.js -> ./themeSchema.js (ported subset, see src/vendor/themeSchema.ts); ../themes/shopifyLiquidTags.js -> ./shopifyLiquidTags.js (already vendored). Imports only liquidjs otherwise.
 * Rewired imports: "../themes/themeSchema.js" -> "./themeSchema.js"; "../themes/shopifyLiquidTags.js" -> "./shopifyLiquidTags.js".
 * See src/vendor/README.md.
 */
import { Liquid } from "liquidjs";
import { registerSchemaTag } from "./themeSchema.js";
import { registerShopifyCompatTags } from "./shopifyLiquidTags.js";

export interface ValidationResult {
  ok: boolean;
  errors: string[];
}

export interface ValidationOptions {
  isTheme?: boolean;
  themeSlug?: string;
  isLanding?: boolean;
  isVariablesFile?: boolean;
  allowModifyTokens?: boolean;
}

/**
 * FrontendCodeValidator: Chốt chặn kiểm tra chất lượng mã nguồn cho cả Theme và Landing Page.
 * Áp dụng cho các công cụ MCP ghi/sửa file (write_to_file, replace_file_content...) của Web Agent.
 */
export class FrontendCodeValidator {
  private static liquidEngine: Liquid | null = null;

  private static getLiquidEngine(): Liquid {
    if (!this.liquidEngine) {
      this.liquidEngine = new Liquid();
      registerSchemaTag(this.liquidEngine);
      registerShopifyCompatTags(this.liquidEngine, {
        renderSingleSection: async () => "",
        renderSectionGroup: async () => "",
      });
    }
    return this.liquidEngine;
  }

  /**
   * Kiểm tra tổng thể file dựa trên định dạng đuôi file và ngữ cảnh.
   */
  static validate(filePath: string, content: string, options: ValidationOptions = {}): ValidationResult {
    const cleanPath = filePath.replace(/\\/g, "/").toLowerCase();
    const isVariablesFile = Boolean(
      options.isVariablesFile ||
      cleanPath.includes("css-variables") ||
      cleanPath.includes("variables") ||
      cleanPath.includes("token")
    );

    const isTheme = Boolean(options.isTheme || cleanPath.startsWith("themes/"));
    const isLanding = Boolean(options.isLanding || cleanPath.includes("landing"));

    const errors: string[] = [];

    // Khóa bảo vệ Tầng 1: Cấm AI chỉnh sửa file assets/tokens.css
    if (/(?:^|\/)(?:assets?\/)?tokens?\.css$/i.test(cleanPath) && !options.allowModifyTokens) {
      errors.push(
        `[Bảo vệ Tầng 1] File "${filePath}" là Primitive Design Tokens cốt lõi (Tầng 1 - Thang đo Tailwind) bất biến của hệ thống. AI tuyệt đối KHÔNG ĐƯỢC PHÉP chỉnh sửa hoặc thêm biến vào file này. Toàn bộ tùy biến và ngữ nghĩa của Theme phải được khai báo tại Tầng 2 (snippets/theme-variables.liquid).`
      );
      return {
        ok: false,
        errors,
      };
    }

    // Chốt chặn SVG Icon trong Theme: Toàn bộ SVG phải nằm trong thư mục assets/icons/
    if (isTheme && !isLanding && cleanPath.endsWith(".svg")) {
      const isAllowedIconDir = cleanPath.includes("assets/icons/");
      if (!isAllowedIconDir) {
        errors.push(
          `[Vi phạm quy chuẩn SVG Icon] File "${filePath}" nằm ngoài thư mục assets/icons/. Toàn bộ icon vector SVG của theme bắt buộc phải lưu thành file riêng tại assets/icons/<name>.svg và gọi qua {% icon '<name>' %}.`
        );
      }
    }

    if (cleanPath.endsWith(".liquid") || cleanPath.endsWith(".html")) {
      errors.push(...this.validateLiquidHtml(cleanPath, content, isVariablesFile));
    } else if (cleanPath.endsWith(".json")) {
      errors.push(...this.validateJson(cleanPath, content));
    } else if (cleanPath.endsWith(".css")) {
      errors.push(...this.validateCss(cleanPath, content, { isTheme, isVariablesFile, isLanding }));
    }

    return {
      ok: errors.length === 0,
      errors,
    };
  }

  /**
   * Kiểm tra cú pháp Liquid/HTML, cấm Inline JS và Inline CSS.
   */
  static validateLiquidHtml(filePath: string, content: string, isVariablesFile: boolean = false): string[] {
    const errors: string[] = [];

    // 1. Kiểm tra cú pháp Liquid
    if (filePath.endsWith(".liquid")) {
      try {
        const engine = this.getLiquidEngine();
        engine.parse(content);
      } catch (err: any) {
        errors.push(`[Cú pháp Liquid] ${err?.message || err}`);
      }
    }

    // 2. Cấm Inline JavaScript
    // Quét thẻ <script> không có src và không phải JSON data
    const scriptRegex = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
    let match: RegExpExecArray | null;
    while ((match = scriptRegex.exec(content)) !== null) {
      const attrs = match[1] || "";
      const body = match[2] || "";

      const hasSrc = /\bsrc\s*=/i.test(attrs);
      const isJsonData = /type\s*=\s*["']application\/(ld\+)?json["']/i.test(attrs);

      if (!hasSrc && !isJsonData && body.trim().length > 0) {
        errors.push(
          `[Cấm Inline JS] Thẻ <script> chứa mã JS inline không hợp lệ. Vui lòng tách JS thành file riêng (.js) trong thư mục assets/ hoặc scripts.`
        );
        break;
      }
    }

    // Match các inline event handlers (onclick, onload, onerror...)
    const eventHandlerRegex = /\s(on[a-z]{3,15})\s*=\s*["'][^"']*["']/i;
    const eventMatch = content.match(eventHandlerRegex);
    if (eventMatch) {
      errors.push(
        `[Cấm Inline JS] Phát hiện thuộc tính inline event handler "${eventMatch[1]}". Hãy dùng addEventListener trong file JS riêng.`
      );
    }

    // 3. Cấm Inline CSS (Trừ file biến css-variables.liquid)
    if (!isVariablesFile) {
      // Cấm thẻ <style>
      if (/<style\b[^>]*>[\s\S]*?<\/style>/i.test(content) || /<style\b[^>]*>/i.test(content)) {
        errors.push(
          `[Cấm Inline CSS] Thẻ <style> không được phép trong file template/markup. Vui lòng tách CSS thành file riêng trong assets/sections/ hoặc assets/.`
        );
      }

      // Cấm thuộc tính inline style="..."
      const styleAttrRegex = /<[a-z0-9_-]+[^>]*\sstyle\s*=\s*["'][^"']*["'][^>]*>/i;
      if (styleAttrRegex.test(content)) {
        errors.push(
          `[Cấm Inline CSS] Phát hiện thuộc tính inline style="...". Toàn bộ style phải được khai báo bằng class trong file CSS riêng.`
        );
      }
    }

    // 4. Cấm Inline SVG trong file Liquid
    if (filePath.endsWith(".liquid")) {
      const cleanLower = filePath.replace(/\\/g, "/").toLowerCase();
      const isIconSnippet =
        cleanLower.endsWith("snippets/icon.liquid") ||
        cleanLower.endsWith("/icon.liquid") ||
        cleanLower === "icon.liquid" ||
        cleanLower.includes("snippets/icon");
      if (!isIconSnippet && /<svg\b/i.test(content)) {
        errors.push(
          `[Cấm Inline SVG] Phát hiện thẻ <svg> trực tiếp trong file Liquid "${filePath}". Toàn bộ icon vector SVG của theme bắt buộc phải lưu thành file riêng tại assets/icons/<name>.svg và gọi qua {% icon '<name>' %}.`
        );
      }
    }

    return errors;
  }

  /**
   * Kiểm tra tính hợp lệ cú pháp JSON (chặn trailing commas, lỗi parse).
   */
  static validateJson(filePath: string, content: string): string[] {
    try {
      JSON.parse(content);
      return [];
    } catch (err: any) {
      return [`[Lỗi JSON] File ${filePath} không hợp lệ: ${err?.message || err}`];
    }
  }

  /**
   * Kiểm tra cú pháp CSS (cân bằng ngoặc {}, comment chưa đóng)
   * và cưỡng chế Design Token đối với CSS Theme.
   */
  static validateCss(
    filePath: string,
    content: string,
    options: { isTheme: boolean; isVariablesFile: boolean; isLanding?: boolean }
  ): string[] {
    const errors: string[] = [];

    // 1. Kiểm tra comment chưa đóng /* ...
    const unclosedComment = /\/\*(?:(?!\*\/)[\s\S])*$/.test(content);
    if (unclosedComment) {
      errors.push(`[Lỗi CSS] Phát hiện khối comment "/*" chưa được đóng "*/".`);
    }

    // 2. Kiểm tra cân bằng ngoặc nhọn { và }
    const noComments = content.replace(/\/\*[\s\S]*?\*\//g, "");
    const noStrings = noComments.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, '""');

    const openBraces = (noStrings.match(/\{/g) || []).length;
    const closeBraces = (noStrings.match(/\}/g) || []).length;

    if (openBraces !== closeBraces) {
      errors.push(
        `[Lỗi CSS] Dấu ngoặc nhọn không cân bằng: có ${openBraces} dấu "{" và ${closeBraces} dấu "}". Hãy kiểm tra lại các block CSS.`
      );
    }

    // 3. Kiểm tra các khối @keyframes (Anti-AI-Slop & Chống Layout Thrashing)
    if (!options.isVariablesFile && (options.isTheme || options.isLanding)) {
      errors.push(...this.checkKeyframes(noComments));
    }

    // 4. Đối với CSS trong Theme (trừ file khai báo biến): Kiểm tra Design Tokens & Overlay
    if (options.isTheme && !options.isVariablesFile) {
      errors.push(...this.checkThemeDesignTokens(noComments));
      errors.push(...this.checkOverlayBackdrops(noComments));
    }

    return errors;
  }

  /**
   * Kiểm tra các vi phạm Design Token trong CSS theme:
   * - Hardcode mã màu hex (#fff, #000...)
   * - Hardcode rgb/rgba số tĩnh
   * - Hardcode tên màu tiếng Anh (white, black, red...)
   * - box-shadow tự chế
   * - z-index số tùy tiện
   * - border-radius số lẻ tùy tiện (bao gồm cả 4 góc đơn lẻ)
   * - font-size hardcode px/rem/em/pt (cấm magic numbers, bắt buộc qua token hoặc theme zoom scale)
   * - shorthand font chứa cỡ chữ tĩnh
   * - line-height dùng đơn vị cố định px/pt
   * - Spacing (padding, margin, gap) dùng số pixel (px) tùy tiện
   */
  private static checkThemeDesignTokens(cleanCss: string): string[] {
    const errors: string[] = [];

    // Bỏ qua các biểu thức media query và container query để không bắt nhầm breakpoint (vd: min-width: 750px) thành thuộc tính CSS
    const declsCss = cleanCss.replace(
      /@(?:media|container)[^{]+{/gi,
      (m) => m.replace(/\((min|max)-(?:width|height)\s*:[^)]+\)/gi, "")
    );

    // Tách từng cặp thuộc tính: giá trị bên trong CSS
    const declRegex = /([a-z0-9_-]+)\s*:\s*([^;{}]+)[;}]/gi;
    let match: RegExpExecArray | null;

    while ((match = declRegex.exec(declsCss)) !== null) {
      const prop = match[1].toLowerCase().trim();
      const rawVal = match[2].trim();
      const val = rawVal.replace(/!important/gi, "").trim();

      // a. Kiểm tra Màu sắc: Cấm mã màu hex (#fff...) và rgb số tĩnh trên toàn bộ mọi thuộc tính CSS
      // Bóc tách toàn bộ hàm var(...) và env(...) để không bắt nhầm fallback hợp lệ (vd: var(--color-primary-text, #ffffff))
      const valWithoutVars = this.stripFunctionCalls(val, ["var", "env"]);
      const valWithoutVarsOrUrls = valWithoutVars.replace(/url\([^()]+\)/gi, "");

      // 1. Chặn mã màu hex (#fff, #121212...) trên MỌI thuộc tính CSS
      const hexMatch = valWithoutVarsOrUrls.match(/#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/);
      if (hexMatch) {
        errors.push(
          `[Vi phạm Design Token] Thuộc tính "${prop}: ${val}" đang hardcode mã màu hex "${hexMatch[0]}". Bắt buộc dùng biến: rgb(var(--color-background)), rgb(var(--color-foreground)), var(--color-border), v.v.`
        );
      }

      // 2. Chặn rgb/rgba số tĩnh ngoài var() trên MỌI thuộc tính CSS
      const staticRgbMatch = valWithoutVars.match(/\brgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+/i);
      if (staticRgbMatch) {
        errors.push(
          `[Vi phạm Design Token] Thuộc tính "${prop}: ${val}" đang dùng mã màu tĩnh. Bắt buộc dùng rgb(var(--color-...)) hoặc rgba(var(--color-...), <opacity>).`
        );
      }

      // 3. Chặn tên màu tiếng Anh tĩnh trên các thuộc tính màu sắc & viền
      if (/^(color|background(-[a-z]+)*|border(-[a-z]+)*|outline(-[a-z]+)*|fill|stroke)$/i.test(prop)) {
        const namedColorMatch = valWithoutVars.match(/\b(white|black|red|blue|green|yellow|purple|orange)\b/i);
        if (namedColorMatch) {
          errors.push(
            `[Vi phạm Design Token] Thuộc tính "${prop}: ${val}" đang dùng tên màu tĩnh "${namedColorMatch[0]}". Bắt buộc dùng biến Design Token.`
          );
        }
      }

      // b. Kiểm tra Đổ bóng (box-shadow)
      if (prop === "box-shadow") {
        const isStandard = /^(none|inherit|initial|unset)$/i.test(val);
        const hasToken = /var\(--shadow-/i.test(val);
        const isFocusRing = /var\(--focus-ring/i.test(val);
        const isThemeRing = /var\(--color-/i.test(val);

        if (!isStandard && !hasToken && !isThemeRing && !isFocusRing) {
          errors.push(
            `[Vi phạm Design Token] box-shadow "${val}" không hợp lệ. Bắt buộc dùng token: var(--shadow-card), var(--shadow-sm), var(--shadow-md), var(--shadow-lg), hoặc State Token: var(--focus-ring).`
          );
        }
      }

      // c. Kiểm tra độ dày viền (border thickness): Cấm pixel số thập phân (1.5px, 2.5px, subpixel...)
      const isBorderWidthProp = /^(border(-[a-z]+)?-width|border|border-(top|bottom|left|right)|outline|outline-width)$/i.test(prop);
      if (isBorderWidthProp) {
        const strippedBorder = this.stripFunctionCalls(val, ["var", "env", "rgb", "rgba", "calc"]);
        const decimalPxMatch = strippedBorder.match(/\b\d+\.\d+px\b/i);
        if (decimalPxMatch) {
          errors.push(
            `[Vi phạm Design Token] Thuộc tính "${prop}: ${val}" đang dùng độ dày viền số thập phân "${decimalPxMatch[0]}". Cấm dùng pixel thập phân (1.5px...). Bắt buộc dùng token viền: var(--border-hairline) (1px), var(--border-emphasis) (2px), var(--border-*), hoặc số nguyên 1px, 2px, 0.`
          );
        }
      }

      // d. Kiểm tra z-index
      if (prop === "z-index") {
        const isStandard = /^(auto|0|1|-1|inherit|initial|unset)$/i.test(val);
        const hasToken = /var\(--z-/i.test(val);

        if (!isStandard && !hasToken) {
          errors.push(
            `[Vi phạm Design Token] z-index: "${val}" là số tùy tiện. Bắt buộc dùng token: Thang đo số Tailwind Tầng 1 (var(--z-0) đến var(--z-100)) hoặc Semantic Tokens Theme Tầng 2 (var(--z-dropdown), var(--z-sticky), var(--z-drawer), var(--z-modal), var(--z-toast)).`
          );
        }
      }

      // d. Kiểm tra font-size & font shorthand (Zero Magic Numbers: Bắt buộc dùng token hoặc theme zoom scale)
      if (prop === "font-size") {
        const isStandard = /^(inherit|initial|unset|0)$/i.test(val);
        const hasScaleOrToken = /var\(--(font-size|font-body-scale|font-heading-scale)/i.test(val);

        if (!isStandard && !hasScaleOrToken) {
          errors.push(
            `[Vi phạm Design Token] font-size: "${val}" không hợp lệ. Cấm dùng cỡ chữ cố định (px, rem, em, pt). Bắt buộc dùng token cỡ chữ: var(--font-size-xs), var(--font-size-sm), var(--font-size-base), var(--font-size-lg), var(--font-size-xl)... hoặc inherit để hỗ trợ Theme Zoom Scale.`
          );
        }
      }

      if (prop === "font") {
        const isStandard = /^(inherit|initial|unset)$/i.test(val);
        if (!isStandard) {
          errors.push(
            `[Vi phạm Design Token] Không được dùng shorthand "font: ${val}". Bắt buộc tách thành font-size (dùng token var(--font-size-*)) và font-family (var(--font-body-family)).`
          );
        }
      }

      // e. Kiểm tra line-height: cấm đơn vị px, pt cố định
      if (prop === "line-height") {
        const hasFixedUnit = /\b\d+(\.\d+)?(px|pt)\b/i.test(val);
        if (hasFixedUnit) {
          errors.push(
            `[Vi phạm Design Token] line-height: "${val}" dùng đơn vị cố định (px/pt). Bắt buộc dùng tỉ lệ không đơn vị (vd: 1, 1.2, 1.4, 1.5) hoặc token var(--line-height-tight), var(--line-height-normal) để tránh đè chữ khi zoom.`
          );
        }
      }

      // f. Kiểm tra border-radius (bao gồm cả các góc đơn lẻ và biến --*radius*)
      const isRadiusProp = !prop.includes("shadow") && /^(border-radius|border-(top-left|top-right|bottom-left|bottom-right|start-start|start-end|end-start|end-end)-radius|--[a-z0-9_-]*radius[a-z0-9_-]*)$/i.test(prop);
      if (isRadiusProp) {
        const isStandard = /^(0|50%|100%|9999px|inherit|initial|unset)$/i.test(val);
        const hasToken = /var\(--[a-z0-9_-]*radius/i.test(val);

        if (!isStandard && !hasToken) {
          errors.push(
            `[Vi phạm Design Token] ${prop}: "${val}" dùng thông số bo góc tùy tiện. Bắt buộc dùng token: var(--radius-xs), var(--radius-sm), var(--radius-md), var(--radius-lg), var(--radius-xl), var(--radius-full), hoặc 0, 50%, 9999px.`
          );
        } else {
          // Bóc tách toàn bộ var(...) kể cả lồng nhau để kiểm tra các giá trị thô còn lại
          const strippedRadius = this.stripFunctionCalls(val, ["var"]);
          // Bỏ qua calc, phép tính, và các giá trị chuẩn
          const cleaned = strippedRadius
            .replace(/\b(calc|min|max|clamp)\b/gi, "")
            .replace(/[-+*/(),]/g, " ")
            .replace(/\b(0|50%|100%|9999px|inherit|initial|unset)\b/gi, "")
            .trim();

          // Nếu vẫn còn số có đơn vị px, rem, em lẻ (như 17px, 13px, 1.5rem...)
          const rawMatch = cleaned.match(/\b\d+(\.\d+)?(px|rem|em|pt)\b/i);
          if (rawMatch) {
            errors.push(
              `[Vi phạm Design Token] ${prop}: "${val}" chứa thông số bo góc "${rawMatch[0]}" không hợp lệ. Bắt buộc dùng token: var(--radius-sm), var(--radius-md), var(--radius-lg), var(--radius-xl), var(--radius-full).`
            );
          }
        }
      }

      // g. Kiểm tra Spacing (padding, margin, gap, scroll-padding, scroll-margin...): Chặn TOÀN BỘ số trần px, rem, em (Zero Magic Numbers)
      const isSpacingProp = /^(padding(-[a-z]+)*|margin(-[a-z]+)*|gap|row-gap|column-gap|grid-gap|grid-row-gap|grid-column-gap|scroll-padding(-[a-z]+)*|scroll-margin(-[a-z]+)*|--[a-z0-9_-]*(padding|margin|gap|translate)[a-z0-9_-]*)$/i.test(prop);
      if (isSpacingProp) {
        // Bóc tách toàn bộ hàm var(...) và env(...) kể cả lồng nhau để không bắt nhầm fallback hợp lệ (vd var(--image-padding, 0px), env(..., 0px))
        const strippedSpacing = this.stripFunctionCalls(val, ["var", "env"]);

        // Chặn MỌI số cố định có đơn vị px, rem, em
        const rawMatches = strippedSpacing.match(/-?\b\d+(\.\d+)?(px|rem|em)\b/gi);
        if (rawMatches) {
          const badUnits = rawMatches.filter((item) => {
            const lower = item.toLowerCase();
            const num = Math.abs(parseFloat(lower));
            // Cho phép 0, 0px, 0rem, 0em
            if (num === 0) return false;
            // Cho phép hairline 1px hoặc -1px (dùng cho alignment hoặc .visually-hidden clip)
            if (lower.endsWith("px") && num === 1) return false;
            // Cho phép hairline 0.0625rem (1px)
            if (lower.endsWith("rem") && num === 0.0625) return false;
            return true;
          });

          if (badUnits.length > 0) {
            errors.push(
              `[Vi phạm Design Token] Thuộc tính "${prop}: ${val}" đang dùng số cố định (${badUnits.join(", ")}) (Magic Number). Bắt buộc dùng token khoảng cách: var(--space-1) đến var(--space-32) hoặc phép tính calc(var(--space-*) * ...).`
            );
          }
        }
      }

      // h. Kiểm tra Kích thước Sizing (width, max-width, min-width, height...): Chặn các số pixel (px) tùy tiện (Magic Numbers)
      const isSizingProp = !prop.startsWith("--shadow-") && /^(width|max-width|min-width|height|max-height|min-height|--[a-z0-9_-]*(width|height|size|offset)[a-z0-9_-]*)$/i.test(prop);
      if (isSizingProp) {
        // Bóc tách toàn bộ hàm var(...) và env(...) kể cả lồng nhau để không bắt nhầm fallback hợp lệ (vd var(--icon-size, 16px))
        const strippedSizing = this.stripFunctionCalls(val, ["var", "env"]);

        // 1. Chặn số pixel (px) trần
        const rawPxMatches = strippedSizing.match(/-?\b\d+(\.\d+)?px\b/gi);
        if (rawPxMatches) {
          const badPx = rawPxMatches.filter((p) => {
            const num = Math.abs(parseFloat(p));
            // Cho phép 0px, và 1px/-1px (dùng cho hairline border / separator)
            return num !== 0 && num !== 1;
          });

          if (badPx.length > 0) {
            errors.push(
              `[Vi phạm Design Token] Thuộc tính "${prop}: ${val}" đang dùng số pixel (${badPx.join(", ")}) tùy tiện (Magic Number). Bắt buộc dùng token kích thước: var(--drawer-width), var(--popover-width), var(--modal-width-*), var(--target-touch-*), var(--icon-*), đơn vị rem hoặc fluid (%) chuẩn.`
            );
          }
        }

        // 2. Chặn các số rem thô trên container/modal trùng với Design Tokens chuẩn
        if (/max-width/i.test(prop)) {
          const tokenRemMap: Record<string, string> = {
            "20rem": "var(--max-w-xs)",
            "24rem": "var(--max-w-sm)",
            "28rem": "var(--max-w-md) hoặc var(--modal-width-sm)",
            "32rem": "var(--max-w-lg) hoặc var(--modal-width-sm)",
            "36rem": "var(--max-w-xl)",
            "42rem": "var(--max-w-2xl) hoặc var(--modal-width-md)",
            "48rem": "var(--max-w-3xl)",
            "56rem": "var(--max-w-4xl) hoặc var(--modal-width-lg)",
            "64rem": "var(--max-w-5xl)",
            "72rem": "var(--max-w-6xl)",
            "80rem": "var(--max-w-7xl)",
          };

          for (const [remVal, tokenSug] of Object.entries(tokenRemMap)) {
            const pattern = new RegExp(`\\b${remVal}\\b`, "i");
            if (pattern.test(strippedSizing)) {
              errors.push(
                `[Vi phạm Design Token] Thuộc tính "${prop}: ${val}" đang hardcode kích thước "${remVal}" (Magic Number). Bắt buộc dùng token: ${tokenSug}.`
              );
              break;
            }
          }
        }
      }

      // h2. Kiểm tra Tọa độ vị trí (top, left, right, bottom, inset...): Chặn số pixel trần
      const isPositionProp = /^(top|left|right|bottom|inset|inset-inline|inset-block)$/i.test(prop);
      if (isPositionProp) {
        const strippedPos = this.stripFunctionCalls(val, ["var", "env"]);
        const rawPxMatches = strippedPos.match(/-?\b\d+(\.\d+)?px\b/gi);
        if (rawPxMatches) {
          const badPx = rawPxMatches.filter((p) => {
            const num = Math.abs(parseFloat(p));
            return num !== 0 && num !== 1;
          });

          if (badPx.length > 0) {
            errors.push(
              `[Vi phạm Design Token] Thuộc tính "${prop}: ${val}" đang dùng tọa độ pixel trần (${badPx.join(", ")}) (Magic Number). Bắt buộc dùng %, 0, auto, hoặc token khoảng cách: var(--space-1) đến var(--space-32).`
            );
          }
        }
      }

      // i. Kiểm tra Độ dày viền (border, border-width, outline): Chặn pixel thập phân (1.5px...) và pixel tùy tiện (khác 0, 1px, 2px spinner)
      const isBorderProp = /^(border(-[a-z]+)*|outline|outline-width)$/i.test(prop) && !/offset$/i.test(prop);
      if (isBorderProp && !isRadiusProp) {
        // Bóc tách toàn bộ hàm var(...) và env(...) để không bắt nhầm fallback (vd: var(--inputs-border-width, 1px))
        const strippedBorder = this.stripFunctionCalls(val, ["var", "env"]);

        // 1. Chặn pixel thập phân/lẻ như 1.5px, 2.5px, 0.5px và pixel tùy tiện (> 2px)
        const rawPxMatches = strippedBorder.match(/-?\b\d+(\.\d+)?px\b/gi);
        if (rawPxMatches) {
          const badPx = rawPxMatches.filter((p) => {
            const num = Math.abs(parseFloat(p));
            // Cho phép 0px, 1px (hairline chuẩn viền web), và 2px (spinner xoay / focus ring)
            if (num === 0 || num === 1 || num === 2) return false;
            return true;
          });

          // Bắt các số pixel thập phân như 1.5px, 0.5px, 2.5px
          const decimalPx = rawPxMatches.filter((p) => {
            const num = Math.abs(parseFloat(p));
            return num % 1 !== 0;
          });

          const allBadPx = Array.from(new Set([...badPx, ...decimalPx]));

          if (allBadPx.length > 0) {
            errors.push(
              `[Vi phạm Design Token] Thuộc tính "${prop}: ${val}" đang dùng độ dày viền pixel không hợp lệ (${allBadPx.join(", ")}). Cấm dùng pixel thập phân (như 1.5px) hoặc kích thước viền tùy tiện. Bắt buộc dùng 1px (hairline chuẩn), 0, hoặc token: var(--inputs-border-width, 1px), var(--buttons-border-width).`
            );
          }
        }

        // 2. Chặn rem lẻ tùy tiện trong viền (chỉ cho phép 0, 0.0625rem [1px], 0.125rem [2px])
        const rawRemMatches = strippedBorder.match(/-?\b\d+(\.\d+)?rem\b/gi);
        if (rawRemMatches) {
          const badRem = rawRemMatches.filter((r) => {
            const num = Math.abs(parseFloat(r));
            if (num === 0 || num === 0.0625 || num === 0.125) return false;
            return true;
          });

          if (badRem.length > 0) {
            errors.push(
              `[Vi phạm Design Token] Thuộc tính "${prop}: ${val}" đang dùng độ dày viền rem (${badRem.join(", ")}) tùy tiện. Bắt buộc dùng 1px (hairline chuẩn) hoặc token viền: var(--inputs-border-width, 1px).`
            );
          }
        }
      }

      // j. Kiểm tra Chuyển động, Thời lượng & Gia tốc (transition, animation, duration, delay, timing-function)
      const isTransitionProp = /^(transition|transition-duration|transition-delay)$/i.test(prop);
      const isAnimationProp = /^(animation|animation-duration|animation-delay)$/i.test(prop);
      const isTimingFunctionProp = /^(transition-timing-function|animation-timing-function)$/i.test(prop);

      if (isTransitionProp || isAnimationProp || isTimingFunctionProp) {
        const strippedMotion = this.stripFunctionCalls(val, ["var", "env"]);

        // 1. Chặn cubic-bezier(...) trần ngoài Design Token
        const cubicMatch = strippedMotion.match(/cubic-bezier\s*\([^)]+\)/i);
        if (cubicMatch) {
          errors.push(
            `[Vi phạm Design Token] Thuộc tính "${prop}: ${val}" đang dùng hàm cubic-bezier(...) trần. Bắt buộc dùng token gia tốc: var(--ease-default), var(--ease-smooth), var(--ease-spring), var(--ease-bounce), var(--ease-out-slow), var(--ease-out-expo)...`
          );
        }

        // 2. Chặn thời lượng trần (s/ms) trên transition và animation (trừ 0s, 0ms)
        if (isTransitionProp || isAnimationProp) {
          const rawTimeMatches = strippedMotion.match(/-?\b\d+(\.\d+)?(s|ms)\b/gi);
          if (rawTimeMatches) {
            const badTimes = rawTimeMatches.filter((t) => {
              const num = parseFloat(t);
              return num !== 0;
            });

            if (badTimes.length > 0) {
              if (isTransitionProp) {
                errors.push(
                  `[Vi phạm Design Token] Thuộc tính "${prop}: ${val}" đang dùng thời lượng trần (${badTimes.join(", ")}). Bắt buộc dùng token: var(--duration-instant), var(--duration-fast), var(--duration-normal), var(--duration-medium), var(--duration-slow), hoặc shorthand var(--transition-*).`
                );
              } else {
                errors.push(
                  `[Vi phạm Design Token] Thuộc tính "${prop}: ${val}" đang dùng thời lượng trần (${badTimes.join(", ")}). Bắt buộc dùng token thời lượng: var(--duration-instant), var(--duration-fast), var(--duration-normal), var(--duration-medium), var(--duration-slow), var(--duration-75) đến var(--duration-1000), hoặc shorthand var(--animation-*).`
                );
              }
            }
          }
        }

        // 3. Chặn Anti-AI-Slop (Tên animation rung lắc / tacky bị cấm)
        if (isAnimationProp || prop === "animation-name") {
          const slopMatch = val.match(/(bounce|shake|wiggle|wobble|heartbeat|tada|jello|rubberband|swing|flash)/i);
          if (slopMatch) {
            errors.push(
              `[Vi phạm Anti-AI-Slop] Thuộc tính "${prop}: ${val}" chứa hiệu ứng chuyển động rung lắc/tacky bị cấm ("${slopMatch[0]}"). Theo triết lý Theme Storefront, chuyển động chỉ nhằm phản hồi tương tác người dùng (fade, slide, spin) với gia tốc cơ học cao cấp, tuyệt đối không dùng animation tự phát gây nhức mắt.`
            );
          }

          // 4. Kiểm soát vòng lặp vô tận (infinite)
          if (/\binfinite\b/i.test(val)) {
            const isAllowedInfinite = /(spin|rotator|dash|loading|indeterminate|ambient|typing|shimmer|progress|marquee|pulse)/i.test(val);
            if (!isAllowedInfinite) {
              errors.push(
                `[Vi phạm Chuyển động] Thuộc tính "${prop}: ${val}" dùng vòng lặp vô tận (infinite) không hợp lệ. Vòng lặp infinite chỉ được phép sử dụng cho trạng thái tải / tiến trình (spin, loading, shimmer, indeterminate) hoặc ambient có chủ đích. Cấm áp dụng infinite cho các phần tử giao diện tĩnh.`
              );
            }
          }
        }

        // 5. Chặn từ khóa gia tốc trần (ease, ease-in, ease-out, ease-in-out) - Bắt buộc dùng Theme Motion DNA tokens
        const rawEaseMatch = strippedMotion.match(/\b(ease-in-out|ease-in|ease-out|ease)\b/i);
        if (rawEaseMatch) {
          errors.push(
            `[Vi phạm Design Token] Thuộc tính "${prop}: ${val}" đang dùng từ khóa gia tốc trần ("${rawEaseMatch[0]}"). Bắt buộc đồng bộ theo Theme Motion DNA qua các token: var(--ease-default), var(--ease-smooth), var(--ease-out-expo), var(--ease-spring), var(--ease-out-slow).`
          );
        }

        // 6. Chặn từ khóa "linear" trên transition (chuyển động không có gia tốc)
        if (isTransitionProp || prop === "transition-timing-function") {
          const isScrollZoom = /zoom-in/i.test(declsCss);
          if (!isScrollZoom && /\blinear\b/i.test(strippedMotion)) {
            errors.push(
              `[Vi phạm Theme Motion DNA] Thuộc tính "${prop}: ${val}" đang dùng hàm gia tốc "linear" (chuyển động đều không gia tốc). Chuyển động giao diện bắt buộc dùng các token gia tốc quán tính: var(--ease-drawer), var(--ease-smooth), var(--ease-out-expo), var(--ease-default).`
            );
          }
        }

        // 7. Kiểm tra thiếu hàm gia tốc (Missing Timing Function) trên các chuyển động không gian (Spatial Motion)
        if (prop === "transition") {
          const segments = val.split(",");
          for (const seg of segments) {
            const trimmed = seg.trim();
            const isSpatial = /\b(transform|translate|scale|left|right|top|bottom)\b/i.test(trimmed);
            if (isSpatial) {
              const hasEasingToken = /var\(--(?:ease|drawer|modal|transition)-/i.test(trimmed) || /cubic-bezier/i.test(trimmed);
              const hasRawEase = /\b(ease|ease-in|ease-out|ease-in-out|linear)\b/i.test(trimmed);
              if (!hasEasingToken && !hasRawEase) {
                errors.push(
                  `[Vi phạm Theme Motion DNA] Phân đoạn chuyển động "${trimmed}" trong "${prop}: ${val}" bị thiếu hàm gia tốc (timing-function). Trình duyệt sẽ fallback về "ease" generic gây giật/thiếu gia tốc. Bắt buộc khai báo kèm token gia tốc Theme Motion DNA: var(--ease-drawer), var(--ease-out-expo), var(--ease-smooth), hoặc dùng shorthand var(--drawer-transition).`
                );
              }
            }
          }
        }
      }

      // k. Kiểm tra Khoảng cách ký tự (letter-spacing): Chặn các số rem, em, px trần (Zero Magic Numbers)
      if (prop === "letter-spacing") {
        const isStandard = /^(normal|inherit|initial|unset|0)$/i.test(val);
        const isRatingRatio = /var\(--letter-spacing\)/i.test(val);
        const strippedTracking = this.stripFunctionCalls(val, ["var", "env"]);
        const rawMatches = strippedTracking.match(/-?\b\d+(\.\d+)?(px|rem|em)\b/gi);

        if (!isStandard && !isRatingRatio && rawMatches) {
          const badUnits = rawMatches.filter((item) => {
            const num = Math.abs(parseFloat(item));
            return num !== 0;
          });

          if (badUnits.length > 0) {
            errors.push(
              `[Vi phạm Design Token] Thuộc tính "letter-spacing: ${val}" đang dùng khoảng cách ký tự trần (${badUnits.join(", ")}). Bắt buộc dùng token: var(--tracking-tighter), var(--tracking-tight), var(--tracking-normal), var(--tracking-wide), var(--tracking-wider), var(--tracking-heading), var(--tracking-caps)...`
            );
          }
        }
      }

      // l. Kiểm tra Độ trong suốt (opacity, --*opacity*, --alpha*): Chặn số thập phân/phần trăm trần (Zero Magic Numbers)
      if (prop === "opacity" || prop.endsWith("-opacity") || prop.includes("alpha-")) {
        const isStandard = /^(0|1|inherit|initial|unset)$/i.test(val.trim());
        const isDawnAnimationTrick = val.trim() === "0.01";
        const strippedOpacity = this.stripFunctionCalls(val, ["var", "env"]);
        const rawMatches = strippedOpacity.match(/(\b\d+(\.\d+)?%?\b|^\.\d+)/gi);

        if (!isStandard && !isDawnAnimationTrick && rawMatches) {
          const badValues = rawMatches.filter((item) => {
            const clean = item.replace("%", "");
            const num = parseFloat(clean);
            return num !== 0 && num !== 1;
          });

          if (badValues.length > 0) {
            errors.push(
              `[Vi phạm Design Token] Thuộc tính "${prop}: ${val}" đang dùng độ trong suốt trần (${badValues.join(", ")}). Bắt buộc dùng token: var(--opacity-subtle), var(--opacity-muted), var(--opacity-disabled), var(--opacity-secondary), var(--opacity-strong), var(--opacity-hover)...`
            );
          }
        }
      }

      // m. Kiểm tra Tỉ lệ khung hình (aspect-ratio): Chặn tỉ lệ số trần (1 / 1, 16 / 9...)
      if (prop === "aspect-ratio") {
        const isStandard = /^(auto|inherit|initial|unset)$/i.test(val.trim());
        const strippedAspect = this.stripFunctionCalls(val, ["var", "env"]);
        if (!isStandard && /\b\d+\s*\/\s*\d+\b/.test(strippedAspect)) {
          errors.push(
            `[Vi phạm Design Token] Thuộc tính "aspect-ratio: ${val}" đang dùng tỉ lệ số trần. Bắt buộc dùng token: var(--aspect-square), var(--aspect-video), var(--aspect-portrait), var(--aspect-product)...`
          );
        }
      }

      // n. Kiểm tra Độ dày viền (border-width, outline-width, shorthand border/outline, --*border-width*): Chặn số trần (1px, 2px, 0.0625rem, 0.125rem)
      if (/^(border(-(top|bottom|left|right))?(-width)?|outline(-width)?|--[a-z0-9_-]*border-width[a-z0-9_-]*)$/i.test(prop)) {
        const strippedBorder = this.stripFunctionCalls(val, ["var", "env"]);
        const hasHardcodedBorder = /\b(?:[1-9]\d*px|0\.\d+rem|[1-9]\d*rem)\b/i.test(strippedBorder);
        if (hasHardcodedBorder) {
          errors.push(
            `[Vi phạm Design Token] Thuộc tính "${prop}: ${val}" đang hardcode độ dày viền số trần. Bắt buộc dùng token: var(--border-hairline) (1px), var(--border-emphasis) (2px), var(--border-thick) (4px)...`
          );
        }
      }

      // o. Kiểm tra Trọng lượng chữ (font-weight): Chặn toàn bộ số trần (100-900) và từ khóa tĩnh (bold, bolder, normal...)
      if (prop === "font-weight") {
        const isStandard = /^(inherit|initial|unset)$/i.test(val.trim());
        const hasToken = /var\(--(font-weight-[a-z0-9_-]+|font-body-weight(-bold)?|font-heading-weight|font-ui-weight|font-badge-weight)/i.test(val);
        const strippedWeight = this.stripFunctionCalls(val, ["var", "env"]);

        if (!isStandard && !hasToken) {
          errors.push(
            `[Vi phạm Design Token] Thuộc tính "font-weight: ${val}" đang dùng trọng lượng chữ trần (Magic Number). Bắt buộc dùng token: var(--font-weight-normal) (400), var(--font-weight-medium) (500), var(--font-weight-semibold) (600), var(--font-weight-bold) (700), var(--font-body-weight), var(--font-heading-weight), var(--font-ui-weight), var(--font-badge-weight), hoặc inherit.`
          );
        } else if (strippedWeight.trim().length > 0) {
          const rawMatch = strippedWeight.match(/\b(100|200|300|400|500|600|700|800|900|bold|bolder|lighter|normal)\b/i);
          if (rawMatch) {
            errors.push(
              `[Vi phạm Design Token] Thuộc tính "font-weight: ${val}" đang chứa trọng lượng chữ "${rawMatch[0]}" không hợp lệ ngoài token. Bắt buộc dùng token: var(--font-weight-normal), var(--font-weight-medium), var(--font-weight-semibold), var(--font-body-weight), var(--font-heading-weight).`
            );
          }
        }
      }

      // p. Kiểm tra các biến bóng đổ cục bộ (--shadow-horizontal-offset, --shadow-vertical-offset, --shadow-blur-radius...)
      if (/^--[a-z0-9_-]*(shadow-(horizontal|vertical)-offset|shadow-blur-radius)$/i.test(prop)) {
        const strippedShadowVar = this.stripFunctionCalls(val, ["var", "env"]);
        const rawMatches = strippedShadowVar.match(/\b\d+(\.\d+)?(px|rem)\b/gi);
        if (rawMatches) {
          const bad = rawMatches.filter((p) => parseFloat(p) !== 0);
          if (bad.length > 0) {
            errors.push(
              `[Vi phạm Design Token] Biến CSS "${prop}: ${val}" đang dùng thông số bóng đổ trần (${bad.join(", ")}). Bắt buộc dùng token: var(--space-*) hoặc dùng trực tiếp token bóng đổ var(--shadow-card), var(--shadow-sm), var(--shadow-md).`
            );
          }
        }
      }

      // q. Kiểm tra bộ 3 số màu RGB tĩnh gán trực tiếp vào biến CSS (vd: --color-foreground: 255, 255, 255)
      if (prop.startsWith("--") && /color/i.test(prop)) {
        const strippedColor = this.stripFunctionCalls(val, ["var", "env"]);
        const tripletMatch = strippedColor.match(/^\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*$/);
        if (tripletMatch) {
          errors.push(
            `[Vi phạm Design Token] Biến CSS "${prop}: ${val}" đang hardcode bộ 3 số màu RGB tĩnh "${tripletMatch[0]}". Bắt buộc dùng biến hệ thống rgb(var(--color-...)) hoặc kế thừa từ tokens.css.`
          );
        }
      }

      // r. Kiểm tra Transform & Translate (Chặn pixel trần và rem lẻ trong translate/translateX/translateY/translate3d)
      if (prop === "transform" || (prop.startsWith("--") && /translate/i.test(prop)) || val.includes("translate")) {
        const strippedTransform = this.stripFunctionCalls(val, ["var", "env"]);
        const translateMatches = strippedTransform.match(/translate[XYZ3d]*\([^)]*?-?\b\d+(\.\d+)?(px|rem)\b/gi);
        if (translateMatches) {
          const badUnits: string[] = [];
          for (const item of translateMatches) {
            const rawNumbers = item.match(/-?\b\d+(\.\d+)?(px|rem)\b/gi) || [];
            for (const numStr of rawNumbers) {
              const num = Math.abs(parseFloat(numStr));
              if (num === 0) continue;
              if (numStr.endsWith("rem") && (num % 0.25 === 0 || num === 0.125)) continue;
              badUnits.push(numStr);
            }
          }
          if (badUnits.length > 0) {
            errors.push(
              `[Vi phạm Design Token] Thuộc tính "${prop}: ${val}" đang dùng khoảng cách dịch chuyển trần (${badUnits.join(", ")}) trong translate. Bắt buộc dùng token khoảng cách: var(--space-1) đến var(--space-32), %, hoặc 0.`
            );
          }
        }
      }
    }

    return errors;
  }

  /**
   * Kiểm tra tính hợp lệ của các khối @keyframes trong CSS:
   * - Chặn tên keyframe tacky / AI slop (bounce, shake, wobble, heartbeat...)
   * - Chặn animate các thuộc tính gây Layout Thrashing (top, left, right, bottom, width, height, margin, padding)
   */
  private static checkKeyframes(css: string): string[] {
    const errors: string[] = [];
    const keyframeHeaderRegex = /@keyframes\s+([a-zA-Z0-9_-]+)\s*\{/gi;
    let match: RegExpExecArray | null;

    while ((match = keyframeHeaderRegex.exec(css)) !== null) {
      const name = match[1];
      const startIndex = match.index + match[0].length;

      // Tìm dấu đóng ngoặc } tương ứng với @keyframes
      let depth = 1;
      let endIndex = startIndex;
      while (endIndex < css.length && depth > 0) {
        if (css[endIndex] === "{") depth++;
        else if (css[endIndex] === "}") depth--;
        endIndex++;
      }

      const body = css.slice(startIndex, endIndex - 1);

      // 1. Kiểm tra tên keyframe theo Anti-AI-Slop
      const slopMatch = name.match(/(bounce|shake|wiggle|wobble|heartbeat|tada|jello|rubberband|swing|flash)/i);
      if (slopMatch) {
        errors.push(
          `[Vi phạm Anti-AI-Slop] @keyframes "${name}" là hiệu ứng chuyển động rung lắc/tacky bị cấm (${slopMatch[0]}). Theo triết lý Theme Storefront, chuyển động chỉ nhằm phản hồi tương tác người dùng (fade, slide, spin) với gia tốc cơ học cao cấp, tuyệt đối không dùng animation tự phát gây nhức mắt.`
        );
      }

      // 2. Kiểm tra các thuộc tính gây Layout Thrashing bên trong keyframe
      const badPropRegex = /\b(top|left|right|bottom|width|height|max-width|max-height|min-width|min-height|margin(-[a-z]+)?|padding(-[a-z]+)?)\s*:/gi;
      let propMatch: RegExpExecArray | null;
      const detectedBadProps = new Set<string>();
      while ((propMatch = badPropRegex.exec(body)) !== null) {
        detectedBadProps.add(propMatch[1].toLowerCase());
      }

      if (detectedBadProps.size > 0) {
        errors.push(
          `[Vi phạm Hiệu Năng CSS] @keyframes "${name}" đang animate thuộc tính gây Layout Thrashing (${Array.from(detectedBadProps).join(", ")}). Bắt buộc tối ưu hiệu năng GPU bằng cách sử dụng "transform: translate/scale" hoặc "opacity".`
        );
      }
    }

    return errors;
  }

  /**
   * Bóc tách các hàm CSS (mặc định là var() và env()) kèm toàn bộ các đối số
   * và cặp ngoặc lồng nhau bên trong để kiểm tra các giá trị thô bên ngoài.
   */
  private static stripFunctionCalls(input: string, fnNames: string[] = ["var", "env"]): string {
    let result = "";
    let i = 0;
    while (i < input.length) {
      let matchedFn = false;
      for (const fn of fnNames) {
        const prefix = fn + "(";
        if (input.slice(i, i + prefix.length) === prefix) {
          let depth = 1;
          i += prefix.length;
          while (i < input.length && depth > 0) {
            if (input[i] === "(") depth++;
            else if (input[i] === ")") depth--;
            i++;
          }
          matchedFn = true;
          break;
        }
      }
      if (!matchedFn) {
        result += input[i];
        i++;
      }
    }
    return result;
  }

  /**
   * Kiểm tra tính tuân thủ Design Token cho các Màn phủ (Overlay / Backdrop / Popup / Drawer / Lightbox):
   * - Màn phủ bắt buộc dùng token: var(--overlay-backdrop-bg) hoặc var(--lightbox-backdrop-bg)
   */
  private static checkOverlayBackdrops(cleanCss: string): string[] {
    const errors: string[] = [];
    const ruleRegex = /([^{}]+)\{([^{}]+)\}/g;
    let match: RegExpExecArray | null;

    while ((match = ruleRegex.exec(cleanCss)) !== null) {
      const sel = match[1].trim();
      const body = match[2].trim();
      if (sel.startsWith("@")) continue;

      const isOverlayName = /(modal|drawer|popup|lightbox|dialog|sheet)/i.test(sel);
      const isInner = /(__content|__inner|__dialog|__box|__header|__body|__footer|__toggle|__button|__item)/i.test(sel);
      const isFixed = /\bposition\s*:\s*(fixed|absolute)\b/i.test(body);
      const isFullSize = /\b(inset\s*:\s*0|width\s*:\s*100%|width\s*:\s*100vw|height\s*:\s*100%|height\s*:\s*100vh)\b/i.test(body);

      if (isOverlayName && !isInner && isFixed && isFullSize) {
        const bgMatch = /\bbackground(-color)?\s*:\s*([^;]+);/i.exec(body);
        if (bgMatch) {
          const bgVal = bgMatch[2].trim();
          const hasToken = /var\(--(?:overlay-backdrop-bg|lightbox-backdrop-bg)\b/i.test(bgVal) || /^(transparent|none)$/i.test(bgVal);
          if (!hasToken) {
            errors.push(
              `[Vi phạm Overlay Token] Màn phủ (Backdrop) "${sel}" đang tự khai báo màu nền "${bgVal}". Bắt buộc dùng token chuẩn: var(--overlay-backdrop-bg) (cho drawer, popup, modal thường) hoặc var(--lightbox-backdrop-bg) (cho lightbox phóng to ảnh).`
            );
          }
        }
      }
    }

    return errors;
  }
}
