# Loam

Soil-first pantry storefront: groceries and kitchen tools from
regenerative farms. Design DNA translated from Arva (arva.com) via
Refero style `cc2b9ffb-249e-454f-983c-cd0313899753` ("fieldwork meets
editorial"): forest `#07503f`, oat cream `#f1efdf`, sky `#b2cee7`,
electric lime `#e8fe85`, Newsreader serif display + Inter, framed
scenic hero, 30px benefit panels, capsule actions, sky closing band.
No Arva branding or copy is used.

Forked from `templates/skeleton`; JS is the skeleton plugin core with
hooks only (`assets/theme-custom.js` adds review steps, the sticky
variant sheet guard and checkout total sync). CSS is plain, per
section: `assets/tokens.css` → `assets/base.css` →
`assets/sections/<section>.css`.

Demo package in `demo/` (47 curated DummyJSON groceries /
kitchen-accessories products, media + `LICENSES.json`, vi+en complete):
`npx tsx scripts/theme-demo.ts validate loam`.
Preview: `node bin/openc.mjs serve themes/_system/loam --data themes/_system/loam/demo --port 3410`.
