#!/usr/bin/env node
/**
 * Liquid Engine Syntax, Filter, Tag & Global Drop Linter
 *
 * Replaces prose "how to write Liquid" cheat-sheets in skills: validates `.liquid`
 * templates against the actual `liquidjs` parser + openc-cli renderer tag/filter/object
 * surface (`src/theme-dev/liquid.ts` & `src/cli.ts`).
 *
 * Usage:
 *   node scripts/validateLiquidEngine.mjs <theme-dir>
 *   node scripts/validateLiquidEngine.mjs --list [keyword] [--json]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Liquid } from "liquidjs";

const cliArgs = process.argv.slice(2);
const listMode = cliArgs.includes("--list") || cliArgs.includes("--surface");
const jsonMode = cliArgs.includes("--json");
const positionalArgs = cliArgs.filter((a) => !a.startsWith("--"));

const VALID_FILTERS = new Set([
  // LiquidJS built-in filters
  "abs", "append", "at_least", "at_most", "capitalize", "ceil", "compact", "concat",
  "date", "default", "divided_by", "downcase", "escape", "escape_once", "first",
  "floor", "join", "last", "lstrip", "map", "minus", "modulo", "newline_to_br",
  "plus", "prepend", "remove", "remove_first", "replace", "replace_first", "reverse",
  "round", "rstrip", "size", "slice", "sort", "sort_natural", "split", "strip",
  "strip_html", "strip_newlines", "times", "truncate", "truncatewords", "uniq",
  "upcase", "url_decode", "url_encode", "sum", "raw",
  // openc-cli / Shopify compat filters (`src/theme-dev/liquid.ts`)
  "wpautop", "asset_url", "shopify_asset_url", "stylesheet_tag", "script_tag", "icon",
  "t", "money", "money_with_currency", "money_without_currency", "money_amount",
  "money_without_trailing_zeros", "image_url", "image_tag", "media_tag", "time_tag",
  "font_face", "font_modify", "font_url", "placeholder_svg_tag", "link_to", "handleize",
  "handle", "within", "json", "inline_asset_content", "where", "item_count_for_variant",
  "line_items_for", "default_errors", "unit_price_with_measurement",
  "standard_event_data", "structured_data", "color_brightness", "color_lighten",
  "color_darken", "video_tag", "external_video_tag", "external_video_url",
  "format_address", "payment_type_svg_tag", "login_button", "metafield_tag",
  "payment_button", "payment_terms", "format_code", "eval_liquid", "render_liquid",
  "inline_liquid", "markdown", "markdownify", "parse_markdown",
]);

const VALID_ROOT_GLOBALS = new Set([
  // Liquid built-in keywords/constants
  "true", "false", "nil", "null", "blank", "empty", "forloop", "tablerowloop", "paginate",
  // Shopify / Web-Base layout & render context globals (`src/cli.ts` & `src/theme-dev/liquid.ts`)
  "section", "block", "settings", "shop", "routes", "request", "localization", "cart",
  "collections", "collection", "products", "product", "all_products", "pages", "page",
  "blogs", "blog", "articles", "article", "linklists", "customer", "order", "search",
  "predictive_search", "recommendations", "metaobjects", "metafields", "content_for_header",
  "content_for_layout", "template", "canonical_url", "page_title", "page_description",
  "active_plugins", "product_reviews", "currency_info", "current_page", "current_tags",
  "gift_card", "powered_by_link", "checkout", "form",
  // Web-Base SSR drops & template locals
  "payment_methods", "fulfillment_methods", "pickup_stores", "provinces", "methodConfig",
  "paymentInstructionHtml", "pickupStore", "downloadableItems", "upsellProducts",
  "reviews", "avgRating", "rawHtml", "slug", "pageTitle", "checkoutItemsJson",
  "posts", "searchFilters", "searchSortBy",
  "wishlist_ids",
  // Chrome layout variant globals injected at theme.liquid top-level
  "header_variant", "footer_variant", "is_focused_layout", "layout_mode", "minimal_menu",
  "footer_minimal_menu",
]);

const CUSTOM_TAGS = ["schema", "doc", "style", "javascript", "paginate", "form", "section", "sections", "icon"];

const OBJECT_FIELDS = {
  shop: ["name", "email", "phone", "address", "currency", "url", "metaobjects", "turnstileSiteKey", "googleLoginEnabled", "googleWorkspaceClientId", "googleWorkspaceOneTapMode"],
  routes: ["root_url", "all_products_collection_url", "collections_url", "cart_url", "cart_add_url", "cart_change_url", "cart_update_url", "cart_clear_url", "search_url", "predictive_search_url", "account_url", "account_login_url", "account_logout_url", "account_register_url", "account_wishlist_url"],
  product: ["id", "title", "handle", "url", "description", "price", "compare_at_price", "available", "featured_image", "images", "media", "options", "options_with_values", "variants", "selected_or_first_available_variant", "reviews", "reviewCount", "avgRating", "collections", "brand", "vendor", "metafields", "metafields.gift_product.tier_<qty>.value.{quantity,price,compareAtPrice,title,badge,gift}", "metafields.custom.giftproduct.value", "metafields.digital_downloads.file_config.value.enabled", "taxonomies['<slug>'][].{title,handle,url}", "[FPC-FORBIDDEN in Liquid SSR: isFlashSale/flashSaleEndTime/flashSaleItem/flash_sale — use data-flash-sale-slot + GET /api/flash-sale/prices?ids=...]"],
  collection: ["id", "title", "handle", "url", "description", "image", "featured_image", "products", "products_count", "all_products_count", "filters", "sort_options", "sort_by", "default_sort_by", "metafields"],
  article: ["id", "handle", "title", "url", "content", "excerpt", "image", "featured_image", "author", "published_at", "tags", "comments", "comments_count", "metafields", "taxonomies['<slug>'][].{title,handle,url}"],
  cart: ["item_count", "items[].{id,key,quantity,price,original_price,line_price,original_line_price,final_line_price,is_gift,discounts,properties}", "items_subtotal_price", "total_price", "total_discount", "note", "coupon_code", "eligible_gifts[].{rule_id,rule_name,gift_product_id,gift_product_handle,gift_product_title,quantity}", "cross_sells", "upsells"],
  customer: ["id", "first_name", "last_name", "name", "email", "phone", "default_address", "addresses", "orders", "orders_count", "total_spent"],
  order: ["name", "order_number", "financial_status", "fulfillment_status", "payment_method", "subtotal_price", "total_discounts", "total_shipping_price", "total_price", "line_items", "shipping_address", "pickup_at", "metafields", "metafields.<namespace>.<key>.value", "payment_instructions.{method,is_bank_transfer,bank_name,account_number,account_name,transfer_content,amount,qr_url}"],
  checkout_drops: ["payment_methods[].{method,title,description,enabled}", "fulfillment_methods[].{method,title,enabled}", "pickup_stores[].{id,name,address,phone}", "provinces[]", "methodConfig", "checkoutItemsJson"],
  confirmation_drops: ["paymentInstructionHtml", "pickupStore", "downloadableItems[].{title,name,type,url,downloadUrl,href,licenseKey,value,remaining_downloads,max_downloads,expires_at}", "upsellProducts[]"],
  content: ["linklists[handle].links", "blog/blogs[handle]", "article", "page/pages[handle]", "search.{performed,terms,results,results_count}", "predictive_search.resources.{products,collections,articles,pages,queries}", "posts", "searchFilters", "searchSortBy"],
  localization_request: ["localization.{language,available_languages}", "request.{page_type,path,locale}", "section.{id,settings,blocks}", "block.{id,type,settings,shopify_attributes}", "settings.*", "header_variant", "footer_variant", "is_focused_layout", "layout_mode"],
};

const STOREFRONT_ENDPOINTS = {
  cart_and_sections: ["GET /cart.js | /cart.json", "POST /cart/add.js", "POST /cart/change.js", "POST /cart/update.js", "POST /cart/clear.js", "POST /cart/discount.js", "GET /?sections=...", "GET /products/:slug?section_id=...", "GET /recommendations/products"],
  checkout_and_shipping: ["POST /cart/checkout", "GET /api/cart/products?ids=...", "GET /api/cart/recommendations?ids=...", "GET /api/cart/coupons", "POST /api/cart/apply-coupon", "GET /api/cart/payment-methods", "GET /api/cart/fulfillment-methods", "GET /api/cart/shipping-preview", "GET /api/provinces", "GET /api/address-autocomplete?input=..."],
  customer_wishlist_chat: ["POST /api/customer/otp/request", "POST /api/customer/otp/verify", "POST /api/customer/logout", "GET /api/customer/me", "GET /api/customer/wishlist", "POST /api/customer/wishlist", "POST /api/customer-chat/init", "GET /api/customer-chat", "POST /api/customer-chat", "POST /api/customer-chat/upload"],
  search_reviews_other: ["GET /search", "GET /search/suggest?q=...&section_id=predictive-search", "GET /api/search", "POST /contact", "POST /products/:id/reviews", "POST /api/reviews/upload", "POST /api/storefront/stock-notification", "POST /api/posts/:slug/unlock", "GET /api/flash-sale/prices?ids=...", "GET /orders/:orderId/download/:productId", "POST /api/digital-downloads/check", "POST /localization"],
};

function printSurfaceLookup(keyword) {
  const q = (keyword || "").toLowerCase();
  const matches = (text) => !q || String(text).toLowerCase().includes(q);
  const contractsPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "templates", "skeleton", "section-contracts.json");
  let allowedApiPrefixes = [];
  if (fs.existsSync(contractsPath)) {
    try {
      allowedApiPrefixes = JSON.parse(fs.readFileSync(contractsPath, "utf8")).allowedApiPrefixes ?? [];
    } catch {}
  }
  const payload = {
    objects: Object.fromEntries(Object.entries(OBJECT_FIELDS).map(([k, v]) => [k, v.filter((item) => matches(k) || matches(item))]).filter(([, v]) => v.length > 0)),
    root_globals: [...VALID_ROOT_GLOBALS].filter(matches),
    custom_tags: CUSTOM_TAGS.filter(matches),
    filters: [...VALID_FILTERS].filter(matches),
    endpoints: Object.fromEntries(Object.entries(STOREFRONT_ENDPOINTS).map(([k, v]) => [k, v.filter((item) => matches(k) || matches(item))]).filter(([, v]) => v.length > 0)),
    allowed_api_prefixes: allowedApiPrefixes.filter(matches),
  };
  if (jsonMode) {
    console.log(JSON.stringify(payload, null, 2));
    process.exit(0);
  }
  console.log("=== OPENC-CLI LIQUID & STOREFRONT SURFACE ===");
  if (q) console.log(`Filter: "${q}"`);
  console.log("\n[Objects & Fields]");
  for (const [k, v] of Object.entries(payload.objects)) console.log(`  ${k}: ${v.join(", ")}`);
  console.log(`\n[Root Globals (${payload.root_globals.length})]`);
  console.log(`  ${payload.root_globals.join(", ")}`);
  console.log(`\n[Compat Tags] ${payload.custom_tags.join(", ")}`);
  console.log(`\n[Supported Filters (${payload.filters.length})]`);
  console.log(`  ${payload.filters.join(", ")}`);
  console.log("\n[Storefront Endpoints]");
  for (const [k, v] of Object.entries(payload.endpoints)) console.log(`  ${k}: ${v.join(" | ")}`);
  if (payload.allowed_api_prefixes.length) {
    console.log(`\n[Contract Allowed API Prefixes] ${payload.allowed_api_prefixes.join(", ")}`);
  }
  process.exit(0);
}

if (listMode) {
  printSurfaceLookup(positionalArgs[0]);
}

const themeArg = positionalArgs[0] || ".";
const themeDir = path.resolve(process.cwd(), themeArg);
if (!fs.existsSync(themeDir)) {
  console.error(`Theme directory not found: ${themeDir}`);
  process.exit(2);
}

function walkLiquid(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name === ".cache" || e.name === "demo") continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkLiquid(p, acc);
    else if (e.name.endsWith(".liquid")) acc.push(p);
  }
  return acc;
}

function createSyntaxEngine() {
  const engine = new Liquid({ root: [themeDir], extname: ".liquid" });
  const noopBlock = (endName) => ({
    parse(tagToken, remainTokens) {
      while (remainTokens.length) {
        const t = remainTokens.shift();
        if (t && t.name === endName) return;
      }
      throw new Error(`tag ${tagToken.getText()} not closed`);
    },
    render() { return ""; },
  });
  engine.registerTag("schema", {
    parse(tagToken, remainTokens) {
      while (remainTokens.length) {
        const t = remainTokens.shift();
        if (t && t.name === "endschema") return;
      }
      throw new Error(`tag ${tagToken.getText()} not closed`);
    },
    render() { return ""; },
  });
  engine.registerTag("doc", noopBlock("enddoc"));
  engine.registerTag("style", noopBlock("endstyle"));
  engine.registerTag("javascript", noopBlock("endjavascript"));
  engine.registerTag("paginate", noopBlock("endpaginate"));
  engine.registerTag("form", noopBlock("endform"));
  engine.registerTag("section", { parse() {}, render() { return ""; } });
  engine.registerTag("sections", { parse() {}, render() { return ""; } });
  engine.registerTag("icon", { parse() {}, render() { return ""; } });
  return engine;
}

function collectSnippetParams(files) {
  const paramsBySnippet = new Map();
  for (const f of files) {
    const raw = fs.readFileSync(f, "utf8")
      .replace(/\{%-?\s*comment\s*-?%\}[\s\S]*?\{%-?\s*endcomment\s*-?%\}/g, "")
      .replace(/\{%-?\s*schema\s*-?%\}[\s\S]*?\{%-?\s*endschema\s*-?%\}/g, "");
    for (const m of raw.matchAll(/\{%-?\s*(?:render|include)\s+['"]([^'"]+)['"]([^%]*)%\}/g)) {
      const name = m[1];
      const set = paramsBySnippet.get(name) ?? new Set();
      for (const kv of m[2].matchAll(/\b([a-zA-Z_][a-zA-Z0-9_]*)\s*:/g)) set.add(kv[1]);
      paramsBySnippet.set(name, set);
    }
  }
  return paramsBySnippet;
}

const files = walkLiquid(themeDir);
const snippetParams = collectSnippetParams(files);
const engine = createSyntaxEngine();
const errors = [];

for (const file of files) {
  const rel = path.relative(themeDir, file).replace(/\\/g, "/");
  const raw = fs.readFileSync(file, "utf8");
  const stripped = raw
    .replace(/\{%-?\s*comment\s*-?%\}[\s\S]*?\{%-?\s*endcomment\s*-?%\}/g, "")
    .replace(/\{%-?\s*schema\s*-?%\}[\s\S]*?\{%-?\s*endschema\s*-?%\}/g, "");

  // 1. Parse via actual LiquidJS engine + compat tags
  try {
    engine.parse(raw);
  } catch (err) {
    errors.push(`${rel}: Liquid syntax error — ${(err && err.message) || err}`);
  }

  // 2. Collect local declared variables & check filters inside tags/outputs
  const locals = new Set();
  if (rel.startsWith("snippets/")) {
    const baseName = path.basename(rel, ".liquid");
    for (const p of snippetParams.get(baseName) ?? []) locals.add(p);
    // Allow render params if snippet name differs slightly or passes object shorthand
    if (baseName === "header-minimal" || baseName === "footer-minimal") locals.add("minimal_menu");
  }
  for (const m of stripped.matchAll(/\b(?:assign|capture|increment|decrement)\s+([a-zA-Z_]\w*)/g)) locals.add(m[1]);
  for (const m of stripped.matchAll(/\b(?:for|tablerow)\s+([a-zA-Z_]\w*)\s+in\b/g)) locals.add(m[1]);

  // Extract filter names across {{ ... }} and {% liquid ... %} / {% assign ... %}
  for (const m of stripped.matchAll(/\{\{-?([\s\S]*?)-?\}\}|\{%-?([\s\S]*?)-?%\}/g)) {
    const inner = (m[1] ?? m[2] ?? "").replace(/'[^']*'|"[^"]*"/g, "''");
    for (const fm of inner.matchAll(/\|\s*([a-zA-Z_][a-zA-Z0-9_]*)\b/g)) {
      const fName = fm[1];
      if (!VALID_FILTERS.has(fName)) {
        errors.push(`${rel}: unknown Liquid filter "| ${fName}" (not registered in engine)`);
      }
    }
    // Check dotted property lookups whose root is neither local nor engine global
    if (m[1] !== undefined) {
      const exprNoStrings = m[1].replace(/'[^']*'|"[^"]*"/g, "''").split("|")[0];
      for (const rm of exprNoStrings.matchAll(/(?<![.\w])([a-zA-Z_]\w*)\.[a-zA-Z_]\w*/g)) {
        const root = rm[1];
        if (!VALID_ROOT_GLOBALS.has(root) && !locals.has(root)) {
          errors.push(`${rel}: unknown root variable "${root}" in output {{ ... }}`);
        }
      }
    }
  }

  // 3. FPC-safe Flash Sale rule: FPC caches catalog/PDP HTML, so SSR Liquid must never render flash-sale state/timestamps directly.
  if (
    rel === "snippets/product-card.liquid" ||
    rel === "sections/main-product.liquid" ||
    rel === "sections/quick-view.liquid" ||
    rel === "sections/main-collection.liquid" ||
    rel === "sections/featured-collection.liquid" ||
    rel === "sections/main-search.liquid"
  ) {
    if (/\bproduct\.(?:isFlashSale|flashSaleEndTime|flashSaleItem|flash_sale)\b/.test(stripped)) {
      errors.push(
        `${rel}: renders product.isFlashSale/flashSale* directly in Liquid (unsafe with FPC); render an empty hidden [data-flash-sale-slot="{{ product.id }}"] container and hydrate via GET /api/flash-sale/prices after load`,
      );
    }
  }
}

if (errors.length > 0) {
  for (const e of [...new Set(errors)]) console.error(`❌ ${e}`);
  console.error(`Liquid engine check: ${errors.length} error(s) across ${files.length} file(s).`);
  process.exit(1);
}
console.log(`✅ [LIQUID ENGINE PASS] ${files.length} file(s) parsed cleanly with valid tags, filters, and root variables.`);
