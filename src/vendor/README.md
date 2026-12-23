# Files vendored from web-base

This directory holds code copied from the `hieudt007/web-base` repository
(private), because the standalone CLI cannot import it from there anymore.
Each file carries a `VENDORED from web-base ...` header naming its exact
origin path and the web-base commit it was copied from. Keep those headers.

| File | Origin in web-base | Why it is here |
|---|---|---|
| `shopifyLiquidTags.ts` | `src/services/themes/shopifyLiquidTags.ts` | Registers the Shopify-only Liquid tags (`{% paginate %}`, `{% section %}`, `{% form %}`, …). Imports only `type { Liquid }`, so it pulls in no tenant/DB/R2 code. |
| `markdownContent.ts` | `src/services/themes/renderer/markdownContent.ts` | `ensureRichContentHtml` for the `markdown` filters. Imports only `marked` + `sanitize-html`. |
| `extractThemeStrings.ts` | `scripts/extractThemeStrings.ts` | The string-extraction + anti-pattern linter behind `openc extract`. Two adaptations vs the original: the platform master dictionary resolves to `locales/lingui.vi.json` in this directory when not run inside a web-base checkout (see the comment at `platformLinguiPath`), and the usage examples in its header comment name `openc extract` instead of the web-base command. Diverged on 2026-12-23: reads and writes the theme `locales/vi.json` (what web-base loads), uses `src/platformDictionary.ts`, has `--todo`/`--merge` instead of `--write`, filters non-shopper strings. |
| `validateThemeContracts.mjs` | `scripts/validateThemeContracts.mjs` | The contract validator behind `openc --check`. Self-contained (`node:fs` + `node:path` only), copied verbatim. |
| `locales/lingui.vi.json` | `src/services/themes/locales/lingui.vi.json` | The platform master dictionary (439 keys) used by the extractor to tell "already translated by the platform" apart from "theme-only". Copied verbatim. |
| `locales/vi.json`, `locales/en.default.json` | `themes/_locales/` | Platform nested locales; `src/platformDictionary.ts` pairs their English and Vietnamese values like web-base `lingui_translator.rs`. Verbatim. |
| `schemeAliasCheck.ts` | `src/services/themes/schemeAliasCheck.ts` | `findUnscopedColorAliases` / `findDeadSchemeFields` / `findCyclicThemeColors` / `findFrozenSchemeColors`, run by `--check` (part of web-base `validate:theme`). Verbatim; `node:fs` + `node:path` only. |
| `themeTailwindGuard.ts` | `src/services/themes/themeTailwindGuard.ts` | `findTailwindLeaks` (no theme may use Tailwind), run by `--check`. Verbatim. |
| `systemFonts.ts` | `src/config/systemFonts.ts` | R2 system-font catalog used by `src/theme-dev/fonts.ts` to emit `@font-face`. One adaptation: the `getAppDomain` import (tenant/env coupled) is replaced by a local function. |
| `FrontendCodeValidator.ts` | `src/services/validation/FrontendCodeValidator.ts` | The `FrontendCodeValidator` class used by `scripts/validateThemeCss.ts`, `scripts/validateThemeLiquid.ts` and `scripts/compileSectionCss.ts`. Verbatim except the header and two rewired imports: `../themes/themeSchema.js` → `./themeSchema.js`, `../themes/shopifyLiquidTags.js` → `./shopifyLiquidTags.js`. Imports only `liquidjs` otherwise. |
| `themeSchema.ts` | `src/services/themes/themeSchema.ts` (subset — PORTED, not verbatim) | Only `registerSchemaTag` (source lines 24–52), copied verbatim; it depends only on `type { Liquid }`. Needed by `FrontendCodeValidator.ts`. The rest of `themeSchema.ts` was NOT ported: `resolveSchemaTranslations`, `extractSchemaFromSection`, `getThemeSections`, `validateContentBlocksBundle` depend on tenant/DB-coupled modules (`tenantStorage`, `TenantDatabaseRouter`, `ThemePathResolver`, `LinguiStorefrontTranslator`). |
| `demo/demoSlug.ts` | `src/services/themes/demo/demoSlug.ts` | `demoShopSlug` / `legacyDemoShopSlugs`, used by `scripts/theme-demo.ts`. Verbatim (master, fetch 2026-12-10; blob SHA a76313da…). |
| `demo/demoPackage.ts` | `src/services/themes/demo/demoPackage.ts` | Demo-package load/hash/pack (`loadDemoPackage`, `computeDemoHash`, `packDemoZip`, …), used by `scripts/theme-demo.ts`. Verbatim (master, fetch 2026-12-10; blob SHA 711a6f93…). Requires the `adm-zip` dependency. |
| `demo/mediaFetcher.ts` | `src/services/themes/demo/mediaFetcher.ts` | `fetchDemoMedia` (Unsplash → `demo/media/` + LICENSES.json), used by `scripts/theme-demo.ts fetch-media`. Verbatim (master, fetch 2026-12-10; blob SHA 31cafc9e7…). Requires `sharp` + `UNSPLASH_ACCESS_KEY`. |

## Rules for updating a vendored file

1. Copy the new version from web-base, re-apply the `VENDORED` header and
   (for `extractThemeStrings.ts` only) the platform-dictionary adaptation.
2. Update the commit SHA in the header and in this table if it changed.
3. Re-run the verification in `docs/theme-dev-server.md`
   (`openc serve` + `openc extract` on a theme with a demo package) and
   record the result in the commit message.

Do not edit vendored files for feature work — fix the behaviour in
`src/cli.ts` or `src/theme-dev/` instead, or fix it upstream in web-base
and re-vendor.

## Ported (not vendored): `src/theme-dev/settings.ts`

web-base `src/services/themes/themeSettings.ts` imports tenant storage and cache, so it cannot be copied whole. `settings.ts` holds verbatim copies of its pure functions (`applyGlobalColorsToFirstSchemes`, `colorObject`, `fontObject`, `normalizeShopifySettings`) plus `resolveThemeSettings`, which mirrors `resolveSettings`. Re-copy those functions when web-base changes them; without them `settings.color_schemes` / `settings.type_body_font` do not reach the theme the way production renders them.

## Not covered yet

- `scripts/verify_section_render_dom.ts`: renders sections through production `themeRenderer` with Prisma + tenant context — not portable to the offline CLI. `openc build`/`render` cover static rendering instead.
- `scripts/rename_theme_slug.ts`: renames a theme for tenants in the database (Prisma `tenantShop`/`option.active_theme`) — not portable. `openc new` covers scaffolding a new theme from the bundled base theme instead.
- Fonts uploaded into a theme's own `assets/fonts/` (web-base scans them per tenant); only R2 system fonts and `custom_font_*` are emitted.
