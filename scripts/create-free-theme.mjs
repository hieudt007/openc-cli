#!/usr/bin/env node
// create-free-theme — scaffold a theme-create-free theme from a blank page.
//
// Usage:
//   node scripts/create-free-theme.mjs <slug> [--name "Display Name"]
//     [--style "style brief"] [--reference "Refero UUID / URL"]
//     [--out themes/_system] [--force]
//
// What it generates (no file copied from any sample theme):
//   - Full directory skeleton: layout, sections (self-named, functional
//     minimum), snippets, templates, config (content-only settings),
//     locales, demo package frame, .cache/design_dna.md frame.
//   - section-contracts.json with the presentation rules switched off,
//     exactly the way drift (the first free theme) declares them.
//   - assets/<slug>.js: the behaviour framework inherited from drift's
//     hand-written assets/drift.js (cart, variant, quantity, drawer,
//     predictive search, quick view, zoom, reviews, mock checkout),
//     renamed for the new theme with provenance recorded in the header.
//     This is the one sanctioned inheritance; markup/CSS/sections are
//     generated fresh by this script and are meant to be rewritten per
//     reference by the section-group subagents (see the skill).
//
// The scaffold is a contract-complete starting frame, NOT a finished
// design. It passes `openc check`; the visual design still has to be
// built from Refero reference images per skills/theme-create-free.

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const pkgRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const slug = args.find((a) => !a.startsWith("--"));
function opt(name, fallback) {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
}
if (!slug || !/^[a-z][a-z0-9-]*$/.test(slug)) {
  console.error('usage: node scripts/create-free-theme.mjs <slug> [--name "Name"] [--style "..."] [--reference "..."] [--out dir] [--force]');
  console.error("slug must be lowercase letters, digits and hyphens, starting with a letter.");
  process.exit(2);
}
const name = opt("--name", slug.replace(/(^|-)([a-z])/g, (_, __, c) => " " + c.toUpperCase()).trim());
const styleBrief = opt("--style", "");
const reference = opt("--reference", "");
const outBase = resolve(opt("--out", join(pkgRoot, "themes", "_system")));
const themeDir = join(outBase, slug);
const P = slug.replace(/-/g, ""); // class prefix, e.g. drift -> drift, my-theme -> mytheme
const force = args.includes("--force");

if (existsSync(themeDir)) {
  if (!force) {
    console.error(`refusing to overwrite existing theme: ${themeDir} (pass --force to regenerate)`);
    process.exit(1);
  }
  rmSync(themeDir, { recursive: true, force: true });
}

const files = new Map();
function put(rel, content) {
  files.set(rel, content.endsWith("\n") ? content : content + "\n");
}
function putJson(rel, obj) {
  put(rel, JSON.stringify(obj, null, 2));
}
const esc = (s) => String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"');

/* ---------------------------------------------------------- schema helper */
function schema(sectionName, settings = [], blocks = []) {
  const obj = { name: `${name} ${sectionName}`, settings };
  if (blocks.length) obj.blocks = blocks;
  obj.presets = [{ name: `${name} ${sectionName}` }];
  return `\n{% schema %}\n${JSON.stringify(obj, null, 2)}\n{% endschema %}\n`;
}
const text = (id, label, def) => ({ type: "text", id, label, ...(def !== undefined ? { default: def } : {}) });
const area = (id, label, def) => ({ type: "textarea", id, label, ...(def !== undefined ? { default: def } : {}) });
const url = (id, label, def) => ({ type: "url", id, label, ...(def !== undefined ? { default: def } : {}) });
const img = (id, label) => ({ type: "image_picker", id, label });
const num = (id, label, def) => ({ type: "number", id, label, default: def });

/* ---------------------------------------------------------- layout */
put("layout/theme.liquid", `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>{{ page_title | default: shop.name }} — {{ shop.name }}</title>
    <meta name="description" content="{{ page_description | default: shop.description | escape }}">
    {% if settings.favicon != blank %}
      <link rel="icon" href="{{ settings.favicon | image_url: width: 64 }}">
    {% endif %}
    <link rel="stylesheet" href="{{ '${slug}-variables.css' | asset_url }}">
    <link rel="stylesheet" href="{{ '${slug}.css' | asset_url }}">
    {{ content_for_header }}
  </head>
  <body class="${P}-body" data-template="{{ template }}">
    {% sections 'header-group' %}
    <main class="${P}-main" id="MainContent">
      {{ content_for_layout }}
    </main>
    {% sections 'footer-group' %}
    {% sections 'overlay-group' %}
    <script src="{{ '${slug}.js' | asset_url }}" defer></script>
  </body>
</html>`);

/* ---------------------------------------------------------- CSS tokens + frame */
put(`assets/${slug}-variables.css`, `/* ${name} design tokens — scaffold defaults, replace from the reference lock.
   Every colour/size in ${slug}.css must come from a token here. */
:root {
  --color-canvas: #f5f5f5;
  --color-surface: #ffffff;
  --color-ink: #1d1d1d;
  --color-muted: #5c5c5c;
  --color-line: rgba(29, 29, 29, 0.14);
  --color-accent: #1d1d1d;
  --color-on-accent: #ffffff;
  --color-dark: #131313;
  --color-on-dark: #f5f5f5;
  --font-sans: "Inter", "Helvetica Neue", Arial, sans-serif;
  --font-mono: "IBM Plex Mono", Consolas, monospace;
  --font-size-small: 0.8125rem;
  --font-size-body: 1rem;
  --font-size-lead: 1.125rem;
  --font-size-title: clamp(1.75rem, 3.4vw, 2.75rem);
  --font-size-display: clamp(2.75rem, 7.2vw, 6rem);
  --font-weight-regular: 400;
  --font-weight-medium: 500;
  --font-weight-semibold: 600;
  --line-height-tight: 1.05;
  --line-height-body: 1.5;
  --space-1: 0.25rem;
  --space-2: 0.5rem;
  --space-3: 0.75rem;
  --space-4: 1rem;
  --space-6: 1.5rem;
  --space-8: 2rem;
  --space-12: 3rem;
  --space-16: 4rem;
  --space-section: clamp(3rem, 8vw, 7rem);
  --gutter: clamp(1rem, 4vw, 3rem);
  --radius-panel: 1rem;
  --radius-pill: 999px;
  --border-width: 1px;
  --header-height: 4rem;
  --drawer-width: min(26rem, 92vw);
  --transition-fast: 160ms ease;
  --color-scrim: rgba(19, 19, 19, 0.48);
  --z-sticky: 40;
  --z-modal: 60;
}`);

put(`assets/${slug}.css`, `/* ${name} frame styles — scaffold only.
   The real design is written per reference by the section-group
   subagents; keep every value on a token from ${slug}-variables.css. */
* { box-sizing: border-box; }
body.${P}-body {
  margin: 0;
  background: var(--color-canvas);
  color: var(--color-ink);
  font-family: var(--font-sans);
  font-size: var(--font-size-body);
  line-height: var(--line-height-body);
}
.${P}-body a { color: inherit; }
.${P}-body img { max-width: 100%; display: block; }
.${P}-section { padding: var(--space-section) var(--gutter); }
.${P}-eyebrow {
  font-family: var(--font-mono);
  font-size: var(--font-size-small);
  letter-spacing: var(--space-1);
  text-transform: uppercase;
  color: var(--color-muted);
}
.${P}-title { font-size: var(--font-size-title); line-height: var(--line-height-tight); font-weight: var(--font-weight-medium); }
.${P}-display { font-size: var(--font-size-display); line-height: var(--line-height-tight); font-weight: var(--font-weight-medium); }
.${P}-lead { font-size: var(--font-size-lead); color: var(--color-muted); }
.${P}-btn {
  display: inline-flex; align-items: center; gap: var(--space-2);
  padding: var(--space-3) var(--space-6);
  border-radius: var(--radius-pill);
  border: var(--border-width) solid var(--color-accent);
  background: var(--color-accent); color: var(--color-on-accent);
  font: inherit; cursor: pointer; text-decoration: none;
}
.${P}-btn--ghost { background: transparent; color: var(--color-ink); }
.${P}-input {
  width: 100%; padding: var(--space-3) var(--space-4);
  border: var(--border-width) solid var(--color-line);
  border-radius: var(--radius-panel); font: inherit; background: var(--color-surface);
}
.${P}-grid { display: grid; gap: var(--space-6); grid-template-columns: repeat(auto-fill, minmax(min(100%, 16rem), 1fr)); }
.${P}-breadcrumb { font-size: var(--font-size-small); color: var(--color-muted); }
.${P}-masthead {
  position: sticky; top: 0; z-index: var(--z-sticky);
  background: var(--color-canvas);
  border-bottom: var(--border-width) solid var(--color-line);
}
.${P}-masthead__inner {
  display: flex; align-items: center; gap: var(--space-6);
  min-height: var(--header-height); padding: 0 var(--gutter);
}
.${P}-masthead__logo { font-weight: var(--font-weight-semibold); text-decoration: none; }
.${P}-masthead__nav { display: flex; gap: var(--space-4); margin-inline: auto; }
.${P}-masthead__actions { display: flex; gap: var(--space-3); align-items: center; }
.${P}-promo { background: var(--color-dark); color: var(--color-on-dark); text-align: center; padding: var(--space-2) var(--gutter); font-size: var(--font-size-small); }
.${P}-colophon { background: var(--color-dark); color: var(--color-on-dark); padding: var(--space-section) var(--gutter); }
.${P}-overlay { position: fixed; inset: 0; z-index: var(--z-modal); display: none; }
.${P}-overlay.is-open, .${P}-overlay[data-open="true"] { display: block; }
.${P}-overlay__backdrop { position: absolute; inset: 0; background: var(--color-scrim); }
.${P}-overlay__panel {
  position: absolute; top: 0; right: 0; height: 100%;
  width: var(--drawer-width); overflow: auto;
  background: var(--color-surface); padding: var(--space-6);
}
.${P}-overlay__panel--modal { left: 50%; right: auto; transform: translateX(-50%); width: min(44rem, 94vw); height: auto; top: var(--space-8); border-radius: var(--radius-panel); }
.${P}-card__media { background: var(--color-surface); border-radius: var(--radius-panel); overflow: hidden; }
.${P}-card__title { font-weight: var(--font-weight-medium); }
.${P}-price { font-weight: var(--font-weight-semibold); }
.${P}-price__compare { color: var(--color-muted); text-decoration: line-through; }
.hidden { display: none !important; }
.overflow-hidden { overflow: hidden; }
@media (max-width: 40rem) {
  .${P}-masthead__nav { display: none; }
}
@media (prefers-reduced-motion: reduce) {
  .${P}-body * { transition: none !important; animation: none !important; }
}`);

/* ---------------------------------------------------------- snippets */
put(`snippets/${slug}-price.liquid`, `<p class="${P}-price" data-pdp-price>
  {{ product.price | money }}
  {% if product.compare_at_price > product.price %}
    <span class="${P}-price__compare">{{ product.compare_at_price | money }}</span>
  {% endif %}
</p>`);

put(`snippets/${slug}-card.liquid`, `<article class="${P}-card" data-product-card>
  <div class="${P}-card__media">
    <a href="{{ product.url }}" aria-label="{{ product.title | escape }}">
      {% if product.featured_image %}
        <img src="{{ product.featured_image | image_url: width: 900 }}" alt="{{ product.featured_image.alt | default: product.title | escape }}" loading="lazy">
      {% endif %}
    </a>
  </div>
  <h3 class="${P}-card__title"><a href="{{ product.url }}">{{ product.title | escape }}</a></h3>
  {% if product.review_count > 0 %}
    <p class="${P}-card__rating">&#9733; {{ product.avg_rating }} ({{ product.review_count }})</p>
  {% endif %}
  {% render '${slug}-price', product: product %}
  <button type="button" data-quick-view-trigger data-quick-view-url="/products/{{ product.handle }}?section_id=quick-view" data-product-handle="{{ product.handle }}">Quick view</button>
  {% assign first_variant = product.variants.first %}
  {% if first_variant %}
    <button type="button" data-quick-add data-variant-id="{{ first_variant.id }}">Add to bag</button>
  {% endif %}
</article>`);

/* ---------------------------------------------------------- frame sections */
put(`sections/${slug}-masthead.liquid`, `{% if section.settings.promo_text != blank %}
  <div class="${P}-promo">
    {% if section.settings.promo_link != blank %}
      <a href="{{ section.settings.promo_link }}">{{ section.settings.promo_text | escape }}</a>
    {% else %}
      <span>{{ section.settings.promo_text | escape }}</span>
    {% endif %}
  </div>
{% endif %}
<header class="${P}-masthead" data-header-root data-sticky-header="always">
  <div class="${P}-masthead__inner">
    <a class="${P}-masthead__logo" href="/">{{ settings.logo_text | default: shop.name }}</a>
    {% assign menu_handle = section.settings.menu | default: settings.menu | default: 'main-menu' %}
    {% assign main_menu = linklists[menu_handle] %}
    {% if main_menu.links == nil or main_menu.links.size == 0 %}{% assign main_menu = linklists['main-menu'] %}{% endif %}
    <nav class="${P}-masthead__nav" aria-label="Main">
      {% for link in main_menu.links %}
        {% if link.links.size > 0 %}
          <span data-header-menu>
            <button type="button" data-header-menu-trigger aria-expanded="false" aria-haspopup="true">{{ link.title | escape }}</button>
            <span data-header-menu-panel hidden>
              {% for child in link.links %}<a href="{{ child.url }}">{{ child.title | escape }}</a>{% endfor %}
            </span>
          </span>
        {% else %}
          <a href="{{ link.url }}">{{ link.title | escape }}</a>
        {% endif %}
      {% endfor %}
    </nav>
    <div class="${P}-masthead__actions">
      <button type="button" data-modal-open="SearchModal">Search</button>
      <a href="/account">Account</a>
      <button type="button" data-drawer-open="CartDrawer">Bag <span data-cart-count>0</span></button>
      {% if section.settings.cta_label != blank %}
        <a class="${P}-btn" href="{{ section.settings.cta_link | default: '/collections/all' }}">{{ section.settings.cta_label | escape }}</a>
      {% endif %}
      <button type="button" data-drawer-open="MobileNavDrawer">Menu</button>
    </div>
  </div>
</header>
${schema("masthead", [
  text("promo_text", "Promo text", ""),
  url("promo_link", "Promo link", ""),
  { type: "link_list", id: "menu", label: "Menu", default: "main-menu" },
  text("cta_label", "CTA label", "Shop now"),
  url("cta_link", "CTA link", "/collections/all"),
])}`);

put(`sections/${slug}-colophon.liquid`, `<footer class="${P}-colophon">
  <h2 class="${P}-title">{{ section.settings.heading | escape }}</h2>
  <p>{{ section.settings.text | escape }}</p>
  {% assign footer_menu = linklists[settings.footer_menu | default: 'footer-menu'] %}
  <nav aria-label="Footer">
    {% for link in footer_menu.links %}<a href="{{ link.url }}">{{ link.title | escape }}</a>{% endfor %}
  </nav>
  <p>{{ settings.contact_email }} · {{ settings.contact_phone }}</p>
  <button type="button" data-cookie-consent-reopen>Cookie settings</button>
  <cookie-consent data-cookie-consent>
    <p>We use cookies to run the store.</p>
    <button type="button" data-cookie-action="accept">Accept</button>
    <button type="button" data-cookie-action="reject">Reject</button>
  </cookie-consent>
</footer>
${schema("colophon", [
  text("heading", "Heading", name),
  area("text", "Text", ""),
])}`);

function overlay(id, inner, panelClass = "") {
  return `<aside id="${id}" class="${P}-overlay" data-overlay hidden>
  <div class="${P}-overlay__backdrop" data-overlay-backdrop data-close-overlay></div>
  <div class="${P}-overlay__panel ${panelClass}" data-overlay-panel role="dialog" aria-modal="true">
    <button type="button" data-close-overlay>Close</button>
    ${inner}
  </div>
</aside>`;
}

put(`sections/${slug}-bag.liquid`, `<aside id="CartDrawer" class="${P}-overlay" data-overlay data-cart-drawer hidden>
  <div class="${P}-overlay__backdrop" data-overlay-backdrop data-close-overlay></div>
  <div class="${P}-overlay__panel" data-overlay-panel role="dialog" aria-modal="true">
    <button type="button" data-close-overlay>Close</button>
    <h2 class="${P}-title">{{ section.settings.heading | escape }}</h2>
    <p data-cart-empty>{{ section.settings.empty_text | escape }}</p>
    <div data-cart-lines></div>
    <div data-shipping-fill hidden></div>
    <p>Subtotal <span data-cart-subtotal></span></p>
    <a class="${P}-btn" href="/checkout">{{ section.settings.checkout_label | escape }}</a>
    <div data-cart-rec-list></div>
  </div>
</aside>
${schema("bag", [
  text("heading", "Heading", "Your bag"),
  text("empty_text", "Empty text", "Your bag is empty."),
  text("checkout_label", "Checkout label", "Checkout"),
])}`);

put(`sections/${slug}-find.liquid`, overlay("SearchModal", `
    <h2 class="${P}-title">{{ section.settings.heading | escape }}</h2>
    <predictive-search>
      <form method="get" action="{{ routes.search_url }}" role="search">
        <input class="${P}-input" type="search" name="q" placeholder="Search products" autocomplete="off">
        <button class="${P}-btn" type="submit">Search</button>
      </form>
      <div data-predictive-results></div>
    </predictive-search>`, `${P}-overlay__panel--modal`) + schema("find", [text("heading", "Heading", "Search")]));

put(`sections/${slug}-nav.liquid`, overlay("MobileNavDrawer", `
    <h2 class="${P}-title">{{ section.settings.heading | escape }}</h2>
    {% assign main_menu = linklists[settings.menu | default: 'main-menu'] %}
    <nav aria-label="Mobile">
      {% for link in main_menu.links %}
        <a href="{{ link.url }}">{{ link.title | escape }}</a>
        {% for child in link.links %}<a href="{{ child.url }}">{{ child.title | escape }}</a>{% endfor %}
      {% endfor %}
    </nav>`) + schema("nav", [text("heading", "Heading", "Menu")]));

put(`sections/${slug}-quick.liquid`, overlay("QuickViewModal", `
    <h2 class="${P}-title">{{ section.settings.heading | escape }}</h2>
    <div data-quick-view-body></div>`, `${P}-overlay__panel--modal`) + schema("quick", [text("heading", "Heading", "Quick view")]));

put(`sections/${slug}-zoom.liquid`, overlay("ProductZoomModal", `
    <h2 class="${P}-title">{{ section.settings.heading | escape }}</h2>
    <button type="button" data-zoom-toggle>
      <span data-zoom-in-icon>Zoom in</span>
      <span data-zoom-out-icon hidden>Zoom out</span>
    </button>
    <img data-zoom-image src="" alt="">
    <p data-zoom-counter></p>`, `${P}-overlay__panel--modal`) + schema("zoom", [text("heading", "Heading", "Zoom")]));

put(`sections/${slug}-chat.liquid`, `<button type="button" data-chat-toggle>Chat</button>
<aside class="${P}-overlay" data-chat-drawer hidden>
  <div class="${P}-overlay__backdrop" data-close-overlay></div>
  <div class="${P}-overlay__panel" role="dialog" aria-modal="true">
    <button type="button" data-close-overlay>Close</button>
    <h2 class="${P}-title">{{ section.settings.heading | escape }}</h2>
    <div data-chat-messages><p>{{ section.settings.greeting | escape }}</p></div>
    <form data-chat-form>
      <input class="${P}-input" data-chat-input type="text" name="message" placeholder="Message">
      <button class="${P}-btn" type="submit">Send</button>
    </form>
  </div>
</aside>
${schema("chat", [
  text("heading", "Heading", "Chat"),
  text("greeting", "Greeting", "Hello, how can we help?"),
])}`);

/* ---------------------------------------------------------- home chapters */
put(`sections/${slug}-opening.liquid`, `<div class="${P}-section ${P}-opening">
  {% if section.settings.eyebrow != blank %}<p class="${P}-eyebrow">{{ section.settings.eyebrow | escape }}</p>{% endif %}
  <h1 class="${P}-display">{{ section.settings.heading | escape }}</h1>
  {% if section.settings.subheading != blank %}<p class="${P}-lead">{{ section.settings.subheading | escape }}</p>{% endif %}
  {% if section.settings.button_label != blank %}
    <a class="${P}-btn" href="{{ section.settings.button_link | default: '/collections/all' }}">{{ section.settings.button_label | escape }}</a>
  {% endif %}
  {% if section.settings.image != blank %}
    <img src="{{ section.settings.image }}" alt="{{ section.settings.heading | escape }}" loading="eager">
  {% endif %}
</div>
${schema("opening", [
  img("image", "Hero image"),
  text("eyebrow", "Eyebrow", ""),
  text("heading", "Heading", "A headline from the reference"),
  area("subheading", "Subheading", ""),
  text("button_label", "Button label", "Shop now"),
  url("button_link", "Button link", "/collections/all"),
])}`);

put(`sections/${slug}-lineup.liquid`, `<div class="${P}-section">
  <h2 class="${P}-title">{{ section.settings.heading | escape }}</h2>
  {% assign lineup = collections[section.settings.collection] %}
  {% if lineup == nil %}{% assign lineup = collections['all'] %}{% endif %}
  <div class="${P}-grid">
    {% for product in lineup.products limit: section.settings.product_count %}
      {% render '${slug}-card', product: product %}
    {% endfor %}
  </div>
</div>
${schema("lineup", [
  text("heading", "Heading", "Featured products"),
  { type: "collection", id: "collection", label: "Collection" },
  num("product_count", "Product count", 6),
])}`);

put(`sections/${slug}-story-block.liquid`, `<div class="${P}-section">
  {% if section.settings.eyebrow != blank %}<p class="${P}-eyebrow">{{ section.settings.eyebrow | escape }}</p>{% endif %}
  <h2 class="${P}-title">{{ section.settings.heading | escape }}</h2>
  <p class="${P}-lead">{{ section.settings.text | escape }}</p>
  {% if section.settings.image != blank %}<img src="{{ section.settings.image }}" alt="{{ section.settings.heading | escape }}" loading="lazy">{% endif %}
  {% if section.settings.button_label != blank %}
    <a class="${P}-btn ${P}-btn--ghost" href="{{ section.settings.button_link | default: '/pages/about-us' }}">{{ section.settings.button_label | escape }}</a>
  {% endif %}
</div>
${schema("story block", [
  img("image", "Image"),
  text("eyebrow", "Eyebrow", ""),
  text("heading", "Heading", "Our story"),
  area("text", "Text", ""),
  text("button_label", "Button label", "Read more"),
  url("button_link", "Button link", "/pages/about-us"),
])}`);

put(`sections/${slug}-index.liquid`, `<div class="${P}-section">
  <h2 class="${P}-title">{{ section.settings.heading | escape }}</h2>
  <div class="${P}-grid">
    {% for block in section.blocks %}
      <article {{ block.shopify_attributes }}>
        {% if block.settings.image != blank %}<img src="{{ block.settings.image }}" alt="{{ block.settings.heading | escape }}" loading="lazy">{% endif %}
        <h3><a href="/collections/{{ block.settings.collection }}">{{ block.settings.heading | escape }}</a></h3>
      </article>
    {% endfor %}
  </div>
</div>
${schema("index", [text("heading", "Heading", "Categories")], [{
  type: "category", name: "Category",
  settings: [
    { type: "collection", id: "collection", label: "Collection" },
    img("image", "Image"),
    text("heading", "Heading", "Category"),
  ],
}])}`);

put(`sections/${slug}-notes.liquid`, `<div class="${P}-section">
  <h2 class="${P}-title">{{ section.settings.heading | escape }}</h2>
  {% assign notes_blog = blogs[section.settings.blog] %}
  <div class="${P}-grid">
    {% for article in notes_blog.articles limit: section.settings.article_count %}
      <article>
        {% if article.cover_image != blank %}<img src="{{ article.cover_image }}" alt="{{ article.title | escape }}" loading="lazy">{% endif %}
        <h3><a href="/blogs/{{ section.settings.blog }}/{{ article.handle }}">{{ article.title | escape }}</a></h3>
        <p>{{ article.excerpt | escape }}</p>
      </article>
    {% endfor %}
  </div>
</div>
${schema("notes", [
  text("heading", "Heading", "Journal"),
  { type: "blog", id: "blog", label: "Blog", default: "news" },
  num("article_count", "Article count", 3),
])}`);

put(`sections/${slug}-questions.liquid`, `<div class="${P}-section">
  <h2 class="${P}-title">{{ section.settings.heading | escape }}</h2>
  {% for block in section.blocks %}
    <details {{ block.shopify_attributes }}>
      <summary>{{ block.settings.heading | escape }}</summary>
      <p>{{ block.settings.text | escape }}</p>
    </details>
  {% endfor %}
</div>
${schema("questions", [text("heading", "Heading", "Questions")], [{
  type: "question", name: "Question",
  settings: [text("heading", "Question", ""), area("text", "Answer", "")],
}])}`);

put(`sections/${slug}-closing.liquid`, `<div class="${P}-section">
  <h2 class="${P}-title">{{ section.settings.heading | escape }}</h2>
  <p class="${P}-lead">{{ section.settings.text | escape }}</p>
  <storefront-form>
    <form method="post" action="/contact" data-newsletter-form>
      <input class="${P}-input" type="email" name="contact[email]" placeholder="Email" required>
      <button class="${P}-btn" type="submit">{{ section.settings.button_label | escape }}</button>
      <p data-form-status aria-live="polite"></p>
    </form>
  </storefront-form>
</div>
${schema("closing", [
  text("heading", "Heading", "Stay in the loop"),
  area("text", "Text", ""),
  text("button_label", "Button label", "Subscribe"),
])}`);

/* ---------------------------------------------------------- catalogue / search */
put(`sections/${slug}-catalogue.liquid`, `<div class="${P}-section" data-products-per-page="{{ section.settings.products_per_page }}">
  <nav class="${P}-breadcrumb" aria-label="Breadcrumb">
    <a href="{{ routes.root_url }}">Home</a> / <span aria-current="page">{{ collection.title | escape }}</span>
  </nav>
  <h1 class="${P}-title">{{ section.settings.heading | default: collection.title | escape }}</h1>
  {% if collection.excerpt != blank %}<p class="${P}-lead">{{ collection.excerpt | escape }}</p>{% endif %}
  <div data-filter-popover>
    <button type="button" data-filter-toggle aria-expanded="false">Filter</button>
    <div data-filter-panel hidden>
      <form data-price-filter-form>
        <label>Min <input type="number" name="price_min" min="0" data-price-min></label>
        <label>Max <input type="number" name="price_max" min="0" data-price-max></label>
        <button class="${P}-btn" type="submit">Apply</button>
      </form>
    </div>
  </div>
  <label>Sort by
    <ui-select>
      <select data-sort-select>
        <option value="featured">Featured</option>
        <option value="price-ascending">Price: Low to High</option>
        <option value="price-descending">Price: High to Low</option>
        <option value="title-ascending">Alphabetically: A-Z</option>
        <option value="title-descending">Alphabetically: Z-A</option>
      </select>
    </ui-select>
  </label>
  {% if collection.products.size > 0 %}
    <div class="${P}-grid" data-paginated-grid>
      {% for product in collection.products %}
        {% render '${slug}-card', product: product %}
      {% endfor %}
    </div>
  {% else %}
    <p>{{ section.settings.empty_text | escape }}</p>
    <a class="${P}-btn" href="{{ routes.all_products_collection_url }}">All products</a>
  {% endif %}
  {% if paginate.pages > 1 %}
    <pagination-loader>
      <nav aria-label="Pagination">
        {% if paginate.previous %}<a href="{{ paginate.previous.url }}">Previous</a>{% endif %}
        {% for part in paginate.parts %}
          {% if part.is_link %}<a href="{{ part.url }}">{{ part.title }}</a>{% else %}<span>{{ part.title }}</span>{% endif %}
        {% endfor %}
        {% if paginate.next %}<a href="{{ paginate.next.url }}" data-next-page>Next</a>{% endif %}
      </nav>
    </pagination-loader>
  {% endif %}
</div>
${schema("catalogue", [
  text("heading", "Heading", ""),
  num("products_per_page", "Products per page", 8),
  text("empty_text", "Empty text", "Nothing here yet."),
])}`);

put(`sections/${slug}-shelf.liquid`, `<div class="${P}-section">
  <h1 class="${P}-title">{{ section.settings.heading | escape }}</h1>
  <div class="${P}-grid">
    {% for collection in collections %}
      <article>
        <h2><a href="{{ collection.url }}">{{ collection.title | escape }}</a></h2>
        <p>{{ collection.products_count }} products</p>
      </article>
    {% endfor %}
  </div>
</div>
${schema("shelf", [text("heading", "Heading", "Collections")])}`);

put(`sections/${slug}-results.liquid`, `<div class="${P}-section">
  <h1 class="${P}-title">
    {% if search.performed and search.terms != blank %}
      Results for {{ search.terms | escape }}
    {% else %}
      {{ section.settings.heading | escape }}
    {% endif %}
  </h1>
  <form method="get" action="{{ routes.search_url }}" role="search">
    <input class="${P}-input" type="search" name="q" value="{{ search.terms | escape }}" placeholder="Search products">
    <button class="${P}-btn" type="submit">Search</button>
  </form>
  {% if search.performed %}<p>{{ search.results_count }} results</p>{% endif %}
  {% if search.performed and search.results.size > 0 %}
    <div class="${P}-grid">
      {% for product in search.results %}{% render '${slug}-card', product: product %}{% endfor %}
    </div>
  {% elsif search.performed %}
    <p>{{ section.settings.empty_text | escape }}</p>
  {% endif %}
</div>
${schema("results", [
  text("heading", "Heading", "Search the store"),
  text("empty_text", "Empty text", "No matches."),
])}`);

/* ---------------------------------------------------------- product */
function productForm(idPrefix, addLabel = "Add to bag", buyLabel = "Buy now") {
  return `<product-form>
      <form method="post" action="/cart/add">
        <input type="hidden" name="id" value="{{ first_variant.id }}">
        <p class="${P}-price" data-pdp-price>{{ first_variant.price | default: product.price | money }}</p>
        <p data-pdp-compare>{{ first_variant.compare_at_price | default: product.compare_at_price | money }}</p>
        {% if product.variants.size > 0 %}
          <variant-picker>
            <fieldset>
              <legend>Variant</legend>
              {% for variant in product.variants %}
                <label>
                  <input type="radio" name="${idPrefix}-variant" value="{{ variant.id }}"
                    data-variant-price="{{ variant.price }}"
                    data-variant-compare="{{ variant.compare_at_price }}"
                    data-variant-available="{{ variant.available }}"
                    data-variant-sku="{{ variant.sku }}"
                    data-variant-stock="{{ variant.stock }}"
                    {% if forloop.first %}checked{% endif %}>
                  <span>{{ variant.title | escape }}</span>
                  {% unless variant.available %}<span>Sold out</span>{% endunless %}
                </label>
              {% endfor %}
            </fieldset>
          </variant-picker>
        {% endif %}
        <quantity-input>
          <button type="button" data-qty-step="-1" aria-label="Decrease quantity">-</button>
          <input type="number" name="quantity" value="1" min="1" inputmode="numeric" aria-label="Quantity">
          <button type="button" data-qty-step="1" aria-label="Increase quantity">+</button>
        </quantity-input>
        <button class="${P}-btn" type="submit" data-add-to-cart>${addLabel}</button>
        <button class="${P}-btn ${P}-btn--ghost" type="button" data-buy-now>${buyLabel}</button>
      </form>
    </product-form>`;
}

put(`sections/${slug}-product.liquid`, `{% assign first_variant = product.variants.first %}
{% assign main_image = product.featured_image.url | default: product.featured_image %}
<div class="${P}-section" data-pdp-section data-product-root data-product-id="{{ product.id }}" data-variant-id="{{ first_variant.id }}">
  <nav class="${P}-breadcrumb" aria-label="Breadcrumb">
    <a href="/">Home</a>
    {% if product.collections.size > 0 %} / <a href="{{ product.collections.first.url }}">{{ product.collections.first.title | escape }}</a>{% endif %}
    / <span aria-current="page">{{ product.title | escape }}</span>
  </nav>
  <h1 class="${P}-display">{{ product.title | escape }}</h1>
  {% if product.excerpt != blank %}<p class="${P}-lead">{{ product.excerpt | escape }}</p>{% endif %}
  {% if product.review_count > 0 %}<p>&#9733; {{ product.avg_rating }} ({{ product.review_count }} reviews)</p>{% endif %}
  <div data-gallery>
    <p data-gallery-counter></p>
    <button type="button" data-wishlist-toggle data-product-handle="{{ product.handle }}">Save</button>
    <button type="button" data-gallery-zoom-btn>{{ section.settings.zoom_label | escape }}</button>
    {% if main_image != blank %}<img data-gallery-main src="{{ main_image }}" alt="{{ product.title | escape }}" loading="eager">{% endif %}
    {% for image in product.images %}
      {% assign thumb_src = image.url | default: image %}
      <button type="button" data-gallery-thumb data-src="{{ thumb_src }}" aria-label="View image {{ forloop.index }}">{{ forloop.index }}</button>
    {% endfor %}
  </div>
  ${productForm(slug, "{{ section.settings.add_label | escape }}", "{{ section.settings.buy_label | escape }}")}
  <p data-pdp-stock>{% if first_variant.available %}In stock{% else %}Sold out{% endif %}</p>
  <p data-pdp-sku>{{ first_variant.sku }}</p>
  <div>{{ product.description }}</div>
  <div data-buy-bar hidden>
    <span>{{ product.title | escape }}</span>
    <span data-sticky-price></span>
    <button class="${P}-btn" type="button" data-sticky-add data-sticky-cart>Add to bag</button>
  </div>
</div>
${schema("product", [
  text("zoom_label", "Zoom label", "Zoom"),
  text("add_label", "Add label", "Add to bag"),
  text("buy_label", "Buy label", "Buy now"),
])}`);

put("sections/quick-view.liquid", `{% assign first_variant = product.variants.first %}
<div data-product-root data-product-id="{{ product.id }}" data-variant-id="{{ first_variant.id }}">
  <h2 class="${P}-title">{{ product.title | escape }}</h2>
  {% if product.featured_image %}<img src="{{ product.featured_image | image_url: width: 900 }}" alt="{{ product.title | escape }}">{% endif %}
  ${productForm("quick")}
  <a href="{{ product.url }}">View full details</a>
</div>
${schema("quick view", [])}`);

put(`sections/${slug}-specs.liquid`, `<div class="${P}-section">
  <h2 class="${P}-title">{{ section.settings.heading | escape }}</h2>
  <dl>
    {% for block in section.blocks %}
      <div {{ block.shopify_attributes }}><dt>{{ block.settings.label | escape }}</dt><dd>{{ block.settings.value | escape }}</dd></div>
    {% endfor %}
  </dl>
</div>
${schema("specs", [text("heading", "Heading", "Specifications")], [{
  type: "spec", name: "Specification",
  settings: [text("label", "Label", ""), text("value", "Value", "")],
}])}`);

put(`sections/${slug}-voices.liquid`, `<div class="${P}-section" data-reviews data-product-handle="{{ product.handle }}">
  <h2 class="${P}-title">{{ section.settings.heading | escape }}</h2>
  <div data-review-list>
    {% for review in product.reviews %}
      <article>
        <p>&#9733; {{ review.rating }}</p>
        <p>{{ review.comment | escape }}</p>
        <p>{{ review.customer_name | default: review.customerName | escape }}</p>
        {% for url in review.attachmentUrls %}<img src="{{ url }}" alt="" loading="lazy">{% endfor %}
      </article>
    {% endfor %}
  </div>
  <form data-review-form>
    <input class="${P}-input" type="text" name="customerName" placeholder="Your name">
    <input class="${P}-input" type="number" name="rating" min="1" max="5" value="5" aria-label="Rating">
    <textarea class="${P}-input" name="comment" placeholder="Your review"></textarea>
    <div data-file-dropzone><input type="file" name="media" multiple></div>
    <button class="${P}-btn" type="submit">Send review</button>
    <p data-form-status aria-live="polite"></p>
  </form>
</div>
${schema("voices", [text("heading", "Heading", "Reviews")])}`);

put(`sections/${slug}-more.liquid`, `<div class="${P}-section">
  <h2 class="${P}-title">{{ section.settings.heading | escape }}</h2>
  <div class="${P}-grid">
    {% for related in recommendations.products limit: section.settings.product_count %}
      {% render '${slug}-card', product: related %}
    {% endfor %}
  </div>
</div>
${schema("more", [
  text("heading", "Heading", "You may also like"),
  num("product_count", "Product count", 4),
])}`);

/* ---------------------------------------------------------- cart / checkout / order */
put(`sections/${slug}-bag-page.liquid`, `<div class="${P}-section" data-cart-page-root>
  <h1 class="${P}-title">{{ section.settings.heading | escape }}</h1>
  <p><span data-cart-count>{{ cart.item_count }}</span> items</p>
  {% if cart.item_count == 0 %}
    <div data-cart-empty>
      <p>{{ section.settings.empty_text | escape }}</p>
      <a class="${P}-btn" href="/collections/all">Browse products</a>
    </div>
  {% endif %}
  <div data-cart-lines>
    {% for item in cart.items %}
      <article data-cart-line data-line-key="{{ item.key }}">
        <a href="{{ item.url }}">{{ item.product_title | escape }}</a>
        <span>{{ item.variant_title | escape }}</span>
        <span>{{ item.price | money }}</span>
        <quantity-input>
          <button type="button" data-qty-step="-1" data-cart-qty aria-label="Decrease quantity">-</button>
          <input type="number" value="{{ item.quantity }}" min="0" aria-label="Quantity">
          <button type="button" data-qty-step="1" data-cart-qty aria-label="Increase quantity">+</button>
        </quantity-input>
        <button type="button" data-cart-remove>Remove</button>
      </article>
    {% endfor %}
  </div>
  <label>Note <textarea data-cart-note-input></textarea></label>
  <form data-coupon-form>
    <input class="${P}-input" type="text" name="coupon" data-coupon-code placeholder="Coupon code">
    <button class="${P}-btn ${P}-btn--ghost" type="submit">Apply</button>
    <p data-coupon-status aria-live="polite"></p>
  </form>
  <p>Subtotal <span data-cart-subtotal>{{ cart.total_price | money }}</span></p>
  <p>Total <span data-cart-total>{{ cart.total_price | money }}</span></p>
  <a class="${P}-btn" href="/checkout">{{ section.settings.checkout_label | escape }}</a>
</div>
${schema("bag page", [
  text("heading", "Heading", "Your bag"),
  text("empty_text", "Empty text", "Your bag is empty."),
  text("checkout_label", "Checkout label", "Checkout"),
])}`);

put(`sections/${slug}-checkout.liquid`, `<div class="${P}-section">
  <h1 class="${P}-title">{{ section.settings.heading | escape }}</h1>
  <checkout-flow>
    <form data-checkout-form method="post" action="/checkout">
      <label>Full name <input class="${P}-input" type="text" name="customerName" data-checkout-name autocomplete="name" required></label>
      <label>Phone <input class="${P}-input" type="tel" name="customerPhone" data-checkout-phone autocomplete="tel" required></label>
      <label>Email <input class="${P}-input" type="email" name="customerEmail" data-checkout-email autocomplete="email" required></label>
      <div data-fulfillment-options>
        <label><input type="radio" name="fulfillment" value="delivery" data-fulfillment-method checked> Delivery</label>
        <label><input type="radio" name="fulfillment" value="pickup" data-fulfillment-method> Pickup</label>
      </div>
      <div data-delivery-fields>
        <label>Address <input class="${P}-input" type="text" name="address" data-checkout-address autocomplete="street-address"></label>
        <label>Province
          <select class="${P}-input" name="province" data-checkout-province>
            <option value="">Select province</option>
          </select>
        </label>
      </div>
      <div data-pickup-fields hidden>
        <label>Store
          <select class="${P}-input" name="storeId" data-pickup-store>
            <option value="">Select store</option>
          </select>
        </label>
      </div>
      <div data-payment-methods>
        <label><input type="radio" name="payment" value="cod" checked> Cash on delivery</label>
        <label><input type="radio" name="payment" value="card"> Card</label>
      </div>
      <div data-checkout-lines></div>
      <p>Subtotal <span data-checkout-subtotal></span></p>
      <p>Shipping <span data-checkout-shipping></span></p>
      <p>Total <span data-checkout-total></span></p>
      <p data-checkout-error data-checkout-status aria-live="polite"></p>
      <button class="${P}-btn" type="submit" data-checkout-submit>{{ section.settings.submit_label | escape }}</button>
    </form>
  </checkout-flow>
</div>
${schema("checkout", [
  text("heading", "Heading", "Checkout"),
  text("submit_label", "Submit label", "Place order"),
])}`);

put(`sections/${slug}-order.liquid`, `<div class="${P}-section">
  <h1 class="${P}-title">{{ section.settings.heading | escape }}</h1>
  {% if order %}
    <p>Order {{ order.order_code }}</p>
    <p>Total {{ order.total_price | money }}</p>
    {% for item in order.items %}
      <p>{{ item.product_title | escape }} x {{ item.quantity }}</p>
    {% endfor %}
  {% endif %}
  <a class="${P}-btn" href="/collections/all">Keep shopping</a>
</div>
${schema("order", [text("heading", "Heading", "Order confirmed")])}`);

/* ---------------------------------------------------------- journal / page / misc */
put(`sections/${slug}-journal.liquid`, `{% assign journal_blog = blog %}
{% assign journal_articles = articles %}
{% if journal_blog and journal_blog.articles.size > 0 %}{% assign journal_articles = journal_blog.articles %}{% endif %}
{% assign journal_handle = journal_blog.handle | default: 'news' %}
<div class="${P}-section">
  <h1 class="${P}-title">{{ section.settings.heading | default: journal_blog.title | default: 'Journal' | escape }}</h1>
  <div class="${P}-grid">
    {% for article in journal_articles %}
      <article>
        {% if article.cover_image != blank %}<img src="{{ article.cover_image }}" alt="{{ article.title | escape }}" loading="lazy">{% endif %}
        <h2><a href="/blogs/{{ journal_handle }}/{{ article.handle }}">{{ article.title | escape }}</a></h2>
        <p>{{ article.excerpt | escape }}</p>
      </article>
    {% endfor %}
  </div>
</div>
${schema("journal", [text("heading", "Heading", "")])}`);

put(`sections/${slug}-article.liquid`, `<article class="${P}-section">
  <nav class="${P}-breadcrumb" aria-label="Breadcrumb">
    <a href="{{ routes.root_url }}">Home</a> / <a href="/blogs/news">Journal</a> / <span aria-current="page">{{ article.title | escape }}</span>
  </nav>
  <h1 class="${P}-title">{{ article.title | escape }}</h1>
  {% if article.cover_image != blank %}<img src="{{ article.cover_image }}" alt="{{ article.title | escape }}" loading="eager">{% endif %}
  <div>{{ article.body }}</div>
</article>
${schema("article", [])}`);

put(`sections/${slug}-page.liquid`, `<div class="${P}-section">
  <h1 class="${P}-title">{{ page.title | escape }}</h1>
  <div>{{ page.body | default: page.content }}</div>
  <storefront-form>
    <form method="post" action="/contact" data-contact-form>
      <input class="${P}-input" type="text" name="contact[name]" placeholder="Name">
      <input class="${P}-input" type="email" name="contact[email]" placeholder="Email" required>
      <textarea class="${P}-input" name="contact[body]" placeholder="Message"></textarea>
      <button class="${P}-btn" type="submit">{{ section.settings.button_label | escape }}</button>
      <p data-form-status aria-live="polite"></p>
    </form>
  </storefront-form>
</div>
${schema("page", [text("button_label", "Button label", "Send")])}`);

put(`sections/${slug}-lost.liquid`, `<div class="${P}-section">
  <p class="${P}-eyebrow">404</p>
  <h1 class="${P}-display">{{ section.settings.heading | escape }}</h1>
  <p class="${P}-lead">{{ section.settings.text | escape }}</p>
  <a class="${P}-btn" href="/">{{ section.settings.button_label | escape }}</a>
</div>
${schema("lost", [
  text("heading", "Heading", "Page not found"),
  area("text", "Text", ""),
  text("button_label", "Button label", "Back home"),
])}`);

put(`sections/${slug}-password.liquid`, `<div class="${P}-section">
  <h1 class="${P}-title">{{ section.settings.heading | escape }}</h1>
  <p class="${P}-lead">{{ section.settings.text | escape }}</p>
  <form method="post" action="/password" data-password-form>
    <input class="${P}-input" type="password" name="password" placeholder="Password">
    <button class="${P}-btn" type="submit">{{ section.settings.button_label | escape }}</button>
  </form>
</div>
${schema("password", [
  text("heading", "Heading", "Opening soon"),
  area("text", "Text", ""),
  text("button_label", "Button label", "Enter"),
])}`);

/* ---------------------------------------------------------- account */
put(`sections/${slug}-account.liquid`, `<div class="${P}-section">
  <h1 class="${P}-title">{{ section.settings.heading | escape }}</h1>
  {% if customer %}
    <p>{{ customer.name | escape }}</p>
    <p>{{ customer.email | escape }}</p>
    {% for customer_order in customer.orders %}
      <article>
        <a href="{{ customer_order.url | default: '/account' }}">Order {{ customer_order.order_code | default: customer_order.id }}</a>
        <span>{{ customer_order.total_price | money }}</span>
      </article>
    {% endfor %}
    <button class="${P}-btn ${P}-btn--ghost" type="button" data-logout>{{ section.settings.logout_label | escape }}</button>
  {% else %}
    <a class="${P}-btn" href="/account/login">Sign in</a>
  {% endif %}
</div>
${schema("account", [
  text("heading", "Heading", "Your account"),
  text("logout_label", "Logout label", "Sign out"),
])}`);

put(`sections/${slug}-signin.liquid`, `<div class="${P}-section">
  <h1 class="${P}-title">{{ section.settings.heading | escape }}</h1>
  <p class="${P}-lead">{{ section.settings.intro_text | escape }}</p>
  <form data-signin-form>
    <label>Email or phone
      <input class="${P}-input" type="text" name="identifier" autocomplete="username" placeholder="you@example.com">
    </label>
    <button class="${P}-btn" type="submit">{{ section.settings.submit_label | escape }}</button>
    <p data-signin-status aria-live="polite"></p>
  </form>
  <a href="/account">Go to your account</a>
</div>
${schema("signin", [
  text("heading", "Heading", "Welcome back"),
  area("intro_text", "Intro text", ""),
  text("submit_label", "Submit label", "Continue"),
])}`);

put(`sections/${slug}-order-detail.liquid`, `<div class="${P}-section">
  <h1 class="${P}-title">{{ section.settings.heading | escape }}</h1>
  {% if order %}
    <p>Order {{ order.order_code }}</p>
    <p>Total {{ order.total_price | money }}</p>
    {% for item in order.items %}<p>{{ item.product_title | escape }} x {{ item.quantity }}</p>{% endfor %}
  {% endif %}
  <a href="/account">Back to account</a>
</div>
${schema("order detail", [text("heading", "Heading", "Order details")])}`);

/* ---------------------------------------------------------- groups + templates */
const group = (type, name2, entries) => ({
  type, name: name2,
  sections: Object.fromEntries(entries.map(([id, t]) => [id, { type: t, settings: {} }])),
  order: entries.map(([id]) => id),
});
putJson("sections/header-group.json", group("header", "header-group", [["masthead", `${slug}-masthead`]]));
putJson("sections/footer-group.json", group("footer", "footer-group", [["colophon", `${slug}-colophon`]]));
putJson("sections/overlay-group.json", group("overlay", "overlay-group", [
  ["bag", `${slug}-bag`], ["find", `${slug}-find`], ["nav", `${slug}-nav`],
  ["quick", `${slug}-quick`], ["zoom", `${slug}-zoom`], ["chat", `${slug}-chat`],
]));

const tpl = (entries) => ({
  sections: Object.fromEntries(entries.map(([id, t, settings = {}, blocks]) => [
    id, { type: t, settings, ...(blocks ? { blocks, block_order: Object.keys(blocks) } : {}) },
  ])),
  order: entries.map(([id]) => id),
});
putJson("templates/index.json", tpl([
  ["opening", `${slug}-opening`, { heading: "A headline from the reference", button_label: "Shop now", button_link: "/collections/all" }],
  ["lineup", `${slug}-lineup`, { heading: "Featured products", product_count: 6 }],
  ["story", `${slug}-story-block`, { heading: "Our story" }],
  ["index", `${slug}-index`, { heading: "Categories" }, {
    "cat-one": { type: "category", settings: { collection: "featured", heading: "Featured" } },
  }],
  ["notes", `${slug}-notes`, { heading: "Journal", blog: "news", article_count: 3 }],
  ["questions", `${slug}-questions`, { heading: "Questions" }, {
    "q-one": { type: "question", settings: { heading: "Shipping?", text: "Ships in 2-4 days." } },
  }],
  ["closing", `${slug}-closing`, { heading: "Stay in the loop", button_label: "Subscribe" }],
]));
putJson("templates/collection.json", tpl([["catalogue", `${slug}-catalogue`, { products_per_page: 8 }]]));
putJson("templates/list-collections.json", tpl([["shelf", `${slug}-shelf`, {}]]));
putJson("templates/product.json", tpl([
  ["product", `${slug}-product`, {}],
  ["specs", `${slug}-specs`, {}, { "spec-one": { type: "spec", settings: { label: "Material", value: "" } } }],
  ["voices", `${slug}-voices`, {}],
  ["more", `${slug}-more`, { product_count: 4 }],
]));
putJson("templates/cart.json", tpl([["bag", `${slug}-bag-page`, {}]]));
putJson("templates/checkout.json", tpl([["checkout", `${slug}-checkout`, {}]]));
putJson("templates/order-confirmation.json", tpl([["order", `${slug}-order`, {}]]));
putJson("templates/search.json", tpl([["results", `${slug}-results`, {}]]));
putJson("templates/blog.json", tpl([["journal", `${slug}-journal`, {}]]));
putJson("templates/article.json", tpl([["article", `${slug}-article`, {}], ["notes", `${slug}-notes`, { blog: "news", article_count: 3 }]]));
putJson("templates/page.json", tpl([["page", `${slug}-page`, {}]]));
putJson("templates/page.contact.json", tpl([["page", `${slug}-page`, {}]]));
putJson("templates/404.json", tpl([["lost", `${slug}-lost`, {}]]));
putJson("templates/password.json", tpl([["password", `${slug}-password`, {}]]));
putJson("templates/customers/account.json", tpl([["account", `${slug}-account`, {}]]));
putJson("templates/customers/login.json", tpl([["signin", `${slug}-signin`, {}]]));
putJson("templates/customers/order.json", tpl([["order", `${slug}-order-detail`, {}]]));

/* ---------------------------------------------------------- config + locales */
putJson("config/settings_schema.json", [
  {
    name: "theme_info", theme_name: name, theme_version: "1.0.0", theme_author: name,
    theme_documentation_url: `https://example.com/${slug}`,
    theme_support_url: `https://example.com/${slug}/support`,
  },
  {
    name: "Shop identity",
    settings: [
      text("logo_text", "Logo text", name.toUpperCase()),
      img("favicon", "Favicon"),
      { type: "link_list", id: "menu", label: "Main menu", default: "main-menu" },
      { type: "link_list", id: "footer_menu", label: "Footer menu", default: "footer-menu" },
    ],
  },
  {
    name: "Contact",
    settings: [
      text("contact_email", "Contact email", `hello@${slug}.example`),
      text("contact_phone", "Contact phone", "+84 900 000 000"),
      area("contact_address", "Contact address", ""),
    ],
  },
  {
    name: "Social links",
    settings: [url("instagram_url", "Instagram"), url("youtube_url", "YouTube"), url("tiktok_url", "TikTok")],
  },
]);
putJson("config/settings_data.json", {
  current: {
    logo_text: name.toUpperCase(), menu: "main-menu", footer_menu: "footer-menu",
    contact_email: `hello@${slug}.example`, contact_phone: "+84 900 000 000", contact_address: "",
    instagram_url: "https://instagram.com/", youtube_url: "https://youtube.com/", tiktok_url: "https://tiktok.com/",
  },
  presets: [{ name, settings: {} }],
});
const localeKeys = {
  search: "Search", bag: "Bag", account: "Account", menu: "Menu", close: "Close",
  checkout: "Checkout", quick_view: "Quick view", add_to_bag: "Add to bag",
  sale: "Sale", chat: "Chat", send: "Send", accept: "Accept", reject: "Reject",
};
putJson("locales/en.json", { [P]: localeKeys });
putJson("locales/vi.json", {
  [P]: {
    search: "Tìm kiếm", bag: "Giỏ hàng", account: "Tài khoản", menu: "Menu", close: "Đóng",
    checkout: "Thanh toán", quick_view: "Xem nhanh", add_to_bag: "Thêm vào giỏ",
    sale: "Giảm giá", chat: "Chat", send: "Gửi", accept: "Chấp nhận", reject: "Từ chối",
  },
});

/* ---------------------------------------------------------- contracts */
putJson("section-contracts.json", {
  globalSectionRules: {
    requireColorSchemeSetting: false,
    requireMotionEffectsHeader: false,
    requireColorWrapperInMarkup: false,
    requireRevealSetting: false,
    requireConditionalHoverSettings: false,
    requireValidSchemaJson: true,
    requireUniqueValidSchemaFields: true,
    forbidDeadSectionSettings: true,
    forbidGhostSectionSettings: true,
    validateTemplateAndGroupJson: true,
    forbidParenthesesInLiquidConditions: true,
    forbidDuplicateSectionWrapper: true,
  },
  allowedApiPrefixes: [
    "/api/cart", "/api/customer-chat", "/api/reviews", "/api/customer/wishlist", "/api/customer/me",
    "/api/storefront", "/cart/checkout", "/contact", "/search/suggest",
    "/recommendations/products", "/products/",
  ],
  runtimeDynamicDataAttrs: ["data-open", "data-scrolled", "data-visible", "data-state", "data-opening"],
  files: {
    [`sections/${slug}-masthead.liquid`]: {
      requiredElements: ["header", "nav"],
      requiredDataAttrs: ["data-header-root", "data-sticky-header", "data-cart-count", "data-modal-open", "data-drawer-open", "data-header-menu", "data-header-menu-trigger", "data-header-menu-panel"],
      requiredSchemaSettings: ["promo_text", "promo_link", "menu", "cta_label", "cta_link"],
    },
    [`sections/${slug}-colophon.liquid`]: {
      requiredElements: ["footer", "cookie-consent"],
      requiredDataAttrs: ["data-cookie-consent-reopen", "data-cookie-action"],
      requiredSchemaSettings: ["heading", "text"],
    },
    [`sections/${slug}-bag.liquid`]: {
      requiredElements: ["aside"],
      requiredDataAttrs: ["data-overlay", "data-overlay-panel", "data-overlay-backdrop", "data-close-overlay", "data-cart-lines", "data-cart-empty", "data-cart-rec-list", "data-cart-subtotal", "data-shipping-fill"],
      requiredSchemaSettings: ["heading", "empty_text", "checkout_label"],
    },
    [`sections/${slug}-find.liquid`]: {
      requiredElements: ["predictive-search", "form", "input"],
      requiredDataAttrs: ["data-overlay", "data-overlay-panel", "data-overlay-backdrop", "data-close-overlay", "data-predictive-results"],
      requiredSchemaSettings: ["heading"],
    },
    [`sections/${slug}-nav.liquid`]: {
      requiredElements: ["aside", "nav"],
      requiredDataAttrs: ["data-overlay", "data-overlay-panel", "data-overlay-backdrop", "data-close-overlay"],
      requiredSchemaSettings: ["heading"],
    },
    [`sections/${slug}-quick.liquid`]: {
      requiredElements: ["aside"],
      requiredDataAttrs: ["data-overlay", "data-overlay-panel", "data-overlay-backdrop", "data-close-overlay", "data-quick-view-body"],
      requiredSchemaSettings: ["heading"],
    },
    [`sections/${slug}-zoom.liquid`]: {
      requiredElements: ["img"],
      requiredDataAttrs: ["data-overlay", "data-overlay-panel", "data-overlay-backdrop", "data-close-overlay", "data-zoom-image", "data-zoom-toggle", "data-zoom-in-icon", "data-zoom-out-icon", "data-zoom-counter"],
      requiredSchemaSettings: ["heading"],
    },
    [`sections/${slug}-chat.liquid`]: {
      requiredElements: ["aside", "form"],
      requiredDataAttrs: ["data-chat-toggle", "data-chat-drawer", "data-chat-messages", "data-chat-form", "data-chat-input", "data-close-overlay"],
      requiredSchemaSettings: ["heading", "greeting"],
    },
    [`sections/${slug}-catalogue.liquid`]: {
      requiredElements: ["div"],
      requiredDataAttrs: ["data-sort-select", "data-paginated-grid"],
      requiredSchemaSettings: ["products_per_page"],
    },
    [`sections/${slug}-product.liquid`]: {
      requiredElements: ["div"],
      requiredDataAttrs: ["data-pdp-section", "data-product-root", "data-variant-id", "data-pdp-price"],
    },
    "sections/quick-view.liquid": {
      requiredElements: ["div"],
      requiredDataAttrs: ["data-product-root", "data-variant-id", "data-pdp-price"],
    },
    [`snippets/${slug}-card.liquid`]: {
      requiredElements: ["article"],
      requiredDataAttrs: ["data-product-card", "data-quick-view-trigger", "data-quick-view-url", "data-product-handle", "data-quick-add", "data-variant-id"],
    },
  },
});

/* ---------------------------------------------------------- JS framework (inherited from drift) */
const driftJsPath = join(pkgRoot, "themes", "_system", "drift", "assets", "drift.js");
if (!existsSync(driftJsPath)) {
  console.error(`behaviour framework source not found: ${driftJsPath}`);
  console.error("create-free-theme inherits the hand-written drift framework; restore themes/_system/drift first.");
  process.exit(1);
}
const framework = readFileSync(driftJsPath, "utf8")
  .replace(/^\/\* drift — storefront behaviour[^\n]*\n/, "");
put(`assets/${slug}.js`, `/* ${name} — storefront behaviour framework.
   Provenance: inherited from drift's hand-written assets/drift.js (the first
   theme-create-free theme, written from a blank page, no sample-theme code) and
   renamed for ${slug} by scripts/create-free-theme.mjs. Implements the
   behaviour hooks only: cart, variant, quantity, overlays/drawers,
   predictive search, quick view, zoom, reviews, wishlist, cookie,
   newsletter/contact, mock checkout. Presentation is not in here. */
${framework}`);

/* ---------------------------------------------------------- demo frame */
putJson("demo/manifest.json", {
  version: 1, theme: slug,
  shop: { slug: `${slug}-theme-demo`, name },
  sourceLocale: "en", baseLocale: "vi", locales: ["vi", "en"],
  sourceCurrency: "USD", vndPerUnit: 25000,
  plugins: ["multilingual", "product-review"],
});
const demoProducts = Array.from({ length: 6 }, (_, i) => ({
  slug: `${slug}-product-${i + 1}`,
  name: `${name} Product ${i + 1}`,
  sku: `${P.toUpperCase()}-${101 + i}`,
  price: `${(i + 1) * 40}.00`,
  salePrice: i % 2 === 0 ? `${(i + 1) * 32}.00` : null,
  stock: 20,
  excerpt: `Demo product ${i + 1} — replace with real demo content.`,
  description: `<p>Demo product ${i + 1}. Replace with real demo content.</p>`,
  categories: ["featured"],
  tags: i === 0 ? ["new", "best-seller"] : [],
}));
putJson("demo/content/products.json", demoProducts);
putJson("demo/content/categories.json", [
  { type: "product", slug: "featured", name: "Featured", parent: null, excerpt: "Featured products.", body: "<p>Featured products.</p>", contentBlocks: null, seo: null, coverImage: null },
]);
putJson("demo/content/posts.json", [1, 2, 3].map((i) => ({
  type: "post", slug: `story-${i}`, title: `Story ${i}`, categories: ["guides"],
  excerpt: `Demo story ${i}.`, coverImage: null, body: `<p>Demo story ${i}.</p>`,
})));
putJson("demo/content/pages.json", [
  { slug: "about-us", title: `About ${name}`, status: "published", layout: null, excerpt: "", coverImage: null, body: `<p>About ${name}.</p>` },
]);
const menu = (handle, label, items) => ({
  entityId: handle,
  data: {
    id: `menu-${handle}`, slug: handle, handle, name: label,
    items: items.map(([id, itemLabel, itemUrl, parentId = null], i) => ({
      id, label: itemLabel, url: itemUrl, sortOrder: i, parentId, menuId: `menu-${handle}`,
    })),
  },
});
putJson("demo/content/records/menus.json", [
  menu("main-menu", "Main menu", [
    ["mi-home", "Home", "/"],
    ["mi-shop", "Shop", "/collections/all"],
    ["mi-featured", "Featured", "/collections/featured", "mi-shop"],
    ["mi-journal", "Journal", "/blogs/news"],
    ["mi-about", "About", "/pages/about-us"],
  ]),
  menu("footer-menu", "Footer menu", [
    ["mf-shop", "Shop", "/collections/all"],
    ["mf-journal", "Journal", "/blogs/news"],
    ["mf-about", "About", "/pages/about-us"],
  ]),
]);
putJson("demo/content/records/product_reviews.json", [1, 2, 3].map((i) => ({
  entityId: `review-${i}`,
  data: {
    productSlug: `${slug}-product-1`, customerName: `Customer ${i}`,
    rating: 5, comment: `Demo review ${i}.`, status: "approved", attachmentUrls: [],
  },
})));
putJson("demo/content/theme-overrides.json", {});
putJson("demo/content/options.json", {});
putJson("demo/i18n/vi.json", {});
putJson("demo/media-plan.json", {});
putJson("demo/media/LICENSES.json", []);

/* ---------------------------------------------------------- design DNA frame */
put(".cache/design_dna.md", `# ${name} — design DNA

> Scaffold generated by scripts/create-free-theme.mjs. Fill every TODO from
> real reference images BEFORE writing section markup. No reference, no layout.

## Brief
- Theme: ${name} (\`${slug}\`)
- Style brief: ${styleBrief || "TODO"}
- Reference handed over: ${reference || "TODO — Refero style/screen/section IDs or source site"}

## Reference lock (fill from Refero images, not descriptions alone)
- Primary style: TODO — full Refero UUID + preview image link + source site
- Signature traits to keep: TODO
- Token roles (canvas / ink / accent-only-for-actions / ...): TODO
- Image strategy: TODO
- Avoid: TODO

## Section mapping — every section needs a source
| Theme section | Reference source (Refero section/screen full UUID + image link, or source-site URL + screenshot note) | What is taken |
|---|---|---|
${[
  "masthead","opening","lineup","story-block","index","notes","questions","closing",
  "catalogue","shelf","results","product","specs","voices","more",
  "bag-page","checkout","order","journal","article","page","lost",
  "account","signin","order-detail","password","colophon",
].map((n) => `| ${slug}-${n} | TODO | |`).join("\n")}
${["bag","find","nav","quick","zoom","chat"].map((n) => `| ${slug}-${n} | functional overlay — reference optional, note source if styled from one | |`).join("\n")}
| quick-view | functional (name forced by ?section_id=quick-view) | |

## Decision ledger
- TODO: each major choice + its source reference.

## Hard gates before reporting done
- [ ] Hash vs templates/skeleton: 0 identical Liquid/CSS files, JS plugin core excluded (scripts/check-free-theme.mjs)
- [ ] Settings content-only, no presentation settings
- [ ] openc check 7/7, E2E 11/11
- [ ] Screenshots self-reviewed against this lock (background token, hero/header
      relationship, CTA not buried/covered, no [OBJECT OBJECT]/undefined/NaN,
      PDP not default gallery-left/info-right)
- [ ] User approves screenshots before any GitHub push
`);

/* ---------------------------------------------------------- write out */
for (const [rel, content] of files) {
  const dest = join(themeDir, rel);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, content);
}
console.log(`created free theme scaffold: ${themeDir}`);
console.log(`  ${files.size} files, sections self-named ${slug}-*, JS framework assets/${slug}.js (from drift, renamed)`);
console.log("  next: fill .cache/design_dna.md from Refero reference images, then build sections per group");
console.log(`  check: node bin/openc.mjs check ${themeDir}`);
