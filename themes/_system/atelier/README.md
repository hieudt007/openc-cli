# Atelier (skeleton scaffold, contract-header sections)

Sections carry only their machine contract in a header comment
(variables, content settings, plugin hooks, API, locale keys) plus a
minimal placeholder body. Code DOM/CSS from the reference site.
JS is the openc plugin core; design tokens live in
config/settings_schema.json. Minimal chrome: template JSON
header_variant/footer_variant = "minimal" on checkout, customers/login, customers/account, customers/order, order-confirmation, product.landing
makes layout render snippets/header-minimal + footer-minimal instead of
the header/footer groups. Regenerate a section header with:
`node scripts/contract-header.mjs templates/openc/sections/<name>.liquid`
