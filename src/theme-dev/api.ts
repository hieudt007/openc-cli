/**
 * Mock storefront API for the theme dev server (W1 serves pages/static files,
 * this module answers the JSON/cart/search endpoints). Response shapes mirror
 * the production routes in src/routes/public/{shopifyCart,cart,products,
 * search,customerWishlist}.ts, simplified for a demo store with no auth,
 * no checkout and no real discounts.
 *
 * Limits (documented stubs): /cart/discount.js accepts any code and records
 * it, but applies a 0 discount; /api/cart/coupons is always empty;
 * /api/provinces is always an empty list (no province data in the demo
 * package). Checkout/payment, customer OTP auth, admin, webhooks and order
 * creation are NOT implemented and answer 404 JSON.
 *
 * Money: cart prices are integer VND (as in production buildCartObject);
 * /products/:slug.json prices are integer cents (price * 100, as in
 * production), matching Shopify's Ajax product JSON.
 */
import crypto from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { DemoStore } from "./store.js";

export const CART_COOKIE_NAME = "theme_dev_cart";
const CART_COOKIE_MAX_AGE = 60 * 60 * 24 * 14; // 14 days, same as production

export interface CartLineState {
  productSlug: string;
  variantId: string | null;
  quantity: number;
  properties: Record<string, string>;
}
export interface CartState {
  id: string;
  lines: CartLineState[];
  note: string | null;
  attributes: Record<string, string>;
  discountCode: string | null;
  wishlist: string[];
}
export interface CartStore {
  get(id: string): CartState | undefined;
  create(): CartState;
}

export function createCartStore(): CartStore {
  const carts = new Map<string, CartState>();
  return {
    get(id: string): CartState | undefined {
      return carts.get(id);
    },
    create(): CartState {
      const cart: CartState = { id: crypto.randomUUID(), lines: [], note: null, attributes: {}, discountCode: null, wishlist: [] };
      carts.set(cart.id, cart);
      return cart;
    },
  };
}

type AnyRecord = Record<string, unknown>;
type ProductView = AnyRecord & { slug: string; variants: Array<AnyRecord> };

function parseCookies(req: IncomingMessage): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of String(req.headers.cookie ?? "").split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

function setCartCookie(res: ServerResponse, id: string): void {
  res.setHeader("Set-Cookie", `${CART_COOKIE_NAME}=${encodeURIComponent(id)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${CART_COOKIE_MAX_AGE}`);
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "private, no-store, no-cache, must-revalidate, max-age=0",
    "Content-Length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

function sendHtml(res: ServerResponse, status: number, html: string): void {
  res.writeHead(status, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "private, no-store, no-cache, must-revalidate, max-age=0",
    "Content-Length": Buffer.byteLength(html),
  });
  res.end(html);
}

function sendError(res: ServerResponse, status: number, message: string): void {
  sendJson(res, status, { error: message });
}

function notImplemented(res: ServerResponse): void {
  sendError(res, 404, "Not implemented in theme dev mock");
}

function parseQuery(req: IncomingMessage): URLSearchParams {
  return new URL(req.url ?? "/", "http://localhost").searchParams;
}

function parseIntParam(value: string | null | undefined, fallback: number, min: number, max: number): number {
  const n = value == null || value === "" ? NaN : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(n)));
}

function readBody(req: IncomingMessage): Promise<AnyRecord> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw.trim()) return resolve({});
      const type = String(req.headers["content-type"] ?? "");
      if (type.includes("application/json")) {
        try {
          const parsed = JSON.parse(raw);
          return resolve(parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as AnyRecord) : {});
        } catch {
          return resolve({});
        }
      }
      if (type.includes("application/x-www-form-urlencoded")) {
        const out: AnyRecord = {};
        for (const [k, v] of new URLSearchParams(raw)) out[k] = v;
        return resolve(out);
      }
      if (type.includes("multipart/form-data")) {
        const boundary = /boundary=([^;]+)/.exec(type)?.[1]?.trim();
        if (!boundary) return resolve({});
        const out: AnyRecord = {};
        for (const part of raw.split(`--${boundary}`)) {
          const nameMatch = /name="([^"]+)"/.exec(part);
          if (!nameMatch) continue;
          const bodyStart = part.indexOf("\r\n\r\n");
          if (bodyStart === -1) continue;
          const value = part.slice(bodyStart + 4).replace(/\r\n$/, "").trim();
          if (nameMatch[1] === "updates[]" || nameMatch[1].endsWith("[]")) {
            const key = nameMatch[1];
            if (!Array.isArray(out[key])) out[key] = [];
            (out[key] as unknown[]).push(value);
          } else {
            out[nameMatch[1]] = value;
          }
        }
        return resolve(out);
      }
      // Unknown content type: try JSON, otherwise empty.
      try {
        const parsed = JSON.parse(raw);
        return resolve(parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as AnyRecord) : {});
      } catch {
        return resolve({});
      }
    });
    req.on("error", () => resolve({}));
  });
}

/** Resolve a submitted cart id: variant key, product slug, or "slug:variantKey". */
function resolveLineId(store: DemoStore, rawId: unknown): { product: ProductView; variant: AnyRecord | null } | null {
  if (typeof rawId !== "string" || !rawId.trim()) return null;
  const id = rawId.trim();
  const colon = id.indexOf(":");
  if (colon > 0) {
    const product = store.getProductBySlug(id.slice(0, colon)) as ProductView | null;
    if (!product) return null;
    const variant = product.variants.find((v) => String(v.id) === id.slice(colon + 1)) ?? null;
    return variant ? { product, variant } : null;
  }
  // Variant keys are unique across the demo package, so try them first.
  for (const p of store.listProducts({ limit: 100 }) as ProductView[]) {
    const variant = p.variants.find((v) => String(v.id) === id);
    if (variant) return { product: p, variant };
  }
  const product = store.getProductBySlug(id) as ProductView | null;
  if (!product) return null;
  return { product, variant: product.variants[0] ?? null };
}

function lineKey(line: CartLineState): string {
  return line.variantId ? `${line.productSlug}:${line.variantId}` : line.productSlug;
}

function effectivePrice(product: ProductView, variant: AnyRecord | null): { unit: number; compareAt: number | null } {
  if (variant) {
    const unit = Number(variant.price ?? 0);
    const compareAt = variant.compare_at_price != null ? Number(variant.compare_at_price) : null;
    return { unit, compareAt };
  }
  const unit = Number(product.effective_price ?? product.price ?? 0);
  const compareAt = product.compare_at_price != null ? Number(product.compare_at_price) : null;
  return { unit, compareAt };
}

/** Shopify cart JSON, mirroring production buildCartObject (plain object form). */
export function buildCartJson(store: DemoStore, cart: CartState): AnyRecord {
  const items: AnyRecord[] = [];
  for (const [index, line] of cart.lines.entries()) {
    const product = store.getProductBySlug(line.productSlug) as ProductView | null;
    if (!product) continue;
    const variant = line.variantId ? (product.variants.find((v) => String(v.id) === line.variantId) ?? null) : (product.variants[0] ?? null);
    if (line.variantId && !variant) continue;
    const { unit, compareAt } = effectivePrice(product, variant);
    const linePrice = unit * line.quantity;
    const variantTitle = variant ? String(variant.title ?? "") : null;
    const optionsWithValues = variant && variant.attributes && typeof variant.attributes === "object"
      ? Object.entries(variant.attributes as Record<string, unknown>).map(([name, value]) => ({ name, value: String(value) }))
      : [];
    const imageUrl = Array.isArray(product.images) && product.images.length > 0 ? String(product.images[0]) : null;
    const image = imageUrl ? { url: imageUrl, src: imageUrl, alt: String(product.title), aspect_ratio: 1, width: 800, height: 800 } : null;
    const key = lineKey(line);
    items.push({
      index, id: key, key, product_id: product.slug,
      variant_id: variant ? String(variant.id) : product.slug,
      quantity: line.quantity, price: unit, original_price: unit,
      line_price: linePrice, original_line_price: linePrice,
      final_line_price: linePrice, final_price: unit,
      title: variantTitle ? `${product.title} - ${variantTitle}` : String(product.title),
      product_title: String(product.title), variant_title: variantTitle,
      sku: variant ? (variant.sku ?? product.sku ?? null) : (product.sku ?? null),
      vendor: null, url: `/products/${product.slug}`,
      url_to_remove: `/cart/change?id=${encodeURIComponent(key)}&quantity=0`,
      image, featured_image: image,
      product: { id: product.slug, title: String(product.title), handle: product.slug, url: `/products/${product.slug}`, vendor: null, has_only_default_variant: product.variants.length <= 1 },
      variant: variant ? { id: String(variant.id), available: Boolean(variant.available), price: unit, compare_at_price: compareAt, quantity_rule: { min: 1, max: null, increment: 1 }, quantity_price_breaks: [] } : null,
      options_with_values: optionsWithValues, requires_shipping: true, taxable: false,
      properties: line.properties ?? {}, discounts: [], line_level_discount_allocations: [],
      selling_plan_allocation: null, unit_price: null, unit_price_measurement: null,
      is_gift: false, instructions: { can_update_quantity: true, can_remove: true },
    });
  }
  const subtotal = items.reduce((sum, it) => sum + Number(it.line_price ?? 0), 0);
  // Discount stub: the recorded code applies a 0 discount (see module doc).
  const totalDiscount = 0;
  return {
    token: cart.id, items, item_count: items.reduce((sum, it) => sum + Number(it.quantity ?? 0), 0),
    total_price: Math.max(0, subtotal - totalDiscount),
    items_subtotal_price: subtotal, original_total_price: subtotal, total_discount: totalDiscount,
    currency: "VND", note: cart.note, attributes: cart.attributes,
    coupon_code: cart.discountCode, requires_shipping: items.length > 0,
    cart_level_discount_applications: [], cross_sells: [], upsells: [],
  };
}

/** Shopify Ajax product JSON, mirroring production /products/:slug.js. */
function shopifyProductJson(product: ProductView, shopName: string): AnyRecord {
  const base = Number(product.effective_price ?? product.price ?? 0);
  const compareAt = product.compare_at_price != null ? Number(product.compare_at_price) : null;
  const images = Array.isArray(product.images) ? product.images.map(String) : [];
  const rawVariants = product.variants.length > 0
    ? product.variants
    : [{ id: product.slug, title: "Default Title", price: base, sale_price: null, stock: 10, sku: product.sku ?? null, attributes: {} }];
  const optionNames: string[] = [];
  for (const v of rawVariants) {
    const attrs = (v.attributes ?? {}) as Record<string, unknown>;
    for (const k of Object.keys(attrs)) if (!optionNames.includes(k)) optionNames.push(k);
  }
  const options = optionNames.length > 0
    ? optionNames.map((name, idx) => ({
        name, position: idx + 1,
        values: [...new Set(rawVariants.map((v) => String(((v.attributes ?? {}) as Record<string, unknown>)[name] ?? "")).filter(Boolean))],
      }))
    : [{ name: "Title", position: 1, values: ["Default Title"] }];
  return {
    id: product.slug, title: String(product.title), handle: product.slug,
    description: String(product.description ?? ""), vendor: shopName,
    type: Array.isArray(product.collections) && product.collections.length > 0 ? String(product.collections[0]) : "",
    tags: [], price: Math.round(base * 100), price_min: Math.round(base * 100), price_max: Math.round(base * 100),
    available: true, compare_at_price: compareAt != null ? Math.round(compareAt * 100) : null,
    has_only_default_variant: rawVariants.length <= 1 && optionNames.length === 0,
    variants: rawVariants.map((v) => {
      const vp = Number(v.price ?? base);
      const vcmp = v.compare_at_price != null ? Number(v.compare_at_price) : null;
      const attrs = (v.attributes ?? {}) as Record<string, unknown>;
      const values = optionNames.length > 0 ? optionNames.map((k) => String(attrs[k] ?? "")) : ["Default Title"];
      return {
        id: String(v.id), title: values.join(" / ") || "Default Title",
        option1: values[0] ?? null, option2: values[1] ?? null, option3: values[2] ?? null,
        options: values, price: Math.round(vp * 100),
        compare_at_price: vcmp != null ? Math.round(vcmp * 100) : null,
        available: Boolean(v.available ?? true), sku: v.sku ?? null, featured_image: images[0] ?? null,
      };
    }),
    images, featured_image: images[0] ?? null, options, url: `/products/${product.slug}`,
    excerpt: product.excerpt ?? null, collections: product.collections ?? [],
    review_count: product.review_count ?? 0, avg_rating: product.avg_rating ?? 0,
  };
}

function collectionJson(store: DemoStore, collection: AnyRecord, withProducts: boolean): AnyRecord {
  const out: AnyRecord = {
    id: String(collection.slug), handle: String(collection.slug), title: String(collection.title),
    description: String(collection.body ?? collection.excerpt ?? ""),
    image: collection.cover_image ?? null, products_count: collection.products_count ?? 0,
    url: `/collections/${collection.slug}`,
  };
  if (withProducts) {
    out.products = (store.listProducts({ collection: String(collection.slug), limit: 50 }) as ProductView[]).map((p) => shopifyProductJson(p, ""));
  }
  return out;
}

function parsePositiveQuantity(raw: unknown): number | null {
  const n = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
  if (!Number.isInteger(n) || n <= 0) return null;
  return n;
}

function parseNonNegativeQuantity(raw: unknown): number | null {
  const n = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
  if (!Number.isInteger(n) || n < 0) return null;
  return n;
}

const NOT_IMPLEMENTED_PREFIXES = [
  "/cart/checkout", "/api/checkout", "/api/customer/auth", "/api/customer/otp",
  "/api/customer/login", "/api/customer/register", "/admin", "/api/admin",
  "/api/webhooks", "/api/orders", "/api/reviews/upload",
  "/api/customer-chat", "/api/reviews",
];

/**
 * Page paths with no mock backend action: GET renders the theme page (via the
 * dev server page routes), any other method answers 404 JSON. "/checkout" and
 * "/order-confirmation" live here (not above) so their GET page still renders.
 */
const NOT_IMPLEMENTED_NON_GET_PREFIXES = ["/checkout", "/order-confirmation"];

export async function handleMockApi(
  req: IncomingMessage,
  res: ServerResponse,
  deps: {
    store: DemoStore;
    carts: CartStore;
    // Optional section renderer (wired by the serve command, which owns the
    // Liquid engine): renders one section by type with a caller-supplied
    // context. Used for Shopify-style `?section_id=` HTML responses.
    renderSection?: (sectionType: string, context: Record<string, unknown>) => Promise<string>;
  },
): Promise<boolean> {
  const { store, carts } = deps;
  const url = new URL(req.url ?? "/", "http://localhost");
  const pathname = url.pathname.replace(/\/+$/, "") || "/";
  const method = (req.method ?? "GET").toUpperCase();
  const query = url.searchParams;

  const readCart = (): CartState | undefined => {
    const id = parseCookies(req)[CART_COOKIE_NAME];
    return id ? carts.get(id) : undefined;
  };
  const ensureCart = (): CartState => {
    const existing = readCart();
    if (existing) return existing;
    const created = carts.create();
    setCartCookie(res, created.id);
    return created;
  };

  try {
    // --- Explicitly not implemented (answer JSON 404, do not fall through) ---
    if (NOT_IMPLEMENTED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`) || pathname.startsWith(p))) {
      // "/api/reviews" is only not-implemented for writes/uploads; reads fall through below.
      if (!(pathname === "/api/reviews" && method === "GET")) {
        notImplemented(res);
        return true;
      }
    }

    if (
      method !== "GET" &&
      NOT_IMPLEMENTED_NON_GET_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`))
    ) {
      notImplemented(res);
      return true;
    }

    // --- Health ---
    if (method === "GET" && pathname === "/api/health") {
      const shop = store.getShop();
      sendJson(res, 200, { ok: true, theme: shop.theme ?? null, mode: "theme-dev-mock" });
      return true;
    }

    // --- Favicon: tiny inline SVG so browsers don't log a 404 on every page
    // (the theme only emits a <link rel="icon"> when settings.favicon is set).
    if (method === "GET" && pathname === "/favicon.ico") {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" rx="4" fill="#2A3743"/><text x="8" y="12" font-size="10" font-family="sans-serif" font-weight="bold" fill="#FFFFFF" text-anchor="middle">O</text></svg>`;
      res.writeHead(200, {
        "Content-Type": "image/svg+xml",
        "Cache-Control": "public, max-age=86400",
        "Content-Length": Buffer.byteLength(svg),
      });
      res.end(svg);
      return true;
    }

    // --- Cart read (Shopify Ajax) ---
    if (method === "GET" && (pathname === "/cart.js" || pathname === "/cart.json" || pathname === "/api/cart")) {
      const cart = readCart() ?? { id: "", lines: [], note: null, attributes: {}, discountCode: null, wishlist: [] };
      sendJson(res, 200, buildCartJson(store, cart));
      return true;
    }

    // --- Cart add ---
    if (method === "POST" && (pathname === "/cart/add.js" || pathname === "/cart/add" || pathname === "/api/cart/add")) {
      const body = await readBody(req);
      const cart = ensureCart();
      const submitted: Array<{ id: unknown; quantity?: unknown; properties?: unknown }> = Array.isArray(body.items) && body.items.length > 0
        ? (body.items as Array<{ id: unknown; quantity?: unknown; properties?: unknown }>)
        : body.id != null
          ? [{ id: body.id, quantity: body.quantity, properties: body.properties }]
          : [];
      if (submitted.length === 0) {
        sendJson(res, 422, { status: 422, message: "Missing id (or items[])", description: "" });
        return true;
      }
      const added: CartLineState[] = [];
      for (const entry of submitted) {
        const qty = parsePositiveQuantity(entry.quantity ?? 1);
        if (qty == null) {
          sendError(res, 400, "Quantity must be a positive integer");
          return true;
        }
        const resolved = resolveLineId(store, entry.id);
        if (!resolved) {
          sendError(res, 404, "Product not found");
          return true;
        }
        const variantId = resolved.variant ? String(resolved.variant.id) : null;
        const props: Record<string, string> = {};
        const rawProps = (entry.properties ?? body.properties) as Record<string, unknown> | undefined;
        if (rawProps && typeof rawProps === "object") {
          for (const [k, v] of Object.entries(rawProps)) if (typeof v === "string" && v.trim()) props[k] = v.trim();
        }
        const existing = cart.lines.find((l) => l.productSlug === resolved.product.slug && l.variantId === variantId);
        if (existing) existing.quantity += qty;
        else cart.lines.push({ productSlug: resolved.product.slug, variantId, quantity: qty, properties: props });
        added.push({ productSlug: resolved.product.slug, variantId, quantity: qty, properties: props });
      }
      const full = buildCartJson(store, cart) as { items: AnyRecord[] };
      if (Array.isArray(body.items) && body.items.length > 0) {
        const keys = new Set(added.map(lineKey));
        sendJson(res, 200, { items: full.items.filter((it) => keys.has(String(it.key))) });
      } else {
        const key = lineKey(added[0]);
        sendJson(res, 200, full.items.find((it) => String(it.key) === key) ?? {});
      }
      return true;
    }

    // --- Cart change (POST, plus GET link form used by some themes) ---
    if ((method === "POST" && (pathname === "/cart/change.js" || pathname === "/cart/change" || pathname === "/api/cart/change")) ||
        (method === "GET" && pathname === "/cart/change")) {
      const body = method === "POST" ? await readBody(req) : {};
      const id = (body.id as string | undefined) ?? query.get("id") ?? undefined;
      const lineParam = body.line != null ? Number(body.line) : query.get("line") != null ? Number(query.get("line")) : undefined;
      const qtyRaw = body.quantity ?? query.get("quantity");
      const qty = parseNonNegativeQuantity(qtyRaw);
      if (qty == null) {
        sendJson(res, 422, { status: 422, message: "Missing or invalid quantity", description: "" });
        return true;
      }
      const cart = ensureCart();
      if (id) {
        const line = cart.lines.find((l) => lineKey(l) === id || l.productSlug === id);
        if (!line) {
          sendError(res, 404, "Product not found");
          return true;
        }
        if (qty === 0) cart.lines = cart.lines.filter((l) => l !== line);
        else line.quantity = qty;
      } else if (lineParam != null && Number.isInteger(lineParam) && lineParam >= 1) {
        const line = cart.lines[lineParam - 1];
        if (!line) {
          sendError(res, 404, "Product not found");
          return true;
        }
        if (qty === 0) cart.lines.splice(lineParam - 1, 1);
        else line.quantity = qty;
      } else {
        sendJson(res, 422, { status: 422, message: "Missing id or line", description: "" });
        return true;
      }
      sendJson(res, 200, buildCartJson(store, cart));
      return true;
    }

    // --- Cart update (many lines at once) ---
    if (method === "POST" && (pathname === "/cart/update.js" || pathname === "/cart/update" || pathname === "/api/cart/update")) {
      const body = await readBody(req);
      const cart = ensureCart();
      const updates = body.updates as Record<string, unknown> | unknown[] | undefined;
      if (updates && typeof updates === "object") {
        if (Array.isArray(updates)) {
          for (const [idx, raw] of updates.entries()) {
            const qty = parseNonNegativeQuantity(raw);
            if (qty == null) {
              sendError(res, 400, "Quantity must be a positive integer");
              return true;
            }
            const line = cart.lines[idx];
            if (!line) continue;
            if (qty === 0) cart.lines.splice(idx, 1);
            else line.quantity = qty;
          }
        } else {
          for (const [key, raw] of Object.entries(updates)) {
            const qty = parseNonNegativeQuantity(raw);
            if (qty == null) {
              sendError(res, 400, "Quantity must be a positive integer");
              return true;
            }
            const line = cart.lines.find((l) => lineKey(l) === key || l.productSlug === key);
            if (!line) continue;
            if (qty === 0) cart.lines = cart.lines.filter((l) => l !== line);
            else line.quantity = qty;
          }
        }
      }
      if (typeof body.note === "string") cart.note = body.note;
      if (body.attributes && typeof body.attributes === "object" && !Array.isArray(body.attributes)) {
        cart.attributes = { ...cart.attributes, ...(body.attributes as Record<string, string>) };
      }
      sendJson(res, 200, buildCartJson(store, cart));
      return true;
    }

    // --- Cart clear ---
    if (method === "POST" && (pathname === "/cart/clear.js" || pathname === "/cart/clear" || pathname === "/api/cart/clear")) {
      const cart = ensureCart();
      cart.lines = [];
      cart.discountCode = null;
      sendJson(res, 200, buildCartJson(store, cart));
      return true;
    }

    // --- Cart discount (stub: any code is recorded, 0 discount applied) ---
    if (method === "POST" && (pathname === "/cart/discount.js" || pathname === "/cart/discount" || pathname === "/api/cart/discount")) {
      const body = await readBody(req);
      const cart = ensureCart();
      const code = String(body.discount ?? body.code ?? "").trim();
      cart.discountCode = code || null;
      sendJson(res, 200, buildCartJson(store, cart));
      return true;
    }

    // --- Products list ---
    if (method === "GET" && pathname === "/products.json") {
      const collection = query.get("collection") || undefined;
      const sort = query.get("sort") || undefined;
      const limit = parseIntParam(query.get("limit"), 24, 1, 100);
      const page = parseIntParam(query.get("page"), 1, 1, 100000);
      const offset = (page - 1) * limit;
      let total = 0;
      let products: ProductView[];
      if (collection && collection !== "all") {
        const coll = store.getCollectionBySlug(collection) as AnyRecord | null;
        if (!coll) {
          sendError(res, 404, "Collection not found");
          return true;
        }
        products = store.listProducts({ collection, sort, limit, offset }) as ProductView[];
        total = Number(coll.products_count ?? products.length);
      } else {
        products = store.listProducts({ sort, limit, offset }) as ProductView[];
        // Empty-query LIKE search counts every product (SQL COUNT, not JS).
        total = store.searchProducts("", { limit: 1 }).total;
      }
      const shopName = String(store.getShop().name ?? "");
      sendJson(res, 200, {
        products: products.map((p) => shopifyProductJson(p, shopName)),
        total, page, limit, pages: Math.max(1, Math.ceil(total / limit)),
      });
      return true;
    }

    // --- Single product JSON ---
    const productMatch = /^\/products\/([^/]+)\.(json|js)$/.exec(pathname);
    if (method === "GET" && productMatch) {
      const product = store.getProductBySlug(decodeURIComponent(productMatch[1])) as ProductView | null;
      if (!product) {
        sendError(res, 404, "Product not found");
        return true;
      }
      sendJson(res, 200, shopifyProductJson(product, String(store.getShop().name ?? "")));
      return true;
    }

    // --- Collections ---
    if (method === "GET" && pathname === "/collections.json") {
      const collections = store.listCollections() as AnyRecord[];
      sendJson(res, 200, { collections: collections.map((c) => collectionJson(store, c, false)) });
      return true;
    }
    const collectionMatch = /^\/collections\/([^/]+)\.json$/.exec(pathname);
    if (method === "GET" && collectionMatch) {
      const collection = store.getCollectionBySlug(decodeURIComponent(collectionMatch[1])) as AnyRecord | null;
      if (!collection) {
        sendError(res, 404, "Collection not found");
        return true;
      }
      sendJson(res, 200, collectionJson(store, collection, true));
      return true;
    }

    // --- Predictive search ---
    // JSON form by default. With ?section_id=predictive-search the theme JS
    // (initPredictiveSearch) does `results.innerHTML = await res.text()`, so
    // it needs the section rendered as HTML, like production
    // (GET /search/suggest?section_id=... renders the section). The JSON
    // shape is unchanged for callers without section_id.
    if (method === "GET" && (pathname === "/search/suggest" || pathname === "/search/suggest.json")) {
      const q = (query.get("q") ?? "").trim();
      const sectionId = query.get("section_id") ?? "";
      const products = q ? store.searchProducts(q, { limit: 10 }).results as ProductView[] : [];
      const collections = q
        ? (store.listCollections() as AnyRecord[]).filter((c) => String(c.title).toLowerCase().includes(q.toLowerCase())).slice(0, 5)
        : [];
      const articles = q
        ? (store.listPosts() as AnyRecord[]).filter((p) => `${p.title ?? ""} ${p.excerpt ?? ""}`.toLowerCase().includes(q.toLowerCase())).slice(0, 5)
        : [];
      const resources = {
        queries: q ? [q] : [],
        collections: collections.map((c) => ({ title: c.title, url: `/collections/${c.slug}`, image: c.cover_image ?? null })),
        pages: [],
        articles: articles.map((p) => ({ title: p.title, url: `/blogs/${p.slug}`, image: p.cover_image ?? null })),
        products: products.map((p) => ({ id: p.slug, title: String(p.title), handle: p.slug, url: `/products/${p.slug}`, price: Number(p.effective_price ?? 0), featured_image: (p.images as string[])[0] ?? null })),
      };
      if (sectionId === "predictive-search" && deps.renderSection) {
        try {
          const html = await deps.renderSection("predictive-search", {
            predictive_search: { performed: q.length > 0, terms: q, resources },
          });
          sendHtml(res, 200, html);
        } catch (err) {
          sendError(res, 500, `Failed to render section "predictive-search": ${(err as Error).message}`);
        }
        return true;
      }
      sendJson(res, 200, {
        performed: q.length > 0, terms: q,
        resources: { ...resources, products: resources.products.slice(0, 5) },
      });
      return true;
    }

    // --- Full search ---
    if (method === "GET" && pathname === "/api/search") {
      const q = (query.get("q") ?? "").trim();
      const limit = parseIntParam(query.get("limit"), 24, 1, 100);
      const page = parseIntParam(query.get("page"), 1, 1, 100000);
      const offset = (page - 1) * limit;
      const { results, total } = q ? store.searchProducts(q, { limit, offset }) : { results: [], total: 0 };
      const articles = q
        ? (store.listPosts() as AnyRecord[]).filter((p) => `${p.title ?? ""} ${p.excerpt ?? ""} ${p.body ?? ""}`.toLowerCase().includes(q.toLowerCase()))
        : [];
      const collections = q
        ? (store.listCollections() as AnyRecord[]).filter((c) => `${c.title ?? ""} ${c.excerpt ?? ""}`.toLowerCase().includes(q.toLowerCase()))
        : [];
      sendJson(res, 200, {
        q, performed: q.length > 0, total: total + articles.length + collections.length, page, limit,
        products: { results, total },
        collections: collections.map((c) => ({ title: c.title, handle: c.slug, url: `/collections/${c.slug}` })),
        articles: articles.map((p) => ({ title: p.title, handle: p.slug, url: `/blogs/${p.slug}` })),
      });
      return true;
    }

    // --- Wishlist (in-memory, per cart id, no login) ---
    if (pathname === "/api/customer/wishlist") {
      const cart = ensureCart();
      if (method === "GET") {
        const items = cart.wishlist
          .map((slug) => store.getProductBySlug(slug) as ProductView | null)
          .filter((p): p is ProductView => p != null)
          .map((p) => ({ id: p.slug, productId: p.slug, handle: p.slug, title: String(p.title), url: `/products/${p.slug}`, price: Number(p.effective_price ?? 0), image: (p.images as string[])[0] ?? null }));
        sendJson(res, 200, { authenticated: false, items });
        return true;
      }
      if (method === "POST") {
        const body = await readBody(req);
        const action = body.action === "sync" ? "sync" : "toggle";
        if (action === "sync" && Array.isArray(body.items)) {
          cart.wishlist = (body.items as unknown[])
            .filter((x): x is string => typeof x === "string")
            .filter((slug) => store.getProductBySlug(slug) != null);
          sendJson(res, 200, { success: true, authenticated: false, items: [...cart.wishlist] });
          return true;
        }
        const productId = typeof body.productId === "string" ? body.productId : typeof body.product_id === "string" ? body.product_id : "";
        if (!productId) {
          sendJson(res, 200, { success: true, authenticated: false, items: [...cart.wishlist] });
          return true;
        }
        if (!store.getProductBySlug(productId)) {
          sendError(res, 404, "Product not found");
          return true;
        }
        const idx = cart.wishlist.indexOf(productId);
        if (idx === -1) cart.wishlist.push(productId);
        else cart.wishlist.splice(idx, 1);
        sendJson(res, 200, { success: true, authenticated: false, inWishlist: idx === -1, items: [...cart.wishlist] });
        return true;
      }
      return false;
    }

    // --- Recommendations (same-collection products, capped) ---
    // Shared shape for /recommendations/products and /api/cart/recommendations:
    // the cart drawer JS reads p.title, p.url, p.featured_image, p.price and
    // p.variants[0].id (quick-add) from it.
    const toRecommendationProduct = (p: ProductView) => ({
      id: p.slug, title: String(p.title), handle: p.slug,
      price: Number(p.effective_price ?? 0), compare_at_price: p.compare_at_price ?? null,
      featured_image: (p.images as string[])[0] ?? null, url: `/products/${p.slug}`,
      variants: (p.variants as Array<AnyRecord>).map((v) => ({ id: v.id, price: v.price, available: v.available })),
    });
    if (method === "GET" && (pathname === "/recommendations/products" || pathname === "/recommendations/products.json")) {
      const limit = parseIntParam(query.get("limit"), 4, 1, 10);
      const productId = query.get("product_id");
      const productIds = query.get("product_ids");
      if (productIds) {
        const ids = productIds.split(",").map((s) => s.trim()).filter(Boolean).slice(0, limit);
        const products = ids.map((id) => store.getProductBySlug(id) as ProductView | null).filter((p): p is ProductView => p != null);
        sendJson(res, 200, { products: products.map(toRecommendationProduct) });
        return true;
      }
      if (!productId) {
        sendJson(res, 200, { products: [] });
        return true;
      }
      const base = store.getProductBySlug(productId) as ProductView | null;
      if (!base) {
        sendError(res, 404, "Product not found");
        return true;
      }
      const collections = (base.collections as string[]) ?? [];
      let recs: ProductView[] = [];
      for (const slug of collections) {
        recs = (store.listProducts({ collection: slug, limit: limit + 1 }) as ProductView[]).filter((p) => p.slug !== base.slug);
        if (recs.length > 0) break;
      }
      if (recs.length === 0) recs = (store.listProducts({ limit: limit + 1 }) as ProductView[]).filter((p) => p.slug !== base.slug);
      sendJson(res, 200, {
        products: recs.slice(0, limit).map(toRecommendationProduct),
      });
      return true;
    }

    // --- Cart recommendations (what the cart drawer JS calls) ---
    // GET /api/cart/recommendations?ids=<cart product slugs> returns other
    // products from the same collections as the cart items (never the cart
    // items themselves), so the drawer can render cross-sells.
    if (method === "GET" && pathname === "/api/cart/recommendations") {
      const limit = parseIntParam(query.get("limit"), 4, 1, 10);
      const ids = (query.get("ids") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
      if (ids.length === 0) {
        sendJson(res, 200, { products: [] });
        return true;
      }
      let recs: ProductView[] = [];
      const base = store.getProductBySlug(ids[0]) as ProductView | null;
      if (base) {
        const collections = (base.collections as string[]) ?? [];
        for (const slug of collections) {
          recs = (store.listProducts({ collection: slug, limit: limit + ids.length }) as ProductView[]).filter((p) => !ids.includes(p.slug));
          if (recs.length > 0) break;
        }
      }
      if (recs.length === 0) recs = (store.listProducts({ limit: limit + ids.length }) as ProductView[]).filter((p) => !ids.includes(p.slug));
      sendJson(res, 200, { products: recs.slice(0, limit).map(toRecommendationProduct) });
      return true;
    }

    // --- Cart product lookup by ids ---
    if (method === "GET" && pathname === "/api/cart/products") {
      const ids = (query.get("ids") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
      const shopName = String(store.getShop().name ?? "");
      const products = ids
        .map((id) => {
          const resolved = resolveLineId(store, id);
          return resolved ? shopifyProductJson(resolved.product, shopName) : null;
        })
        .filter((p): p is AnyRecord => p != null);
      sendJson(res, 200, { products });
      return true;
    }

    // --- Coupons (stub: demo package has no coupons) ---
    if (method === "GET" && pathname === "/api/cart/coupons") {
      sendJson(res, 200, { coupons: [] });
      return true;
    }

    // --- Provinces (stub: no province data in the demo package) ---
    if (method === "GET" && pathname === "/api/provinces") {
      sendJson(res, 200, { provinces: [] });
      return true;
    }

    return false;
  } catch (err) {
    // Unknown product/variant ids are handled with 404 above; anything reaching
    // here is a genuine server fault, reported as JSON, never as a bare crash.
    if (!res.writableEnded) sendError(res, 500, "Internal error");
    return true;
  }
}
