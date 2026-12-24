#!/usr/bin/env node
// Screenshots every page and hidden state (empty and with data) of a running theme for the aesthetic judge.
// Usage: node scripts/capture-theme-states.mjs themes/_system/<slug> --url http://localhost:3100 [--page <name>] [--locale vi] [--mask-media]
// --mask-media: every image is flattened to grey, so the theme is judged and not the demo photos.
// --locale: interface language; run the preview with an English catalogue for en (default).
// --page writes to evidence/judge/<name>/ so one page can be judged as soon as it is built.
// Nothing is removed: the gate reads only the files listed in manifest.json.
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import puppeteer from "puppeteer-core";
import sharp from "sharp";
import { findBrowserExecutable } from "./lib/chrome.mjs";

const args = process.argv.slice(2);
const themeArg = args[0];
const host = (args.includes("--url") ? args[args.indexOf("--url") + 1] || "" : "").replace(/\/$/, "");
if (!themeArg || themeArg.startsWith("--") || !host) {
  console.error("usage: node scripts/capture-theme-states.mjs themes/_system/<slug> --url <preview> [--page <name>]");
  process.exit(2);
}
const locale = args.includes("--locale") ? args[args.indexOf("--locale") + 1] : "en";
const maskMedia = args.includes("--mask-media");
const only = args.includes("--page") ? args[args.indexOf("--page") + 1] : undefined;
const out = join(resolve(themeArg), ".cache", "evidence", "judge", only || "");
mkdirSync(out, { recursive: true });

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const shots = [];
const skipped = [];
const nested = [];
const TILE = 1800;

// A bordered box inside a bordered box. Form controls and buttons are not boxes.
const boxInBox = () => {
  const controls = "button,input,select,textarea,option,label,ui-select,ui-select *,quantity-input,quantity-input *,a[class*=btn],[role=button]";
  const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 48 && r.height > 32 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true }); };
  const boxed = (el) => {
    const s = getComputedStyle(el);
    return ["Top", "Right", "Bottom", "Left"].every((side) => parseFloat(s[`border${side}Width`]) > 0 && s[`border${side}Style`] !== "none" && !/, 0\)$|transparent/.test(s[`border${side}Color`]));
  };
  const boxes = [...document.querySelectorAll("body *")].filter((el) => !el.matches(controls) && shown(el) && boxed(el));
  const label = (el) => el.tagName.toLowerCase() + [...el.classList].slice(0, 2).map((c) => "." + c).join("");
  return [...new Set(boxes.flatMap((el) => boxes.filter((o) => o !== el && o.contains(el)).map((o) => `${label(el)} inside ${label(o)}`)))];
};

// Same grey as compare-theme.mjs --mask-media; each stand-in keeps the photo's own size so nothing reflows.
const flattenMedia = async () => {
  const style = document.createElement("style");
  style.textContent = "video{opacity:0!important}picture,img,video{background:#b8b8b8!important}";
  document.head.appendChild(style);
  for (const source of document.querySelectorAll("picture source")) source.remove();
  await Promise.all([...document.querySelectorAll("img")].map((img) => {
    const w = img.naturalWidth || 16;
    const h = img.naturalHeight || 16;
    img.removeAttribute("srcset");
    img.src = `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}'%3E%3Crect width='100%25' height='100%25' fill='%23b8b8b8'/%3E%3C/svg%3E`;
    img.loading = "eager"; // a lazy image off screen never decodes
    return Promise.race([img.decode().catch(() => {}), new Promise((r) => setTimeout(r, 2000))]);
  }));
};

async function save(page, name, pageName, fullPage) {
  // Let scroll-gated chrome (sticky bar, floaters) settle back to its
  // top-of-page state before the shot; a mid-transition bar reads as a
  // duplicate add-to-cart floating over the PDP.
  if (fullPage) {
    await page.evaluate(() => { scrollTo({ top: 0, behavior: "instant" }); window.dispatchEvent(new Event("scroll")); }).catch(() => {});
    // A sticky add bar that only shows past the buy box must be gone at the
    // top; wait for it to actually hide instead of guessing a delay.
    await page.waitForFunction(() => !document.querySelector('[data-sticky-cart][data-visible="true"]'), { timeout: 3000 }).catch(() => {});
    await wait(500);
  }
  for (const pair of await page.evaluate(boxInBox)) nested.push({ shot: name, page: pageName, pair });
  if (maskMedia) {
    await page.evaluate(flattenMedia); // the next state reloads the page, so nothing to undo
    await wait(200);
  }
  const buf = await page.screenshot({ fullPage });
  const { width, height } = await sharp(buf).metadata();
  // A page a few px over a tile boundary would leave a thin strip shot
  // (footer-black sliver judged as a broken capture); fold a short tail
  // into the previous tile instead.
  let parts = Math.ceil(height / TILE);
  if (parts > 1 && height - (parts - 1) * TILE < 420) parts -= 1;
  for (let i = 0; i < parts; i++) {
    const file = parts > 1 ? `${name}-${i + 1}of${parts}.png` : `${name}.png`;
    const top = i * TILE;
    const tileH = i === parts - 1 ? height - top : TILE;
    const tile = await sharp(buf).extract({ left: 0, top, width, height: tileH }).png().toBuffer();
    writeFileSync(join(out, file), tile);
    shots.push({ file, page: pageName, sha256: createHash("sha256").update(tile).digest("hex") });
  }
}

const html = async (path) => (await fetch(host + path)).text();
const first = async (path, re) => (await html(path)).match(re)?.[0];
const home = await html(`/?locale=${locale}`);
const collection = home.match(/\/collections\/[\w-]+/)?.[0] || "/collections/all";
const product = (await first(collection, /\/products\/[\w-]+/)) || home.match(/\/products\/[\w-]+/)?.[0];
const blog = home.match(/\/blogs\/[\w-]+/)?.[0];
const article = blog && (await first(blog, /\/blogs\/[\w-]+\/[\w-]+/));
const query = product?.split("/").pop().split("-").pop() || "a";

const paths = {
  home: "/", collection, "list-collections": "/collections", product, search: `/search?q=${query}`, cart: "/cart",
  checkout: "/checkout", login: "/account/login", account: "/account", blog, article, about: "/pages/about-us",
  contact: "/pages/contact", 404: "/no-such-page",
};

const BOTH = ["desktop", "mobile"];
const DESKTOP = ["desktop"];
const MOBILE = ["mobile"];
const click = (selector) => ({ click: selector });
const hover = (selector) => ({ hover: selector });
const type = (selector, text) => ({ type: selector, text });
const pause = (ms) => ({ pause: ms });
const openSearch = click('[data-drawer-open="SearchModal"], [data-modal-open="SearchModal"], header input[type="search"]');
const searchInput = '#SearchModal input[type="search"]';

// data: "empty" = a new guest; "filled" = item in cart, product in wishlist, products already viewed.
// full: a whole-page shot instead of one viewport. steps: interactions run in order.
const states = [
  // whole pages, filled
  ...Object.keys(paths).filter((name) => name !== "404").map((from) => ({ name: from, from, data: "filled", full: true, on: BOTH, steps: [] })),
  { name: "404", from: "404", data: "empty", full: true, on: BOTH, steps: [] },
  // empty states
  { name: "cart-empty", from: "cart", data: "empty", full: true, on: BOTH, steps: [] },
  { name: "checkout-empty", from: "checkout", data: "empty", full: true, on: BOTH, steps: [] },
  { name: "account-wishlist-empty", from: "account", data: "empty", full: true, on: BOTH, steps: [] },
  { name: "search-no-results", from: "search", path: "/search?q=zzqxj", data: "empty", full: true, on: BOTH, steps: [] },
  { name: "cart-drawer-empty", from: "product", data: "empty", on: BOTH, steps: [click('[data-drawer-open="CartDrawer"]')] },
  // drawers, popups, overlays
  { name: "cart-drawer", from: "product", data: "filled", on: BOTH, steps: [click('[data-drawer-open="CartDrawer"]')] },
  { name: "first-visit", from: "home", data: "empty", on: BOTH, keepCookie: true, steps: [pause(3000)] },
  { name: "newsletter-popup", from: "home", data: "empty", on: BOTH, needs: "[data-newsletter-modal]", steps: [pause(7000)] },
  { name: "menu", from: "home", data: "empty", on: MOBILE, steps: [click('[data-drawer-open="MobileNavDrawer"]')] },
  { name: "search-overlay-idle", from: "home", data: "empty", on: BOTH, steps: [openSearch] },
  { name: "search-overlay-results", from: "home", data: "filled", on: BOTH, steps: [openSearch, type(searchInput, query)] },
  { name: "search-overlay-nothing", from: "home", data: "empty", on: BOTH, steps: [openSearch, type(searchInput, "zzqxj")] },
  { name: "chat", from: "home", data: "empty", on: BOTH, needs: "[data-chat-drawer]", steps: [click("[data-fab-toggle]?"), click("[data-chat-toggle]"), pause(3000)] },
  { name: "filters", from: "collection", data: "empty", on: BOTH, steps: [click('[data-drawer-open^="ListingFilters"], .filter-popover [data-filter-toggle]')] },
  // phones sort from inside the filter drawer
  { name: "sort", from: "collection", data: "empty", on: DESKTOP, needs: "[data-sort-select]", steps: [click(".dr-sort ui-select > button, [data-sort-select]")] },
  { name: "quick-view", from: "collection", data: "empty", on: DESKTOP, needs: "[data-quick-view-trigger]", steps: [hover("[data-product-card]"), hover("[data-quick-view-trigger]"), click("[data-quick-view-trigger]")] },
  { name: "card-hover", from: "collection", data: "empty", on: DESKTOP, steps: [hover("[data-product-card]")] },
  { name: "rail-hover", from: "product", data: "empty", on: DESKTOP, needs: "ui-slider", steps: [hover("ui-slider [data-slider-track]")] },
  { name: "size-select", from: "product", data: "empty", on: DESKTOP, needs: ".a-pdp", steps: [click(".a-pdp ui-select .ui-select__trigger")] },
  { name: "size-sheet", from: "product", data: "empty", on: MOBILE, needs: ".a-pdp", steps: [click(".a-pdp__sizetrigger")] },
  { name: "size-missing", from: "product", data: "empty", on: BOTH, needs: "[data-variant-error]", steps: [click('.dr-pdp__add, form[action="/cart/add"] [type="submit"]')] },
  { name: "size-guide", from: "product", data: "empty", on: BOTH, needs: '[data-modal-open^="SizeGuide"], .a-pdp__popup-link', steps: [click('[data-modal-open^="SizeGuide"], .a-pdp__popup-link button')] },
  { name: "promo-popup", from: "product", data: "empty", on: BOTH, needs: ".a-pdp__promo", steps: [click(".a-pdp__promo button")] },
  { name: "policy-popup", from: "product", data: "empty", on: BOTH, needs: ".a-pdp__policy", steps: [click(".a-pdp__policy")] },
  // on touch screens the gallery has no zoom button; tapping the image opens it
  { name: "zoom", from: "product", data: "empty", on: DESKTOP, steps: [click("[data-gallery-zoom-btn]")] },
  { name: "zoom", from: "product", data: "empty", on: MOBILE, steps: [click("[data-pdp-swipe] img, [data-gallery-zoom-btn]")] },
];

async function visibleElement(page, selector) {
  for (const element of await page.$$(selector)) {
    if (!(await element.boundingBox())?.width) continue;
    // A scroll-gated FAB (lume mobile chat) keeps its box while
    // opacity:0/visibility:hidden/pointer-events:none at the page top;
    // boundingBox alone called it visible and the click fell through it,
    // so chat-mobile came out identical to first-visit.
    const shown = await element.evaluate((el) =>
      el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
      getComputedStyle(el).pointerEvents !== "none").catch(() => false);
    if (shown) return element;
  }
  return null;
}

// Some controls only appear once the shopper scrolls (mobile chat FABs that
// must not cover first-viewport content) or disappear over the footer.
// Scroll like a shopper would and re-check, instead of clicking through a
// hidden element or forcing it visible in the DOM.
async function revealByScrolling(page, selector) {
  for (const screens of [0.75, 1.5, 0]) {
    await page.evaluate((n) => scrollTo({ top: n * window.innerHeight, behavior: "instant" }), screens);
    for (let i = 0; i < 5; i++) { // let opacity/visibility transitions settle
      await wait(200);
      const element = await visibleElement(page, selector);
      if (element) return element;
    }
  }
  return null;
}

async function run(page, step) {
  if (step.pause) return wait(step.pause);
  const action = step.click ? "click" : step.hover ? "hover" : "type";
  const raw = step.click || step.hover || step.type;
  const optional = raw.endsWith("?"); // a step that only some layouts need
  const selector = optional ? raw.slice(0, -1) : raw;
  let element = await visibleElement(page, selector);
  // A hover target may only become visible once hovered (card quick-view
  // disc): hovering the hidden element is what reveals it, so take it as-is.
  if (!element && action === "hover") element = await page.$(selector);
  if (!element && await page.$(selector)) element = await revealByScrolling(page, selector);
  if (!element) { if (optional) return; throw new Error(`no visible ${raw}`); }
  // Fixed controls are already in the viewport; scrollIntoView on one can
  // drag the page into a gate that hides it again (near-footer/scroll-clear).
  await element.evaluate((el) => { if (getComputedStyle(el).position !== "fixed") el.scrollIntoView({ block: "center" }); });
  await wait(300);
  if (action === "type") await element.type(step.text, { delay: 40 });
  else await element[action]();
  await wait(1200);
}

// --no-sandbox like the sibling scripts: this VM runs as root, where Chromium refuses to launch without it.
const browser = await puppeteer.launch({ executablePath: findBrowserExecutable(), headless: "new", args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"] });
const open = async (page, path) => {
  await page.setCookie({ name: "locale", value: locale, url: host });
  await page.goto(host + path + (path.includes("?") ? "&" : "?") + "locale=" + locale, { waitUntil: "load", timeout: 60000 });
  await wait(900);
};

// A guest with a product in the cart and wishlist; fails loudly instead of judging empty screens as filled ones.
async function fill(page) {
  await open(page, product);
  const wishlistBtn = await visibleElement(page, "[data-wishlist-toggle]");
  if (wishlistBtn) {
    await wishlistBtn.evaluate((el) => el.scrollIntoView({ block: "center" })).catch(() => {});
    await wait(300);
    await wishlistBtn.click().catch(() => {});
  }
  const added = await page.evaluate(async (path) => {
    const data = await (await fetch(path + ".js")).json();
    const variant = data.variants?.find((v) => v.available) || data.variants?.[0];
    const res = await fetch("/cart/add.js", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: variant?.id, quantity: 1 }) });
    return res.ok && (await (await fetch("/cart.js")).json()).item_count > 0;
  }, product);
  if (!added) throw new Error("could not put a product in the cart");
  // view a second product so "recently viewed" has something to show on the first one
  const other = await page.evaluate((current) => [...document.querySelectorAll('a[href*="/products/"]')].map((a) => new URL(a.href).pathname).find((p) => !p.endsWith(current)), product);
  if (other) await open(page, other);
}

// Returning-visitor prep: a splash/enter gate, cookie banner or timed
// newsletter must not swallow the click that opens the state being shot
// (droprail: every home overlay shot came out as the hero because the
// enter screen ate the first click). Dismiss like a shopper would —
// click the gate's own dismiss/accept controls — except on the states
// that exist to show those surfaces.
async function prep(page, state) {
  if (state.name === "first-visit") return;
  const hadGate = await page.evaluate(() => {
    const gate = document.querySelector("[data-enter-dismiss]");
    if (gate) gate.click();
    return Boolean(gate);
  }).catch(() => false);
  if (hadGate) await wait(800); // enter-screen leave transition
  const hadCookie = await page.evaluate(() => {
    const accept = document.querySelector('[data-cookie-action="accept"]');
    if (accept && accept.offsetParent) accept.click();
    return Boolean(accept);
  }).catch(() => false);
  if (hadCookie) await wait(300);
  await page.evaluate(() => {
    document.querySelectorAll("cookie-consent").forEach((e) => e.remove());
  }).catch(() => {});
  if (state.name !== "newsletter-popup") {
    await page.evaluate(() => document.querySelectorAll("[data-newsletter-modal]").forEach((e) => e.remove())).catch(() => {});
  }
}

for (const [vp, width, height, mobile] of [["desktop", 1440, 900, false], ["mobile", 390, 844, true]]) {
  const wanted = states.filter((s) => s.on.includes(vp) && paths[s.from] && (!only || s.from === only));
  for (const data of ["empty", "filled"]) {
    const context = await browser.createBrowserContext();
    const page = await context.newPage();
    await page.setViewport({ width, height, isMobile: mobile, hasTouch: mobile });
    // Headless Chrome reports (hover: none); a desktop judge must see the
    // hover-capable rendering (card quick-view/heart stay hidden until
    // hover), and a phone must see the touch rendering.
    // puppeteer-core's emulateMediaFeatures rejects hover/pointer; CDP accepts them.
    const cdp = await page.createCDPSession().catch(() => null);
    await cdp?.send("Emulation.setEmulatedMedia", { features: mobile
      ? [{ name: "hover", value: "none" }, { name: "pointer", value: "coarse" }]
      : [{ name: "hover", value: "hover" }, { name: "pointer", value: "fine" }] }).catch(() => {});
    if (data === "filled") await fill(page);
    for (const state of wanted.filter((s) => s.data === data)) {
      // empty states must not inherit what an earlier state left behind
      if (data === "empty") await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); }).catch(() => {});
      try {
        await open(page, state.path || paths[state.from]);
        if (state.needs && !(await page.$(state.needs))) { skipped.push({ state: state.name, viewport: vp, page: state.from, absent: true, reason: `theme has no ${state.needs}` }); continue; }
        await prep(page, state);
        if (state.full) {
          await page.evaluate(async () => {
            // "instant": a theme with smooth scrolling would otherwise never get down the page.
            for (let y = 0; y < document.body.scrollHeight; y += 600) { scrollTo({ top: y, behavior: "instant" }); await new Promise((r) => setTimeout(r, 120)); }
            scrollTo({ top: 0, behavior: "instant" });
          });
          await wait(600);
        }
        for (const step of state.steps) await run(page, step);
        await save(page, `${state.name}-${vp}`, state.from, Boolean(state.full));
        console.log(vp, data, state.name);
      } catch (error) {
        skipped.push({ state: state.name, viewport: vp, page: state.from, absent: false, reason: error.message.slice(0, 120) });
      }
    }
    await context.close();
  }
}
await browser.close();

const runId = createHash("sha256").update(shots.map((s) => s.sha256).join("")).digest("hex").slice(0, 16);
writeFileSync(join(out, "manifest.json"), JSON.stringify({ run: runId, shots, skipped, nested }, null, 2) + "\n");
console.log(`run ${runId}: ${shots.length} shot(s), ${skipped.length} state(s) skipped`);
for (const s of skipped) console.log(`  ${s.absent ? "absent" : "MISSED"} ${s.viewport} ${s.state}: ${s.reason}`);
