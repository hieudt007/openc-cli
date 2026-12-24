---
name: shopify-theme-dev
description: Tiêu chuẩn và quy tắc bắt buộc khi thiết kế, xây dựng, tùy biến và phát triển theme Shopify OS 2.0 (Pure Design-Token CSS-First, Base Primitives + Section CSS, W3C Plugin Architecture, Lingui English-First, Schema/Block Standard) trên Web-Base Liquid engine.
---

> Nguồn: web-base `.agents/skills/shopify-theme-dev/SKILL.md` (master, fetch ngày 2026-12-10 qua GitHub API). Đã thích ứng cho openc-cli: lệnh web-base đổi thành lệnh `openc`, preview qua `openc serve` cổng 3100, không cần Postgres/tenant.


# Tiêu Chuẩn Phát Triển Theme Storefront (Web-Base OS 2.0)

Quy chuẩn kỹ thuật khi xây dựng và tùy biến theme Storefront trong thư mục theme `<theme-dir>` (truyền cho `openc` bằng slug hoặc đường dẫn), preview bằng openc-cli trên Web-Base Liquid engine.

> [!CAUTION]
> **One Truth Logic:** `openc-cli` là nơi phát triển theme duy nhất. Mọi chỉnh sửa, fix bug, i18n, gói `demo/` hay rehash đều làm ở `openc-cli` trước rồi sync một chiều sang `web-base` qua `node scripts/sync-system-themes.mjs <slug>` — không bao giờ sửa theme trực tiếp bên `web-base`.

---

## 1. Zero Copy-Paste — Chỉ Học Contract & Design DNA

> Điểm xuất phát duy nhất là `templates/skeleton`: mỗi section chỉ có contract header (biến/hook/settings/API), không DOM mẫu. DOM/CSS code từ site tham chiếu + Refero — **không** copy markup, CSS class hay schema từ bất kỳ theme mẫu nào.

1. **Khi dựng theme mới hoặc biến thể từ web tham chiếu (xem quy trình đầy đủ tại `theme-redesign`):**
   - Chỉ trích xuất **Design DNA** (bảng màu ngữ nghĩa, cặp font, tỉ lệ spacing/radius, motion preset, bố cục section).
   - Tự viết HTML Liquid sạch bằng thẻ HTML semantic + layout primitives & controls từ `assets/base.css` + file CSS riêng `assets/sections/<name>.css` thuần theo Design Tokens (Zero Tailwind, Zero Magic Numbers) + JS hooks `data-*` (hoặc giữ JS plugin core đi kèm skeleton, chỉ gắn hook).
   - **Hợp đồng Web-Base:** Không tự bịa thuộc tính/hook `shopify-*`, giữ markup sạch theo chuẩn nền tảng.

---

## 2. Quy Trình Styling — Pure Design-Token CSS-First (`tokens.css` + `base.css` + `assets/sections/*.css`)

Viết thẳng HTML semantic + CSS thuần ngay từ đầu (không dùng Tailwind runtime `tailwind.js`, không `data-style`, không biến `--tw-*`):

1. **Tầng 1 — `assets/tokens.css` & `snippets/theme-variables.liquid` (Khóa Thang Đo):**
   - Khai báo đầy đủ Design Tokens (`--color-*`, `--space-0-5`..`--space-32`, `--font-*`, `--radius-*`, `--control-height-*`, `--container-*`, `--duration-*`, `--ease-*`).
   - Khóa 4 semantic spacing tokens theo thang 4 cấp: `--gap-micro` (`--space-2`), `--gap-component` (`--space-3-5`), `--gap-block` (`--space-6`), `--gap-section` (`--space-14` / `--space-20`), cùng `--page-gutter`.
2. **Tầng 2 — `assets/base.css` (Reset an toàn + Controls + Layout Primitives dùng chung):**
   - **Reset thẻ thô bọc `:where(...)` `(0,0,0)`**: `:where(h1, h2, h3, h4, h5, h6, p) { margin: 0; }` và `:where(input[type="..."], select, textarea) { ... }` để section CSS và modifier luôn thắng mà không xung đột specificity.
   - **Controls chung**: `.h1`–`.h6`, `.eyebrow`, `.rte`, `.button`, `.icon-button`, `.field`, `.field__label`, `.field__input` (kèm `.field__input.field__input--sm` / `--lg`), `.badge`, `.card`, `.accordion__summary`, `details[open] > summary > .icon`, `<ui-select>`, `<quantity-input>`, `.cart-qty`, `.cart-remove`, `.file-dropzone`, `.choice-card`, `.filter-popover`.
   - **Layout Primitives**: `.container`, `.section-pad`, `.stack` / `.stack--micro` / `.stack--component` / `.stack--block`, `.cluster`, `.grid-2` / `.grid-3` / `.grid-4`, `.tabular-nums`, `.sr-only`, `.hidden` (`!important`).
3. **Tầng 3 — `assets/sections/<name>.css` (CSS riêng từng Section, nạp theo từng section, KHÔNG bundle):**
   - Mỗi section/snippet chỉ viết phần layout, grid, responsive, hover và styling đặc thù vào `assets/sections/<name>.css` (hoặc `snippet-<name>.css`), tuyệt đối dùng `display: flex; flex-direction: column; gap: var(--gap-*)` thay cho `:where(... > :not(:last-child))`, thêm `& > legend { margin-bottom: var(--space-*); }` cho `<fieldset>` có `gap`, và không đặt `flex: 1` ngoài `@media` trên input xếp dọc mobile.
   - **Cấm viết inline `style="..."` tĩnh**, **cấm Magic Numbers** (cổng kiểm CSS `validateThemeCss.ts` đã port sang openc-cli `scripts/`, chạy qua `openc check` / `openc build --check`), dòng đầu mỗi section/snippet nạp CSS cặp của nó (`{{ 'sections/<name>.css' | asset_url | stylesheet_tag }}`; thiếu thì tự chèn tay (script `inject-section-css-links.mjs` đã port sang openc-cli `scripts/`: `node scripts/inject-section-css-links.mjs <theme-dir>`)). Thành phần dùng chung (button/icon-button/badge/field/stepper) chỉ định nghĩa kiểu dáng ở `base.css` qua modifier class, CSS section không được vẽ lại — kiểm bằng `openc build <theme-dir> --check` (cổng contracts + shared-styles `scripts/validateThemeSharedStyles.mjs`, chạy qua `openc check`).
   - *(Ghi chú: không theme nào được dùng Tailwind; CSS thuần tokens + base + CSS riêng từng section — xem `theme-redesign`).*

---

## 3. Kiến Trúc Plugin W3C Zero-Coupling & Motion DNA

Storefront Core phải nhẹ (tối ưu LCP/PageSpeed — **CẤM nhúng React bundle `opensale-ui.js` vào `<head>` Storefront**), tách làm **4 tầng độc lập, cắm vào là chạy, rút không sập**:

1. **Tầng 1 — Micro-Kernel (`assets/base-core.js`, W3C Vanilla JS thuần):**
   - Event Bus (`window.ThemeBus`: `cart:updated`, `variant:changed`, `section:updated`, `ui:open`, `ui:close`).
   - Fetch Cart API (`/cart.js`, `/cart/add.js`, `/cart/update.js`, `/cart/change.js`, `/cart/clear.js`) & Section Rendering API (`/?sections=...`), tự bật/tắt `[data-loading="true"]`.
   - `AutoMount` (`MutationObserver`): section mới load qua AJAX / Filter / Pagination tự gắn lại hành vi JS.
   - **Tiền tệ (Currency Lock):** Format tiền theo `currency_info.currency` & backend `resolveCurrencySymbol()` (cấm hardcode VND/`đ`, cấm cho user lưu/nhập `currencySymbol` rời).

2. **Tầng 2 — Global Plugins & Vendor Adapters (Tất cả hook qua `data-*` & `<ui-*>`, Zero Class Coupling):**
   - **UI Core:** `<ui-drawer>`, `<ui-modal>`, `<ui-accordion>`, `<ui-tabs>`, `<ui-toast>` giao tiếp qua `[data-drawer-open]`, `[data-drawer-close]`, `[data-modal-open]`, `[aria-expanded]`, `[hidden]`.
   - **Commerce & Flows:** Cart drawer (free shipping bar tính đúng đơn vị backend, fallback icon/ảnh khi item thiếu `featured_image`), Quick View (`[data-quick-view-trigger]` nạp `?section_id=quick-view` vào `#QuickViewModal`), Product Image Zoom (`data-zoom-mode`: `lightbox` qua `#ProductZoomModal` + Swiper Zoom / `hover` inline magnifier / `none`), `variant-picker`, `product-form`, `quantity-input`, `collection-facets`, `predictive-search`, Wishlist, Customer OTP Auth (`login`/`account`/`order`), Checkout & Order Confirmation, Reviews, Stock Notification, Newsletter/Promo Modal (`POST /contact` + `form_source`), GDPR/CCPA Cookie Consent (không che chắn thao tác chính), `floating-contact` & Customer Chat (`<customer-chat>` hỗ trợ `popover` desktop / full-screen mobile / `drawer`, thu lead cấu hình theo từng trường trước khi chat).
   - **Slider & Lightbox (`swiper-bundle.min.js` + `plugin-slider.js`):** `<ui-slider data-slider-engine="swiper|native">` hỗ trợ autoplay, loop, pagination dots và fallback native scroll-snap.
   - **Tự do Sáng tạo trong Hợp đồng (`Freedom + Contract`):** AI/Dev được **toàn quyền thiết kế lại layout HTML, đổi cấu trúc thẻ DOM, thay class Tailwind/CSS và hiệu ứng mới** mà **không cần viết lại JS**, miễn giữ nguyên Custom Elements và các W3C `data-*` hook được liệt kê trong `section-contracts.json`.
   - **CẤM tuyệt đối:** `querySelector('.tailwind-class')` hay `querySelector('.css-bem-class')` trong JS. Đổi class CSS không bao giờ được làm hỏng JS.

3. **Tầng 3 — Global Motion DNA (`assets/motion-presets.css` + `assets/plugin-reveal.js` + `<page-preloader>`):**
   - Nối từ Theme Settings lên `<body>`:
     ```liquid
     <body
       data-motion-preset="{{ settings.motion_preset | default: 'editorial' }}"
       data-preloader="{{ settings.preloader_style | default: 'none' }}"
       data-scroll-reveal="{{ settings.enable_scroll_reveal | default: true }}"
       data-reveal-style="{{ settings.reveal_style | default: 'fade-up' }}"
       data-card-hover="{{ settings.card_hover_style | default: 'swap-media' }}"
       data-banner-hover="{{ settings.banner_hover_style | default: 'zoom' }}"
       data-button-hover="{{ settings.button_hover_style | default: 'lift' }}">
     ```
   - Mọi hiệu ứng hover (`data-hover="zoom|swap-media|lift|..."`), scroll reveal (`data-reveal`, `data-reveal-group`, `data-stagger`), và preloader (`none` | `top-bar` | `center-bar` | `logo-pulse`) phải tôn trọng `prefers-reduced-motion` và **tuyệt đối không block LCP quá `DOMContentLoaded` / `600ms`**.
   - Nếu gạt tắt setting hoặc gỡ file plugin, giao diện vẫn hiển thị bình thường (không bao giờ kẹt `opacity: 0`).

4. **Tầng 4 — Theme Custom (`assets/theme-custom.css`, `assets/theme-custom.js`):**
   - Chỉ chứa hiệu ứng đặc thù riêng của từng biến thể/landing page; giao tiếp với core qua `ThemeBus`.

---

## 4. Theme Settings, Color Schemes & Sync SiteConfig

1. **Color Schemes (Chuẩn OS 2.0 — Bắt Buộc Mọi Section):**
   - `config/settings_schema.json` khai báo `color_scheme_group` (`id: "color_schemes"`) với `background`, `background_gradient`, `text`, `button`, `button_label`, `secondary_button_label`, `shadow`.
   - `snippets/theme-variables.liquid` ánh xạ `settings.color_schemes` sang CSS variables semantic theo `.color-{{ scheme.id }}, [data-color-scheme="{{ scheme.id }}"]`.
   - **Lưu ý openc-cli (sửa sai sót của bản web-base cũ):** engine hỗ trợ **9 key** trong mỗi scheme — `background`, `surface`, `text`, `text_secondary`, `primary`, `primary_fg`, `border`, `button`, `button_label` — khai báo đủ trong `settings_schema.json` / `settings_data.json`. Quy tắc scheme: scheme 1–2 bám màu Global; scheme 2 giữ nền/bề mặt riêng; scheme 3+ giữ màu riêng. (Chi tiết xem skill `theme-redesign`, Giai đoạn 2.)
   - Mọi button CTA chính (`ui-button` `variant: 'primary'` hoặc `.button`), chat launcher, nút submit bắt buộc ăn biến `--color-primary` / `--color-primary-fg` (cấm hardcode đen/trắng cố định).
   - **TẤT CẢ `sections/*.liquid` (100% không ngoại lệ)** bắt buộc khai báo `{ "type": "color_scheme", "id": "color_scheme", "label": "Color scheme", "default": "scheme-1" }` trong `{% schema %}` và gắn `class="<prefix>-<section> color-{{ scheme }}"` lên phần tử bọc root của section (nền & chữ ăn trực tiếp từ `var(--color-background)` / `var(--color-foreground)` trong CSS section hoặc `base.css`).

2. **Section Motion & Effects Overrides (Bắt Buộc Mọi Section):**
   - Mọi `sections/*.liquid` đều phải có nhóm `{ "type": "header", "content": "Motion & Effects" }` chứa các setting hiệu ứng ghi đè cấu hình toàn cục của theme, đồng thời render thành attribute `data-*` thật trên root wrapper (cấm setting chết `cssOnlySettings`):
     - **`reveal`** (bắt buộc ở mọi section): `inherit` | `fade-up` | `fade-in` | `zoom-out` | `clip-up` | `none` $\to$ gắn `data-reveal` và `data-reveal-override="{{ reveal_ov | escape }}"`.
     - **`button_hover`** (cho mọi section có `.button` / CTA): `inherit` | `lift` | `slide-fill` | `arrow-shift` | `none` $\to$ gắn `data-button-hover-override="{{ btn_hover | escape }}"`.
     - **`card_hover`** (cho section có thẻ sản phẩm / bài viết / danh mục / review / cột): `inherit` | `zoom` | `swap-media` | `lift` | `none` $\to$ gắn `data-card-hover-override="{{ card_hover | escape }}"`.
     - **`banner_hover`** (cho section có ảnh banner / gallery / video cover): `inherit` | `zoom` | `overlay-reveal` | `none` $\to$ gắn `data-banner-hover-override="{{ banner_hover | escape }}"`.

3. **Đồng bộ Database (`SiteConfig` + SEO Schema):**
   - Các thông tin doanh nghiệp & liên hệ (`company_name`, `contact_email`, `contact_phone`, `contact_address`, `business_license`, `social_*_link`) dùng đúng ID chuẩn để `themeSettings.ts` tự đồng bộ 2 chiều với bảng `SiteConfig` và render SEO JSON-LD. (Đồng bộ 2 chiều với bảng `SiteConfig` là phía server web-base; openc-cli chỉ đọc `config/settings_data.json` của theme, không ghi DB.)

---

## 5. Chuẩn Hóa Liquid, `{% schema %}` & `section.blocks`

Tham chiếu chuẩn phân tách tại `theme-clone/references/stage2-liquid-patterns.md` trong web-base (file tham chiếu này không được copy sang openc-cli; xem bản web-base khi cần):

1. **4 Quy tắc phân tách thành phần (Bắt buộc):**
   | Thành phần UI | Đặt ở đâu? | Quy tắc bắt buộc |
   | :--- | :--- | :--- |
   | **Cấu hình đơn cấp section** (`heading`, `subheading`, `collection`, `menu`, `columns_desktop`, `color_scheme`, v.v.) | `section.settings` | **Chỉ khai báo setting thực sự cần và có xử lý tương ứng trong markup.** Cấm setting đánh số (`heading_1..N`). **KHÔNG tự bịa/bắt ép mọi section phải có `padding_top`/`padding_bottom`** nếu không phục vụ nhu cầu thực của section đó. |
   | **Danh sách lặp UI/Marketing không thuộc DB** (`slideshow`, `multicolumn`, `collapsible`, các cột Menu/Brand Footer, các block buy-box `main-product`...) | `section.blocks` + `presets` | Khởi tạo default blocks hợp lý trong `presets` / `templates/*.json`; gắn `{{ block.shopify_attributes }}` lên từng block. |
   | **Dữ liệu Database** (`collection.products`, `product.variants`, `blog.articles`, `search.results`, `cart.items`) | **Đọc trực tiếp từ Liquid Drops** | Tuyệt đối không biến dữ liệu DB thành text/block tĩnh trong schema. |
   | **Nhãn UI tĩnh hệ thống** (`Add to cart`, `Sold out`, `Remove`, `Subtotal`, `Checkout`, `Product details`...) | **HTML Text Node tiếng Anh** | Để tự nhiên trong HTML cho Lingui dịch; **cấm biến nhãn tĩnh thành schema setting**, **cấm chuỗi `()` trang trí thừa**. |

2. **Không viết thẻ `<section>` bọc ngoài trong `sections/*.liquid` (Engine tự bọc Wrapper):**
   - Engine web-base (`themeRenderer.ts`, vendored trong openc-cli) tự động bọc bên ngoài toàn bộ nội dung section bằng `<{{ schema.tag | default: 'section' }} id="os-section-{{ section.id }}" class="os-section {{ schema.class }}" data-section-type="...">...</{{ wrapperTag }}>`.
   - Trong file `sections/*.liquid` **chỉ viết các thẻ HTML nội dung thuần (`<div>`...)**, tuyệt đối **không** tự bọc thêm thẻ `<section>` (hay `#os-section-...`) bên trong tránh lồng hai thẻ `<section>` thừa. Muốn đổi thẻ bọc hoặc gắn class cấp wrapper ngoài thì khai báo `"tag"` (`"section"` | `"header"` | `"footer"` | `"aside"` | `"article"` | `"nav"` | `"div"`) và `"class"` ngay trong `{% schema %}`.
3. **Bắt buộc Escape đúng kiểu dữ liệu:**
   - `text`, `textarea`, `url`, `color`, `select`, `range`, biến DB (`product.title`, `article.published_at`, `order.name`, URL...) $\to$ `| escape`.
   - Nhúng JSON / `<script>` $\to$ `| json`.
   - `richtext`, `inline_richtext`, `page.content`, `article.content` $\to$ in thô (không escape).
   - Mọi setting khai báo trong `{% schema %}` đều phải được sử dụng thật trong markup (0 setting rác / 0 `cssOnlySettings`).
4. **Onboarding Placeholder vs Real Empty State:**
   - Chưa gán `collection`/`product`/`image` trên Editor: dùng `{{ 'product-apparel-1' | placeholder_svg_tag: 'placeholder-svg' }}` hoặc fallback UI sạch (không bịa ảnh CDN/link giả từ site khác).
   - Storefront trả về `0` kết quả: hiện 1 khối Empty State gọn kèm nút hành động (`routes.all_products_collection_url`).
5. **Cấm ngoặc đơn `(...)` trong điều kiện LiquidJS:**
   - LiquidJS xem `(...)` trong `{% if %}`, `{% elsif %}`, `{% unless %}` là cú pháp range `(1..5)` và sẽ ném `TokenizationError` làm trắng cả section lúc render. Luôn tách điều kiện phức thành biến boolean trung gian bằng `{% liquid assign ... %}`.
6. **Hợp đồng Section & `data-*` Registry (`section-contracts.json`):**
   - Mọi theme chuẩn W3C phải khai báo file `<theme-dir>/section-contracts.json` liệt kê `globalSectionRules` (`color_scheme`, header `"Motion & Effects"`, wrapper `color-{{ ... }}`, cấm `(...)` trong điều kiện Liquid) và danh sách `requiredElements`, `requiredDataAttrs`, `requiredSchemaSettings`, `requiredBlockSettings`, `requiredVariables` cho từng section/snippet tương tác, cùng `runtimeDynamicDataAttrs` cho các thuộc tính trạng thái do JS tự gắn lúc chạy.
   - Khi thêm `data-*` hook mới trong `plugin-*.js` hoặc `customer-chat.js`, phải cập nhật đồng bộ trong Liquid (hoặc `runtimeDynamicDataAttrs`) để kiểm tra 2 chiều JS $\leftrightarrow$ Liquid luôn pass.

---

## 6. Khai Báo Picker Trong `{% schema %}`

Không dùng `"type": "text"` cho Object Record hoặc Icon Theme — khai báo đúng `type` để OpenSale Theme Editor (`ThemeSectionSettingsPanel`) lazy-fetch danh sách thật từ Backend:

| `type` trong `{% schema %}` | Object Backend Tự Fetch | Giá Trị Lưu JSON | Cách Dùng Trong Liquid |
| :--- | :--- | :--- | :--- |
| `"collection"` | `collections` (có mục ảo `all`) | `slug` | `section.settings.collection.products`, `.title`, `.url` |
| `"link_list"` | `menus` | `handle` | `section.settings.menu.links` / `linklists[handle].links` |
| `"product"` | `products` | `slug` | `all_products[section.settings.product]` / `section.settings.product` |
| `"page"` | `pages` | `slug` | `section.settings.page.title`, `.content`, `.url` |
| `"blog"` | `categories` (có mục ảo `all`) | `slug` | `section.settings.blog.articles`, `.title`, `.url` |
| `"article"` | `posts` | `slug` | Tham chiếu bài viết theo `slug` |
| `"icon"` / `"icon_picker"` | `/admin/api/themes/:slug/icons` | `name` SVG | `<span class="icon">{% icon block.settings.icon %}</span>` |
| `"image_picker"` (`id: "icon_image"`) | Media Library | `url` | Upload ảnh icon riêng thay cho SVG |
| `"image_point"` | Hotspot Editor (`x_id`, `image_id`) | `% top/left` | Lookbook/Hotspot trên ảnh (cấm tách 2 thanh `range` X/Y rời) |
| `"color_scheme"` / `"color_scheme_group"` | Theme Color Schemes | `scheme-1`..`5` | `data-color-scheme` + `.color-{{ ... }}` |

*Control chuẩn khác được Panel hỗ trợ:* `header`, `paragraph`, `checkbox`, `select`, `radio`, `text`, `textarea`, `richtext`, `inline_richtext`, `url`, `number`, `range`, `color`, `font_picker`, `liquid`, `video_url`.

> Lưu ý openc-cli: các picker `icon` / `image_picker` / `image_point` fetch danh sách từ Backend/Admin API của web-base — trong preview openc-cli không có các API này nên picker chỉ kiểm tra được trên server web-base thật (hoặc Theme Editor của web-base).

---

## 7. Semantic Controls (`base.css`), Zero Inline SVG & Zero Hardcoded URLs

1. **Semantic HTML + `base.css` (Không ép bọc snippet `ui-*.liquid`):**
   - Dùng thẻ HTML/W3C trực tiếp kết hợp class control chuẩn từ `assets/base.css` (`.button`, `.icon-button`, `.field`, `<ui-select>`, `<quantity-input>`, `.cart-qty`, `.cart-remove`, `.file-dropzone`, `.choice-card`) để code Liquid dễ đọc và dễ tái thiết kế giao diện.
2. **Zero Inline `<svg>` & Icon Library chuẩn Lucide:**
   - Toàn bộ icon SVG đặt thành file độc lập tại `assets/icons/<name>.svg` (`viewBox="0 0 24 24"`, nét mảnh đồng đều) và gọi qua `<span class="icon">{% icon '<name>' %}</span>` (sizing bằng `--icon-sm`/`--space-4` trong CSS).
   - **TUYỆT ĐỐI CẤM `icon-shopping-bag` / `shopping-bag`** (`audit-banned-icons.mjs`) — dùng `shopping-cart` cho nút/icon giỏ hàng; dùng icon riêng cho từng mạng xã hội (`facebook`, `instagram`, `tiktok`, `youtube`, `x`).
3. **Zero Hardcoded URLs:**
   - Dùng `routes.root_url`, `routes.all_products_collection_url`, `routes.collections_url`, `routes.product_recommendations_url`, `routes.cart_url`, `routes.cart_add_url`, `routes.search_url`, `routes.account_login_url`, `routes.account_url`, `routes.account_logout_url`.

---

## 8. Đa Ngôn Ngữ Lingui (English-First)

1. **Text UI tĩnh viết tiếng Anh tự nhiên** trong HTML text node, `placeholder`, `aria-label`, `title` (đảm bảo **mọi đoạn chữ tĩnh trên mọi drawer, card, product details, empty state** đều viết chuẩn để `translateHtmlWithLingui` dịch trọn vẹn sang `vi` không bị sót nửa Anh nửa Việt).
2. Không bọc `| t` cho `{{ product.title | escape }}` hay lặp lại vô ích trên text node tĩnh; chỉ bọc `{{ 'English error/status' | t }}` trong `data-*-error`, `data-*-message` hoặc biến JS.
3. **Cấm tiếng Việt cứng**, **cấm nested translation key (`sections.cart.remove`)**, **cấm `| default: ('...' | t)`** (gây lỗi `invalid range syntax` trên LiquidJS).

---

## 9. Kiến Trúc Extension-Only & Backend Drops

> Lưu ý openc-cli — phạm vi giả lập: preview chỉ mock một phần API: Cart (`/cart.js`, `/cart/add.js`, `/cart/change.js`, `/cart/update.js`, `/cart/clear.js`, `/cart/discount.js`), `/products.json`, `/collections.json`, `/search/suggest`, `/api/search`, wishlist, recommendations, coupons, provinces. Checkout thật, OTP Auth (`/api/customer/*`), tài khoản (`/account/*`), payment/fulfillment methods, reviews POST, stock-notification, customer-chat... KHÔNG được giả lập — các template đó (nếu theme có) chỉ render tĩnh với dữ liệu mock, và các flow này phải kiểm tra trên server web-base thật.

1. **Theme là một thư mục độc lập `<theme-dir>/`** (truyền cho `openc` bằng slug hoặc đường dẫn) — không còn khái niệm `themes/_system/` hay thư mục tenant shop CUID trong openc-cli. Mọi file theme (kể cả `config/*.json`, `templates/*.json`, `locales/*.json`, `assets/custom.css`, `assets/custom.js`, `sections/custom-*.liquid`) đều nằm trong chính `<theme-dir>/`.
2. **Liquid Drops khả dụng (`shopifyAliases.ts`, `themeRenderer.ts`, `cart.ts`, `products.ts`):**
   - Commerce: `shop`, `routes`, `cart` (gồm `cart.note`, `cart.coupon_code`, `cart.total_discount`, `cart.items_subtotal_price`, `cart.cross_sells`, `cart.upsells`, `item.is_gift`), `product` (gồm `isFlashSale`, `flashSaleEndTime`, `flashSaleItem`), `collection` (`filters`, `sort_options`), `customer`, `order` (`line_items`, `subtotal_price`, `total_discounts`, `total_shipping_price`, `shipping_address`, `payment_method`), `currency_info`.
   - Checkout & Confirmation Drops: `checkoutItemsJson`, `paymentInstructionHtml`, `methodConfig`, `pickupStore`, `downloadableItems`, `upsellProducts`.
   - Reviews Native: `reviews`, `avgRating`, `product.reviewCount`.
   - Content & Discovery: `page`, `pages['handle']`, `blog`, `blogs['handle']`, `article`, `paginate`, `metaobjects`, `metafields.custom` (product/collection/page; site dùng thẳng `shop.<key>`), `search` / `predictive_search.resources` (`queries`, `collections`, `products`, `articles`, `pages`), `posts`, `searchFilters`, `searchSortBy`.
3. **Public Storefront Endpoints (CẤM tự đoán tên URL ngoài danh sách này):**
   - **Cart & Section Rendering:** `GET /cart.js` | `/cart.json`, `POST /cart/add.js`, `POST /cart/change.js`, `POST /cart/update.js` (`updates`, `note`), `POST /cart/clear.js`, `POST /cart/discount.js` (`{ discount }`), `GET /cart/shipping_rates.json`, `GET /?sections=...`, `GET /products/:slug?section_id=...`, `GET /recommendations/products`.
   - **Checkout & Shipping:** `POST /cart/checkout` (`{ items, customerName, customerPhone, customerProvince, customerAddress, fulfillmentMethod, storeId, paymentMethod, couponCode, note, turnstileToken }` $\to$ `{ orderId, redirectUrl, qrUrl }`), `GET /api/cart/products?ids=...`, `GET /api/cart/recommendations?ids=...`, `GET /api/cart/coupons`, `POST /api/cart/apply-coupon`, `GET /api/cart/payment-methods`, `GET /api/cart/fulfillment-methods`, `GET /api/cart/shipping-preview`, `GET /api/provinces`, `GET /api/address-autocomplete?input=...`.
   - **Customer OTP Auth & Wishlist:** `POST /api/customer/otp/request`, `POST /api/customer/otp/verify`, `POST /api/customer/logout`, `GET /api/customer/me`, `GET /api/customer/wishlist`, `POST /api/customer/wishlist` (`{ action: 'toggle'|'sync', productId, items }`).
   - **Search, Contact, Reviews, Addons & Localization:** `GET /search`, `GET /search/suggest?q=...&section_id=predictive-search`, `POST /contact` (`form_source`), `POST /products/:id/reviews`, `POST /api/reviews/upload`, `POST /api/storefront/stock-notification`, `POST /api/posts/:slug/unlock`, `GET /api/flash-sale/prices?ids=...`, `GET /orders/:orderId/download/:productId`, `POST /api/digital-downloads/check`, `POST /api/customer-chat/init`, `GET /api/customer-chat`, `POST /api/customer-chat`, `POST /api/customer-chat/upload`, `POST /localization`.

---

## 10. Quality Gates & Kiểm Thử Thực Tế

Trước khi kết luận hoàn thành bất kỳ task nào trên `<theme-dir>`, **BẮT BUỘC** chạy sạch toàn bộ các bước kiểm định sau (0 lỗi, 0 warning sai chuẩn):

```bash
# Cổng kiểm chính trong openc-cli: contracts + scheme alias + tailwind guard (vendored từ web-base)
openc build <theme-dir> --check
# Hoặc kiểm tra trong lúc preview (không chặn serve):
openc serve <theme-dir> --port 3100 --check

# Các cổng web-base KHÔNG có trong openc-cli (chạy từ bản checkout web-base khi cần):
# - npx tsx scripts/validateThemeLiquid.ts / validateThemeCss.ts / validateThemeJs.ts <theme-dir>
# - npm run validate:shared -- <theme-dir>   (shared components styled once in base.css)
# - node scripts/xray_theme_sections.mjs <theme-dir> --strict   (schema/escape/blocks/empty-state audit)
# - node scripts/audit-banned-icons.mjs   (cấm icon-shopping-bag; thay thế nhanh: grep -rn "shopping-bag" <theme-dir>/assets)
# - npx tsx scripts/extractSectionTailwind.ts --check-pure <theme-dir>   (đã gồm trong openc build --check qua themeTailwindGuard)
# - npm run audit:theme-spacing -- --theme <theme-dir> --url http://localhost:3100   (spacing tĩnh & DOM hình học trên Chrome thật)
```

> [!IMPORTANT]
> Trong web-base, cổng `npm run validate:contracts` được tích hợp vào pre-commit (cùng kiểm tra tự động `Liquid` / `CSS` / `JS` khi commit có thay đổi trong theme). Trong openc-cli, pre-commit chỉ chạy `npm run check` (transpile code CLI) — cổng contracts KHÔNG nằm trong hook vì repo không chứa theme nào. Tự chạy `openc build <theme-dir> --check` trước khi bàn giao: thiếu `data-*` hook, dùng class CSS làm selector JS, setting chết/setting ma (`schema` ↔ `Liquid` ↔ `templates/*.json`), sai `options`/`range`/trùng ID, thiếu `color_scheme` / `"Motion & Effects"` / `reveal` / hover overrides hoặc viết `(...)` trong điều kiện Liquid đều làm `--check` fail.

Đồng thời kiểm tra trực tiếp trên trình duyệt / preview openc-cli (`http://localhost:3100` — chạy `openc serve <theme-dir> --port 3100`):
- 0 lỗi console, HTTP `200` toàn bộ routes chính mà openc-cli phục vụ (`/`, `/products`, `/products/<slug>`, `/collections/<slug>`, `/cart`, `/search`). `/checkout` chỉ render template với giỏ mock, không có flow thanh toán thật. `/account/login` và các trang tài khoản KHÔNG có route trong openc-cli — kiểm tra trên server web-base thật.
- Kiểm tra trực quan cả bản `?lang=vi` lẫn `en`: không bị sót tiếng Anh nửa mùa trong drawer/PDP, không vỡ/lọt thumbnail rỗng, overlay/banner không đè che UI, JS drawer/cart/variant/filter chạy mượt.
