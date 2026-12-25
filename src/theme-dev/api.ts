/**
 * Mock storefront API for the theme dev server (W1 serves pages/static files,
 * this module answers the JSON/cart/search endpoints). Response shapes mirror
 * the production routes in src/routes/public/{shopifyCart,cart,products,
 * search,customerWishlist}.ts, simplified for a demo store with no auth,
 * no checkout and no real discounts.
 *
 * CONTRACT SIMULATOR, not a backend copy: every storefront endpoint the
 * theme JS can call exists here and answers 200 when the request format is
 * right (400 when it is wrong), with the same response shape production
 * returns — so theme code that works against this mock works on production.
 * What is NOT done here, deliberately: real payment, inventory deduction,
 * email, review approval, customer OTP/login auth, admin, webhooks. Fake
 * orders are kept in a process-local Map (never persisted); carts live in
 * RAM; submitted reviews are stored with status "pending".
 *
 * Limits (documented stubs): /cart/discount.js accepts any code and records
 * it, but applies a 0 discount; /api/cart/coupons is always empty;
 * /api/provinces is always an empty list (no province data in the demo
 * package); checkout/payment/fulfillment data is fake (flat 30.000₫ delivery
 * fee, COD + bank transfer, a fixed province/store list); customer-chat
 * answers with a canned reply (no AI agent); uploads are accepted and
 * answered with a fake URL (no file is stored). OTP/auth endpoints stay 404
 * by design.
 *
 * Money: cart prices are integer VND (as in production buildCartObject);
 * /products/:slug.json prices are integer cents (price * 100, as in
 * production), matching Shopify's Ajax product JSON.
 */
import { handleBooking } from "./bookings.js";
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

function unwrapMf(raw: unknown): AnyRecord | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as AnyRecord;
  return obj.value && typeof obj.value === "object" ? (obj.value as AnyRecord) : obj;
}

const SERVER_BOOT_MS = Date.now();

export function extractFlashSaleEntry(product: ProductView): AnyRecord | null {
  const mf = (product.metafields ?? {}) as AnyRecord;
  const fsNs = (mf.flash_sale ?? mf["flash-sale"] ?? {}) as AnyRecord;
  const flatFs = ((product.flat as AnyRecord | undefined)?.flash_sale ?? null) as unknown;
  const raw = unwrapMf(fsNs.campaign ?? fsNs.item ?? flatFs);
  if (!raw || raw.enabled === false) return null;

  const origPrice = Number(product.variants?.[0]?.compare_at_price ?? product.variants?.[0]?.price ?? product.compare_at_price ?? product.price ?? 0);
  if (!Number.isFinite(origPrice) || origPrice <= 0) return null;

  let flashPrice = Number(raw.flashPrice ?? raw.flash_price ?? 0);
  if (!Number.isFinite(flashPrice) || flashPrice <= 0) {
    const pct = Number(raw.discountPercent ?? raw.discount_percent ?? 0);
    if (Number.isFinite(pct) && pct > 0 && pct < 100) {
      flashPrice = Math.max(1000, Math.round((origPrice * (100 - pct)) / 100 / 1000) * 1000);
    }
  }
  if (!Number.isFinite(flashPrice) || flashPrice <= 0 || flashPrice >= origPrice) return null;

  let endsAtMs = typeof raw.endsAt === "string" ? Date.parse(raw.endsAt) : NaN;
  if (!Number.isFinite(endsAtMs)) {
    const offsetHours = Number(raw.endsAtOffsetHours ?? raw.durationHours ?? 12);
    endsAtMs = SERVER_BOOT_MS + Math.max(1, offsetHours) * 3600_000;
  }
  if (endsAtMs <= Date.now()) return null;

  const remainingSeconds = Math.max(0, Math.floor((endsAtMs - Date.now()) / 1000));
  const discountPercent = Math.max(1, Math.round(((origPrice - flashPrice) / origPrice) * 100));
  const quantityLimit = Math.max(0, Number(raw.quantityLimit ?? raw.quantity_limit ?? 0));
  const soldQuantity = Math.max(0, Number(raw.soldQuantity ?? raw.sold_quantity ?? 0));
  const remainingQuantity = quantityLimit > 0 ? Math.max(0, quantityLimit - soldQuantity) : 0;
  const ratio = flashPrice / origPrice;

  const variants = (Array.isArray(product.variants) ? product.variants : []).map((v) => {
    const vOrig = Number(v.compare_at_price ?? v.price ?? origPrice);
    const vFlash = Math.max(1000, Math.round((vOrig * ratio) / 1000) * 1000);
    return { id: String(v.id), price: vOrig, salePrice: vFlash };
  });

  return {
    id: product.slug,
    price: origPrice,
    salePrice: flashPrice,
    isFlashSale: true,
    badge: {
      campaignId: String(raw.campaignId ?? `fs-${product.slug}`),
      campaignName: String(raw.campaignName ?? raw.name ?? "Flash Sale"),
      flashPrice,
      originalPrice: origPrice,
      discountPercent,
      endsAt: new Date(endsAtMs).toISOString(),
      remainingSeconds,
      quantityLimit,
      soldQuantity,
      remainingQuantity,
    },
    variants,
  };
}

interface GiftOfferTier {
  quantity: number;
  price: number;
  compareAtPrice?: number;
  title?: string;
  badge?: string;
  gift?: {
    title?: string;
    productCount: number;
    selectionType: "all" | "one";
    handles: string[];
  };
  freeShipping?: boolean;
}

function extractProductOffers(product: ProductView): GiftOfferTier[] {
  const mf = (product.metafields ?? {}) as AnyRecord;
  const gpNs = (mf.gift_product ?? mf["gift-product"] ?? {}) as AnyRecord;
  const tiers: GiftOfferTier[] = [];
  for (const [k, rawVal] of Object.entries(gpNs)) {
    if (!/^tier_\d+$/.test(k)) continue;
    const v = unwrapMf(rawVal);
    if (!v) continue;
    const quantity = Number(v.quantity ?? k.slice(5));
    const price = Number(v.price ?? 0);
    if (!Number.isFinite(quantity) || quantity < 1 || !Number.isFinite(price) || price < 0) continue;
    const giftRaw = v.gift && typeof v.gift === "object" ? (v.gift as AnyRecord) : null;
    const handles = giftRaw && Array.isArray(giftRaw.handles) ? giftRaw.handles.map(String).filter(Boolean) : [];
    tiers.push({
      quantity,
      price,
      compareAtPrice: v.compareAtPrice != null ? Number(v.compareAtPrice) : v.compare_at_price != null ? Number(v.compare_at_price) : undefined,
      title: typeof v.title === "string" ? v.title : undefined,
      badge: typeof v.badge === "string" ? v.badge : undefined,
      freeShipping: Boolean(v.freeShipping ?? v.free_shipping),
      gift: handles.length > 0 ? {
        title: typeof giftRaw?.title === "string" ? giftRaw.title : undefined,
        productCount: Math.max(1, Number(giftRaw?.productCount ?? giftRaw?.product_count ?? 1)),
        selectionType: (giftRaw?.selectionType ?? giftRaw?.type) === "one" ? "one" : "all",
        handles,
      } : undefined,
    });
  }
  tiers.sort((a, b) => a.quantity - b.quantity);
  return tiers;
}

function extractProductDigitalConfig(product: ProductView): { enabled: boolean; filename: string; licensePrefix: string | null } | null {
  const mf = (product.metafields ?? {}) as AnyRecord;
  const ddNs = (mf.digital_downloads ?? mf["digital-downloads"] ?? {}) as AnyRecord;
  const fileCfg = unwrapMf(ddNs.file_config);
  const keyCfg = unwrapMf(ddNs.key_config);
  const hasFile = Boolean(fileCfg && fileCfg.enabled !== false);
  const hasKey = Boolean(keyCfg && keyCfg.enabled !== false);
  if (!hasFile && !hasKey) return null;
  const prefix = typeof fileCfg?.licenseKeyPrefix === "string"
    ? fileCfg.licenseKeyPrefix
    : typeof keyCfg?.prefix === "string"
      ? keyCfg.prefix
      : hasKey ? "KEY-" : null;
  return {
    enabled: true,
    filename: String(fileCfg?.filename ?? `${product.slug}.pdf`),
    licensePrefix: prefix,
  };
}

function effectivePrice(product: ProductView, variant: AnyRecord | null): { unit: number; compareAt: number | null } {
  const fs = extractFlashSaleEntry(product);
  if (fs) {
    if (variant && Array.isArray(fs.variants)) {
      const fv = (fs.variants as AnyRecord[]).find((x) => String(x.id) === String(variant.id));
      if (fv) return { unit: Number(fv.salePrice ?? fv.price), compareAt: Number(fv.price) };
    }
    return { unit: Number(fs.salePrice ?? fs.price), compareAt: Number(fs.price) };
  }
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
  const eligibleGifts: AnyRecord[] = [];
  const seenGiftHandles = new Set<string>();
  let totalDiscount = 0;

  for (const [index, line] of cart.lines.entries()) {
    const product = store.getProductBySlug(line.productSlug) as ProductView | null;
    if (!product) continue;
    const variant = line.variantId ? (product.variants.find((v) => String(v.id) === line.variantId) ?? null) : (product.variants[0] ?? null);
    if (line.variantId && !variant) continue;
    const isGift = line.properties?._is_gift === "true";
    const { unit } = effectivePrice(product, variant);
    const origLinePrice = unit * line.quantity;

    let finalUnit = unit;
    let finalLinePrice = origLinePrice;
    let lineOriginalTotal = origLinePrice;
    const discounts: AnyRecord[] = [];

    if (isGift) {
      finalUnit = 0;
      finalLinePrice = 0;
      if (origLinePrice > 0) {
        discounts.push({ title: "Free Gift", amount: origLinePrice });
        totalDiscount += origLinePrice;
      }
      seenGiftHandles.add(product.slug);
    } else {
      const tiers = extractProductOffers(product);
      const matchedTier = tiers.find((t) => t.quantity === line.quantity);
      if (matchedTier) {
        finalLinePrice = matchedTier.price;
        finalUnit = Math.round(matchedTier.price / Math.max(1, line.quantity));
        if (matchedTier.compareAtPrice && matchedTier.compareAtPrice > finalLinePrice) {
          lineOriginalTotal = matchedTier.compareAtPrice;
        }
        if (lineOriginalTotal > finalLinePrice) {
          const amt = lineOriginalTotal - finalLinePrice;
          discounts.push({ title: matchedTier.title || matchedTier.badge || "Bundle", amount: amt });
          totalDiscount += amt;
        }
      }
      // Track eligible gifts from PDP gift_product offer tiers or custom.giftproduct metafield
      if (matchedTier?.gift) {
        const chosen = line.properties?._selected_gift;
        const handles = matchedTier.gift.selectionType === "one"
          ? [chosen && matchedTier.gift.handles.includes(chosen) ? chosen : matchedTier.gift.handles[0]].filter(Boolean)
          : matchedTier.gift.handles;
        for (const h of handles) {
          const gp = store.getProductBySlug(h) as ProductView | null;
          if (!gp) continue;
          eligibleGifts.push({
            rule_id: `${product.slug}:tier_${matchedTier.quantity}:${h}`,
            rule_name: matchedTier.title || matchedTier.gift.title || "Complimentary Gift",
            gift_product_id: gp.slug,
            gift_product_handle: gp.slug,
            gift_product_title: String(gp.title ?? gp.name ?? h),
            quantity: matchedTier.gift.productCount,
          });
        }
      }
      const rawCustomGift = unwrapMf(((product.metafields ?? {}) as AnyRecord).custom?.giftproduct);
      const customGiftHandle = typeof rawCustomGift === "string"
        ? rawCustomGift
        : typeof ((product.metafields ?? {}) as AnyRecord).custom?.giftproduct === "object"
          ? String((((product.metafields ?? {}) as AnyRecord).custom?.giftproduct as AnyRecord).value ?? "")
          : "";
      if (customGiftHandle) {
        const gp = store.getProductBySlug(customGiftHandle) as ProductView | null;
        if (gp) {
          eligibleGifts.push({
            rule_id: `${product.slug}:gift:${gp.slug}`,
            rule_name: `Free gift with ${String(product.title ?? product.name)}`,
            gift_product_id: gp.slug,
            gift_product_handle: gp.slug,
            gift_product_title: String(gp.title ?? gp.name ?? gp.slug),
            quantity: 1,
          });
        }
      }
    }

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
      line_price: finalLinePrice, original_line_price: lineOriginalTotal,
      final_line_price: finalLinePrice, final_price: finalUnit,
      title: variantTitle ? `${product.title} - ${variantTitle}` : String(product.title),
      title_en: product.name_en ? (variantTitle ? `${product.name_en} - ${variantTitle}` : String(product.name_en)) : null,
      product_title: String(product.title), product_title_en: product.name_en ?? null,
      name_en: product.name_en ?? null, variant_title: variantTitle,
      sku: variant ? (variant.sku ?? product.sku ?? null) : (product.sku ?? null),
      vendor: product.vendor ?? null, url: `/products/${product.slug}`,
      url_to_remove: `/cart/change?id=${encodeURIComponent(key)}&quantity=0`,
      image, featured_image: image,
      product: { id: product.slug, title: String(product.title), name_en: product.name_en ?? null, handle: product.slug, url: `/products/${product.slug}`, vendor: product.vendor ?? null, has_only_default_variant: product.variants.length <= 1 },
      variant: variant ? { id: String(variant.id), available: Boolean(variant.available), price: finalUnit, compare_at_price: lineOriginalTotal > finalLinePrice ? unit : null, quantity_rule: { min: 1, max: null, increment: 1 }, quantity_price_breaks: [] } : null,
      options_with_values: optionsWithValues, requires_shipping: !extractProductDigitalConfig(product), taxable: false,
      properties: line.properties ?? {}, discounts, line_level_discount_allocations: [],
      selling_plan_allocation: null, unit_price: null, unit_price_measurement: null,
      is_gift: isGift, instructions: { can_update_quantity: !isGift, can_remove: !isGift },
    });
  }
  const finalSubtotal = items.reduce((sum, it) => sum + Number(it.final_line_price ?? 0), 0);
  const origSubtotal = items.reduce((sum, it) => sum + Number(it.original_line_price ?? it.line_price ?? 0), 0);
  return {
    token: cart.id, items, item_count: items.reduce((sum, it) => sum + Number(it.quantity ?? 0), 0),
    total_price: Math.max(0, finalSubtotal),
    items_subtotal_price: finalSubtotal, original_total_price: origSubtotal, total_discount: totalDiscount,
    currency: "VND", note: cart.note, attributes: cart.attributes,
    coupon_code: cart.discountCode, requires_shipping: items.some((it) => it.requires_shipping !== false),
    cart_level_discount_applications: [], cross_sells: [], upsells: [],
    eligible_gifts: eligibleGifts.filter((g) => !seenGiftHandles.has(String(g.gift_product_handle))),
  };
}

/** Collection slug out of a product view's `collections` entry: the view
 * carries light collection OBJECTS (Shopify shape), older callers passed
 * plain slugs — accept both. */
function collectionSlug(c: unknown): string {
  if (typeof c === "string") return c;
  if (c && typeof c === "object") return String((c as AnyRecord).handle ?? (c as AnyRecord).slug ?? "");
  return "";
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
    id: product.slug, title: String(product.title), name_en: product.name_en ?? null, handle: product.slug,
    description: String(product.description ?? ""), vendor: shopName,
    type: Array.isArray(product.collections) && product.collections.length > 0 ? collectionSlug(product.collections[0]) : "",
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
  "/api/customer/auth", "/api/customer/otp",
  "/api/customer/login", "/api/customer/register", "/admin", "/api/admin",
  "/api/webhooks", "/api/orders",
];

/* ------------------------------------------------------------------ */
/* Fake orders (contract stub): created by POST /cart/checkout, kept   */
/* in a process-local Map so /order-confirmation/:code and the fake     */
/* customer.orders drop can render them. Never persisted, no stock,    */
/* no payment — the order is a receipt for the theme to render.        */
/* ------------------------------------------------------------------ */

const mockOrders = new Map<string, AnyRecord>();

function makeMockOrderCode(): string {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let suffix = "";
  for (let i = 0; i < 6; i++) suffix += chars[crypto.randomInt(chars.length)];
  return `MOCK${suffix}`;
}

export function getMockOrder(code: string): AnyRecord | undefined {
  return mockOrders.get(code);
}

export function listMockOrders(): AnyRecord[] {
  return [...mockOrders.values()];
}

/** Fake checkout data: flat delivery fee, payment methods, provinces, pickup stores. */
export const MOCK_DELIVERY_FEE = 30000;
export const MOCK_PAYMENT_METHODS = [
  { method: "cod", title: "Cash on Delivery", description: "Pay when your order arrives.", icon: null, public_config: {} },
  {
    method: "sepay",
    title: "Bank Transfer QR (SePay)",
    description: "Scan QR code for automatic payment confirmation.",
    icon: null,
    public_config: {
      bankName: "Techcombank",
      bankCode: "Techcombank",
      accountHolder: "DAO THANH HIEU",
      accountNumber: "7075100798",
    },
  },
];
function mockProvinces(country: string | null): string[] {
  const name = (country ?? "").trim().toLowerCase();
  return ["", "vn", "vietnam", "viet nam", "việt nam"].includes(name) ? MOCK_PROVINCES : [];
}

export const MOCK_PROVINCES = [
  "Ho Chi Minh City", "Ha Noi", "Da Nang", "Can Tho", "Hai Phong",
  "Binh Duong", "Dong Nai", "Khanh Hoa", "Lam Dong", "Quang Ninh",
];
export const MOCK_PICKUP_STORES = [
  { id: "store-1", name: "Flagship Showroom", address: "123 Demo Street, District 1, Ho Chi Minh City" },
];

function buildMockQrSvgDataUri(seed: string): string {
  // Deterministic crisp finder-grid QR pattern SVG for local offline preview (no network needed).
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const size = 21;
  const cells: string[] = [];
  const inFinder = (r: number, c: number) =>
    (r < 7 && c < 7) || (r < 7 && c >= size - 7) || (r >= size - 7 && c < 7);
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      let dark = false;
      if (inFinder(r, c)) {
        const lr = r < 7 ? r : r - (size - 7);
        const lc = c < 7 ? c : c - (size - 7);
        dark = lr === 0 || lr === 6 || lc === 0 || lc === 6 || (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4);
      } else {
        dark = (((h >>> ((r * 3 + c) % 24)) ^ (r * 7 + c * 13)) & 1) === 1;
      }
      if (dark) cells.push(`<rect x="${c + 2}" y="${r + 2}" width="1" height="1"/>`);
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 25 25" shape-rendering="crispEdges"><rect width="25" height="25" fill="#ffffff"/><g fill="#111111">${cells.join("")}</g></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function buildMockPaymentInstructions(orderCode: string, paymentMethod: string, amount: number): {
  structured: AnyRecord | null;
  html: string;
} {
  const method = String(paymentMethod || "cod").trim().toLowerCase();
  if (method !== "sepay") {
    return { structured: null, html: "" };
  }
  const bankName = "Techcombank";
  const accountNumber = "7075100798";
  const accountName = "DAO THANH HIEU";
  const transferContent = orderCode || "ORDER";
  const qrUrl = `https://qr.sepay.vn/img?acc=${encodeURIComponent(accountNumber)}&bank=${encodeURIComponent(bankName)}&amount=${Math.max(0, Math.round(Number(amount || 0)))}&des=${encodeURIComponent(transferContent)}`;
  const structured: AnyRecord = {
    method,
    is_sepay: true,
    bank_name: bankName,
    account_number: accountNumber,
    account_name: accountName,
    transfer_content: transferContent,
    amount,
    qr_url: qrUrl,
  };
  const formattedAmt = `${Math.round(Number(amount || 0)).toLocaleString("vi-VN")} ₫`;
  const html = `<div data-payment-qr-box><img src="${qrUrl}" alt="Payment QR" width="180" height="180"><p><strong>${bankName}</strong> · ${accountNumber} · ${accountName}</p><p>Amount: <strong>${formattedAmt}</strong> · Note: <code>${transferContent}</code></p></div>`;
  return { structured, html };
}

function isValidEmail(value: unknown): value is string {
  return typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

/** File names sent in a multipart/form-data body (upload stubs only check presence). */
async function readMultipartFilenames(req: IncomingMessage): Promise<string[]> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const raw = Buffer.concat(chunks).toString("utf8");
  const names: string[] = [];
  for (const m of raw.matchAll(/filename="([^"]+)"/g)) {
    if (m[1]) names.push(m[1]);
  }
  return names;
}

/** Tiny transparent PNG data URI used as the fake URL for accepted uploads (no file is stored). */
const FAKE_UPLOAD_URL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=";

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
    // Optional cart-page section renderer (wired by serve): renders the cart
    // template's main section with the current cart, for Shopify-style
    // `sections=main` on cart reads/mutations. Theme JS (plugin-cart
    // renderCartPage) swaps [data-cart-page-root] from `sections.main`.
    renderCartMainSection?: () => Promise<string | null>;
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
  // Attach `sections: { main: <html> }` when the caller asked for it
  // (?sections=main on GET, { sections: "main" } in mutation bodies) —
  // the production cart contract base-core/plugin-cart rely on to
  // re-render the cart page after a qty change.
  const withCartSections = async (cartJson: AnyRecord, requested: unknown): Promise<AnyRecord> => {
    const ids = typeof requested === "string" ? requested.split(",").map((v) => v.trim()).filter(Boolean) : [];
    if (!ids.includes("main") || !deps.renderCartMainSection) return cartJson;
    try {
      const html = await deps.renderCartMainSection();
      if (html) return { ...cartJson, sections: { main: html } };
    } catch {
      // Section render failure must not fail the cart call itself.
    }
    return cartJson;
  };

  const ensureCart = (): CartState => {
    const existing = readCart();
    if (existing) return existing;
    const created = carts.create();
    setCartCookie(res, created.id);
    return created;
  };

  try {
    const pollMatch = method === "GET" && pathname.match(/^\/api\/orders\/([^/]+)\/payment-status$/);
    if (pollMatch) {
      const code = decodeURIComponent(pollMatch[1] ?? "");
      const ord = mockOrders.get(code);
      if (!ord) {
        sendError(res, 404, "Order not found");
        return true;
      }
      const createdMs = Date.parse(String(ord.created_at ?? "")) || Date.now();
      const elapsed = Math.max(0, Math.floor((Date.now() - createdMs) / 1000));
      const remaining = Math.max(0, 600 - elapsed);
      const paid = String(ord.financial_status ?? "") === "paid";
      sendJson(res, 200, {
        orderId: String(ord.orderId ?? code),
        orderCode: String(ord.order_code ?? code),
        paymentMethod: String(ord.payment_method ?? "cod"),
        paymentStatus: paid ? "paid" : "unpaid",
        status: paid ? "confirmed" : "pending",
        paid,
        expired: !paid && remaining === 0,
        remainingSecs: remaining,
      });
      return true;
    }

    // --- Explicitly not implemented (answer JSON 404, do not fall through) ---
    // Auth/OTP, admin, webhooks and the order API stay unimplemented by
    // design (see the module doc): no real auth or order management here.
    if (NOT_IMPLEMENTED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
      notImplemented(res);
      return true;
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
      sendJson(res, 200, await withCartSections(buildCartJson(store, cart), query.get("sections")));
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
        const existing = cart.lines.find(
          (l) => l.productSlug === resolved.product.slug && l.variantId === variantId && (l.properties?._is_gift === "true") === (props._is_gift === "true"),
        );
        if (existing) {
          existing.quantity += qty;
          Object.assign(existing.properties, props);
        } else {
          cart.lines.push({ productSlug: resolved.product.slug, variantId, quantity: qty, properties: props });
        }
        added.push({ productSlug: resolved.product.slug, variantId, quantity: qty, properties: props });
        // Auto-sync free gift line when an active gift_product tier matches & selects a gift
        if (props._is_gift !== "true") {
          const updatedQty = existing ? existing.quantity : qty;
          const tier = extractProductOffers(resolved.product).find((t) => t.quantity === updatedQty);
          if (tier?.gift?.handles?.length) {
            const giftHandles = tier.gift.selectionType === "one"
              ? [props._selected_gift && tier.gift.handles.includes(props._selected_gift) ? props._selected_gift : tier.gift.handles[0]]
              : tier.gift.handles;
            const parentKey = lineKey({ productSlug: resolved.product.slug, variantId, quantity: updatedQty, properties: props });
            for (const gh of giftHandles) {
              const gp = store.getProductBySlug(gh) as ProductView | null;
              if (!gp) continue;
              const already = cart.lines.find((l) => l.productSlug === gp.slug && l.properties?._is_gift === "true" && l.properties?._gift_for === parentKey);
              if (!already) {
                cart.lines.push({
                  productSlug: gp.slug,
                  variantId: gp.variants?.[0] ? String(gp.variants[0].id) : null,
                  quantity: tier.gift.productCount,
                  properties: { _is_gift: "true", _gift_for: parentKey },
                });
              }
            }
          }
        }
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
      sendJson(res, 200, await withCartSections(buildCartJson(store, cart), body.sections ?? query.get("sections")));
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
      sendJson(res, 200, await withCartSections(buildCartJson(store, cart), body.sections ?? query.get("sections")));
      return true;
    }

    // --- Cart clear ---
    if (method === "POST" && (pathname === "/cart/clear.js" || pathname === "/cart/clear" || pathname === "/api/cart/clear")) {
      const body = await readBody(req).catch(() => ({}));
      const cart = ensureCart();
      cart.lines = [];
      cart.discountCode = null;
      sendJson(res, 200, await withCartSections(buildCartJson(store, cart), body.sections ?? query.get("sections")));
      return true;
    }

    // --- Cart discount (stub: any code is recorded, 0 discount applied) ---
    if (method === "POST" && (pathname === "/cart/discount.js" || pathname === "/cart/discount" || pathname === "/api/cart/discount")) {
      const body = await readBody(req);
      const cart = ensureCart();
      const code = String(body.discount ?? body.code ?? "").trim();
      cart.discountCode = code || null;
      sendJson(res, 200, await withCartSections(buildCartJson(store, cart), body.sections ?? query.get("sections")));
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
        articles: articles.map((p) => ({ title: p.title, url: String(p.url ?? `/blogs/${p.slug}`), image: p.cover_image ?? null })),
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

    // --- Wishlist (in-memory, per cart id, requires customer_logged_in=1 preview cookie) ---
    if (pathname === "/api/customer/wishlist") {
      const hasHint = String(req.headers.cookie || "")
        .split(";")
        .some((c) => c.trim() === "customer_logged_in=1");
      if (!hasHint) {
        sendJson(res, 401, { authenticated: false, error: "Authentication required", items: [] });
        return true;
      }
      const cart = ensureCart();
      if (method === "GET") {
        sendJson(res, 200, { authenticated: true, items: [...cart.wishlist] });
        return true;
      }
      if (method === "POST") {
        const body = await readBody(req);
        const action = body.action === "sync" ? "sync" : "toggle";
        if (action === "sync" && Array.isArray(body.items)) {
          cart.wishlist = (body.items as unknown[])
            .filter((x): x is string => typeof x === "string")
            .filter((slug) => store.getProductBySlug(slug) != null);
          sendJson(res, 200, { success: true, authenticated: true, items: [...cart.wishlist] });
          return true;
        }
        const productId = typeof body.productId === "string" ? body.productId : typeof body.product_id === "string" ? body.product_id : "";
        if (!productId) {
          sendJson(res, 200, { success: true, authenticated: true, items: [...cart.wishlist] });
          return true;
        }
        if (!store.getProductBySlug(productId)) {
          sendError(res, 404, "Product not found");
          return true;
        }
        const idx = cart.wishlist.indexOf(productId);
        if (idx === -1) cart.wishlist.push(productId);
        else cart.wishlist.splice(idx, 1);
        sendJson(res, 200, { success: true, authenticated: true, inWishlist: idx === -1, items: [...cart.wishlist] });
        return true;
      }
      return false;
    }

    // --- Recommendations (same-collection products, capped) ---
    // Shared shape for /recommendations/products and /api/cart/recommendations:
    // the cart drawer JS reads p.title, p.url, p.featured_image, p.price and
    // p.variants[0].id (quick-add) from it.
    const toRecommendationProduct = (p: ProductView) => ({
      id: p.slug, title: String(p.title), name_en: p.name_en ?? null, handle: p.slug,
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
      const collections = ((base.collections as unknown[]) ?? []).map(collectionSlug).filter(Boolean);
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
        const collections = ((base.collections as unknown[]) ?? []).map(collectionSlug).filter(Boolean);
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

    // --- Provinces: Vietnam only, like the web-base backend ---
    if (method === "GET" && pathname === "/api/provinces") {
      sendJson(res, 200, { provinces: mockProvinces(query.get("country")) });
      return true;
    }

    // --- Checkout support data (fake lists, no real fees) ---
    if (method === "GET" && pathname === "/api/cart/payment-methods") {
      sendJson(res, 200, { methods: MOCK_PAYMENT_METHODS });
      return true;
    }
    if (method === "GET" && pathname === "/api/cart/fulfillment-methods") {
      sendJson(res, 200, { methods: ["delivery", "pickup"], provinces: mockProvinces(query.get("country")), stores: MOCK_PICKUP_STORES });
      return true;
    }
    if (method === "GET" && pathname === "/api/cart/shipping-preview") {
      const fulfillmentMethod = query.get("fulfillmentMethod") ?? "delivery";
      const province = (query.get("province") ?? "").trim();
      const subtotal = Number(query.get("subtotal") ?? 0);
      const shippingFee = fulfillmentMethod === "delivery" && province ? MOCK_DELIVERY_FEE : 0;
      sendJson(res, 200, { shippingFee, subtotal: Number.isFinite(subtotal) ? subtotal : 0, fulfillmentMethod, province });
      return true;
    }
    if (method === "POST" && pathname === "/api/cart/apply-coupon") {
      const body = await readBody(req);
      const code = String(body.code ?? "").trim();
      if (!code) {
        sendError(res, 400, "Coupon code is required");
        return true;
      }
      // The demo package has no coupons: any code is rejected with the
      // production error shape, so the theme shows "Invalid coupon code."
      sendJson(res, 200, { ok: false, error: "Invalid coupon code." });
      return true;
    }
    if (method === "GET" && pathname === "/api/address-autocomplete") {
      const input = (query.get("input") ?? "").trim();
      if (input.length < 2) {
        sendJson(res, 200, { predictions: [] });
        return true;
      }
      const predictions = MOCK_PROVINCES.slice(0, 3).map((province) => ({
        description: `${input}, District 1, ${province}`,
        compound: { province },
      }));
      sendJson(res, 200, { predictions });
      return true;
    }

    // --- Booking plugins (hotel / restaurant), see theme-dev/bookings.ts ---
    const booking = /^\/api\/public\/bookings\/(hotel|restaurant)(\/availability)?$/.exec(pathname);
    if (booking && method === (booking[2] ? "GET" : "POST")) {
      const input = booking[2] ? Object.fromEntries(query) : await readBody(req);
      const metaobjects = (store.getShop().metaobjects ?? {}) as Record<string, unknown>;
      const result = handleBooking(booking[2] ? "availability" : "book", booking[1] as "hotel" | "restaurant", input, metaobjects);
      sendJson(res, result.status, result.body);
      return true;
    }

    // --- Language switcher (POST /localization), same cookies and redirect as web-base ---
    if (method === "POST" && pathname === "/localization") {
      const body = await readBody(req);
      const locale = String(body.locale_code ?? body.locale ?? "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 12) || "vi";
      const returnTo = String(body.return_to ?? "");
      // Local paths only: "//host" and "/\\host" would leave the preview.
      const back = /^\/(?![\/\\])[^\s]*$/.test(returnTo) ? returnTo : "/";
      res.writeHead(303, {
        Location: back,
        "Set-Cookie": ["locale", "lang"].map((name) => `${name}=${locale}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax`),
      });
      res.end();
      return true;
    }

    // --- Contact / newsletter (POST /contact) ---
    if (method === "POST" && pathname === "/contact") {
      const body = await readBody(req);
      // Shopify-style {% form 'contact' %} posts contact[email]; plain
      // forms post email. Accept both (and contact[email] wins).
      const email = String(body["contact[email]"] ?? body.email ?? "").trim();
      if (!isValidEmail(email)) {
        sendError(res, 400, "A valid email address is required");
        return true;
      }
      // Lead storage is intentionally skipped (no CRM here); the contract is
      // just "valid email -> 200". Plain form posts get the production-style
      // redirect so {% form %} sees form.posted_successfully.
      const acceptsJson = String(req.headers.accept ?? "").includes("application/json");
      if (acceptsJson) {
        sendJson(res, 200, { ok: true, message: "Thank you for subscribing!" });
        return true;
      }
      let back = "/contact";
      try {
        const refUrl = new URL(String(req.headers.referer ?? "/contact"), "http://localhost");
        back = refUrl.pathname || "/contact";
      } catch {
        // Keep the default.
      }
      const sep = back.includes("?") ? "&" : "?";
      res.writeHead(303, { Location: `${back}${sep}contact_posted=true` });
      res.end();
      return true;
    }

    // --- Customer chat (contract stubs, canned reply, no AI agent) ---
    if (method === "POST" && pathname === "/api/customer-chat/init") {
      sendJson(res, 200, {
        sessionId: `mock-${crypto.randomUUID()}`,
        hmacToken: `mock-${crypto.randomUUID()}`,
      });
      return true;
    }
    if (method === "POST" && pathname === "/api/customer-chat/lead") {
      const body = await readBody(req);
      if (typeof body.sessionId !== "string" || !body.sessionId) {
        sendError(res, 400, "sessionId is required");
        return true;
      }
      const hasContact = [body.name, body.phone, body.email].some((v) => typeof v === "string" && v.trim());
      if (!hasContact) {
        sendError(res, 400, "At least one of name, phone or email is required");
        return true;
      }
      sendJson(res, 200, { ok: true });
      return true;
    }
    if (method === "POST" && pathname === "/api/customer-chat/upload") {
      const files = await readMultipartFilenames(req);
      if (files.length === 0) {
        sendError(res, 400, "No file uploaded");
        return true;
      }
      sendJson(res, 200, { url: FAKE_UPLOAD_URL });
      return true;
    }
    if (method === "POST" && pathname === "/api/customer-chat/reaction") {
      const body = await readBody(req);
      if (typeof body.sessionId !== "string" || !body.sessionId || typeof body.messageId !== "string" || !body.messageId) {
        sendError(res, 400, "sessionId and messageId are required");
        return true;
      }
      if (body.feedback !== null && body.feedback !== "like" && body.feedback !== "dislike") {
        sendError(res, 400, "feedback must be like, dislike or null");
        return true;
      }
      sendJson(res, 200, { ok: true });
      return true;
    }
    // --- Customer chat history (GET /api/customer-chat?sessionId&hmacToken) ---
    // The chat drawer loads history on open. Preview has no persisted
    // messages, so this always returns an empty history (production shape).
    if (method === "GET" && pathname === "/api/customer-chat") {
      const sessionId = url.searchParams.get("sessionId") ?? "";
      const hmacToken = url.searchParams.get("hmacToken") ?? "";
      if (!sessionId || !hmacToken) {
        sendError(res, 400, "sessionId and hmacToken are required");
        return true;
      }
      sendJson(res, 200, { history: [], nextCursor: null });
      return true;
    }
    if (method === "POST" && pathname === "/api/customer-chat") {
      const body = await readBody(req);
      if (typeof body.sessionId !== "string" || !body.sessionId) {
        sendError(res, 400, "sessionId is required");
        return true;
      }
      const message = typeof body.message === "string" ? body.message : "";
      const images = Array.isArray(body.images) ? body.images : [];
      if (!message.trim() && images.length === 0) {
        sendError(res, 400, "message is required");
        return true;
      }
      // Canned SSE reply (the chat JS reads message_delta/done events, with
      // a JSON fallback). No AI behind it — the reply just acknowledges.
      const shopName = String(store.getShop().name ?? "our store");
      const reply = `Cảm ơn bạn đã nhắn cho ${shopName}! Đây là bản xem trước (preview) nên mình chỉ trả lời mẫu — trên production tin nhắn này sẽ tới đội chăm sóc khách hàng.`;
      const events = [
        { step: "message_delta", text: reply },
        { step: "done", payload: { messages: [reply] } },
      ];
      const payload = events.map((ev) => `data: ${JSON.stringify(ev)}\n\n`).join("");
      res.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache",
        "Content-Length": Buffer.byteLength(payload),
      });
      res.end(payload);
      return true;
    }

    // --- Reviews ---
    if (method === "POST" && pathname === "/api/reviews/upload") {
      const files = await readMultipartFilenames(req);
      if (files.length === 0) {
        sendError(res, 400, "No file uploaded");
        return true;
      }
      sendJson(res, 200, { urls: files.map(() => FAKE_UPLOAD_URL) });
      return true;
    }
    // Preview uses a session hint cookie when simulating signed-in shoppers; otherwise visitor is a guest.
    if ((method === "GET" || method === "PATCH" || method === "POST") && pathname === "/api/customer/me") {
      const hasHint = String(req.headers.cookie || "")
        .split(";")
        .some((c) => c.trim() === "customer_logged_in=1");
      if (!hasHint) {
        sendJson(res, 401, { authenticated: false, customer: null });
        return true;
      }
      const cart = ensureCart();
      const profile = ((cart.attributes as Record<string, unknown>).__mockProfile as {
        first_name: string;
        last_name: string;
        phone: string;
        addresses: Record<string, unknown>[];
      } | undefined) ?? {
        first_name: "Demo",
        last_name: "Customer",
        phone: "0900000000",
        addresses: [{ id: "addr-1", name: "Demo Customer", phone: "0900000000", address1: "123 Demo Street", address2: "", city: "Ho Chi Minh City", province: "Ho Chi Minh City", zip: "700000", country: "Vietnam", default: true }],
      };
      if (method === "PATCH" || method === "POST") {
        const body = await readBody(req);
        const fn = typeof body.firstName === "string" ? body.firstName.trim() : profile.first_name;
        const ln = typeof body.lastName === "string" ? body.lastName.trim() : profile.last_name;
        const ph = typeof body.phone === "string" ? body.phone.trim() : profile.phone;
        const addrs = Array.isArray(body.addresses) ? (body.addresses as Record<string, unknown>[]) : profile.addresses;
        (cart.attributes as Record<string, unknown>).__mockProfile = { first_name: fn, last_name: ln, phone: ph, addresses: addrs };
        const full = [fn, ln].filter(Boolean).join(" ") || "demo@example.test";
        sendJson(res, 200, {
          success: true,
          authenticated: true,
          customer: {
            id: "mock-customer",
            first_name: fn,
            last_name: ln,
            firstName: fn,
            lastName: ln,
            name: full,
            email: "demo@example.test",
            phone: ph,
            addresses: addrs,
          },
        });
        return true;
      }
      const full = [profile.first_name, profile.last_name].filter(Boolean).join(" ") || "demo@example.test";
      sendJson(res, 200, {
        authenticated: true,
        customer: {
          id: "mock-customer",
          first_name: profile.first_name,
          last_name: profile.last_name,
          firstName: profile.first_name,
          lastName: profile.last_name,
          name: full,
          email: "demo@example.test",
          phone: profile.phone,
          addresses: profile.addresses,
        },
        wishlist: [...cart.wishlist],
      });
      return true;
    }
    // Course lessons and progress need a signed-in buyer, as on web-base.
    if (/^\/api\/customer\/courses\/[^/]+(\/lessons\/[^/]+)?$/.test(pathname)) {
      sendError(res, 401, "Sign in to view your course.");
      return true;
    }
    const reviewMatch = /^\/products\/([^/]+)\/reviews$/.exec(pathname);
    if (method === "POST" && reviewMatch) {
      if (process.env.OPENC_REVIEW_REQUIRE_LOGIN === "1") {
        sendError(res, 401, "Please sign in to write a review.");
        return true;
      }
      const product = store.getProductBySlug(decodeURIComponent(reviewMatch[1])) as ProductView | null;
      if (!product) {
        sendError(res, 404, "Product not found");
        return true;
      }
      const body = await readBody(req);
      const customerName = String(body.customerName ?? "").trim();
      const rating = Number(body.rating ?? 5);
      if (!customerName) {
        sendError(res, 400, "customerName is required");
        return true;
      }
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
        sendError(res, 400, "rating must be an integer between 1 and 5");
        return true;
      }
      const comment = typeof body.comment === "string" ? body.comment.trim() : null;
      const attachmentUrls = Array.isArray(body.attachmentUrls)
        ? (body.attachmentUrls as unknown[]).filter((u): u is string => typeof u === "string")
        : [];
      const review = store.addReview(product.slug, { customerName, rating, comment, attachmentUrls });
      sendJson(res, 200, { ok: true, review });
      return true;
    }

    // --- Stock notification ---
    if (method === "POST" && pathname === "/api/storefront/stock-notification") {
      const body = await readBody(req);
      const productId = String(body.productId ?? "").trim();
      const email = String(body.email ?? "").trim();
      if (!productId || !store.getProductBySlug(productId)) {
        sendError(res, 404, "Product not found");
        return true;
      }
      if (!isValidEmail(email)) {
        sendError(res, 400, "A valid email address is required");
        return true;
      }
      sendJson(res, 200, { ok: true, message: "We will notify you when back in stock." });
      return true;
    }

    // --- Locked article unlock (any non-empty password opens it in preview) ---
    const unlockMatch = /^\/api\/posts\/([^/]+)\/unlock$/.exec(pathname);
    if (method === "POST" && unlockMatch) {
      const post = store.getPostBySlug(decodeURIComponent(unlockMatch[1]));
      if (!post) {
        sendError(res, 404, "Article not found");
        return true;
      }
      const body = await readBody(req);
      if (typeof body.password !== "string" || !body.password) {
        sendError(res, 400, "password is required");
        return true;
      }
      sendJson(res, 200, { ok: true });
      return true;
    }

    // --- Flash sale prices (FPC-safe client hydration endpoint, mirrors /api/flash-sale/prices) ---
    if (method === "GET" && pathname === "/api/flash-sale/prices") {
      const ids = (query.get("ids") ?? "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 50);
      const prices: AnyRecord = {};
      for (const id of ids) {
        const product = store.getProductBySlug(id) as ProductView | null;
        if (!product) continue;
        const entry = extractFlashSaleEntry(product);
        if (entry) prices[id] = entry;
      }
      sendJson(res, 200, { prices });
      return true;
    }

    // --- Digital downloads: mock file delivery + license key verification ---
    const dlMatch = /^\/orders\/([^/]+)\/download\/([^/]+)$/.exec(pathname);
    if (method === "GET" && dlMatch) {
      const product = store.getProductBySlug(decodeURIComponent(dlMatch[2])) as ProductView | null;
      const cfg = product ? extractProductDigitalConfig(product) : null;
      const fname = cfg?.filename ?? `${dlMatch[2]}.txt`;
      const content = `OpenC Preview Digital Download\nOrder: ${dlMatch[1]}\nProduct: ${product ? product.title : dlMatch[2]}\nStatus: Demo preview file\n`;
      res.writeHead(200, {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${fname.replace(/"/g, "")}"`,
        "Cache-Control": "private, no-store",
        "Content-Length": Buffer.byteLength(content),
      });
      res.end(content);
      return true;
    }
    if (method === "POST" && pathname === "/api/digital-downloads/check") {
      const body = await readBody(req);
      const keyData = String(body.keyData ?? body.key_data ?? body.key ?? "").trim();
      sendJson(res, 200, { valid: Boolean(keyData), status: keyData ? "active" : "invalid", licenseKey: keyData });
      return true;
    }

    // --- Customer logout (no session exists in the mock) ---
    if (method === "POST" && pathname === "/api/customer/logout") {
      sendJson(res, 200, { ok: true });
      return true;
    }

    // --- Fake checkout submit (validates format, issues a MOCK order code) ---
    if (method === "POST" && pathname === "/cart/checkout") {
      const body = await readBody(req);
      const items = Array.isArray(body.items) ? (body.items as Array<Record<string, unknown>>) : [];
      if (items.length === 0) {
        sendError(res, 400, "Cart is empty");
        return true;
      }
      const customerName = String(body.customerName ?? "").trim();
      const customerPhone = String(body.customerPhone ?? "").trim();
      if (!customerName || !customerPhone) {
        sendError(res, 400, "customerName and customerPhone are required");
        return true;
      }
      const fulfillmentMethod = String(body.fulfillmentMethod ?? "delivery");
      if (fulfillmentMethod !== "delivery" && fulfillmentMethod !== "pickup") {
        sendError(res, 400, "fulfillmentMethod must be delivery or pickup");
        return true;
      }
      if (fulfillmentMethod === "delivery") {
        if (!String(body.customerProvince ?? "").trim() || !String(body.customerAddress ?? "").trim()) {
          sendError(res, 400, "customerProvince and customerAddress are required for delivery");
          return true;
        }
      } else if (!String(body.storeId ?? "").trim()) {
        sendError(res, 400, "storeId is required for pickup");
        return true;
      }
      // Resolve items to priced lines (unknown ids are rejected, like production).
      let subtotal = 0;
      let totalDiscounts = 0;
      const lines: AnyRecord[] = [];
      const resolvedProducts: ProductView[] = [];
      for (const it of items) {
        const resolved = resolveLineId(store, it.variantId ?? it.productId ?? it.id)
          ?? (typeof it.productId === "string" ? resolveLineId(store, it.productId) : null);
        if (!resolved) {
          sendError(res, 404, "Product not found");
          return true;
        }
        const qty = parsePositiveQuantity(it.quantity ?? 1);
        if (qty == null) {
          sendError(res, 400, "Quantity must be a positive integer");
          return true;
        }
        const props = (it.properties && typeof it.properties === "object" ? it.properties : {}) as Record<string, unknown>;
        const isGift = Boolean(it.is_gift) || props._is_gift === "true";
        const { unit } = effectivePrice(resolved.product, resolved.variant);
        const linePrice = isGift ? 0 : unit * qty;
        if (isGift) totalDiscounts += unit * qty;
        subtotal += linePrice;
        resolvedProducts.push(resolved.product);
        lines.push({
          productSlug: resolved.product.slug, title: String(resolved.product.title),
          title_en: resolved.product.name_en ?? null, name_en: resolved.product.name_en ?? null,
          quantity: qty, price: isGift ? 0 : unit, line_price: linePrice, final_line_price: linePrice,
          is_gift: isGift,
          image: Array.isArray(resolved.product.images) ? String(resolved.product.images[0] ?? "") : "",
        });
      }
      const orderCode = makeMockOrderCode();
      const downloadableItems: AnyRecord[] = [];
      for (const p of resolvedProducts) {
        const cfg = extractProductDigitalConfig(p);
        if (!cfg) continue;
        const href = `/orders/${orderCode}/download/${p.slug}`;
        const licenseKey = cfg.licensePrefix ? `${cfg.licensePrefix}${orderCode}` : undefined;
        downloadableItems.push({
          title: String(p.title ?? p.name ?? cfg.filename),
          name: cfg.filename,
          type: licenseKey ? "text" : "file",
          url: href,
          downloadUrl: href,
          href,
          max_downloads: 5,
          remaining_downloads: 5,
          ...(licenseKey ? { licenseKey, value: licenseKey } : {}),
        });
      }
      const hasDigital = downloadableItems.length > 0;
      const shippingFee = fulfillmentMethod === "delivery" ? MOCK_DELIVERY_FEE : 0;
      const paymentMethod = String(body.paymentMethod ?? "cod");
      const totalPrice = subtotal + shippingFee;
      const payInfo = buildMockPaymentInstructions(orderCode, paymentMethod, totalPrice);
      const pickedStore = fulfillmentMethod === "pickup"
        ? (MOCK_PICKUP_STORES.find((s) => s.id === String(body.storeId ?? "")) ?? MOCK_PICKUP_STORES[0] ?? null)
        : null;
      const order: AnyRecord = {
        orderId: orderCode, order_code: orderCode, name: orderCode, order_number: orderCode,
        customer_name: customerName, customerName, customer_phone: customerPhone, customerPhone,
        customer_email: typeof body.customerEmail === "string" ? body.customerEmail : null,
        fulfillmentMethod, paymentMethod, payment_method: paymentMethod,
        payment_instructions: payInfo.structured,
        paymentInstructionHtml: payInfo.html,
        pickupStore: pickedStore,
        downloadableItems,
        note: typeof body.note === "string" ? body.note : null,
        couponCode: typeof body.couponCode === "string" ? body.couponCode : null,
        line_items: lines, items: lines,
        subtotal_price: subtotal, total_discounts: totalDiscounts, total_shipping_price: shippingFee,
        total_price: totalPrice,
        financial_status: hasDigital ? "paid" : "pending",
        fulfillment_status: hasDigital ? "fulfilled" : "unfulfilled",
        shipping_address: fulfillmentMethod === "delivery" ? {
          name: customerName, phone: customerPhone,
          address1: String(body.customerAddress ?? ""), address2: String(body.shippingAddress2 ?? ""),
          city: String(body.shippingCity ?? ""), province: String(body.customerProvince ?? ""),
          zip: String(body.shippingZipCode ?? ""), country: String(body.shippingCountry ?? "Vietnam"),
        } : null,
        created_at: new Date().toISOString(),
        customer_url: `/account/orders/${orderCode}`,
      };
      mockOrders.set(orderCode, order);
      sendJson(res, 200, { ok: true, orderId: orderCode, orderCode, redirectUrl: `/order-confirmation/${orderCode}` });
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
