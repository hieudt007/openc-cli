#!/usr/bin/env node
// Screenshot every page of a reference site (desktop + mobile) into <theme>/.cache/ref/.
// A visible Chrome opens; if the site asks for a password, the user types it there.
// Usage: node scripts/capture-reference.mjs <theme-dir> --url https://site [--page name=/path]...
//   --page: capture only these pages (adds to the manifest), e.g. --page product=/products/x
//   --open name=/path::css-selector: open one more hidden element (modal, popup, tab) and shoot it
//   --overlays: keep the captured pages, only shoot hidden UI again
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import puppeteer from "puppeteer-core";
import { findBrowserExecutable } from "./lib/chrome.mjs";
import { referenceErrors } from "./lib/reference-gate.mjs";

const args = process.argv.slice(2);
const themeDir = args[0] && !args[0].startsWith("--") ? resolve(args[0]) : "";
const base = (args.includes("--url") ? args[args.indexOf("--url") + 1] || "" : "").replace(/\/$/, "");
const chosen = Object.fromEntries(args.flatMap((a, i) => (a === "--page" && args[i + 1]?.includes("=") ? [args[i + 1].split(/=(.*)/s).slice(0, 2)] : [])));
const extra = args.flatMap((a, i) => {
  const m = a === "--open" && /^([^=]+)=(.*?)::(.+)$/s.exec(args[i + 1] || "");
  return m ? [[m[1], m[2], m[3], /mobile/.test(m[1]) ? "mobile" : "desktop"]] : [];
});
if (!themeDir || !existsSync(themeDir) || !/^https?:\/\//.test(base)) {
  console.error("usage: node scripts/capture-reference.mjs <theme-dir> --url https://site [--page name=/path]");
  process.exit(2);
}

const out = join(themeDir, ".cache", "ref");
mkdirSync(out, { recursive: true });
const manifestFile = join(out, "manifest.json");
const manifest = existsSync(manifestFile) ? JSON.parse(readFileSync(manifestFile, "utf8")) : { source: "url", pages: {}, waived: {} };
manifest.url = base;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: findBrowserExecutable(),
  headless: process.env.DISPLAY ? false : "new",
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
  userDataDir: join(themeDir, ".cache", "chrome-profile"),
  defaultViewport: null,
});
const page = await browser.newPage();
await page.goto(base, { waitUntil: "networkidle2", timeout: 60000 }).catch(() => {});
if (await page.$("input[type=password]")) {
  console.log("Type the password in the Chrome window that just opened (10 minutes).");
  await page.waitForFunction(() => !document.querySelector("input[type=password]"), { timeout: 600000, polling: 1000 });
}

async function go(path, width, height) {
  await page.setViewport({ width, height });
  const response = await page.goto(new URL(path, base).href, { waitUntil: "networkidle2", timeout: 60000 }).catch(() => null);
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 450) {
      scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 200));
    }
    scrollTo(0, 0);
  }).catch(() => {});
  await sleep(900);
  return response;
}
const links = new Set();
const collect = async () =>
  (await page.evaluate(() => [...document.querySelectorAll("a[href]")].filter((a) => a.host === location.host).map((a) => a.pathname)).catch(() => [])).forEach((l) => links.add(l));

const overlaysOnly = args.includes("--overlays") || (extra.length > 0 && !Object.keys(chosen).length);
let pages = chosen;
if (!overlaysOnly && !Object.keys(chosen).length) {
  for (const path of ["/", "/collections/all"]) {
    await go(path, 1280, 900);
    await collect();
  }
  const pick = (re) => [...links].find((l) => re.test(l));
  const blog = pick(/^\/blogs?\/[^/]+$/) ?? pick(/^\/blogs?$/);
  if (blog) {
    await go(blog, 1280, 900);
    await collect();
  }
  pages = {
    index: "/",
    collection: pick(/^\/collections\/all$/) ?? pick(/^\/collections?\/[^/]+$/) ?? "/collections/all",
    collections: "/collections",
    product: pick(/\/products?\/[^/]+$/),
    cart: "/cart",
    search: "/search?q=a",
    "search-empty": "/search?q=zzzzqq",
    blog,
    article: pick(/^\/blogs?\/[^/]+\/[^/]+$/),
    page: pick(/^\/pages\//),
    404: "/no-such-page-here",
  };
  for (const l of links) if (l.startsWith("/pages/")) pages[`page-${l.split("/").pop()}`] = l;
}

const tokensFile = join(out, "tokens.json");
const tokens = existsSync(tokensFile) ? JSON.parse(readFileSync(tokensFile, "utf8")) : {};
for (const [name, path] of Object.entries(pages)) {
  if (!path) {
    console.log("no link found for", name, `- rerun with --page ${name}=/path`);
    continue;
  }
  const entry = { path };
  for (const [viewport, width, height] of [["desktop", 1280, 900], ["mobile", 390, 844]]) {
    try {
      const response = await go(path, width, height);
      if (name !== "404" && response && response.status() >= 400) throw new Error(`HTTP ${response.status()}`);
      mkdirSync(join(out, name), { recursive: true });
      await page.screenshot({ path: join(out, name, `${viewport}.png`), fullPage: true });
      entry[viewport] = `${name}/${viewport}.png`;
      if (viewport === "desktop") {
        tokens[name] = await page.evaluate(() => Object.fromEntries(
          ["body", "h1", "h2", "h3", "header a", "button[type=submit]", ".button", "input", "footer"]
            .map((q) => [q, document.querySelector(q)]).filter(([, el]) => el)
            .map(([q, el]) => {
              const s = getComputedStyle(el);
              return [q, { font: s.fontFamily, size: s.fontSize, weight: s.fontWeight, tracking: s.letterSpacing, transform: s.textTransform,
                color: s.color, bg: s.backgroundColor, radius: s.borderRadius, border: s.border, padding: s.padding, transition: s.transition }];
            }),
        ));
      }
      console.log("ok", name, viewport);
    } catch (e) {
      console.log("fail", name, viewport, e.message);
    }
  }
  manifest.pages[name] = entry;
}
// Hidden UI. [name, path, selectors (first visible wins), viewport]
const at = (name) => manifest.pages[name]?.path;
const menu = 'header summary[aria-label*=menu i], header-drawer summary, header [aria-controls*=menu i], header button[aria-label*=menu i], [data-drawer-open*=nav i]';
const search = 'header summary[aria-label*=search i], header details-modal summary, header [aria-label*=search i], [data-modal-open*=search i]';
const add = 'main button[name=add], main form[action*="/cart/add"] [type=submit]';
const filter = 'menu-drawer.mobile-facets__wrapper summary, .mobile-facets__open, [data-filter-toggle], button[aria-label*=filter i], [data-drawer-open*=filter i]';
const overlays = [
  ["menu-mobile", "/", menu, "mobile"], ["menu-desktop", "/", menu, "desktop"],
  ["search-desktop", "/", search, "desktop"], ["search-mobile", "/", search, "mobile"],
  ["cart-added-desktop", at("product"), add, "desktop"], ["cart-added-mobile", at("product"), add, "mobile"],
  ["cart-filled-desktop", "/cart", null, "desktop"], ["cart-filled-mobile", "/cart", null, "mobile"],
  ["filter-mobile", at("collection"), filter, "mobile"], ["filter-desktop", at("collection"), ".facets__summary, [data-filter-toggle]", "desktop"],
  ["quick-view-desktop", at("collection"), ".quick-add__submit, [data-quick-view-trigger], button[aria-haspopup=dialog][name=add]", "desktop"],
  ["accordion-desktop", at("product"), "main details:not([open]) > summary", "desktop"],
  ["zoom-desktop", at("product"), "main .product__media-toggle, main [aria-haspopup=dialog][class*=media], [data-gallery-zoom-btn]", "desktop"],
  ...extra,
];
manifest.overlays ??= {};
mkdirSync(join(out, "overlays"), { recursive: true });
for (const [name, path, selector, viewport] of overlays) {
  if (!path) continue;
  try {
    const [width, height] = viewport === "mobile" ? [390, 844] : [1280, 900];
    await go(path, width, height);
    if (selector) {
      const clicked = await page.evaluate((q) => {
        const el = [...document.querySelectorAll(q)].find((e) => e.checkVisibility() && e.getBoundingClientRect().width > 0);
        el?.scrollIntoView({ block: "center" });
        el?.click();
        return Boolean(el);
      }, selector);
      if (!clicked) throw new Error("nothing to click");
      await sleep(2000);
    }
    await page.screenshot({ path: join(out, "overlays", `${name}.png`) });
    manifest.overlays[name] = `overlays/${name}.png`;
    console.log("ok overlay", name);
  } catch (e) {
    console.log("absent overlay", name, e.message);
  }
}
writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + "\n");
writeFileSync(join(out, "tokens.json"), JSON.stringify(tokens, null, 2) + "\n");
await browser.close();
const errors = referenceErrors(themeDir);
for (const error of errors) console.error(`FAIL reference ${error}`);
process.exit(errors.length ? 1 : 0);
