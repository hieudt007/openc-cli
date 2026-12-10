/**
 * VENDORED from web-base `scripts/pipeline_universal_clone.mjs`
 * (hieudt007/web-base, master b10cc93b69c18fd6d756f49759f3e77ed698c971, blob 780c6260bd31bdd75ba8034a732059eedaa72bd4). Fetched 2026-12-10 via GitHub MCP.
 * Copied verbatim except this header and the import rewires noted below.
 * Standalone except npm dep puppeteer-core (needs an external Chrome via CHROME_PATH). References themes/_system/<slug> layout and an optional tenant-theme sync dir.
 * See src/vendor/README.md.
 */
/**
 * PIPELINE_UNIVERSAL_CLONE.MJS (v2 — Verbatim Preserve-All Engine)
 * -----------------------------------------------------------------
 * Triết lý 3 giai đoạn chống vỡ giao diện:
 *   Giai đoạn 1 (Script này): BẢO TỒN NGUYÊN VẸN 100% CSS + JS + FONTS + HTML/ASSETS
 *     - Tải trọn vẹn toàn bộ stylesheets (1 file như WordPress hay nhiều file như Shopify)
 *       theo ĐÚNG thứ tự nguồn, nội địa hóa mọi @font-face & url(...) bên trong CSS.
 *     - Tải trọn vẹn toàn bộ file .js (kể cả lazy chunks / ESM) + importmap/JSON config.
 *     - KHÔNG lọc rule CSS theo `querySelectorAll` tĩnh, KHÔNG xáo trộn @media, KHÔNG băm nhỏ CSS sớm.
 *   Giai đoạn 2: Liquid hóa dữ liệu động & khóa DOM (`validate:dom-lock`).
 *   Giai đoạn 3 (Sau khi Web chạy 100%): Chụp baseline (`verify_theme_visual_baseline.mjs --capture`)
 *     -> Đổi tên/icon bản quyền -> Viết lại JS W3C -> PostCSS tách/dọn CSS + nối Theme Settings.
 *
 * Usage:
 *   node scripts/pipeline_universal_clone.mjs --url "https://example.com" \
 *     --extra-urls "https://example.com/collections/all,https://example.com/products/demo" \
 *     --config "themes/_system/my-theme/.cache/sections.json" \
 *     --system-theme "themes/_system/my-theme"
 */
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import https from 'node:https';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';

function parseArgs() {
  const args = {};
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) continue;
    const eqIdx = arg.indexOf('=');
    if (eqIdx !== -1) {
      args[arg.slice(2, eqIdx)] = arg.slice(eqIdx + 1);
    } else if (argv[i + 1] && !argv[i + 1].startsWith('--')) {
      args[arg.slice(2)] = argv[++i];
    } else {
      args[arg.slice(2)] = true;
    }
  }
  return args;
}

const args = parseArgs();
const CHROME_PATH = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const SYSTEM_THEME_DIR = args['system-theme'] || '';
const CONFIG_PATH = args.config || path.join(SYSTEM_THEME_DIR || '.', '.cache', 'sections.json');
const TENANT_THEME_DIR = args['tenant-theme'] || '';
const FORCE_LAYOUT = Boolean(args['force-layout']);
const DEFAULT_SLUG = path.basename(SYSTEM_THEME_DIR || 'theme');
const FORMAT_TITLE = DEFAULT_SLUG.split(/[-_]+/).filter(Boolean).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
const THEME_DISPLAY_NAME = typeof args['theme-name'] === 'string' && args['theme-name'].trim() ? args['theme-name'].trim() : FORMAT_TITLE;
const THEME_CATEGORY = typeof args['theme-category'] === 'string' && args['theme-category'].trim() ? args['theme-category'].trim() : 'Đa dụng';
const THEME_DESCRIPTION = typeof args['theme-description'] === 'string' && args['theme-description'].trim() ? args['theme-description'].trim() : `Giao diện ${THEME_DISPLAY_NAME} chuẩn mực, tối ưu tốc độ và chuyển đổi.`;
const THEME_VERSION = typeof args['theme-version'] === 'string' && args['theme-version'].trim() ? args['theme-version'].trim() : '1.0.0';
const THEME_AUTHOR = typeof args['theme-author'] === 'string' && args['theme-author'].trim() ? args['theme-author'].trim() : 'Open Store';

if (!SYSTEM_THEME_DIR) {
  console.error('❌ Bắt buộc truyền --system-theme "themes/_system/<slug>" để tránh ghi đè nhầm theme!');
  process.exit(1);
}
if (!fs.existsSync(CONFIG_PATH)) {
  console.error(`❌ Không tìm thấy file manifest section: ${CONFIG_PATH}`);
  process.exit(1);
}

const RAW_PRIMARY_URL = args.url
  ? (String(args.url).startsWith('http') ? String(args.url) : `https://${args.url}`)
  : '';
if (!RAW_PRIMARY_URL) {
  console.error('❌ Bắt buộc truyền --url "<URL_TRANG_MAU>".');
  process.exit(1);
}

const EXTRA_URLS = args['extra-urls']
  ? String(args['extra-urls']).split(',').map((u) => u.trim()).filter(Boolean)
  : [];

// Manifest theo skill dùng khoá "selector"; pipeline nội bộ dùng "sel" — chấp nhận cả hai.
const ALL_SECTIONS = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')).map((d) => ({ ...d, sel: d.sel || d.selector }));
const TARGET_HOST = new URL(RAW_PRIMARY_URL).host;
const THEME_SLUG = path.basename(SYSTEM_THEME_DIR);

const ASSETS_DIR = path.join(SYSTEM_THEME_DIR, 'assets');
const ICONS_DIR = path.join(ASSETS_DIR, 'icons');
const SECTIONS_DIR = path.join(SYSTEM_THEME_DIR, 'sections');
const SNIPPETS_DIR = path.join(SYSTEM_THEME_DIR, 'snippets');
const LAYOUT_DIR = path.join(SYSTEM_THEME_DIR, 'layout');
const CONFIG_DIR = path.join(SYSTEM_THEME_DIR, 'config');
const CACHE_DIR = path.join(SYSTEM_THEME_DIR, '.cache');

[ASSETS_DIR, ICONS_DIR, SECTIONS_DIR, SNIPPETS_DIR, LAYOUT_DIR, CONFIG_DIR, CACHE_DIR].forEach((dir) => {
  fs.mkdirSync(dir, { recursive: true });
});

// Script nền tảng Shopify (checkout preloads, load_feature, perf-kit, web-components/account, wpm pixel...) — không phải JS của theme, không chạy được trên Web-Base.
const PLATFORM_JS_RE = /\/checkouts\/internal\/|\/cdn\/shopifycloud\/|cdn\.shopify\.com\/shopifycloud\/|cdn\.shopify\.com\/storefront\/web-components\/|\/cdn\/wpm\//i;
const TRACKER_RE = /google-analytics|googletagmanager|facebook\.net|connect\.facebook|tiktok\.com|clarity\.ms|hotjar|f1genz|stats\.hstatic\.net\/beacon|doubleclick|snapchat|pinterest\.com\/ct/i;

function normalizeUrl(rawUrl, baseUrl) {
  if (!rawUrl) return '';
  let u = rawUrl.trim();
  if (!u || u.startsWith('data:') || u.startsWith('blob:') || u.startsWith('#')) return '';
  if (u.startsWith('//')) u = 'https:' + u;
  try {
    return new URL(u, baseUrl).toString();
  } catch {
    return '';
  }
}

function safeAssetFilename(urlStr, fallbackPrefix, fallbackExt) {
  let parsed;
  try { parsed = new URL(urlStr); } catch { parsed = null; }
  const rawBase = parsed ? decodeURIComponent(path.posix.basename(parsed.pathname)) : '';
  const cleaned = rawBase.replace(/[^a-zA-Z0-9._-]/g, '-').replace(/-+/g, '-');
  if (cleaned && /\.[a-z0-9]{2,5}$/i.test(cleaned)) return cleaned;
  const hash = crypto.createHash('md5').update(urlStr).digest('hex').slice(0, 8);
  return `${fallbackPrefix}-${hash}${fallbackExt}`;
}

function downloadBinaryOnce(urlStr, dest, redirects = 0) {
  return new Promise((resolve, reject) => {
    const cleanUrl = urlStr.startsWith('//') ? 'https:' + urlStr : urlStr;
    const mod = cleanUrl.startsWith('http:') ? http : https;
    mod.get(cleanUrl, { headers: { 'user-agent': 'Mozilla/5.0' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        if (redirects >= 5) return reject(new Error(`Too many redirects: ${cleanUrl}`));
        return downloadBinaryOnce(new URL(res.headers.location, cleanUrl).toString(), dest, redirects + 1)
          .then(resolve)
          .catch(reject);
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode}: ${cleanUrl}`));
      }
      const file = fs.createWriteStream(dest);
      res.pipe(file);
      file.on('finish', () => file.close(resolve));
      file.on('error', (err) => { fs.unlink(dest, () => {}); reject(err); });
      res.on('error', (err) => { file.destroy(); fs.unlink(dest, () => {}); reject(err); });
    }).on('error', (err) => {
      fs.unlink(dest, () => {});
      reject(err);
    });
  });
}

// Nội địa hóa MỌI tham chiếu còn trỏ ra site nguồn/CDN trong HTML section (theme phải tự chứa, không phụ thuộc site gốc):
//  - <link rel=stylesheet href=CDN> -> {{ 'src-NN-….css' | asset_url | stylesheet_tag }} (đúng vị trí trong DOM để giữ thứ tự cascade)
//  - srcset/imagesrcset/data-srcset/sizes trỏ CDN -> bỏ (giữ src đơn); <link rel=preload as=image> -> bỏ
//  - src/poster/data-src/href/url(...) media còn lại -> tải về assets/ và thay bằng asset_url
async function localizeSectionRemoteRefs(html, savedCssFiles) {
  const hostRe = `(?:${TARGET_HOST.replace(/\./g, '\\.')}|cdn\\.shopify\\.com)`;
  const toAbs = (u) => new URL(u.replace(/&amp;/g, '&').startsWith('//') ? 'https:' + u.replace(/&amp;/g, '&') : u.replace(/&amp;/g, '&'), RAW_PRIMARY_URL);
  const isRemote = (u) => new RegExp(`^(?:https?:)?//${hostRe}/`, 'i').test(u);
  html = html.replace(/<link\b[^>]*>/gi, (tag) => {
    const href = (tag.match(/\bhref="([^"]+)"/i) || [])[1];
    if (/\brel="stylesheet"/i.test(tag) && href && isRemote(href)) {
      const a = toAbs(href), key = a.origin + a.pathname;
      const f = savedCssFiles.find((c) => { try { const u = new URL(c.url); return u.origin + u.pathname === key; } catch { return false; } });
      if (f) return `{{ '${f.file}' | asset_url | stylesheet_tag }}`;
      console.warn(`   ⚠ Section link CSS chưa được tải về, giữ nguyên: ${href}`);
      return tag;
    }
    if (/\brel="preload"/i.test(tag) && /\bas="image"/i.test(tag)) return '';
    return tag;
  });
  html = html.replace(/\s(?:imagesrcset|data-srcset|srcset|sizes|imagesizes)="[^"]*"/gi, (m) => (new RegExp(`//${hostRe}/`, 'i').test(m) ? '' : m));
  const urlRe = new RegExp(`((?:https?:)?//${hostRe}/[^\\s"'<>)]+)`, 'gi');
  const urls = [...new Set([...html.matchAll(urlRe)].map((m) => m[1]))];
  for (const u of urls) {
    let a;
    try { a = toAbs(u); } catch { continue; }
    if (/\/(cart|products|collections|pages|blogs|search|account|checkout|apps|\.well-known)(\/|\.js|$)/i.test(a.pathname) && !/\/cdn\//.test(a.pathname)) continue; // link điều hướng, không phải tài nguyên
    if (!/\.(png|jpe?g|webp|gif|svg|avif|mp4|webm|mov|woff2?|ttf|otf|ico)$/i.test(a.pathname)) continue;
    const base = decodeURIComponent(a.pathname.split('/').pop() || 'file').replace(/[^a-zA-Z0-9._-]/g, '-');
    const filename = `rm-${crypto.createHash('sha1').update(a.origin + a.pathname).digest('hex').slice(0, 8)}-${base}`;
    const dest = path.join(ASSETS_DIR, filename);
    if (!fs.existsSync(dest)) { try { await downloadBinary(a.toString(), dest); } catch (e) { console.warn(`   ⚠ Không tải được ${a.toString()}: ${e?.message || e}`); continue; } }
    html = html.split(u).join(`{{ '${filename}' | asset_url }}`);
  }
  return html;
}

async function downloadBinary(urlStr, dest) {
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try { return await downloadBinaryOnce(urlStr, dest); }
    catch (err) { lastErr = err; await new Promise((r) => setTimeout(r, 1000 * attempt)); }
  }
  console.warn(`   ⚠️ Không tải được asset: ${urlStr} (${lastErr?.message || 'error'})`);
  return null;
}

async function fetchText(urlStr) {
  const tmpPath = path.join(CACHE_DIR, `_tmp_${crypto.createHash('md5').update(urlStr).digest('hex')}`);
  await downloadBinaryOnce(urlStr, tmpPath);
  const txt = fs.readFileSync(tmpPath, 'utf8');
  fs.unlinkSync(tmpPath);
  return txt;
}

function normalizeDomOrCssToOs(text) {
  return text
    .replace(/--shopify-/g, '--os-')
    .replace(/\bdata-shopify/g, 'data-os')
    .replace(
      /\bshopify-(section|payment-button|accelerated-checkout|buy-it-now-button|challenge|account|block|app-block|policy|model-viewer-ui|product-reviews|email-marketing-confirmation|store)/g,
      'os-$1'
    );
}

function normalizeJsToOs(jsText) {
  return jsText
    .replace(/--shopify-/g, '--os-')
    .replace(/data-shopify/g, 'data-os')
    .replace(
      /shopify-(section|payment-button|accelerated-checkout|buy-it-now-button|challenge|account|block|app-block|policy|model-viewer-ui|product-reviews|email-marketing-confirmation|store)/g,
      'os-$1'
    )
    .replace(/shopify:section:/g, 'os:section:')
    .replace(/shopify:block:/g, 'os:block:');
}

/** Localize all url(...) & normalize section/payment prefixes to os-* while preserving rule order 100%. */
async function localizeCssText(cssText, cssBaseUrl, capturedAssetsMap) {
  let cleanCss = cssText.replace(/\/\*#\s*sourceMappingURL=.*?\*\//g, '');
  const urlsToResolve = [];
  cleanCss.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (full, _q, rawRef) => {
    const abs = normalizeUrl(rawRef, cssBaseUrl);
    if (abs) urlsToResolve.push({ rawRef, abs });
    return full;
  });

  const replMap = new Map();
  for (const { rawRef, abs } of urlsToResolve) {
    if (replMap.has(rawRef)) continue;
    if (capturedAssetsMap.has(abs)) {
      replMap.set(rawRef, `./${capturedAssetsMap.get(abs)}`);
      continue;
    }
    const extMatch = abs.split('?')[0].match(/\.(woff2?|ttf|otf|eot|svg|png|jpe?g|webp|gif|css)$/i);
    if (!extMatch) continue;
    const ext = `.${extMatch[1].toLowerCase()}`;
    const fname = safeAssetFilename(abs, 'css-asset', ext);
    const dest = path.join(ASSETS_DIR, fname);
    if (!fs.existsSync(dest)) {
      await downloadBinary(abs, dest);
    }
    if (fs.existsSync(dest)) {
      capturedAssetsMap.set(abs, fname);
      replMap.set(rawRef, `./${fname}`);
    }
  }

  cleanCss = cleanCss.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (full, q, rawRef) => {
    const localRef = replMap.get(rawRef);
    return localRef ? `url("${localRef}")` : full;
  });
  return normalizeDomOrCssToOs(cleanCss);
}

function buildApiBridgeSnippet() {
  return `{% comment %}
  Universal API Gateway Bridge
  Redirects storefront AJAX calls (/cart, search, reviews, forms, disclosure) to Web-Base backend endpoints
  while preserving query parameters (?sections=, ?section_id=, ?q=, etc.) and Drawer close bindings after re-renders.
{% endcomment %}
<script>
(function() {
  if (window.__wbApiBridgeInstalled) return;
  window.__wbApiBridgeInstalled = true;

  function rewriteStorefrontUrl(rawUrl, method, headers) {
    if (typeof rawUrl !== 'string' || !rawUrl) return null;
    let parsed;
    try {
      parsed = new URL(rawUrl, window.location.origin);
    } catch {
      return null;
    }
    if (parsed.origin !== window.location.origin && !rawUrl.startsWith('/')) {
      if (rawUrl.includes('judgeme') || rawUrl.includes('yotpo')) {
        const pId = window.__PRODUCT_ID__ || '{{ product.id }}';
        return pId ? '/products/' + pId + '/reviews' : null;
      }
      return null;
    }

    const p = parsed.pathname;
    const qs = parsed.search || '';
    const accept = (headers && (headers.Accept || headers.accept || (typeof headers.get === 'function' ? headers.get('Accept') : ''))) || '';
    const xrw = (headers && (headers['X-Requested-With'] || headers['x-requested-with'] || (typeof headers.get === 'function' ? headers.get('X-Requested-With') : ''))) || '';
    const wantsAjax = parsed.searchParams.has('sections') || parsed.searchParams.has('section_id') ||
      String(accept).includes('application/json') || String(xrw).toLowerCase() === 'xmlhttprequest';

    if (p.endsWith('/cart/add') || p.endsWith('/cart/add.js') || rawUrl.includes('wc-ajax=add_to_cart') || p.includes('/api/cart/items')) {
      return '/cart/add.js' + qs;
    }
    if (p.endsWith('/cart/change') || p.endsWith('/cart/change.js') || rawUrl.includes('wc-ajax=update_cart')) {
      return '/cart/change.js' + qs;
    }
    if (p.endsWith('/cart/update') || p.endsWith('/cart/update.js')) {
      return '/cart/update.js' + qs;
    }
    if (p.endsWith('/cart/clear') || p.endsWith('/cart/clear.js')) {
      return '/cart/clear.js' + qs;
    }
    if (p.endsWith('/cart.js') || p.endsWith('/cart.json') || rawUrl.includes('wc-ajax=get_refreshed_fragments') ||
        (p === '/cart' && String(method || 'GET').toUpperCase() === 'GET' && wantsAjax)) {
      return '/cart.js' + qs;
    }
    if (p.includes('/reviews') || rawUrl.includes('judgeme') || rawUrl.includes('yotpo')) {
      const pId = window.__PRODUCT_ID__ || '{{ product.id }}';
      if (pId) return '/products/' + pId + '/reviews' + qs;
    }
    if (p.includes('/search/suggest') || rawUrl.includes('wc-ajax=predictive_search')) {
      if (!parsed.searchParams.has('q')) parsed.searchParams.set('q', '');
      return '/search/suggest.json?' + parsed.searchParams.toString();
    }
    return null;
  }

  const originalFetch = window.fetch;
  window.fetch = async function(input, init) {
    const url = typeof input === 'string' ? input : (input && input.url ? input.url : '');
    const method = (init && init.method) || (input && input.method) || 'GET';
    const headers = (init && init.headers) || (input && input.headers) || {};
    const nextUrl = rewriteStorefrontUrl(url, method, headers);
    if (nextUrl && nextUrl !== url) {
      if (typeof input === 'string') {
        input = nextUrl;
      } else {
        try {
          input = new Request(nextUrl, input);
        } catch {
          input = nextUrl;
        }
      }
    }
    return originalFetch.call(this, input, init);
  };

  const originalXhrOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function(method, url, ...rest) {
    const nextUrl = rewriteStorefrontUrl(url, method, {});
    return originalXhrOpen.call(this, method, nextUrl || url, ...rest);
  };

  // Language/locale disclosure forms -> preserve current path & append ?lang=
  document.addEventListener('submit', function(e) {
    const form = e.target && e.target.closest ? e.target.closest('form[data-disclosure-form]') : null;
    if (!form) return;
    const localeInput = form.querySelector('input[name="locale_code"], select[name="locale_code"]');
    if (!localeInput || !localeInput.value) return;
    e.preventDefault();
    try {
      const dest = new URL(window.location.href);
      dest.searchParams.set('lang', localeInput.value);
      window.location.assign(dest.toString());
    } catch {}
  });

  // Safeguard #CartDrawer Web Component close/overlay listeners after innerHTML hydration/morph
  window.__wbSyncCartDrawerBindings = function(drawerNode) {
    const drawer = drawerNode || document.getElementById('CartDrawer') || document.querySelector('cart-drawer');
    if (!drawer) return;
    const wcHost = drawer.closest('cart-drawer') || drawer;
    if (typeof wcHost.disconnectedCallback === 'function' && typeof wcHost.connectedCallback === 'function') {
      try {
        wcHost.disconnectedCallback();
        wcHost.connectedCallback();
      } catch {}
    }
    if (!drawer.__wbCloseFallbackBound) {
      drawer.__wbCloseFallbackBound = true;
      drawer.addEventListener('click', function(ev) {
        const closeTrigger = ev.target && ev.target.closest
          ? ev.target.closest('[data-drawer-close], .drawer__close, .fixed-overlay, [aria-label="Close"], [aria-label="Close drawer"]')
          : null;
        if (!closeTrigger) return;
        setTimeout(() => {
          const isStillOpen = wcHost.classList.contains('active') || wcHost.classList.contains('is-open') ||
            wcHost.classList.contains('open') || wcHost.hasAttribute('open');
          if (!isStillOpen) return;
          if (typeof wcHost.close === 'function') {
            try { wcHost.close(); } catch {}
          }
          wcHost.classList.remove('active', 'is-open', 'open');
          wcHost.removeAttribute('open');
        }, 50);
      });
    }
  };

  document.addEventListener('DOMContentLoaded', function() {
    const drawerRoot = document.getElementById('CartDrawer') || document.querySelector('cart-drawer');
    if (!drawerRoot || typeof MutationObserver !== 'function') return;
    window.__wbSyncCartDrawerBindings(drawerRoot);
    let scheduled = false;
    const observer = new MutationObserver(function() {
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(function() {
        scheduled = false;
        window.__wbSyncCartDrawerBindings(drawerRoot);
      });
    });
    observer.observe(drawerRoot, { childList: true });
  });
})();
</script>
`;
}

function ensureBaselineConfigs() {
  const schemaPath = path.join(CONFIG_DIR, 'settings_schema.json');
  const dataPath = path.join(CONFIG_DIR, 'settings_data.json');
  if (!fs.existsSync(schemaPath)) {
    fs.writeFileSync(
      schemaPath,
      JSON.stringify([
        {
          name: 'theme_info',
          theme_name: THEME_DISPLAY_NAME,
          theme_version: THEME_VERSION,
          theme_author: THEME_AUTHOR,
          section_prefix: 'os',
          theme_category: THEME_CATEGORY,
          theme_description: THEME_DESCRIPTION,
          theme_documentation_url: 'https://open-store.vn',
          theme_support_url: 'https://open-store.vn',
        },
        {
          name: 'Colors',
          settings: [
            { type: 'color', id: 'color_primary', label: 'Primary Accent', default: '#111111' },
            { type: 'color', id: 'color_background', label: 'Background', default: '#ffffff' },
            { type: 'color', id: 'color_text', label: 'Text', default: '#111111' },
          ],
        },
      ], null, 2) + '\n',
      'utf8'
    );
  }
  if (!fs.existsSync(dataPath)) {
    fs.writeFileSync(
      dataPath,
      JSON.stringify({ current: { color_primary: '#111111', color_background: '#ffffff', color_text: '#111111' } }, null, 2) + '\n',
      'utf8'
    );
  }
}

async function run() {
  console.log('\n=====================================================================');
  console.log('🚀 UNIVERSAL CLONE v2 (PRESERVE-ALL VERBATIM CSS + JS -> SAFE REFACTOR)');
  console.log('=====================================================================\n');

  const capturedCss = new Map();     // absUrl -> text
  const capturedJs = new Map();      // absUrl -> text
  const capturedBinary = new Map();  // absUrl -> saved filename

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-web-security'],
  });

  const page = await browser.newPage();
  await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36');
  await page.setViewport({ width: 1440, height: 900 });

  await page.setRequestInterception(true);
  page.on('request', (req) => {
    if (TRACKER_RE.test(req.url())) req.abort();
    else req.continue();
  });

  page.on('response', async (res) => {
    const url = res.url();
    if (TRACKER_RE.test(url) || res.status() !== 200) return;
    const type = res.request().resourceType();
    const ct = (res.headers()['content-type'] || '').toLowerCase();
    const cleanPath = url.split('?')[0].toLowerCase();

    try {
      if (type === 'stylesheet' || cleanPath.endsWith('.css') || ct.includes('text/css')) {
        if (!capturedCss.has(url)) {
          const text = await res.text();
          if (text && text.trim()) capturedCss.set(url, text);
        }
      } else if (
        (type === 'script' || ((cleanPath.endsWith('.js') || ct.includes('javascript')) && type !== 'xhr' && type !== 'fetch')) &&
        !ct.includes('application/json') &&
        !/\/cart\.js$/i.test(cleanPath)
      ) {
        if (!capturedJs.has(url) && !PLATFORM_JS_RE.test(url)) {
          const text = await res.text();
          if (text && text.trim()) capturedJs.set(url, text);
        }
      } else if (type === 'font' || /\.(woff2?|ttf|otf|eot)$/i.test(cleanPath)) {
        if (!capturedBinary.has(url)) {
          const fname = safeAssetFilename(url, 'font', path.posix.extname(cleanPath) || '.woff2');
          fs.writeFileSync(path.join(ASSETS_DIR, fname), await res.buffer());
          capturedBinary.set(url, fname);
        }
      }
    } catch {}
  });

  // --add-to-cart "<variantId>[:qty][,<variantId>[:qty]]": mồi giỏ hàng của phiên trình duyệt trước khi chụp để bóc tách được
  // markup DÒNG SẢN PHẨM của /cart và cart-drawer (nguồn chỉ render phần này khi giỏ có hàng).
  if (args['add-to-cart']) {
    await page.goto(new URL(RAW_PRIMARY_URL).origin + '/', { waitUntil: 'domcontentloaded', timeout: 60000 });
    for (const spec of String(args['add-to-cart']).split(',').filter(Boolean)) {
      const [vid, qty = '1'] = spec.split(':');
      const status = await page.evaluate(async (vid, qty) => {
        const res = await fetch('/cart/add.js', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: Number(vid), quantity: Number(qty) }) });
        return res.status;
      }, vid, qty);
      console.log(`   🛒 add-to-cart ${vid} x${qty} -> HTTP ${status}`);
    }
  }

  function templateNameFromUrl(rawUrl, statusCode, idx) {
    if (idx === 0) return 'index';
    if (statusCode === 404) return '404';
    let pathname = '/';
    try { pathname = new URL(rawUrl).pathname.toLowerCase(); } catch {}
    pathname = pathname.replace(/\/+$/, '') || '/';
    if (pathname === '/') return 'index';
    if (pathname.includes('/404')) return '404';
    if (pathname === '/collections') return 'list-collections';
    if (pathname.startsWith('/collections/')) return 'collection';
    if (pathname.startsWith('/products/')) return 'product';
    if (pathname === '/cart') return 'cart';
    if (pathname === '/search') return 'search';
    if (/^\/blogs\/[^/]+\/[^/]+$/.test(pathname)) return 'article';
    if (pathname.startsWith('/blogs/')) return 'blog';
    if (pathname.startsWith('/pages/')) return 'page';
    if (pathname.startsWith('/account/login')) return 'customers/login';
    if (pathname.startsWith('/account/register')) return 'customers/register';
    if (pathname.startsWith('/account/orders')) return 'customers/order';
    if (pathname.startsWith('/account')) return 'customers/account';
    return pathname.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `page-${idx}`;
  }

  function sha1(input) {
    return crypto.createHash('sha1').update(input).digest('hex');
  }

  const allUrlsToVisit = [RAW_PRIMARY_URL, ...EXTRA_URLS];
  let primaryRawHtml = '';
  let primaryMeta = null;
  const pageCaptures = []; // [{ templateName, url, orderedStylesheets, sectionsDOM }]
  const seenConfigDefs = new Set();

  for (let uIdx = 0; uIdx < allUrlsToVisit.length; uIdx++) {
    const targetUrl = allUrlsToVisit[uIdx];
    console.log(`[1/${uIdx === 0 ? '4' : '4+'}] Truy cập & cuộn kích hoạt lazy CSS/JS: ${targetUrl}`);
    const navResp = await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    const navStatus = navResp ? navResp.status() : 200;
    const templateName = templateNameFromUrl(targetUrl, navStatus, uIdx);

    let pageRawHtml = '';
    if (navResp) {
      try { pageRawHtml = await navResp.text(); } catch {}
    }
    if (uIdx === 0) primaryRawHtml = pageRawHtml;

    await page.evaluate(async () => {
      await new Promise((resolve) => {
        let total = 0;
        const timer = setInterval(() => {
          window.scrollBy(0, 400);
          total += 400;
          if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 100 || total > 30000) {
            clearInterval(timer);
            window.scrollTo(0, 0);
            resolve();
          }
        }, 90);
      });
    });
    await page.waitForNetworkIdle({ idleTime: 1000, timeout: 20000 }).catch(() => {});

    if (uIdx === 0) {
      await new Promise((r) => setTimeout(r, 300));
      try {
        await page.screenshot({ path: path.join(SYSTEM_THEME_DIR, 'screenshot.png') });
        console.log('📸 Đã chụp thumbnail theme: screenshot.png (1440×900)');
      } catch (scErr) {
        console.warn(`⚠️ Không thể chụp screenshot.png: ${scErr?.message || scErr}`);
      }
    }

    const candidateDefs = ALL_SECTIONS.filter((d) => {
      if (uIdx === 0) return !d.page || d.page === 'index' || d.page === 'global';
      if (d.page === templateName) return true;
      return !d.page && !seenConfigDefs.has(d.name);
    });

    const pageMeta = await page.evaluate((sectionsDef, rawHtml, tplName, isSubpage) => {
      const rawDoc = rawHtml ? new DOMParser().parseFromString(rawHtml, 'text/html') : null;

      const orderedStylesheets = [];
      document.querySelectorAll('link[rel~="stylesheet"]').forEach((lnk) => {
        if (lnk.href) orderedStylesheets.push(lnk.href);
      });

      const inlineHeadStyles = [];
      document.querySelectorAll('head style').forEach((st) => {
        const txt = st.textContent || '';
        if (txt.trim()) inlineHeadStyles.push(txt);
      });

      const orderedScripts = [];
      const inlineScripts = [];
      document.querySelectorAll('script').forEach((sc) => {
        const src = sc.getAttribute('src');
        if (src) {
          try {
            const abs = new URL(src, window.location.href).toString();
            orderedScripts.push({
              url: abs,
              defer: sc.hasAttribute('defer'),
              async: sc.hasAttribute('async'),
              type: sc.getAttribute('type') || '',
              inHead: Boolean(sc.closest('head')),
            });
          } catch {}
          return;
        }
        const stype = (sc.getAttribute('type') || '').toLowerCase();
        const txt = sc.textContent || '';
        const inSection = Boolean(sc.closest('[id^="shopify-section-"], section'));
        if (inSection || !txt.trim()) return;
        if (/fbq|gtag|dataLayer|clarity|hotjar|__st\s*=|ShopifyAnalytics/i.test(txt)) return;
        if (stype === 'application/json' || stype === 'importmap' || stype === 'application/ld+json' || txt.length < 15000) {
          inlineScripts.push({
            id: sc.getAttribute('id') || '',
            type: sc.getAttribute('type') || '',
            inHead: Boolean(sc.closest('head')),
            text: txt,
          });
        }
      });

      function cleanAndExtractElement(el, rawEl, secName, displayName, sel, isGlobalHint) {
        const cloneEl = (rawEl || el).cloneNode(true);
        if (cloneEl.classList) cloneEl.classList.add(`${secName}-section`);

        cloneEl.querySelectorAll('*').forEach((node) => {
          for (const attr of ['onclick', 'onchange', 'oninput', 'onsubmit', 'onmouseover', 'onmouseout']) {
            const val = node.getAttribute(attr);
            if (val && /fbq|gtag|dataLayer|ga\(|clarity|tiktok|snaptr/i.test(val)) node.removeAttribute(attr);
          }
          if (node.classList && (node.classList.contains('swiper-slide') || node.classList.contains('swiper-wrapper') || node.classList.contains('swiper'))) {
            const style = node.getAttribute('style') || '';
            if (/width|transform|margin-right|transition/.test(style)) node.removeAttribute('style');
          }
        });

        cloneEl.querySelectorAll('script').forEach((sc) => {
          const stxt = sc.textContent || '';
          if (sc.src || /fbq|gtag|dataLayer/i.test(stxt)) sc.remove();
        });

        // <template> không nằm trong querySelectorAll thường: gom cả template.content (lồng nhau) để tách SVG/ảnh.
        const scanRoots = [cloneEl];
        for (let ri = 0; ri < scanRoots.length; ri++) scanRoots[ri].querySelectorAll('template').forEach((t) => scanRoots.push(t.content));
        const queryAllRoots = (sel) => scanRoots.flatMap((r) => Array.from(r.querySelectorAll(sel)));
        const svgList = [];
        queryAllRoots('svg').forEach((svg, idx) => {
          const iconName = `${secName}-icon-${idx + 1}`;
          svgList.push({ iconName, html: svg.outerHTML });
          svg.parentNode.replaceChild(document.createTextNode(`___SVG_MARKER_${iconName}___`), svg);
        });

        const imgList = [];
        queryAllRoots('img').forEach((img, idx) => {
          const src = img.getAttribute('src') || img.getAttribute('data-src') || '';
          if (!src || src.startsWith('data:')) return;
          try {
            const abs = new URL(src.startsWith('//') ? 'https:' + src : src, window.location.href).toString();
            const cleanPath = abs.split('?')[0];
            const ext = (cleanPath.match(/\.(png|jpe?g|webp|gif|svg|avif)$/i)?.[0]) || '.jpg';
            const base = decodeURIComponent(cleanPath.split('/').pop() || `img-${idx + 1}${ext}`).replace(/[^a-zA-Z0-9._-]/g, '-');
            const filename = `${secName}-${base.includes('.') ? base : base + ext}`;
            imgList.push({ url: abs, filename });
            img.removeAttribute('srcset');
            img.removeAttribute('data-srcset');
            img.removeAttribute('sizes');
            img.setAttribute('src', `___IMG_MARKER_${filename}___`);
          } catch {}
        });

        const rawTag = (cloneEl.tagName || 'section').toLowerCase();
        const isSectionShell = /^(?:shopify|os)-section-/i.test(el.id || '') || cloneEl.classList.contains('shopify-section') || cloneEl.classList.contains('os-section');
        const allowedSchemaTags = ['section', 'aside', 'article', 'header', 'footer', 'nav', 'div'];
        const wrapperTag = isSectionShell && allowedSchemaTags.includes(rawTag) ? rawTag : 'section';
        const wrapperClass = isSectionShell ? (cloneEl.getAttribute('class') || '') : '';

        return {
          name: secName,
          displayName: displayName || secName,
          id: el.id || '',
          sel: sel || '',
          isGlobal: isGlobalHint,
          wrapperTag,
          wrapperClass,
          outerHTML: isSectionShell ? cloneEl.innerHTML : cloneEl.outerHTML,
          svgList,
          imgList,
        };
      }

      const sectionsDOM = [];
      const matchedElements = new Set();

      for (const def of sectionsDef) {
        let el = null;
        if (def.sel?.startsWith('#')) el = document.getElementById(def.sel.slice(1));
        if (!el && def.sel) { try { el = document.querySelector(def.sel); } catch {} }
        if (!el && def.altSel) { try { el = document.querySelector(def.altSel); } catch {} }
        if (!el) el = document.querySelector(`[id*="${def.name}"], .${def.name}-section, .section-${def.name}`);
        if (!el) continue;

        matchedElements.add(el);
        let rawEl = null;
        if (rawDoc && el.id) { try { rawEl = rawDoc.getElementById(el.id); } catch {} }
        if (!rawEl && rawDoc && def.sel) { try { rawEl = rawDoc.querySelector(def.sel); } catch {} }
        const isGlobalHint = /shopify-section-sections--/.test(def.sel || el.id || '') || def.name === 'header' || def.name === 'footer' || def.page === 'global';
        sectionsDOM.push(cleanAndExtractElement(el, rawEl, def.name, def.displayName, def.sel, isGlobalHint));
      }

      // Auto-discover subpage <main> sections that were not explicitly listed in sections.json
      if (isSubpage) {
        const mainRoot = document.querySelector('main, #MainContent, [role="main"]') || document.body;
        const candidates = Array.from(mainRoot.querySelectorAll('[id^="shopify-section-"], :scope > section'));
        let autoIdx = 0;
        const usedAutoNames = new Set(sectionsDOM.map((s) => s.name));
        for (const el of candidates) {
          if (matchedElements.has(el)) continue;
          if (/shopify-section-sections--/.test(el.id || '')) continue;
          if (el.closest('header, footer, [id^="shopify-section-sections--"]')) continue;
          const idTail = (el.id || '').replace(/^shopify-section-(?:template--\d+__)?/i, '').replace(/-[a-z0-9]{5,}$/i, '').replace(/[^a-z0-9-]+/gi, '-').toLowerCase();
          let autoName = '';
          if (tplName === '404') autoName = usedAutoNames.has('main-404') ? `404-${idTail || ++autoIdx}` : 'main-404';
          else if (tplName.startsWith('customers/')) {
            const sub = tplName.split('/')[1] || 'login';
            const cand = `main-customer-${sub}`;
            autoName = usedAutoNames.has(cand) ? `${cand}-${++autoIdx}` : cand;
          } else if (idTail && /^main/.test(idTail)) {
            autoName = usedAutoNames.has(idTail) ? `${idTail}-${++autoIdx}` : idTail;
          } else {
            const defName = `main-${tplName.replace(/[^a-z0-9]+/g, '-')}`;
            autoName = usedAutoNames.has(defName) ? (idTail && !usedAutoNames.has(idTail) ? idTail : `${defName}-${++autoIdx}`) : defName;
          }
          usedAutoNames.add(autoName);
          let rawEl = null;
          if (rawDoc && el.id) { try { rawEl = rawDoc.getElementById(el.id); } catch {} }
          const display = autoName.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
          sectionsDOM.push(cleanAndExtractElement(el, rawEl, autoName, display, el.id ? `#${el.id}` : '', false));
        }
      }

      return {
        title: document.title || 'Storefront',
        bodyClass: (document.body.className || '').split(/\s+/).filter((c) => c && !/^(page-loaded|modal-show|modal-showing|scroll-locked|overflow-hidden)$/.test(c)).join(' '),
        bodyAttrs: Array.from(document.body.attributes).filter((a) => !/^(class|style|data-initializing)$/.test(a.name)).map((a) => (a.value === '' ? a.name : `${a.name}="${a.value.replace(/"/g, '&quot;')}"`)).join(' '),
        ...(() => {
          const mainEl = document.querySelector('main, #MainContent');
          const wrapEl = mainEl && mainEl.parentElement && mainEl.parentElement !== document.body ? mainEl.parentElement : null;
          const top = wrapEl || mainEl;
          const skipTags = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'LINK', 'IFRAME']);
          const pre = [];
          if (top) {
            for (const c of Array.from(document.body.children)) {
              if (c === top || c.contains(top)) break;
              if (skipTags.has(c.tagName) || /^(shopify-section|web-pixels|shopify-block)/.test(c.id || '') || c.querySelector('[id^="shopify-section"]')) continue;
              pre.push(c.outerHTML.replace(/\s+/g, ' '));
            }
          }
          return {
            wrapperClass: wrapEl ? wrapEl.className : '',
            mainClass: mainEl ? mainEl.className : '',
            bodyPre: pre,
          };
        })(),
        htmlClass: (document.documentElement.className || '').split(/\s+/).filter((c) => c && !/^(js|has-sticky-header|shopify-design-mode)$/.test(c)).concat('no-js').join(' '),
        orderedStylesheets,
        inlineHeadStyles,
        orderedScripts,
        inlineScripts,
        sectionsDOM,
      };
    }, candidateDefs, pageRawHtml, templateName, uIdx > 0);

    for (const s of pageMeta.sectionsDOM) seenConfigDefs.add(s.name);
    if (uIdx === 0) primaryMeta = pageMeta;
    pageCaptures.push({
      templateName,
      url: targetUrl,
      orderedStylesheets: pageMeta.orderedStylesheets,
      orderedScripts: pageMeta.orderedScripts,
      sectionsDOM: pageMeta.sectionsDOM,
    });
  }

  await browser.close();

  const dedupStats = {
    cssSkippedDuplicates: 0,
    jsSkippedDuplicates: 0,
    svgSkippedDuplicates: 0,
    imgSkippedDuplicates: 0,
    sectionsDeduplicated: 0,
  };

  console.log(`\n[2/4] Đang lọc trùng & lưu nguyên vẹn CSS (${capturedCss.size} URLs) + JS (${capturedJs.size} URLs) + Fonts (${capturedBinary.size})...`);

  for (const pc of pageCaptures) {
    for (const cssUrl of pc.orderedStylesheets) {
      if (!TRACKER_RE.test(cssUrl) && !capturedCss.has(cssUrl)) {
        try { capturedCss.set(cssUrl, await fetchText(cssUrl)); } catch {}
      }
    }
    for (const sc of pc.orderedScripts) {
      if (!TRACKER_RE.test(sc.url) && !PLATFORM_JS_RE.test(sc.url) && !capturedJs.has(sc.url)) {
        try { capturedJs.set(sc.url, await fetchText(sc.url)); } catch {}
      }
    }
  }

  const orderedCssUrls = [
    ...primaryMeta.orderedStylesheets.filter((u) => capturedCss.has(u)),
    ...Array.from(capturedCss.keys()).filter((u) => !primaryMeta.orderedStylesheets.includes(u)),
  ];
  const savedCssFiles = [];
  const savedCssByHash = new Map();
  const cssFileByUrl = new Map();
  for (let i = 0; i < orderedCssUrls.length; i++) {
    const cssUrl = orderedCssUrls[i];
    const localized = await localizeCssText(capturedCss.get(cssUrl), cssUrl, capturedBinary);
    const hash = sha1(localized);
    const isPrimary = primaryMeta.orderedStylesheets.includes(cssUrl);
    if (savedCssByHash.has(hash)) {
      dedupStats.cssSkippedDuplicates++;
      const existing = savedCssByHash.get(hash);
      if (isPrimary) existing.primary = true;
      cssFileByUrl.set(cssUrl, existing);
      savedCssFiles.push({ ...existing, url: cssUrl, dedupOf: existing.file });
      continue;
    }
    const baseName = safeAssetFilename(cssUrl, `style-${i + 1}`, '.css').replace(/\.css$/i, '');
    const outName = `src-${String(savedCssByHash.size + 1).padStart(2, '0')}-${baseName}.css`;
    fs.writeFileSync(path.join(ASSETS_DIR, outName), localized, 'utf8');
    const entry = { file: outName, url: cssUrl, primary: isPrimary };
    savedCssByHash.set(hash, entry);
    cssFileByUrl.set(cssUrl, entry);
    savedCssFiles.push(entry);
  }

  let hasInlineHeadCss = false;
  if (primaryMeta.inlineHeadStyles.length > 0) {
    const combinedInline = [];
    for (const rawBlock of primaryMeta.inlineHeadStyles) {
      combinedInline.push(await localizeCssText(rawBlock, RAW_PRIMARY_URL, capturedBinary));
    }
    fs.writeFileSync(path.join(ASSETS_DIR, 'src-inline-head.css'), combinedInline.join('\n\n'), 'utf8');
    hasInlineHeadCss = true;
  }

  const savedJsMap = new Map(); // url -> filename
  const savedJsByHash = new Map(); // sha1 -> filename
  const usedJsNames = new Set();
  const allOrderedScriptUrls = pageCaptures.flatMap((p) => p.orderedScripts.map((s) => s.url));
  const orderedJsUrls = [
    ...allOrderedScriptUrls.filter((u) => capturedJs.has(u)),
    ...Array.from(capturedJs.keys()),
  ];
  for (let i = 0; i < orderedJsUrls.length; i++) {
    const jsUrl = orderedJsUrls[i];
    if (savedJsMap.has(jsUrl)) continue;
    const cleanJs = normalizeJsToOs(capturedJs.get(jsUrl).replace(/\/\/[#@]\s*sourceMappingURL=.*$/gm, ''));
    const hash = sha1(cleanJs);
    if (savedJsByHash.has(hash)) {
      dedupStats.jsSkippedDuplicates++;
      savedJsMap.set(jsUrl, savedJsByHash.get(hash));
      continue;
    }
    let fname = safeAssetFilename(jsUrl, `script-${i + 1}`, '.js');
    if (usedJsNames.has(fname)) {
      fname = `${String(i + 1).padStart(2, '0')}-${fname}`;
    }
    usedJsNames.add(fname);
    fs.writeFileSync(path.join(ASSETS_DIR, fname), cleanJs, 'utf8');
    savedJsByHash.set(hash, fname);
    savedJsMap.set(jsUrl, fname);
  }

  console.log(`   ✔ Đã lưu ${savedCssByHash.size} CSS files (lọc trùng ${dedupStats.cssSkippedDuplicates})${hasInlineHeadCss ? ' + src-inline-head.css' : ''} và ${savedJsByHash.size} JS files (lọc trùng ${dedupStats.jsSkippedDuplicates}).`);

  fs.writeFileSync(path.join(SNIPPETS_DIR, 'api-bridge.liquid'), buildApiBridgeSnippet(), 'utf8');

  const svgByHash = new Map(); // sha1 -> iconName
  const imgByHash = new Map(); // sha1 -> canonical filename
  const imgNameByUrl = new Map(); // imgUrl -> canonical filename
  const savedSections = new Map(); // sectionName -> { hash, isGlobal }
  const pageTemplates = new Map(); // templateName -> { bodySections: [], subpageCssFiles: [] }

  console.log(`[3/4] Đang xuất sections đa trang + lọc trùng SVG/Ảnh/Section...`);
  for (const pc of pageCaptures) {
    const subpageOnlyCss = [...new Set(
      pc.orderedStylesheets
        .map((u) => cssFileByUrl.get(u))
        .filter((entry) => entry && !entry.primary)
        .map((entry) => entry.file)
    )];
    const pageBodyOrder = [];
    let attachedSubpageCss = false;

    for (const sec of pc.sectionsDOM) {
      // Deduplicate SVG icons by normalized markup SHA1
      const svgRemap = new Map();
      for (const s of sec.svgList) {
        const normSvg = s.html.replace(/\s+/g, ' ').trim();
        const svgHash = sha1(normSvg);
        if (svgByHash.has(svgHash)) {
          dedupStats.svgSkippedDuplicates++;
          svgRemap.set(s.iconName, svgByHash.get(svgHash));
        } else {
          svgByHash.set(svgHash, s.iconName);
          svgRemap.set(s.iconName, s.iconName);
          fs.writeFileSync(path.join(ICONS_DIR, `${s.iconName}.svg`), s.html, 'utf8');
        }
      }

      // Deduplicate downloaded images by binary content SHA1
      const imgRemap = new Map();
      for (const img of sec.imgList) {
        if (imgNameByUrl.has(img.url)) {
          dedupStats.imgSkippedDuplicates++;
          imgRemap.set(img.filename, imgNameByUrl.get(img.url));
          continue;
        }
        const dest = path.join(ASSETS_DIR, img.filename);
        if (!fs.existsSync(dest)) await downloadBinary(img.url, dest);
        if (fs.existsSync(dest)) {
          const bufHash = sha1(fs.readFileSync(dest));
          if (imgByHash.has(bufHash)) {
            const canonical = imgByHash.get(bufHash);
            if (canonical !== img.filename) fs.unlinkSync(dest);
            dedupStats.imgSkippedDuplicates++;
            imgNameByUrl.set(img.url, canonical);
            imgRemap.set(img.filename, canonical);
          } else {
            imgByHash.set(bufHash, img.filename);
            imgNameByUrl.set(img.url, img.filename);
            imgRemap.set(img.filename, img.filename);
          }
        }
      }

      let html = sec.outerHTML.replace(/___SVG_MARKER_([a-zA-Z0-9_-]+)___/g, (_m, iName) => {
        return `{% icon '${svgRemap.get(iName) || iName}' %}`;
      });
      html = html.replace(/___IMG_MARKER_([^_]+(?:_[^_]+)*?)___/g, (_m, fName) => {
        return `{{ '${imgRemap.get(fName) || fName}' | asset_url }}`;
      });
      html = await localizeSectionRemoteRefs(html, savedCssFiles);

      if (sec.id) {
        if (/^(shopify|os)-section-/.test(sec.id)) {
          html = html.split(sec.id).join('os-section-{{ section.id }}');
          const bareId = sec.id.replace(/^(shopify|os)-section-/, '');
          if (bareId) html = html.split(bareId).join('{{ section.id }}');
        } else {
          html = html.replace(new RegExp(`id=(["'])${sec.id}\\1`, 'g'), `id=$1os-section-{{ section.id }}$1`);
        }
      }
      html = normalizeDomOrCssToOs(html)
        .replace(new RegExp(`https?:\\\\?/\\\\?/${TARGET_HOST.replace(/\./g, '\\.')}`, 'gi'), '{{ request.origin }}')
        .replace(/(\r?\n\s*){3,}/g, '\n\n');

      const secHash = sha1(html);
      let finalSecName = sec.name;

      // Global / identical shared section deduplication across routes
      if (savedSections.has(finalSecName)) {
        const existing = savedSections.get(finalSecName);
        if (existing.hash === secHash || sec.isGlobal) {
          dedupStats.sectionsDeduplicated++;
          if (!sec.isGlobal && !pageBodyOrder.includes(finalSecName)) {
            pageBodyOrder.push(finalSecName);
          }
          continue;
        }
        finalSecName = `${sec.name}-${pc.templateName.replace(/[^a-z0-9]+/gi, '-')}`;
      }

      // Attach subpage-only CSS inside the first body section of that subpage so global head stays unpolluted
      if (!sec.isGlobal && !attachedSubpageCss && subpageOnlyCss.length > 0 && !args['link-extra-css']) {
        const subCssTags = subpageOnlyCss.map((cf) => `{{ '${cf}' | asset_url | stylesheet_tag }}`).join('\n');
        html = `${subCssTags}\n${html}`;
        attachedSubpageCss = true;
      }

      const rawWrapClasses = normalizeDomOrCssToOs(sec.wrapperClass || '')
        .split(/\s+/)
        .filter((c) => c && c !== 'os-section' && c !== 'shopify-section');
      const schemaClassTokens = Array.from(new Set([...rawWrapClasses, `${finalSecName}-section`]));

      const liquid = `${html}\n\n{% schema %}\n${JSON.stringify({
        name: sec.displayName,
        tag: sec.wrapperTag || 'section',
        class: schemaClassTokens.join(' '),
        settings: [],
      }, null, 2)}\n{% endschema %}\n`;
      fs.writeFileSync(path.join(SECTIONS_DIR, `${finalSecName}.liquid`), liquid, 'utf8');
      savedSections.set(finalSecName, { hash: secHash, isGlobal: sec.isGlobal });
      if (!sec.isGlobal && !pageBodyOrder.includes(finalSecName)) {
        pageBodyOrder.push(finalSecName);
      }
      console.log(`   ✔ [${pc.templateName.padEnd(16)} / ${finalSecName.padEnd(22)}] imgs: ${sec.imgList.length}, icons: ${sec.svgList.length}`);
    }

    pageTemplates.set(pc.templateName, { bodySections: pageBodyOrder, subpageCssFiles: subpageOnlyCss });
  }

  // Auto-generate clean layout/theme.liquid loading verbatim primary CSS + all deduplicated JS in exact source order
  const isGlobalSec = (s) => s.isGlobal || /shopify-section-sections--/.test(s.sel || '') || s.name === 'header' || s.name === 'footer';
  const layoutPath = path.join(LAYOUT_DIR, 'theme.liquid');
  if (!fs.existsSync(layoutPath) || FORCE_LAYOUT) {
    const primaryCssUnique = [];
    const seenCssOut = new Set();
    for (const c of savedCssFiles) {
      if ((c.primary || args['link-extra-css']) && !seenCssOut.has(c.file)) {
        seenCssOut.add(c.file);
        primaryCssUnique.push(c.file);
      }
    }
    const cssTags = primaryCssUnique.map((file) => `  {{ '${file}' | asset_url | stylesheet_tag }}`);
    if (hasInlineHeadCss) cssTags.push(`  {{ 'src-inline-head.css' | asset_url | stylesheet_tag }}`);

    const uniqueScripts = [];
    const seenScriptFiles = new Set();
    for (const s of pageCaptures.flatMap((p) => p.orderedScripts)) {
      const fname = savedJsMap.get(s.url);
      if (!fname || seenScriptFiles.has(fname)) continue;
      seenScriptFiles.add(fname);
      uniqueScripts.push({ ...s, fname });
    }
    const headScriptTags = uniqueScripts.map((s) => {
      const typeAttr = s.type ? ` type="${s.type}"` : '';
      const deferAttr = s.defer ? ' defer="defer"' : '';
      const asyncAttr = !s.defer && s.async ? ' async="async"' : '';
      return `  <script src="{{ '${s.fname}' | asset_url }}"${typeAttr}${deferAttr}${asyncAttr}></script>`;
    });

    const THEME_GLOBAL_RE = /\b[A-Za-z]*Theme\s*=\s*(?:window\.[A-Za-z]*Theme\s*\|\|\s*)?\{|\b[A-Za-z]*Theme\.(?:settings|config|routes|[A-Za-z]+Strings)\s*=/;
    const inlineJsonTags = primaryMeta.inlineScripts
      .filter((s) => s.type === 'importmap' || s.type === 'application/json' || ((!s.type || s.type === 'text/javascript') && THEME_GLOBAL_RE.test(s.text) && !/import\s+\*\s+as|<\/script/i.test(s.text)))
      .map((s) => `  <script${s.id ? ` id="${s.id}"` : ''}${s.type ? ` type="${s.type}"` : ''}>{% raw %}${s.text}{% endraw %}</script>`);

    const hasHeader = savedSections.has('header');
    const hasFooter = savedSections.has('footer');
    const hIdx = primaryMeta.sectionsDOM.findIndex((s) => s.name === 'header');
    const fIdx = primaryMeta.sectionsDOM.findIndex((s) => s.name === 'footer');
    const isExtraGlobal = (s) => isGlobalSec(s) && s.name !== 'header' && s.name !== 'footer';
    const globalTag = (s) => `  {% section '${s.name}' %}\n`;
    const preHeaderTags = primaryMeta.sectionsDOM.filter((s, i) => isExtraGlobal(s) && hIdx >= 0 && i < hIdx).map(globalTag).join('');
    const preFooterTags = primaryMeta.sectionsDOM.filter((s, i) => isExtraGlobal(s) && i > hIdx && (fIdx < 0 || i < fIdx)).map(globalTag).join('');
    const postFooterTags = primaryMeta.sectionsDOM.filter((s, i) => isExtraGlobal(s) && fIdx >= 0 && i > fIdx).map(globalTag).join('');

    const layoutLiquid = `<!doctype html>
<html class="${primaryMeta.htmlClass}" lang="{{ request.locale.iso_code | default: 'vi' }}">
<head>
  <meta charset="utf-8">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>{% if page_title %}{{ page_title }} &ndash; {% endif %}{{ shop.name | default: '${THEME_SLUG}' }}</title>
  {% if page_description %}<meta name="description" content="{{ page_description | escape }}">{% endif %}

  {% render 'api-bridge' %}
${cssTags.join('\n')}
${inlineJsonTags.join('\n')}
${headScriptTags.join('\n')}
  {{ content_for_header }}
</head>
<body class="${primaryMeta.bodyClass}"${primaryMeta.bodyAttrs ? ' ' + primaryMeta.bodyAttrs : ''}>
${(primaryMeta.bodyPre || []).map((h) => '  ' + h + '\n').join('')}${primaryMeta.wrapperClass ? `  <div class="${primaryMeta.wrapperClass}">\n` : ''}${preHeaderTags}${hasHeader ? "  {% section 'header' %}\n" : ''}  <main id="MainContent"${primaryMeta.mainClass ? ` class="${primaryMeta.mainClass}"` : ''} role="main" tabindex="-1">
    {{ content_for_layout }}
  </main>
${preFooterTags}${hasFooter ? "  {% section 'footer' %}\n" : ''}${primaryMeta.wrapperClass ? '  </div>\n' : ''}${postFooterTags}</body>
</html>
`;
    fs.writeFileSync(layoutPath, layoutLiquid, 'utf8');
    console.log(`   ✔ Đã tạo layout/theme.liquid (bảo tồn đúng thứ tự CSS & JS gốc, lọc trùng sạch).`);
  }

  // Auto-generate templates/*.json for every visited route (index, collection, product, login, 404, etc.)
  const TEMPLATES_DIR = path.join(SYSTEM_THEME_DIR, 'templates');
  fs.mkdirSync(TEMPLATES_DIR, { recursive: true });
  for (const [tplName, tplInfo] of pageTemplates.entries()) {
    const outPath = path.join(TEMPLATES_DIR, `${tplName}.json`);
    if (!fs.existsSync(outPath) || FORCE_LAYOUT) {
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      const sectionsObj = {};
      const orderArr = [];
      const hasPlainMain = tplInfo.bodySections.includes('main');
      for (const sName of tplInfo.bodySections) {
        // Key phải duy nhất: nhiều section "main-*" (vd breadcrumbs tự phát hiện + nội dung chính) không được đè nhau.
        // Section tên đúng "main" luôn giữ key "main"; chỉ khi không có thì section "main-*" đầu tiên mượn key này.
        let key = sName === 'main' || (sName.startsWith('main-') && !hasPlainMain) ? 'main' : sName;
        if (sectionsObj[key]) key = sName;
        for (let n = 2; sectionsObj[key]; n++) key = `${sName}-${n}`;
        sectionsObj[key] = { type: sName, settings: {} };
        orderArr.push(key);
      }
      fs.writeFileSync(outPath, JSON.stringify({ sections: sectionsObj, order: orderArr }, null, 2) + '\n', 'utf8');
      console.log(`   ✔ Đã tạo templates/${tplName}.json (${orderArr.length} sections).`);
    }
  }

  ensureBaselineConfigs();

  fs.writeFileSync(
    path.join(CACHE_DIR, 'clone_manifest.json'),
    JSON.stringify({
      clonedAt: new Date().toISOString(),
      mode: 'verbatim-multi-page-dedup',
      primaryUrl: RAW_PRIMARY_URL,
      extraUrls: EXTRA_URLS,
      stylesheets: savedCssFiles,
      hasInlineHeadCss,
      scripts: Array.from(savedJsMap.entries()).map(([url, file]) => ({ file, url })),
      fonts: Array.from(capturedBinary.values()),
      sections: Array.from(savedSections.keys()),
      pages: Object.fromEntries(Array.from(pageTemplates.entries()).map(([k, v]) => [k, v.bodySections])),
      dedupStats,
    }, null, 2) + '\n',
    'utf8'
  );

  // Sync to tenant theme directory if provided
  if (TENANT_THEME_DIR) {
    [ASSETS_DIR, SECTIONS_DIR, SNIPPETS_DIR, LAYOUT_DIR, CONFIG_DIR, TEMPLATES_DIR].forEach((srcSub) => {
      const rel = path.relative(SYSTEM_THEME_DIR, srcSub);
      const dstSub = path.join(TENANT_THEME_DIR, rel);
      fs.mkdirSync(dstSub, { recursive: true });
      fs.cpSync(srcSub, dstSub, { recursive: true });
    });
    console.log(`\n✅ Đồng bộ sang tenant theme: ${TENANT_THEME_DIR}`);
  }

  // Snapshot DOM Lock baseline immediately
  console.log('\n[4/4] Khởi tạo DOM Lock & tổng kết...');
  try {
    execSync(`npx tsx scripts/validateCloneDomLock.ts --snapshot "${SYSTEM_THEME_DIR}"`, { stdio: 'inherit' });
  } catch (err) {
    console.warn('⚠️ Không thể tạo dom_lock.json tự động:', err?.message || err);
  }

  console.log(`\n🎉 HOÀN TẤT GIAI ĐOẠN 1 (VERBATIM CLONE) TẠI: ${SYSTEM_THEME_DIR}`);
  console.log('👉 Bước kế tiếp:');
  console.log(`   1. Kiểm tra & hoàn thiện khai báo theme (theme_info + theme_category + screenshot.png) tại "${SYSTEM_THEME_DIR}/config/settings_schema.json"`);
  console.log(`   2. Chụp baseline chuẩn: node scripts/verify_theme_visual_baseline.mjs --capture --base-url <LOCAL_URL> --out "${SYSTEM_THEME_DIR}/.cache/visual_baseline"`);
  console.log('   3. Liquid hóa dữ liệu động (Giai đoạn 2) giữ nguyên CSS/JS gốc');
  console.log('   4. Đổi thương hiệu / Icon SVG / Viết lại JS W3C / PostCSS tách CSS & nối Theme Settings (Giai đoạn 3), rồi chạy --compare chốt 0% sai khác.\n');
}

run().catch((err) => {
  console.error('❌ Clone pipeline lỗi:', err);
  process.exit(1);
});
