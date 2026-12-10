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
