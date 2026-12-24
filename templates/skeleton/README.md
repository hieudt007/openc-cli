# Skeleton (contract-header scaffold)

Sections carry their machine contract in a header comment
(variables, content settings, plugin hooks, API, locale keys) plus a
minimal placeholder body. DOM, layout order, typography, spacing, and CSS
come 100% from the reference site / Refero — zero prescribed layout rules.

JS plugin core (`base-core.js`, `plugin-*.js`, `customer-chat.js`) communicates via
`data-*` attributes, ARIA states, `[hidden]`, and optional `<template>` slots.
Design tokens live globally in `assets/tokens.css` and `config/settings_schema.json`.

Icons: zero `.svg` icons ship in `assets/icons/`. When creating a new theme,
author or install a cohesive SVG icon set matching the reference site's
stroke weight and style into `assets/icons/<name>.svg`. Standard names used
across contracts/overlays when applicable:
`arrow-left`, `arrow-right`, `chevron-down`, `image`, `lock`, `minus`, `plus`,
`search`, `shopping-cart`, `user`, `x`.
