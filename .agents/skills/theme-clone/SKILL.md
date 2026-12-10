---
name: theme-clone
description: Quy trình khép kín 3 giai đoạn bóc tách và tái dựng Theme Shopify OS 2.0 trên Web-Base Liquid engine cho mọi website (bảo toàn 100% giao diện & CSS/JS gốc, 0% vỡ UI).
---

> Nguồn: web-base `.agents/skills/theme-clone/SKILL.md` (master, fetch ngày 2026-12-10 qua GitHub API). Đã thích ứng cho openc-cli: lệnh web-base đổi thành lệnh `openc`, preview qua `openc serve` cổng 3100, không cần Postgres/tenant.


# Quy Chuẩn Bóc Tách & Tái Dựng Theme OS 2.0 (Zero UI Regression)

> [!IMPORTANT]
> **KỶ LUẬT SỐNG CÒN CHỐNG VỠ UI KHI CLONE MỌI WEBSITE (SHOPIFY / WORDPRESS / WEBFLOW / CUSTOM):**
> 1. **Độc lập 100% — Cấm dùng Tailwind/Atomic UI khi đang clone:** Giai đoạn 1–2 giữ nguyên 100% HTML/CSS/class/biến CSS của site nguồn. Mọi quy chuẩn schema, picker, Liquid & QA đều nằm trọn trong skill `theme-clone` này.
> 2. **Triết lý "Bảo tồn CSS & JS gốc trước — Tách gọt & refactor sau":**
>    - **Giai đoạn 1 (Verbatim Clone):** Tải về **NGUYÊN BẢN 100%** mọi stylesheet (`<link>` + `<style>` + `@font-face`/font files) và mọi `.js` theo **đúng thứ tự nguồn**; chuẩn hóa đồng bộ `shopify-section`/`shopify:section:` $\to$ `os-section`/`os:section:` trên cả CSS + JS + HTML; **TUYỆT ĐỐI CẤM lọc rule CSS theo `querySelectorAll` hay đảo thứ tự `@media`** (sẽ giết chết toàn bộ CSS drawer, modal, tab, mobile, trang con gây vỡ layout). Ngay cuối Giai đoạn 1, chốt **3 lớp khóa**: `.cache/dom_lock.json`, `.cache/css_lock.json`, và **Visual Baseline Stage 1** (`--capture`) **TRƯỚC KHI** sửa bất kỳ section nào.
>    - **Giai đoạn 2 (Liquid hóa trên nền sống — Zero Memory Rewrite):** Soi X-Quang section trước khi sửa (`profile_section_slots.mjs` / `xray_theme_sections.mjs`), **chỉ thay text động, `img[src]`, `a[href]` và vòng lặp dữ liệu** — giữ nguyên toàn bộ wrapper, class gốc, CSS vars (`--f-columns-*`), `:where()` specificity và `data-*`/`js-*` hooks. Sửa xong đối chiếu lại `dom_lock`, `css_lock`, `xray --strict`, **`verify_theme_visual_baseline.mjs --compare` so với Stage 1** và `verify_theme_runtime_gate.mjs`. *(Nếu nhiều section dùng chung Subagents song song, AI Coordinator tự đọc `sections/*.liquid` + `.cache/section_xray.json` để chia nhóm hợp lý).*
>    - **Giai đoạn 3 (De-brand, W3C JS, CSS Tokens — Canh gác 0% Pixel Diff):** Mọi bước đổi slug/icon Lucide/Google Fonts/AST rename/W3C JS/PostCSS/Settings đều canh gác bằng `--capture` $\to$ `--compare` ($\le 0.1\%$ pixel diff, `0` DOM issues) + **Interaction Smoke Gate** (Desktop + Mobile `hasTouch: true` & `false`).
> 3. **Cấm xả file tạm vào `scripts/`:** `sections.json`, file dump hay script chạy 1 lần chỉ đặt trong `<theme-dir>/.cache/` hoặc `scratch/`.

---

## Giai Đoạn 1: Tạo Tenant, Seed Store Gốc & Verbatim Clone

### Bước 1.0 — Cấp phát Tenant & Seed dữ liệu từ chính site nguồn
```bash
# openc-cli KHÔNG cấp phát tenant và KHÔNG có provision-theme-tenant.ts:
# chỉ cần đặt theme vào <theme-dir>/ rồi preview — openc serve tự seed demo/ vào SQLite.
openc serve <theme-dir> --port 3100
# Muốn giữ DB giữa các lần chạy: openc serve <theme-dir> --port 3100 --db <file.sqlite>
# Kéo /collections.json, /products.json từ site nguồn (--source-url) là tính năng
# của web-base; trong openc-cli, dữ liệu demo phải tự viết trong demo/ (xem theme-demo-package).
```
- **Single Source of Truth:** `openc serve` đọc trực tiếp `<theme-dir>/` — **cấm** copy theme sang thư mục khác để preview. Dữ liệu demo seed lại từ `demo/` mỗi lần chạy (trừ khi dùng `--db` file cố định).

### Bước 1.1 — Khảo sát DOM nguồn & Lập `<theme-dir>/.cache/sections.json`
1. Mở trang nguồn trên browser thật, đóng cookie/age-gate popup nếu che màn hình, cuộn hết trang để kích hoạt lazy sections.
2. Thu thập các tuyến trang cho `--extra-urls`: `/collections`, `/collections/<h>`, `/products/<h>`, `/search?q=a`, `/cart`, `/blogs/<h>`, `/blogs/<h>/<article>`, `/pages/<h>`, `/account/login`, `/404`. (`/account/login` không có route trong openc-cli — bỏ khỏi danh sách khi preview bằng `openc serve`, kiểm tra trên server web-base thật.)
3. Lập manifest JSON array đúng thứ tự DOM trang chủ:
   ```json
   [
     { "name": "header", "displayName": "Header", "sel": "#shopify-section-sections--...__header" },
     { "name": "hero", "displayName": "Hero Banner", "sel": "#shopify-section-template--...__hero" },
     { "name": "footer", "displayName": "Footer", "sel": "#shopify-section-sections--...__footer" }
   ]
   ```

### Bước 1.2 — Chạy `pipeline_universal_clone.mjs` (script web-base — Đa trang + Lọc trùng 5 tầng + Khóa DOM)
```bash
# Đã port sang openc-cli scripts/pipeline_universal_clone.mjs — chạy từ thư mục gốc openc-cli:
node scripts/pipeline_universal_clone.mjs \
  --url "<URL_TRANG_CHỦ>" \
  --extra-urls "<URL_COLLECTIONS>,<URL_COLLECTION>,<URL_PRODUCT>,<URL_SEARCH>,<URL_CART>,<URL_BLOG>,<URL_ARTICLE>,<URL_PAGE>,<URL_LOGIN>,<URL_404>" \
  --config "<theme-dir>/.cache/sections.json" \
  --theme-name "<Tên hiển thị>" \
  --theme-category "<Ngành hàng>" \
  --theme-description "<Mô tả ngắn>" \
  --system-theme "<theme-dir>"
```
> Lưu ý: `pipeline_universal_clone.mjs` và các script `scripts/*` dưới đây đã port sang openc-cli `scripts/` — chạy từ thư mục gốc openc-cli; theme nó sinh ra preview được bằng `openc serve <theme-dir> --port 3100`.

Script tự động thực hiện nguyên vẹn:
1. **Giữ trọn CSS/JS + Sync `os-section`:** Tải toàn bộ `<link rel="stylesheet">` (`src-01-...`, `src-02-...`) + `<style>` (`src-inline-head.css`), nội địa hóa `@font-face`/font files; chuẩn hóa `shopify-section`/`shopify-payment-button`/`data-shopify` $\to$ `os-section`/`os-payment-button`/`data-os` đồng bộ cả trong CSS, JS (`'shopify:section:'` $\to$ `'os:section:'`) và HTML. CSS riêng trang con tự gắn cục bộ trong section trang đó để không đè trang chủ.
2. **Lọc trùng 5 tầng:** Khử trùng SHA1 cho CSS, JS, SVG (`assets/icons/*.svg` + `{% icon '...' %}`), ảnh nhị phân, và section dùng chung (`header`, `footer`, `cart-drawer`); tự bóc section `<main>` của trang con (`main-product`, `main-collection`, `main-customer-login`, `main-404`...) và sinh `templates/*.json`.
3. **Cầu nối + Khóa DOM ban đầu:** Sinh `snippets/api-bridge.liquid` (`/cart*`, `wc-ajax=*`, `/search/suggest`, `/reviews`, `data-disclosure-form` $\to$ `?lang=`, `#CartDrawer` rebind), chụp **`screenshot.png` (`1440×900`)**, và chạy `validateCloneDomLock.ts --snapshot` tạo **`.cache/dom_lock.json`**.

### Bước 1.3 — Hoàn thiện `settings_schema` + Chốt 3 Mốc Bảo Vệ Trước Khi Vào Stage 2
1. Kiểm tra `config/settings_schema.json` (phần tử đầu bắt buộc `"name": "theme_info"` có `"section_prefix": "os"`, kèm nhóm `"Colors"`) và `config/settings_data.json` (`{ "current": { ... } }`).
2. Chạy chốt khóa CSS (nếu có `assets/section-*.css`), chốt DOM render từng section, chụp Visual Baseline Stage 1 & kiểm tra storefront sống **TRƯỚC KHI** sửa bất kỳ section nào (các script `css_lock.mjs` / `verify_theme_visual_baseline.mjs` / `verify_theme_runtime_gate.mjs` đã port sang openc-cli `scripts/` — chạy từ thư mục gốc openc-cli trỏ vào `http://localhost:3100`; riêng `verify_section_render_dom.ts` vẫn thuộc web-base vì cần Prisma/tenant, bỏ qua bước đó; trong openc-cli dùng thêm `openc check <theme-dir>` + chụp ảnh Playwright để chốt baseline):
   ```bash
   # Đã port sang openc-cli scripts/ — chạy từ thư mục gốc openc-cli:
   node scripts/css_lock.mjs <theme-dir> --snapshot --reason "stage1 baseline"
   # verify_section_render_dom.ts KHÔNG port được (cần Prisma/tenant) — bỏ qua bước này.
   node scripts/verify_theme_visual_baseline.mjs --capture \
     --base-url "http://localhost:3100" \
     --routes "/,/collections/<handle>,/products/<handle>" \
     --out "<theme-dir>/.cache/visual_baseline_stage1"
   node scripts/verify_theme_runtime_gate.mjs \
     --base-url "http://localhost:3100" \
     --routes "/,/collections/<handle>,/products/<handle>"
   ```

---

## Giai Đoạn 2: Liquid Hóa Dữ Liệu Động & Chống Vỡ Layout

> 📖 **Tài liệu bắt buộc cho Giai đoạn 2 (đọc trước khi sửa section):**
> - **stage2-liquid-patterns.md** (web-base `.agents/skills/theme-clone/references/` — file tham chiếu này không được copy sang openc-cli; đọc bản web-base khi cần): Rule chia `section.settings` vs `section.blocks` vs DB loop, Pickers Web-Base (`collection`, `link_list`, `product`, `page`, `blog`, `article`, `icon`, `image_point`), Bẫy Engine (`shopifyAliases.ts`/`themeRenderer.ts`/Lingui), Escape, CSS-per-instance & Sabotage.
> - **backend-contract.md** (cùng thư mục references của web-base — không được copy sang openc-cli): Danh bạ Biến Liquid & API Endpoints được phép dùng (**cấm tự chế biến ngoài danh bạ**). Lưu ý: các endpoint checkout / OTP auth / tài khoản trong danh bạ KHÔNG được giả lập bởi preview openc-cli — kiểm tra trên server web-base thật.

### Bước 2.0 — Coordinator chốt Core dùng chung & Chụp X-Quang toàn theme
1. Hoàn thiện `layout/theme.liquid` (giữ nguyên thứ tự CSS/JS nguồn, `{% render 'api-bridge' %}`, `{% render 'theme-variables' %}`, header/footer section group), `snippets/theme-variables.liquid`, `snippets/product-card.liquid`, `snippets/price.liquid`.
2. Chụp X-Quang tổng quan toàn bộ section vào `.cache/section_xray.json` (script `xray_theme_sections.mjs` đã port sang openc-cli `scripts/`):
   ```bash
   # Đã port sang openc-cli scripts/ — chạy từ thư mục gốc openc-cli:
   node scripts/xray_theme_sections.mjs <theme-dir>
   ```
   *(Nếu chia nhiều Subagents làm song song cho theme lớn: Coordinator tự đọc danh sách `sections/*.liquid` + `.cache/section_xray.json` để chia nhóm hợp lý theo ngữ nghĩa; mỗi Subagent chỉ đọc/sửa bên trong `<theme-dir>/`, **CẤM mở/copy từ folder theme khác**)*.

### Bước 2.1 — Chuẩn hóa từng Section (X-Quang + Tư duy Shopify OS 2.0 + Rule Web-Base)
Với mỗi section, thực hiện tuần tự 3 bước:
1. **Chụp X-Quang nhìn tổng quan trước khi viết code:**
   ```bash
   # profile_section_slots.mjs đã port sang openc-cli scripts/ —
   # chạy từ thư mục gốc openc-cli khi cần:
   node scripts/profile_section_slots.mjs <theme-dir>/sections/<ten>.liquid
   ```
   Đọc rõ: `slots`, `domainAudit` (tính năng OS 2.0 còn thiếu), `siblingMatrices` (các biến thể anh em chỉ có ở một số item — **bắt buộc giữ đủ nhánh `{% if %}`** để không làm mất badge/tag/nút phụ), `cssAudit` (rule theo instance ID cần chuyển thành setting) và `hardcodedUrlSample`.
2. **Thiết kế Schema & Liquid hóa từ 3 nguồn (Zero Memory Rewrite):**
   - Kết hợp **(a) Báo cáo X-Quang script** + **(b) Tư duy Shopify OS 2.0 đã train** + **(c) Rule Web-Base** trong `stage2-liquid-patterns.md` & `backend-contract.md`.
   - **Không giữ vỏ `<section|div|aside|header|footer id="os-section-{{ section.id }}">` bên trong `sections/*.liquid`:** Engine `themeRenderer.ts` luôn tự bọc ngoài đúng 1 thẻ chuẩn từ `"tag"` và `"class"` trong `{% schema %}` (1 chuẩn chung cho cả theme clone và theme tự viết). Khi bóc HTML từ Shopify/site nguồn, **tước bỏ thẻ bọc `shopify-section-*`/`os-section-*` ngoài cùng** và chuyển `tag` + các class modifier (`os-section--*`, `os-section-group-*`, `<sec>-section`) vào `{% schema %}` — tránh lồng 2 `#os-section-{{ section.id }}` làm nhân đôi rule CSS.
   - **Chỉ thay:** text động, `img[src]`, `a[href]`, và vòng lặp (`collection.products`, `section.blocks`, `linklists`). **Giữ 100% cấu trúc thẻ HTML, class gốc, CSS vars (`--f-columns-*`), `:where(.<sec>-section)` scope và `data-*`/`js-*` hooks.**
   - **Onboarding Editor (`blank`) vs Real Empty State (`0` kết quả):** Chưa gán data trên Editor dùng `{{ 'product-apparel-1' | placeholder_svg_tag: 'placeholder-svg' }}` + `<h3><a role="link" aria-disabled="true">Example product title</a></h3>` (giữ đúng khung lưới); Storefront lọc/tìm ra `0` mới hiện 1 Empty State; **cấm** bịa dữ liệu nguồn vào `{% else %}`.
   - **Lingui English-first:** Text node HTML & `placeholder`/`aria-label`/`title` viết tiếng Anh tự nhiên (không bọc `| t`, không `| t` cho `product.title`); chỉ dùng `| t` cho `data-*-error` / JS string; cấm tiếng Việt cứng, cấm nested key, cấm `| default: ('...' | t)`.
   - **Chốt duyệt ngay khi Subagent trả bài:** Mỗi section/nhóm sau khi Liquid hóa bắt buộc chạy `openc build <theme-dir> --check` và mở `http://localhost:3100` kiểm tra render thật — đảm bảo giữ nguyên cấu trúc lồng nhau `tag + class + data-*` khi render thật (không fail oan vòng lặp `{% for %}` / `{% render %}`). (Script `verify_section_render_dom.ts` chuyên sâu hơn thuộc web-base, chạy từ bản checkout web-base khi cần.) Coordinator điền đủ `blocks`/`settings` trong `templates/*.json` khớp `{% schema %}` (cấm để `blocks: 0` khi schema có blocks).
3. **Nếu có gộp nhiều section trùng thành 1 section dùng `settings`/`blocks`:**
   - Phải chuyển toàn bộ rule CSS theo ID instance thành `section.settings` + `<style>#os-section-{{ section.id }} ...</style>` **TRƯỚC KHI** xóa section/CSS dư.
   - Sau đó giải trình lock có lý do (CẤM `--snapshot` trần; các script lock thuộc web-base, chạy từ bản checkout web-base khi cần): `node scripts/snapshot_dom_lock_diff.mjs <theme-dir> --reason "<lý do>"` và `node scripts/css_lock.mjs <theme-dir> --snapshot --reason "<lý do>" --ack-section <ten>`.

### Bước 2.2 — Nghiệm Thu Stage 2 (Bắt Buộc 0% Vỡ UI So Với Stage 1)
```bash
# Trong openc-cli:
openc build <theme-dir> --check
openc serve <theme-dir> --port 3100   # rồi kiểm tra http://localhost:3100 bằng mắt / Playwright
# Các cổng web-base dưới đây KHÔNG có trong openc-cli — chạy từ bản checkout web-base,
# trỏ --base-url http://localhost:3100 khi cần:
# npx tsx scripts/validateThemeLiquid.ts <theme-dir>
# node scripts/xray_theme_sections.mjs <theme-dir> --strict
# npx tsx scripts/validateCloneDomLock.ts <theme-dir>
# npx tsx scripts/verify_section_render_dom.ts --verify <theme-dir>
# node scripts/css_lock.mjs <theme-dir>
# node scripts/verify_theme_visual_baseline.mjs --compare --base-url "http://localhost:3100" \
#   --routes "/,/collections/<handle>,/products/<handle>" \
#   --out "<theme-dir>/.cache/visual_baseline_stage1"
# node scripts/verify_theme_runtime_gate.mjs --base-url "http://localhost:3100" \
#   --routes "/,/collections/<handle>,/products/<handle>"
```
Sau khi Stage 2 xanh 100% không vỡ DOM/CSS/pixel, chụp mốc Stage 2 làm điểm tựa cho Stage 3:
```bash
# Đã port sang openc-cli scripts/ — chụp mốc Stage 2 làm điểm tựa cho Stage 3:
node scripts/verify_theme_visual_baseline.mjs --capture \
  --base-url "http://localhost:3100" \
  --routes "/,/collections/<handle>,/products/<handle>" \
  --out "<theme-dir>/.cache/visual_baseline_stage2"
```

---

## Giai Đoạn 3: De-brand, W3C JS, CSS & Design Tokens (0% Pixel Diff)

> 📖 **Chi tiết kỹ thuật thực thi:** stage3-refactor-and-qa.md (web-base `.agents/skills/theme-clone/references/` — không được copy sang openc-cli; đọc bản web-base khi cần) (PostCSS CSS split/dedup, nối `Colors`/`Typography`/`Layout`, Core JS `theme-core.js`, AST `rename_theme_classes`/`normalize_theme_tokens`, `[hidden]` CSS-JS parity, 4-Input Slider Touch/Mouse/Hybrid/Wheel).

1. **Nhịp 3A — Shared CSS, Theme Settings & Core JS:** Tách `vendor.css`/`flags.css` nếu nguồn bị bundle (giữ đúng thứ tự cascade), lọc `:root` trùng + fallback thừa an toàn bằng `postcss`, mở rộng `config/settings_schema.json` + nối `snippets/theme-variables.liquid`, chốt `assets/theme-core.js` (`ModalComponent`, `DrawerComponent`, EventBus, giữ click sau FPC hydration) $\to$ chạy `--compare` với `visual_baseline_stage2` (0% drift) + `verify_theme_runtime_gate.mjs`.
2. **Nhịp 3B — De-brand, Lucide SVG, Fonts, AST Rename & W3C JS Modules:**
   - Đổi `<old-slug>`, prefix section `<xx>-s-*` (cập nhật `validateCloneDomLock.ts` nếu đổi prefix hash), đổi SVG UI/Social sang Lucide (`assets/icons/*.svg`) với `viewBox="0 0 24 24"`, kích thước vuông cân đối (`width="20" height="20"`), `stroke-width="1.5"`–`"1.75"` — **cấm dùng icon cart thô ép méo (`width="18" height="21" stroke-width="2" shopping-bag` nhìn phèn); với icon cart ưu tiên `shopping-cart` nét mảnh hoặc giữ nguyên SVG cart gốc nếu sạch đẹp không dính brand nguồn**, cắt gọn `flag-*.svg`, đổi font bản quyền sang open-source `.woff2` / Google Fonts v2.
   - Đổi tên class CSS & CSS custom properties đồng bộ bằng AST (`--dry-run` rồi `--apply`):
     ```bash
     # Đã port sang openc-cli scripts/ — chạy từ thư mục gốc openc-cli:
     node scripts/rename_theme_classes.mjs <theme-dir> --prefix "<xx>-" [--source-prefix "<old>-"] --apply
     node scripts/normalize_theme_tokens.mjs <theme-dir> --var-prefix "--<xx>-" --apply
     ```
   - Viết lại JS thành module W3C sạch (`theme-header.js`, `theme-cart.js`, `theme-product.js`, `theme-collection.js`, `theme-sections.js`) qua `data-*` hooks, giữ double-rAF animations, **đối xứng `JS State ↔ CSS Rule` (`[hidden] { display: none !important; }`)**, và hỗ trợ đủ **4 chế độ kéo slider** (touch swipe + mouse drag fallback khi `hasTouch: true` + wheel ngang `forceToAxis` + tra instance sống).
3. **Nhịp 3C — Tinh chỉnh Design Tokens & Nghiệm Thu Cuối:**
   ```bash
   # Trong openc-cli:
   openc build <theme-dir> --check
   # Toàn bộ các cổng web-base dưới đây KHÔNG có trong openc-cli — chạy từ bản checkout
   # web-base, trỏ --base-url http://localhost:3100 khi cần:
   # npx tsx scripts/validateThemeLiquid.ts <theme-dir>
   # npx tsx scripts/validateThemeJs.ts <theme-dir>
   # npx tsx scripts/validateThemeMultilingual.ts <theme-dir>
   # node scripts/xray_theme_sections.mjs <theme-dir> --strict
   # npx tsx scripts/validateCloneDomLock.ts <theme-dir>
   # npx tsx scripts/verify_section_render_dom.ts --verify <theme-dir> --class-map "<theme-dir>/.cache/rename_classes_plan.json"
   # node scripts/css_lock.mjs <theme-dir>
   # node scripts/verify_theme_visual_baseline.mjs --compare --base-url "http://localhost:3100" \
   #   --routes "/,/collections/<handle>,/products/<handle>" \
   #   --out "<theme-dir>/.cache/visual_baseline_stage2" \
   #   --class-map "<theme-dir>/.cache/rename_classes_plan.json"
   # node scripts/verify_theme_runtime_gate.mjs --base-url "http://localhost:3100" \
   #   --routes "/,/collections/<handle>,/products/<handle>"
   ```
   Sau khi 0% drift passed, chạy `node scripts/normalize_theme_tokens.mjs <theme-dir> --all --inject-tokens --apply`, chạy lại Runtime Gate + **Interaction Smoke Gate** (drawer/submenu, toggle/accordion, slider touch/mouse/wheel, test đổi `settings_data.json` màu/font/bo góc, test `?lang=vi`). *(Mở khóa tự do cuối dự án nếu cần — lệnh `validate:dom-lock --unlock` thuộc web-base: `npm run validate:dom-lock -- --unlock <theme-dir>`).*
