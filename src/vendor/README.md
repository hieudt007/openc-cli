# Files vendored from web-base

This directory holds code copied from the `hieudt007/web-base` repository
(private), because the standalone CLI cannot import it from there anymore.
Each file carries a `VENDORED from web-base ...` header naming its exact
origin path and the web-base commit it was copied from. Keep those headers.

| File | Origin in web-base | Why it is here |
|---|---|---|
| `shopifyLiquidTags.ts` | `src/services/themes/shopifyLiquidTags.ts` | Registers the Shopify-only Liquid tags (`{% paginate %}`, `{% section %}`, `{% form %}`, …). Imports only `type { Liquid }`, so it pulls in no tenant/DB/R2 code. |
| `markdownContent.ts` | `src/services/themes/renderer/markdownContent.ts` | `ensureRichContentHtml` for the `markdown` filters. Imports only `marked` + `sanitize-html`. |
| `extractThemeStrings.ts` | `scripts/extractThemeStrings.ts` | The string-extraction + anti-pattern linter behind `openc extract`. Two adaptations vs the original: the platform master dictionary resolves to `locales/lingui.vi.json` in this directory when not run inside a web-base checkout (see the comment at `platformLinguiPath`), and the usage examples in its header comment name `openc extract` instead of the web-base command. |
| `validateThemeContracts.mjs` | `scripts/validateThemeContracts.mjs` | The contract validator behind `openc --check`. Self-contained (`node:fs` + `node:path` only), copied verbatim. |
| `locales/lingui.vi.json` | `src/services/themes/locales/lingui.vi.json` | The platform master dictionary (439 keys) used by the extractor to tell "already translated by the platform" apart from "theme-only". Copied verbatim. |
| `schemeAliasCheck.ts` | `src/services/themes/schemeAliasCheck.ts` | `findUnscopedColorAliases` / `findDeadSchemeFields`, run by `--check` (part of web-base `validate:theme`). Verbatim; `node:fs` + `node:path` only. |
| `themeTailwindGuard.ts` | `src/services/themes/themeTailwindGuard.ts` | `findTailwindLeaks` (only the `openc` theme may use Tailwind), run by `--check`. Verbatim. |
| `systemFonts.ts` | `src/config/systemFonts.ts` | R2 system-font catalog used by `src/theme-dev/fonts.ts` to emit `@font-face`. One adaptation: the `getAppDomain` import (tenant/env coupled) is replaced by a local function. |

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

- The CSS magic-number check (`validate:theme`, `FrontendCodeValidator`) and `validate:liquid` / `validate:multilingual` / `validate:shared` / `validate:js`: `FrontendCodeValidator` imports `themeSchema` (DB coupled). It needs a DB-free split upstream in web-base first.
- Fonts uploaded into a theme's own `assets/fonts/` (web-base scans them per tenant); only R2 system fonts and `custom_font_*` are emitted.
