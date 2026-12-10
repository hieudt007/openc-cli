/**
 * PORTED (subset, not verbatim) from web-base `src/services/themes/themeSchema.ts`
 * (hieudt007/web-base, master b10cc93b69c18fd6d756f49759f3e77ed698c971, blob dc98a2d91ad27531ce04fc39d1e7543826e36ef4). Fetched 2026-12-10 via GitHub MCP.
 *
 * Only `registerSchemaTag` (source lines 24-52) is copied here, verbatim. It depends
 * only on `type { Liquid }` from liquidjs, so it is tenant-free.
 *
 * The REST of themeSchema.ts was NOT ported: `resolveSchemaTranslations`,
 * `extractSchemaFromSection`, `getThemeSections` and `validateContentBlocksBundle`
 * depend on tenant/DB-coupled modules (`../system/tenantStorage.js`,
 * `../system/TenantDatabaseRouter.js`, `./ThemePathResolver.js`,
 * `./LinguiStorefrontTranslator.js`), which cannot run in the offline CLI.
 * No replacement code was invented for those functions.
 *
 * Needed by src/vendor/FrontendCodeValidator.ts, which imports it as
 * `../vendor/themeSchema.js` (rewired from `../themes/themeSchema.js`).
 * See src/vendor/README.md.
 */
import type { Liquid } from "liquidjs";

export function registerSchemaTag(engine: Liquid): void {
  engine.registerTag("schema", {
    // Lay TUNG TOKEN THO (khong parse de quy qua parseStream().start()) den khi gap "endschema" -
    // BAT BUOC lam kieu nay (khong phai parseStream + tag:endschema) vi noi dung JSON o giua co
    // chua VAN BAN TRONG GIONG tag Liquid (vd _aiContract.notes ghi vi du "{% render ... %}" de
    // huong dan AI) - parseStream() se THAT SU CO GANG PARSE cac chuoi do nhu tag Liquid that
    // (goi ForTag/IfTag...), vo tinh doi hoi endfor/endif phai co that va nem loi cu phap SAI tren
    // JSON hoan toan hop le (bug that, phat hien qua smoke test khi hero.liquid's _aiContract co
    // nhac toi "{% for block in section.blocks %}"). Lay token tho khong dinh chi den cach parse
    // de quy nay.
    parse(tagToken: any, remainTokens: any) {
      this.tpls = [];
      let closed = false;
      while (remainTokens.length) {
        const token = remainTokens.shift();
        if (!token) break;
        if (token.name === "endschema") {
          closed = true;
          break;
        }
        this.tpls.push(token);
      }
      if (!closed) throw new Error(`tag ${tagToken.getText()} not closed`);
    },
    render() {
      return "";
    },
  });
}
