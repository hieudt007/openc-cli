# Provenance — bundled base theme `openc`

This directory is a copy of the `openc` system theme from web-base
(`themes/_system/openc`), bundled so `openc new <slug>` can scaffold a new
theme without needing a web-base checkout.

- Source: `hieudt007/web-base`, `themes/_system/openc`, branch `master`.
- Fetched: 2026-12-10 via the GitHub API (file-by-file, no git clone). Colour-scheme fixes (theme-variables.liquid, settings_schema/data.json, tailwind.min.css) re-synced from web-base master `3af0d596a` on 2026-12-10.
- Master HEAD at fetch time was `09232c20bc`. The next master commit after
  the fetch, `b10cc93b6` ("fix(themes): font_picker handles now emit R2
  @font-face; picker lists server font catalog"), changed no file under
  `themes/_system/openc`, so this copy matches master @ `b10cc93b6` for the
  theme directory.
- Contents: 154 files, 1.5M. The theme has no `demo/` package by design;
  a theme scaffolded from it has no demo data until one is created (see the
  `theme-demo-package` skill).

## Refreshing

This copy goes stale when web-base changes `openc`. Refresh it by fetching
`themes/_system/openc` from web-base master again (GitHub API, file by
file) and updating the HEAD noted above. Do NOT fetch it with git from
inside this CLI: openc-cli must never call git against another repository.
