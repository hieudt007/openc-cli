# Pantry

A plastic-free refill grocery theme: warm cream canvas, vermilion ink,
narrow serif display type, pill actions and stone product fields, built
from the re_ grocery (regrocery.co) reference DNA recorded in
`.cache/design_dna.md` during development.

Forked from `templates/skeleton`; DOM/CSS written fresh per section under
`assets/sections/`, shared primitives in `assets/base.css`, design tokens
in `assets/tokens.css`. The skeleton JS plugin core is unchanged;
theme behaviour lives in `assets/theme-custom.js`.

Demo data (DummyJSON groceries, curated) lives in `demo/`; validate with
`npx tsx scripts/theme-demo.ts validate pantry` from the repo root.
Preview: `node bin/openc.mjs serve pantry --data themes/_system/pantry/demo`.
