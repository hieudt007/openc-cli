---
name: theme-rules
description: Quy chuẩn kỹ thuật đặc thù của openc-cli khi code theme storefront (contract & phân tách dữ liệu, pure design-token CSS, LiquidJS engine, JS data-* hooks, đa ngôn ngữ English-first + Lingui, tra cứu object/endpoint và cổng kiểm tra). Đọc bắt buộc trước khi đụng code theme ở Bước 4–5 của theme-redesign.
---

# Theme Coding Rules (`openc-cli`)

Chỉ chứa quy chuẩn kiến trúc và bẫy đặc thù của repo. Bố cục DOM, thứ tự section, kích thước nút/control và phong cách thị giác lấy hoàn toàn từ site/ảnh tham chiếu — không áp khuôn cứng.

## 1. Hợp Đồng & Phân Tách Dữ Liệu (`section-contracts.json` + Comment Đầu File)
- **Đọc contract trước khi code:** Mở `section-contracts.json` và comment header trong `templates/skeleton/sections/*.liquid` để giữ đủ biến Liquid, `data-*` hook chức năng, custom element và checklist W3C/ARIA của section đó.
- **Tự do bố cục & cấm sao chép:** Được tự do viết lại DOM, thứ tự section (`templates/*.json`) và CSS từ mẫu tham chiếu; không giữ nguyên markup skeleton và không copy `.liquid`/`.css` từ theme khác (`check-free-theme.mjs` chặn trùng SHA-256).
- **Phân chia đúng 4 loại dữ liệu:**
  - `section.settings`: **chỉ** cấu hình nội dung/tiếp thị cấp section (`heading`, `subheading`, `collection`, `menu`, `link`, `limit`, ảnh, video). Mọi setting khai báo phải được dùng thật trong Liquid.
  - **Cấm đưa vào `{% schema %}`:** Không đưa setting trình bày/bố cục/màu/animation (`layout`, `columns`, `padding`, `motion`...) vào schema (`check-free-theme.mjs` chặn); **cấm** biến nhãn UI tĩnh (`Add to cart`, `Sign in`, `Subtotal`, `Back to...`) thành setting.
  - `section.blocks` + `presets`: dùng cho danh sách lặp UI không thuộc DB (`slide`, `faq`, cột footer, buy-box blocks...), gắn `{{ block.shopify_attributes }}`.
  - **Liquid Drops, Metafields & Checkout Extra Fields:**
    - Dữ liệu cửa hàng (`collection.products`, `product.variants`, `blog.articles`, `search.results`, `cart.items`...) đọc trực tiếp từ drops, không cứng hóa thành block.
    - Metafield ở mọi object chuẩn (`product`, `collection`, `article`, `page`, `order`) đọc theo chuẩn OS 2.0 `.value`: `object.metafields.<namespace>.<key>.value` (kiểm tra `!= blank`, escape nếu scalar). Riêng cột vật lý như `order.pickup_at` đọc thẳng.
    - Mở rộng field ở `main-checkout.liquid`: dùng `<input name="<key>">` bình thường khớp `CustomField` đã khai báo công khai (`isPublic = true`, `namespace = custom`) trên object `orders` — **cấm** dùng `customFields[...]` trên HTML/JS. Đặt các nhóm field theo phương thức (pickup/delivery) trong container bật/tắt attribute `[hidden]` vì `plugin-checkout.js` bỏ qua `el.closest('[hidden]')` (trong khi `<input type="hidden">` vẫn gửi bình thường). Xem [docs/metafields-and-custom-objects.md](../../../docs/metafields-and-custom-objects.md).

## 2. CSS Pure Design-Token & Phân Tầng
- **Token toàn cục:** Khai màu, font, radius, spacing trong `config/settings_schema.json` (`token_*`) -> xuất `:root` ở `snippets/theme-variables.liquid`. `layout/theme.liquid` nạp `assets/tokens.css` **trước** `{% render 'theme-variables' %}` rồi mới đến `assets/base.css`.
- **Phân tầng 3 lớp:**
  - `assets/tokens.css`: chỉ định nghĩa biến CSS `:root`, không viết selector phần tử.
  - `assets/base.css`: reset bọc `:where(...)`, `[hidden] { display: none !important; }`, và primitive dùng chung của riêng theme đó.
  - `assets/sections/<name>.css` (hoặc `assets/sections/snippet-<name>.css`): style và bố cục riêng của đúng section/snippet đó, nạp qua `stylesheet_tag` ở đầu file Liquid (cấm gom CSS theo nhóm trang).
- **Cấm:** Tailwind/utility class (`p-4`, `grid-cols-2`, `w-3.5`...), `data-style`, biến `--tw-*` và px/rem trần ngoài `tokens.css` (`validateThemeCss.ts` chặn).

## 3. HTML Liquid, Escape & Bẫy LiquidJS Engine
- **Không bọc `<section>` thừa:** Engine tự bọc wrapper bên ngoài bằng `"tag"` trong `{% schema %}` (`section`, `header`, `footer`, `aside`, `article`, `nav`, `div`); trong `sections/*.liquid` chỉ viết thẻ nội dung bên trong.
- **Escape theo kiểu:** `text`, `textarea`, `url`, `select`, biến DB (`product.title`, `order.name`, URL...) dùng `| escape`; JSON trong `<script>` dùng `| json`; `richtext`, `inline_richtext`, `page.content`, `article.content` in thô.
- **Bẫy LiquidJS:** Cấm ngoặc đơn `(...)` trong `{% if %}`/`{% elsif %}`/`{% unless %}` và trong `| default: ('...' | t)` (dễ dính lỗi range `(1..5)`).
- **Empty state & Icon:** Chưa gán data thì dùng `placeholder_svg_tag` hoặc empty state gọn có CTA (cấm bịa link/CDN ngoài); tự tạo bộ SVG riêng trong `assets/icons/*.svg` (`currentColor`, dùng `{% icon 'name' %}`), cấm `<svg>` inline (`validateThemeLiquid.ts`).

## 4. JS Core, Hook `data-*` & API Endpoint
- **Giữ JS core:** Không sửa `base-core.js`, `plugin-*.js`, `customer-chat.js`; hành vi riêng viết trong `assets/theme-custom.js` đăng ký qua `window.ThemeAutoMount?.register(...)`.
- **Hook tách biệt CSS:** Nối JS ↔ HTML và style các state/element do JS sinh qua custom element, `data-*`, ARIA (`[aria-expanded]`, `[aria-selected]`) và `[hidden]`; **cấm** dùng tên CSS class làm selector JS.
- **API Endpoint:** Chỉ gọi các public storefront endpoint được khai báo trong `section-contracts.json` (`allowedApiPrefixes`) / công cụ tra cứu của repo.

## 5. Đa Ngôn Ngữ (`English-First` + `Lingui`) & Đặt Tên
- **Tiếng Anh tĩnh tự nhiên là chuẩn mặc định:** Text node trong HTML (`<span>Add to cart</span>`), `placeholder`, `aria-label` và `| default: 'English text'` viết tiếng Anh tĩnh trong `.liquid` để `translateHtmlWithLingui` tự dịch. **Cấm** viết cứng tiếng Việt trong `.liquid` và **cấm** nhét nhãn UI tĩnh vào schema (`validateThemeMultilingual.ts`, `extractThemeStrings.ts`).
- **Bắt buộc bọc `<span>` khi ghép biến/text với dấu câu hoặc thẻ con:** Khi `{{ ... }}` hay chữ cần dịch đứng trước/sau dấu câu (`(`, `,`, `:`, `;`, `-`) và thẻ inline (`<span>`, `<strong>`, `<a>`...), phải tách phần cần dịch bằng `<span>...</span>` riêng — ví dụ `<h2><span>{{ section.settings.heading | escape }}</span> (<span data-cart-count>{{ cart.item_count }}</span>)</h2>` và `<h1><span>{{ section.settings.heading | escape }}</span>{% if customer.name != blank %}, <span>...</span>{% endif %}</h1>`. Nếu ghép chung (`{{ heading }} (<span...`), HTML render thành `>Your bag (<` khiến regex tách HTML tìm key `"Your bag ("` bị hụt dịch.
- **Chuẩn hóa biến trạng thái động (`order.financial_status`, `order.fulfillment_status`):** Không xuất thô `{{ order.financial_status_label }}` (thường trả chữ thường `"paid"` dễ lệch case hoặc thiếu key). Dùng `{% case order.financial_status %}{% when 'paid' %}Paid...{% endcase %}` ra chữ tiếng Anh chuẩn trong thẻ riêng để Lingui dịch.
- **Chỉ dùng `| t` khi cần:** Dùng flat Message-as-Key (`{{ 'English text' | t }}`) cho thuộc tính HTML parser bỏ qua như `data-*-error`, `data-*-message` hoặc output động; tránh nested key tự chế chưa khai báo.
- **Từ điển `locales/vi.json`:** Chạy `openc extract <slug> --todo` -> dịch `.cache/translate.todo.json` -> `openc extract <slug> --merge`.
- **Slug & Template Taxonomy:**
  - Đường dẫn `/<taxonomy>/<term>` nhận template theo tiền tố `<taxonomy>`:
    - Product taxonomy (`brand`, `sport`...): mặc định rơi về `templates/collection.json`; muốn giao diện riêng thì tạo `templates/<taxonomy>.json` (ví dụ `templates/brand.json`).
    - Post taxonomy (`category`, `topic`...): mặc định rơi về `templates/category.json` -> `templates/blog.json`; muốn giao diện riêng thì tạo `templates/<taxonomy>.json` (ví dụ `templates/category.json`, `templates/topic.json`).
  - **Quy ước đặt tên:** Slug theme, tên shop và tên danh mục **cấm** chứa `&`, `and`, `và` (`theme-demo.ts validate` và `openc new` chặn).

## 6. Tích Hợp 3 Plugin Thương Mại (`flash-sale`, `gift-product`, `digital-downloads`)
- **Flash Sale — Bắt buộc FPC-Safe (chỉ render khung rỗng, cấm Liquid):**
  - Các trang danh mục/sản phẩm dùng Redis FPC cache HTML. **Cấm** render `product.isFlashSale`, `product.flashSaleEndTime`, `product.flashSaleItem`, `product.flash_sale` trực tiếp trong Liquid (`validateLiquidEngine.mjs` chặn).
  - Trong `snippets/product-card.liquid`, `sections/main-product.liquid`, `sections/quick-view.liquid`: chỉ đặt giá bình thường (`[data-pdp-price]`/`[data-card-price]`, `[data-pdp-compare]`/`[data-card-compare]`) kèm khung rỗng mặc định `hidden`: `<div data-flash-sale-slot="{{ product.id }}" hidden>` chứa `[data-flash-badge]`, `[data-flash-discount]`, `[data-flash-countdown]`, `[data-flash-stock]`, `[data-flash-progress]`. Sau khi tải trang (kể cả phân trang/quick-view qua `ThemeAutoMount`), `plugin-commerce.js` tự batch `GET /api/flash-sale/prices?ids=...` để đổ giá & đếm ngược.
- **Gift Product (PDP Offers + Cart Free Gifts):**
  - Trên PDP (`main-product.liquid`), đọc bậc ưu đãi `product.metafields.gift_product` (các key `tier_<qty>.value`: `quantity`, `price`, `compareAtPrice`, `title`, `badge`, `gift.selectionType`, `gift.handles`) và fallback `product.metafields.custom.giftproduct.value` (resolve tên qua `all_products[handle]`). Dùng `[data-offer-tiers]` / `[data-offer-tier]` và `[data-gift-select]` với input `name="properties[_selected_gift]"` để chọn 1 quà khi `selectionType == 'one'`.
  - Trong `cart-drawer.liquid` và `main-cart.liquid`, **SSR và client JS** đều phải xử lý `item.is_gift` (hiển thị `[data-cart-gift-badge]`, số lượng chỉ đọc `[data-cart-qty-readonly]`, ẩn nút `+`/`-` và xóa) và khung `[data-cart-eligible-gifts]` cho `cart.eligible_gifts`.
- **Digital Downloads (`digital-downloads`):**
  - Trang sau mua (`/order-confirmation`, `/account/orders/:id`) là trang bypass FPC: cả `main-order-confirmation.liquid` và `main-customer-order.liquid` phải render `[data-order-downloads]` cho `downloadableItems[]`, hỗ trợ tải file (`item.downloadUrl | default: item.url | default: item.href`), hiển thị license key (`item.licenseKey | default: item.value`) kèm nút `[data-copy-text]`, và giới hạn lượt tải (`remaining_downloads`/`max_downloads`) nếu có.
  - Trên PDP, chỉ hiển thị badge tĩnh (`product.metafields.digital_downloads.file_config.value.enabled` / `key_config.value.enabled`) — không in đường dẫn file nội bộ ra HTML.

## 7. Tra Cứu Bề Mặt Engine & Cổng Kiểm Định
Không tự đoán biến, filter hay endpoint ngoài bộ đã hỗ trợ — tra trực tiếp từ code nguồn repo:
```bash
node scripts/validateLiquidEngine.mjs --list [keyword]     # object, sub-field, filter, compat tag, endpoint
node scripts/section-contract.mjs <theme-dir> [--section <name>]
```
Chạy đủ cổng kiểm tra sau mỗi nhóm thay đổi:
```bash
node bin/openc.mjs check themes/_system/<slug>           # LiquidJS, W3C, CSS, JS, Multilingual, SharedStyles, Contracts --strict
node bin/openc.mjs build themes/_system/<slug> --check
node scripts/check-free-theme.mjs themes/_system/<slug>
```
