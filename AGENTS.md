# AGENTS.md

## HARD RULE: One Truth Logic — `openc-cli` Is the Only Theme Development Repository

1. **Single Source of Truth (`openc-cli`):**
   - `openc-cli` is the **ONLY** repository where system storefront themes (`themes/_system/<slug>/` — Liquid, CSS, JS, locales, templates, sections, and `demo/`) are developed, edited, fixed, tested, and rehashed.
2. **`web-base/themes/_system/*` Is Read-Only Sync Output:**
   - System themes in `web-base` exist strictly as a synced copy pushed from `openc-cli` via `node scripts/sync-system-themes.mjs <slug>`.
   - **NEVER** edit, patch, rehash, or author theme files directly inside `web-base`. Any bug fix, visual tweak, locale change, or `demo/` update MUST happen in `openc-cli` first, be committed/pushed here, and then synced to `web-base`.
3. **Sync Flow:**
   - Develop & pass `openc check themes/_system/<slug>` + E2E + aesthetic QA in `openc-cli`.
   - Commit & push changes in `openc-cli`.
   - Run `node scripts/sync-system-themes.mjs <slug>` to copy `themes/_system/<slug>` into `../web-base/themes/_system/<slug>`.
   - Commit ONLY `themes/_system/<slug>` in `web-base`.
