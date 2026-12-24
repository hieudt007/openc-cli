# CLAUDE.md

See [AGENTS.md](AGENTS.md) for the mandatory workflow rules.

## HARD RULE: One Truth Logic — `openc-cli` Is the Only Theme Development Repository

- **`openc-cli` is the single source of truth** and the **ONLY** repository where `themes/_system/*` themes (Liquid, CSS, JS, `locales/`, `templates/`, `sections/`, `demo/`) are created, edited, fixed, validated, and rehashed.
- **`web-base/themes/_system/*` is strictly a read-only sync mirror** populated from `openc-cli` via `node scripts/sync-system-themes.mjs <slug>`.
- **NEVER edit or rehash themes directly inside `web-base`.** Every change starts and passes verification in `openc-cli` first, then syncs one-way to `web-base`.
