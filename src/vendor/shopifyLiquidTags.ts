/**
 * VENDORED from web-base `src/services/themes/shopifyLiquidTags.ts`
 * (hieudt007/web-base, master 09232c20). Copied verbatim except this header.
 * It imports only `type { Liquid }` from liquidjs, so it pulls in no tenant,
 * database or R2 code. See src/vendor/README.md.
 */
import type { Liquid } from "liquidjs";

// LiquidJS khong tu biet cac tag rieng cua Shopify (style/javascript/paginate/section/sections/
// form) - {% schema %} da duoc dang ky rieng (themeSchema.ts, ly do tach vi dung o ca AI-contract
// validation, khong phu thuoc renderer). Cac tag o day CHI dung luc RENDER (can truy cap ham
// renderSection() cua chinh module nay - se inject qua callback de tranh import vong voi
// themeRenderer.ts).
//
// {% liquid %} (cu phap rut gon nhieu dong) DA la tag co san cua LiquidJS - khong can dang ky.

// --- {% doc %}...{% enddoc %}: Shopify dung de ghi tai lieu tham so trong snippets/sections moi
// (Dawn hien tai dung rat nhieu). Day chi la comment co cau truc, render public phai bo qua het.
function registerDocTag(engine: Liquid): void {
  engine.registerTag("doc", {
    parse(tagToken: any, remainTokens: any) {
      let closed = false;
      while (remainTokens.length) {
        const token = remainTokens.shift();
        if (!token) break;
        if (token.name === "enddoc") {
          closed = true;
          break;
        }
      }
      if (!closed) throw new Error(`tag ${tagToken.getText()} not closed`);
    },
    render() {
      return "";
    },
  });
}

// --- {% style %}/{% javascript %}: bat noi dung (co the chua bien Liquid, vd {{ section.settings.color }}),
// render that roi boc trong the <style>/<script> tuong ung. Dung DUNG cach LiquidJS's built-in tag
// "capture" tu lam (constructor: shift tung token, goi parser.parseToken() PARSE THAT tung token -
// KHAC voi cach {% schema %} dung (chi bo qua token tho, khong parse) - o day CAN parse that vi can
// {{ }} ben trong duoc thay the, khac schema (JSON tinh, khong can render).
function registerWrapTag(engine: Liquid, tagName: string, wrapStart: string, wrapEnd: string): void {
  const endName = `end${tagName}`;
  engine.registerTag(tagName, {
    parse(tagToken: any, remainTokens: any) {
      this.tpls = [];
      const parser = (this as any).liquid.parser;
      while (remainTokens.length) {
        const token = remainTokens.shift();
        if (token && token.name === endName) return;
        this.tpls.push(parser.parseToken(token, remainTokens));
      }
      throw new Error(`tag ${tagToken.getText()} not closed`);
    },
    *render(ctx: any): Generator<any, string, any> {
      const html = yield (this as any).liquid.renderer.renderTemplates(this.tpls, ctx);
      return wrapStart + html + wrapEnd;
    },
  });
}

// --- {% paginate collection.products by 10 %}...{% endpaginate %}: THAT SU (Shopify) tu cat mang
// theo trang + cung cap object "paginate". App nay DA tu phan trang o tang route (blog.ts/
// products.ts tu tinh hasNext/hasPrev/currentPage/totalPages, truyen mang DA CAT SAN vao context) -
// nen tag nay o day chi la VO BOC CU PHAP (parse cho dung, render NGUYEN VAN noi dung ben trong,
// khong tu cat lai mang) de theme Shopify PARSE duoc, khong tu dong hoa lai phan trang (se trung
// voi logic da co san o route, de gay sai lech 2 nguon). Object "paginate" (alias cua hasNext/...)
// duoc them rieng qua shopifyAliases.ts, khong phai tag nay.
function registerPaginateTag(engine: Liquid): void {
  engine.registerTag("paginate", {
    parse(tagToken: any, remainTokens: any) {
      this.tpls = [];
      const parser = (this as any).liquid.parser;
      while (remainTokens.length) {
        const token = remainTokens.shift();
        if (token && token.name === "endpaginate") return;
        this.tpls.push(parser.parseToken(token, remainTokens));
      }
      throw new Error(`tag ${tagToken.getText()} not closed`);
    },
    *render(ctx: any): Generator<any, string, any> {
      return yield (this as any).liquid.renderer.renderTemplates(this.tpls, ctx);
    },
  });
}

export interface ShopifySectionHooks {
  // Render 1 section rieng le theo type (dung {% section %}) - tra ve HTML DA BOC san trong
  // div.shopify-section (giong vong lap templates/*.json).
  renderSingleSection: (sectionType: string, context?: any) => Promise<string>;
  // Render 1 "section group" (sections/{name}.json, CUNG hinh dang voi templates/*.json: {sections,
  // order}) - dung cho {% sections 'header-group' %}. Tra ve chuoi rong neu khong co file group do
  // (KHONG loi - section group la tinh nang tuy chon, theme khong bat buoc phai co).
  renderSectionGroup: (groupName: string, context?: any) => Promise<string>;
  // Render 1 SVG icon tu thu muc assets/icons/<name>.svg cua theme (hoac fallback ve master theme)
  renderIcon?: (iconName: string, classAttr?: string, context?: any) => string;
}

// --- {% section 'name' %} / {% sections 'group-name' %}: can goi lai chinh renderer (de dung
// setting/schema/context nhat quan voi vong lap templates/*.json) - nhan qua hooks thay vi import
// truc tiep themeRenderer.ts (tranh import vong, file do se import nguoc lai file nay).
// Ho tro ca hooks cap context (__sectionHooks) de an toan khi chia se Liquid instance giua cac request.
function registerSectionTags(engine: Liquid, hooks?: ShopifySectionHooks): void {
  engine.registerTag("section", {
    parse(tagToken: any) {
      this.name = tagToken.args.trim().replace(/^["']|["']$/g, "");
    },
    *render(ctx: any): Generator<any, string, any> {
      const renderSectionFn = ctx?.environments?.__sectionHooks?.renderSingleSection || hooks?.renderSingleSection;
      if (renderSectionFn) {
        return yield renderSectionFn(this.name, ctx?.environments);
      }
      return "";
    },
  });
  engine.registerTag("sections", {
    parse(tagToken: any) {
      this.name = tagToken.args.trim().replace(/^["']|["']$/g, "");
    },
    *render(ctx: any): Generator<any, string, any> {
      const renderGroupFn = ctx?.environments?.__sectionHooks?.renderSectionGroup || hooks?.renderSectionGroup;
      if (renderGroupFn) {
        return yield renderGroupFn(this.name, ctx?.environments);
      }
      return "";
    },
  });
}

function formActionForType(formType: string): string {
  if (formType === "product") return "/cart/add";
  if (formType === "customer" || formType === "contact") return "/contact";
  if (formType === "localization") return "/localization";
  return "/contact";
}

function escapeHtmlAttr(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function splitLiquidArgs(args: string): string[] {
  const parts: string[] = [];
  let current = "";
  let quote: "'" | "\"" | null = null;
  for (let i = 0; i < args.length; i += 1) {
    const ch = args[i];
    if ((ch === "'" || ch === "\"") && args[i - 1] !== "\\") {
      quote = quote === ch ? null : quote ?? ch;
    }
    if (ch === "," && !quote) {
      parts.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function parseFormArgs(args: string): { formType: string; attrs: Array<{ name: string; expr: string }> } {
  const [typePart = "", ...attrParts] = splitLiquidArgs(args);
  const attrs = attrParts
    .map((part) => part.match(/^([A-Za-z_][\w-]*)\s*:\s*(.+)$/))
    .filter((match): match is RegExpMatchArray => !!match)
    .map((match) => ({ name: match[1], expr: match[2].trim() }));
  return { formType: typePart.trim().replace(/^["']|["']$/g, ""), attrs };
}

// --- {% form 'product' %}/{% form 'contact' %}...{% endform %}: CHI ho tro CU PHAP (parse/render
// dung, sinh <form> that + object "form" rong) nhung action PHAI khop endpoint that cua app.
// Product form Dawn gui id/quantity ve AJAX Cart API (/cart/add), con contact/newsletter gui ve
// storefrontForms.ts (/contact). Truoc day tat ca form deu bi day ve /contact nen add-to-cart submit
// thuong sai endpoint.
function registerFormTag(engine: Liquid): void {
  engine.registerTag("form", {
    parse(tagToken: any, remainTokens: any) {
      const parsed = parseFormArgs(tagToken.args.trim());
      this.formType = parsed.formType;
      this.formAttrs = parsed.attrs;
      this.tpls = [];
      const parser = (this as any).liquid.parser;
      while (remainTokens.length) {
        const token = remainTokens.shift();
        if (token && token.name === "endform") return;
        this.tpls.push(parser.parseToken(token, remainTokens));
      }
      throw new Error(`tag ${tagToken.getText()} not closed`);
    },
    *render(ctx: any): Generator<any, string, any> {
      const isPosted = ctx.environments?.query?.contact_posted === "true";
      ctx.push({
        form: {
          errors: null,
          posted_successfully: isPosted,
          "posted_successfully?": isPosted,
          email: "",
        },
      });
      const html = yield (this as any).liquid.renderer.renderTemplates(this.tpls, ctx);
      ctx.pop();
      const action = formActionForType(this.formType);
      const reserved = new Set(["action", "method"]);
      const attrs = [
        `method="post"`,
        `action="${escapeHtmlAttr(action)}"`,
        `accept-charset="UTF-8"`,
        `data-shopify-form-type="${escapeHtmlAttr(this.formType)}"`,
      ];
      for (const attr of this.formAttrs as Array<{ name: string; expr: string }>) {
        if (reserved.has(attr.name)) continue;
        const value = yield (this as any).liquid._evalValue(attr.expr, ctx);
        if (value === false || value === null || value === undefined || value === "") continue;
        if (value === true) attrs.push(escapeHtmlAttr(attr.name));
        else attrs.push(`${escapeHtmlAttr(attr.name)}="${escapeHtmlAttr(value)}"`);
      }
      return `<form ${attrs.join(" ")}><input type="hidden" name="form_type" value="${escapeHtmlAttr(this.formType)}" />${html}</form>`;
    },
  });
}

function parseIconArgs(args: string): { iconExpr: string; classExpr?: string } {
  const parts = splitLiquidArgs(args);
  const iconExpr = parts[0] ? parts[0].trim() : "";
  let classExpr: string | undefined;
  for (let i = 1; i < parts.length; i++) {
    const match = parts[i].match(/^class\s*:\s*(.+)$/i);
    if (match) {
      classExpr = match[1].trim();
      break;
    }
  }
  return { iconExpr, classExpr };
}

// --- {% icon 'search', class: 'size-4' %}: Nạp SVG icon từ thư mục assets/icons/<name>.svg
// Hỗ trợ Layered Inheritance: Tenant override file icon nào chỉ cần tạo file đó trong assets/icons/
function registerIconTag(engine: Liquid, hooks?: ShopifySectionHooks): void {
  engine.registerTag("icon", {
    parse(tagToken: any) {
      const parsed = parseIconArgs(tagToken.args.trim());
      this.iconExpr = parsed.iconExpr;
      this.classExpr = parsed.classExpr;
    },
    *render(ctx: any): Generator<any, string, any> {
      let iconName = yield (this as any).liquid._evalValue(this.iconExpr, ctx);
      if (!iconName) {
        iconName = this.iconExpr.replace(/^["']|["']$/g, "");
      }
      if (!iconName || typeof iconName !== "string") return "";

      let classAttr = "";
      if (this.classExpr) {
        const val = yield (this as any).liquid._evalValue(this.classExpr, ctx);
        classAttr = val !== undefined && val !== null ? String(val) : this.classExpr.replace(/^["']|["']$/g, "");
      }

      const renderIconFn = ctx?.environments?.__sectionHooks?.renderIcon || hooks?.renderIcon;
      if (renderIconFn) {
        return renderIconFn(String(iconName), String(classAttr || ""), ctx?.environments);
      }
      return "";
    },
  });
}

export function registerShopifyCompatTags(engine: Liquid, sectionHooks?: ShopifySectionHooks): void {
  registerDocTag(engine);
  registerWrapTag(engine, "style", "<style>", "</style>");
  registerWrapTag(engine, "javascript", "<script>", "</script>");
  registerPaginateTag(engine);
  registerSectionTags(engine, sectionHooks);
  registerFormTag(engine);
  registerIconTag(engine, sectionHooks);
}
