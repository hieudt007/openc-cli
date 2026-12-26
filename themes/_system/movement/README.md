# Movement (contract-header scaffold)

Sections carry only their machine contract in a header comment
(variables, content settings, plugin hooks, API, locale keys) plus a
minimal placeholder body. Code DOM/CSS from the reference site.
JS is the plugin core shipped with skeleton; design tokens live in
config/settings_schema.json. Minimal chrome: template JSON
header_variant/footer_variant = "minimal" on checkout, customers/login, customers/account, customers/order, order-confirmation, product.landing
makes layout render snippets/header-minimal + footer-minimal instead of
the header/footer groups. Read the contract header at the top of each section/snippet before
editing it; code DOM/CSS from the reference site / Refero.
