# Đặc tả theme tự do (theme-create-free)

> Mô hình tạo theme chốt ngày 21/12/2026. Tài liệu này là đặc tả, chưa phải
> code: validator và CLI hiện tại vẫn theo mô hình redesign cũ ở một số điểm,
> các điểm cần sửa được liệt kê ở mục 10. Quy trình thực thi cho agent nằm ở
> skill `skills/theme-create-free/SKILL.md`.

## 1. Triết lý

Theme tạo mới từ đầu, **không kế thừa bố cục theme mẫu**. Chỉ ép khung tối thiểu
để máy chạy được, còn lại AI sáng tạo tự do từ brief và reference.

Ba nguyên tắc:

1. **Settings chỉ chứa nội dung.** Text, ảnh, link, chọn sản phẩm/danh mục/
   blog là thứ chủ shop sửa qua UI. Ít setting nhưng đủ dùng.
2. **Trình bày nằm hết trong code.** Biến thể hiển thị, bố cục, màu, font,
   hiệu ứng, animation không có setting. Muốn đổi diện mạo thì sửa code,
   đúng việc của AI và dev.
3. **Contract chỉ giữ phần máy cần.** Danh sách section/block bắt buộc, nội
   dung nào phải vào settings, data hooks JS, API, khóa i18n, object Liquid.
   Validator kiểm tra contract, không kiểm tra bố cục.

Quy trình hiện hành (chốt lại 22/12/2026, thay mô hình HTML-trước):
**fork `templates/skeleton`** — chỉ contract header, không DOM mẫu — khóa
reference, rồi **code thẳng Liquid/CSS từng section** theo contract, CSS
riêng từng section, JS plugin core đi kèm skeleton, script so sánh 1:1
desktop/mobile. Cấm chép DOM theme mẫu; hash Liquid/CSS giống skeleton placeholder/theme mẫu
là fail. Không dựng HTML/CSS trung gian rồi bóc Liquid.

## 2. Cấu trúc thư mục theme

Giữ nguyên khung thư mục hiện tại vì CLI và web-base render theo nó:

```text
themes/_system/<slug>/
  layout/theme.liquid
  templates/            index.json, collection.json, product.json, cart.json,
                        search.json, blog.json, article.json, page.json,
                        404.json, list-collections.json, checkout.json, ...
  sections/             *.liquid + header-group.json, footer-group.json,
                        overlay-group.json
  snippets/             product-card.liquid, icon.liquid, pagination.liquid, ...
  assets/               tokens.css, base.css, sections/<section>.css,
                        base-core.js + plugin-*.js (JS plugin core của skeleton)
  config/               settings_schema.json, settings_data.json
  locales/              vi.json (+ en.json nếu có)
  demo/                 gói demo theo skill theme-demo-package
  section-contracts.json
```

**Cấm chép DOM theme mẫu** — section, snippet, CSS, layout, DOM,
card/filter/modal/menu/spacing của theme mẫu hay theme cũ, kể cả đổi class.
Ngoại lệ duy nhất: bộ JS plugin core đi kèm skeleton (`base-core.js`,
`plugin-*.js`, `customer-chat.js`) động bộ ngay từ đầu, gắn hook đã khai,
không tự viết lại core (bài học stride: tự viết JS làm overlay/modal/search
không chạy thật). Cổng kiểm chứng: so hash SHA-256 Liquid/CSS với
`templates/skeleton` phải ra 0 file giống hệt placeholder (mục 8); JS plugin core + khung layout/token skeleton không tính.

CSS vẫn phân tầng `tokens.css` → `base.css` → `assets/sections/<name>.css`
nạp riêng từng section, không Tailwind, không gộp bundle. Khác redesign ở
chỗ: tokens, primitives trong `base.css` và markup section đều viết mới theo
reference lock, không kế thừa hình thái theme mẫu.

## 3. Contract manifest: section/block bắt buộc

Mỗi template phải có đủ **chức năng** bắt buộc dưới đây. Tên section tự
đặt theo vai trò nội dung, tự quyết số lượng và thứ tự — bảng dưới ghi
tên vai trò trong skeleton để đối chiếu chức năng, không phải tên file bắt
buộc (drift 21/12/2026 đã chứng minh: 34 section tự đặt tên vẫn qua
`openc check` 7/7 + E2E 11/11). Chỉ giữ tên bị contract ép thật, ví dụ
`quick-view` qua `?section_id=quick-view`; header/footer tên lạ khai
`enabled_on.groups`.

### 3.1. Khung chung mọi trang

| Vị trí | Bắt buộc | Ghi chú |
|---|---|---|
| `layout/theme.liquid` | `content_for_header`, `content_for_layout`, element `page-preloader` | Hooks layout ở mục 5.1 |
| header-group | `header` | `announcement-bar` tùy chọn |
| footer-group | `footer` | `floating-contact` tùy chọn nhưng nếu có phải đủ hooks chat |
| overlay-group | `cart-drawer`, `search-drawer` | `newsletter-popup`, `cookie-consent` tùy chọn |

### 3.2. Theo template

| Template | Section bắt buộc | Block/nội dung bắt buộc |
|---|---|---|
| `index.json` | Ít nhất một section hero tự chọn tên + một section sản phẩm (`featured-collection` hoặc section mới tương đương có product-card) | Hero: heading, subheading, ảnh, CTA text + link. Sản phẩm: chọn collection qua setting |
| `collection.json` | `main-collection` | Sort, lọc giá, lưới phân trang (hooks mục 5.4) |
| `list-collections.json` | `main-list-collections` | Danh sách collection từ object `collections` |
| `product.json` | `main-product` | Gallery, chọn variant, quantity, thêm giỏ, mua ngay (hooks mục 5.3). `product-details`, `product-reviews`, `related-products`, `sticky-cart` tùy chọn |
| `cart.json` | `main-cart` | Dòng giỏ, sửa số lượng, xóa, ghi chú, coupon, tổng tiền |
| `search.json` | `main-search` | Kết quả từ object `search`, trạng thái rỗng |
| `blog.json` | `main-blog` | Danh sách bài từ object `blog` |
| `article.json` | `main-article` | Nội dung bài. `related-posts` tùy chọn |
| `page.json` | `main-page` | Nội dung trang |
| `404.json` | `main-404` | Thông báo + link về trang chủ |
| `checkout.json` | `main-checkout` | Hooks checkout ở mục 5.6, không tự chế logic thanh toán |
| `order-confirmation.json` | `main-order-confirmation` | Hiển thị đơn giả lập từ CLI |
| `customers/*` | `main-customer-login`, `main-customer-account`, `main-customer-order` | Chỉ hiển thị, auth thật thuộc web-base |
| `password.json` | `main-password` | Form mật khẩu storefront |
| `gift_card.liquid`, `landing.liquid`, `article-locked.liquid` | Giữ file nếu CLI route tới | Không có preview route trong `openc serve`, chỉ kiểm tra tĩnh |

Section trang trí trong skeleton (`hero-banner`, `slideshow`, `image-with-text`,
`multicolumn`, `rich-text`, `collapsible-content`, `collection-list`,
`featured-blog`, `newsletter`, `video`, `custom-liquid`, `contact-form`)
**không bắt buộc**. Theme tự do tự quyết định kho section của mình; section
mới đặt tên theo vai trò nội dung, không theo bố cục.

### 3.3. Block

Block chỉ dùng cho nội dung lặp lại mà chủ shop thêm/bớt được: slide hero,
cột USP, hàng FAQ, link liên hệ, mục menu footer. Block settings tuân thủ
cùng quy tắc nội dung ở mục 4. Không dùng block để chọn biến thể hiển thị.

## 4. Quy tắc settings nội dung

### 4.1. Loại setting được phép

Chỉ các type sau, và chỉ khi chúng chứa nội dung thật:

| Type | Dùng cho |
|---|---|
| `text`, `textarea`, `richtext`, `inline_richtext` | Tiêu đề, mô tả, nhãn nút, nội dung chữ |
| `image_picker`, `video`, `video_url` | Ảnh/video nội dung |
| `url`, `link_list`, `page`, `article` | Link, menu |
| `product`, `collection`, `blog` | Chọn dữ liệu hiển thị |
| `checkbox` | Bật/tắt một khối nội dung (ví dụ hiện khối đánh giá), không phải bật hiệu ứng |
| `number` | Số lượng nội dung (ví dụ số sản phẩm lấy ra), không phải kích thước trình bày |
| `header`, `paragraph` | Nhãn nhóm trong admin |
| `liquid`, `html` | Chỉ trong section `custom-liquid` nếu theme có |

`icon`/`icon_picker` được phép khi icon là nội dung (ví dụ icon USP do chủ
shop chọn), không dùng để đổi phong cách trình bày toàn cục.

### 4.2. Setting trình bày bị cấm

Không tạo setting cho bất kỳ thứ nào sau đây, dù validator hiện tại còn đòi
một số (xem mục 10):

- Màu: `color`, `color_scheme`, `color_scheme_group` ở cấp section.
- Font: `font_picker`.
- Bố cục: `layout`, `columns_desktop`, `container_width`, `gallery_layout`,
  `logo_position`, `menu_type_desktop`, `position`, `display_mode`.
- Biến thể hiển thị: `layout_mode`, `slider_engine`, `button_hover`,
  `panel_style`, `button_tone`, `sticky_header_type`.
- Hiệu ứng: `reveal`, `enable_autoplay`, `autoplay_speed`, `loop`,
  `show_dots`, `image_zoom`, hover settings.
- Kích thước: `range` cho padding, chiều cao, độ bo góc, cỡ chữ.

Tất cả những thứ trên viết thẳng trong code theo reference lock. Nếu chủ
shop muốn đổi, đó là yêu cầu sửa theme, không phải thao tác admin.

### 4.3. Settings toàn cục (`config/settings_schema.json`)

Chỉ giữ nhóm nội dung: thông tin shop, logo, favicon, menu chính, link mạng
xã hội, thông tin liên hệ. Bỏ các nhóm Colors, Typography, Layout,
Animations & Effects kiểu cũ. `color_schemes` không còn là cơ chế trình
bày của theme tự do; màu nằm trong `tokens.css`.

### 4.4. Đặt tên và số lượng

- ID setting đặt theo nội dung: `heading`, `subheading`, `image`,
  `button_label`, `button_link`, `collection`. Không đặt tên theo vị trí
  trình bày (`text_left`, `bg_color_2`).
- Mỗi section giữ số setting ở mức tối thiểu đủ sửa nội dung. Nếu một
  setting không ai sửa sau khi bàn giao, nó thuộc về code.
- Mọi setting khai báo phải được dùng trong markup, và mọi nội dung chữ/ảnh
  cứng trong markup phải hoặc là setting, hoặc là khóa i18n (mục 6), hoặc
  là dữ liệu từ object Liquid. Không hardcode nội dung shop trong Liquid.

## 5. Data hooks JS bắt buộc

JS plugin core implement các hook dưới đây; theme chỉ gắn hook lên DOM mới, lấy từ
`templates/skeleton/section-contracts.json` (contract manifest đi kèm skeleton, hook bắt
buộc) và E2E `scripts/test-theme-w3c-e2e.mjs`. Theme tự do phải giữ đủ hook
cho tính năng nó có; tính năng tùy chọn không dùng thì không cần hook của nó,
nhưng tính năng lõi (giỏ, variant, tìm kiếm) là bắt buộc.

Nguyên tắc: hook là hợp đồng hành vi, không phải bố cục. Đặt hook lên phần
tử nào, trình bày ra sao là tự do, miễn ngữ nghĩa đúng.

### 5.1. Layout và header

- Layout: `data-cart-type`, `data-currency-code`, `data-currency-symbol`,
  `data-currency-rate`, `data-variant`. Các hook trình bày cũ
  (`data-preloader`, `data-motion-preset`, `data-scroll-reveal`,
  `data-reveal-style`, `data-card-hover`, `data-banner-hover`,
  `data-button-hover`) thuộc mô hình cũ, xem mục 10.
- Header: `data-header-root`, `data-cart-count`, nút mở drawer
  `data-drawer-open`, nút mở tìm kiếm `data-modal-open`, menu có dropdown
  dùng `data-header-menu`, `data-header-menu-trigger`,
  `data-header-menu-panel`.
- Drawer/modal chung: `data-overlay`, `data-overlay-panel`,
  `data-close-overlay`.

### 5.2. Thẻ sản phẩm và quick view

- Bắt buộc: `data-product-card`, `data-card-media`.
- Tuỳ chọn, chỉ thêm khi thiết kế có (mẫu tham chiếu không có nút thì không
  thêm): `data-card-quick`, `data-quick-view-trigger`, `data-quick-view-url`,
  `data-quick-add`, `data-card-rating`.
- Quick view: `data-quick-view-body` trong modal, hooks variant/quantity
  như PDP.

### 5.3. Trang sản phẩm (PDP)

- Gốc: `data-pdp-section`, `data-product-root`, `data-product-id`,
  `data-variant-id`.
- Giá và tồn kho cập nhật theo variant: `data-pdp-price`,
  `data-pdp-compare`, `data-pdp-sku`, `data-pdp-stock`.
- Chọn variant: `data-option-group` cho mỗi nhóm option.
- Số lượng: `data-qty-step` trên nút tăng/giảm.
- Gallery: `data-gallery-images`, `data-gallery-main`, `data-gallery-thumb`
  kèm `data-src`, zoom `data-gallery-zoom-btn`, `data-zoom-src`,
  `data-zoom-mode`.
- Phụ trợ: `data-wishlist-toggle`, `data-share-trigger`, form báo còn hàng
  `data-stock-notify-form`, `data-stock-email`, `data-stock-submit`,
  `data-stock-status`.

### 5.4. Collection, tìm kiếm, phân trang

- Collection: `data-sort-select`, `data-price-filter-form`, `data-price-min`,
  `data-price-max`, `data-paginated-grid`, bộ lọc `data-filter-toggle`,
  `data-filter-panel`, `data-filter-popover`.
- Phân trang/lazy load: `data-pagination-loader`, `data-pagination-mode`,
  `data-next-url`, `data-current-page`, `data-total-pages`,
  `data-pagination-trigger`, `data-pagination-label`,
  `data-pagination-progress`.
- Tìm kiếm: `data-predictive-results` trong search drawer, form tìm kiếm
  submit về route search.

### 5.5. Giỏ hàng

- Drawer: `data-cart-items`, `data-cart-line`, `data-cart-remove`,
  `data-cart-qty`, `data-cart-empty`, `data-cart-footer`,
  `data-cart-subtotal`, thanh freeship `data-shipping-msg`,
  `data-shipping-fill`, gợi ý `data-cart-recommendations`,
  `data-cart-rec-list`.
  Nút "+" của gợi ý chỉ mang `data-quick-add` (thêm thẳng biến thể còn hàng
  đầu tiên); không gắn `data-quick-view-trigger` vì core sẽ mở quick view thay vì thêm.
- Trang giỏ: `data-cart-page-root`, `data-cart-line`, `data-cart-remove`,
  `data-cart-qty`, `data-cart-note-input`, `data-cart-coupon-form`,
  `data-cart-coupon-input`, `data-cart-subtotal`.

### 5.6. Checkout, đánh giá, chat, phụ trợ

- Checkout: `data-checkout-submit`, `data-checkout-province`,
  `data-fulfillment-options`, `data-payment-methods`, `data-pickup-fields`,
  `data-shipping-fill`. Chỉ hiển thị và gửi đúng định dạng, logic thanh
  toán thuộc web-base/CLI giả lập.
- Đánh giá (nếu có section reviews): `data-review-form`,
  `data-review-form-wrap`, `data-review-toggle`, `data-review-name`,
  `data-review-comment`, `data-review-star`, `data-review-files`,
  `data-file-dropzone`, `data-review-submit`, `data-review-media-trigger`.
- Chat (nếu có floating-contact): `data-chat-toggle`, `data-chat-drawer`,
  `data-chat-scroll`, `data-chat-messages`, `data-chat-footer`.
- Newsletter: form submit kèm `data-form-status`. Cookie consent:
  `data-cookie-action`, `data-cookie-consent-reopen`.
- Slider (nếu theme tự dùng engine của core): `data-slider-engine`,
  `data-slider-viewport`, `data-slider-track`, `data-slider-prev`,
  `data-slider-next`, `data-slider-pagination`. Theme được dùng JS motion
  riêng thay thế, khi đó không cần các hook này.

Hook trạng thái runtime do JS tự gắn (`data-open`, `data-scrolled`,
`data-selected`, `data-visible`, `data-loading`...) không cần khai báo trong
markup; danh sách đầy đủ nằm ở `runtimeDynamicDataAttrs` trong
`section-contracts.json` của theme.

## 6. API, i18n và Liquid surface

### 6.1. API

Chỉ gọi các prefix đã được phép trong `allowedApiPrefixes` của
`section-contracts.json`: `/api/cart`, `/cart.js`, `/cart.json`, `/cart/`,
`/search/suggest`, `/recommendations/products`, `/products/`, `/contact`,
`/localization`, `/api/customer/wishlist`, `/api/reviews/`,
`/api/customer-chat`, `/api/provinces`, `/api/address-autocomplete`,
`/api/storefront/stock-notification`, `/api/posts/`, `/api/flash-sale/`,
`/api/digital-downloads/`, `/api/customer/otp/`, `/api/customer/logout`,
`/api/customer/me`. Đúng định dạng thì CLI trả 200, sai trả 400; theme không
viết logic nghiệp vụ.

### 6.2. i18n

- Chuỗi giao diện cố định đi qua khóa dịch trong `locales/vi.json` (và
  `en.json` nếu theme song ngữ), không hardcode một ngôn ngữ trong Liquid.
- Nội dung shop sửa được đi qua settings (mục 4), không qua khóa dịch.
- Cổng Multilingual của `openc check` vẫn áp dụng.

### 6.3. Object Liquid

Dùng đúng surface CLI/web-base cung cấp: `shop` (kèm `metaobjects`,
`metafields`), `settings`, `routes`, `collections`, `products`,
`all_products`, `collection`, `product` (kèm `metafields`,
`metafields.reviews.rating`), `cart`, `search` (kèm `performed`,
`resources`), `blog`, `article`, `page`, `pages`, `customer`,
`localization`, `active_plugins`, `recommendations.products`. Không bịa
object hay thuộc tính ngoài surface này; thiếu dữ liệu thì ghi vào báo cáo
như một giới hạn contract, không tự chế logic bù.

## 7. Quy trình tạo theme

1. **Brief.** Thiết kế cho ai, bán gì, cảm giác muốn đạt, điểm phải nhớ,
   ràng buộc. Brief ngắn, chốt trước khi research.
2. **Refero research.** Đọc skill `refero-design`, tra live qua connector
   Refero: styles cho hướng thị giác, sections/screens cho mẫu cụ thể,
   flows nếu có hành trình nhiều bước. Tra 3-5 góc, đọc kỹ 3-4 style mạnh.
   **Bắt buộc xem ảnh reference thật** bằng `refero_get_screen_image` /
   `refero_get_section_image` cho mọi screen/section định làm nguồn bố
   cục — mô tả chữ chỉ để lọc ứng viên. Refero thiếu section/trang hoặc
   ảnh không đọc được bố cục thì **mở site gốc** (Page URL trong bản ghi
   Refero hoặc site người dùng chỉ định) xem trực tiếp, chụp/ghi bố cục,
   ghi nguồn vào design DNA. Không bịa bố cục khi chưa xem reference.
3. **Reference lock.** Một hướng chủ đạo, đặc trưng phải giữ, chi tiết mượn
   phụ, vai trò token, chiến lược ảnh, thứ phải tránh. Lưu vào
   `themes/_system/<slug>/.cache/design_dna.md` kèm **ID reference đầy đủ
   và link ảnh preview** để kiểm chứng được.
4. **Decision ledger.** Mỗi quyết định lớn (bố cục, màu, font, nhịp
   section, motion) ghi nguồn: reference nào, quy tắc nào. Không nguồn thì
   không ship quyết định đó.
5. **Fork skeleton + token/base.** `node scripts/create-skeleton-theme.mjs
   <slug>`. Token từ style Refero đã khóa + thang khoảng cách/bo góc/bóng
   rút từ ảnh section, khai `assets/tokens.css` + design token toàn cục
   trong `config/settings_schema.json`; coordinator khóa token trước khi
   chia nhóm. Primitive dùng từ 2 section trở lên hoặc có trạng thái tương
   tác định nghĩa một lần trong `assets/base.css` của theme; bố cục riêng ở
   `assets/sections/<section>.css` nạp ở đầu đúng section đó. Cấm gom CSS
   theo nhóm trang, cấm layout nạp CSS section, cấm base/DOM theme mẫu.
6. **Code thẳng Liquid/CSS từng section theo contract.** Không HTML trung
   gian: đọc contract header đầu file section/snippet trước khi sửa, viết
   DOM Liquid mới từ ảnh reference, giữ đủ biến/settings/hook/custom
   element/API đã khai, CSS riêng từng section, JS plugin core giữ nguyên.
   Đầu vào duy nhất là ảnh reference + contract; cấm mở theme mẫu
   để bám, cấm chép thương hiệu/nội dung reference (chỉ cấu trúc, nhịp,
   typography, màu). Subagent chia nhóm chức năng: khung header/footer/
   drawer; trang chủ theo chương reference; catalogue/collection/search;
   PDP + spec + reviews; cart/checkout/order; journal/article/page;
   account/auth; phụ trợ quick view/zoom/chat/cookie. Brief mỗi nhóm kèm
   ID + link ảnh reference từng section, bắt buộc xem ảnh (thiếu thì mở
   site gốc) trước khi code, không tự đổi token, không viết lại primitive.
   Text nguồn tiếng Anh trong locales `en`, overlay `vi`; 0 dòng tiếng
   Việt cứng trong Liquid/JS. Icon một bộ có chất riêng, nét mảnh, giấy
   phép rõ (Iconoir MIT đã thử và được duyệt trên bản Nike 21/12/2026),
   ghi nguồn/giấy phép vào design DNA. Dùng `design-taste-frontend`,
   skill `gsap-*` khi cần. Design DNA có bảng đối chiếu từng section ←
   reference nguồn (ID đầy đủ + link ảnh) hoặc URL site gốc đã xem.
7. **Lớp kiểm tra so sánh, duyệt hình.** Lớp kiểm tra riêng, tách
   khỏi người dựng khi có thể: chạy preview, chụp screenshot theme thật từng
   section/trang ở cả desktop lẫn mobile, đặt cạnh ảnh reference
   tương ứng, ghi danh sách lệch rồi sửa, lặp tới khi khớp nhịp bố cục
   ở cả hai bản. So spacing/gutter/row-gap, chia cột (phân biệt tile
   nổi bật 2 cột với lưới sản phẩm thường 3+ cột desktop, 2 cột
   mobile), typography, icon, CTA. Checklist: nền đúng token (không
   ngả vàng ngoài chủ đích), hero/header có chủ đích, CTA không
   chìm/bị che, không `[OBJECT OBJECT]`/`undefined`/`NaN`, PDP không
   gallery trái/thông tin phải mặc định, text nguồn tiếng Anh. Chụp
   full-page desktop + mobile, tự soi trước khi gửi nghiệm thu. Lệch trên
   ngưỡng script đo (7%) thì sửa section đó rồi đo lại ngay.
8. **Rà contract + demo.** Mỗi section/snippet đã sửa đối chiếu bằng
   `scripts/section-contract.mjs`, thiếu biến/hook/settings là fail;
   settings chỉ nội dung, menu dùng linklist thật, section đặc thù tạo mới
   đúng vị trí template. Demo package theo skill `theme-demo-package`: nội
   dung tự viết, ảnh free-licence ghi `LICENSES.json` + `media-plan.json`
   kèm width/height thật, overlay tiếng Việt đầy đủ.
9. **Cổng cứng.** `openc check` 7/7, E2E 11/11 trên `openc serve` cổng
   3100, so hash SHA-256 Liquid/CSS với skeleton 0 file giống hệt placeholder (JS plugin core + khung layout/token skeleton không tính), tự
   soi screenshot cuối so reference lock (`ui-review-critic`), tự sửa
   chỗ lệch trước khi báo cáo — không để người dùng soi hộ.
10. **Báo cáo, chờ duyệt ảnh rồi mới push.** Không push trước khi người
    dùng duyệt screenshot.

## 8. Tiêu chí nghiệm thu

- `openc check` 7/7 cổng PASS, E2E 11/11, demo validate hợp lệ vi+en.
- **0 file Liquid/CSS giống hệt skeleton placeholder/theme mẫu** (JS plugin core + khung layout/token skeleton không tính) khi so hash SHA-256; báo cáo
  phải nêu số file đã so. Có file giống là chưa đạt, không báo "xong".
- Bảng đối chiếu reference trong design DNA đầy đủ: mỗi chương/section
  truy được về section/screen Refero nguồn, ID đầy đủ kèm link ảnh.
- Không setting trình bày nào theo mục 4.2; rà soát bằng grep schema.
- Đủ section bắt buộc mục 3 và hooks lõi mục 5; giỏ hàng, variant, tìm
  kiếm, phân trang chạy thật trên preview.
- Bố cục không nhận ra khung theme mẫu: hero, trình bày sản phẩm, thứ tự
  section khác rõ với skeleton placeholder và các theme trước.
- Sạch: ít hộp/chip/pill trang trí, breadcrumb chữ thường, nền không ngả
  vàng bẩn, không style tự thêm ngoài brief.
- Screenshot tự soi trước khi báo cáo; reference lock truy được nguồn,
  ID đầy đủ kèm link ảnh trong design DNA.
- Ảnh demo đóng zip riêng để upload tay, vì connector GitHub không đẩy
  được binary.

## 9. Đánh đổi và giới hạn

- **Admin editor:** chủ shop chỉ sửa nội dung, không tự đổi bố cục/màu.
  Đây là chủ đích của mô hình, nhưng phải nói rõ khi bàn giao. Editor cần
  chịu được section lạ ngoài kho section skeleton; nếu editor web-base hardcode danh
  sách section/setting trình bày, đó là việc phải sửa ở web-base.
- **Bảo trì:** mỗi theme một kiểu code trình bày, sửa lỗi chung khó hơn
  mô hình kế thừa; JS plugin core dùng chung nên hành vi nhất quán, patch plugin phải ghi rõ. Bù lại contract hooks/API vẫn chung nên hành vi nhất quán.
- **Tương thích production:** theme tự do chạy trên web-base chỉ khi
  web-base render section/settings theo schema theme khai báo, không ép
  `color_scheme`/motion settings. Điểm nào web-base còn ép phải xác nhận
  trước khi đưa theme lên production, không suy đoán.
- **Ảnh và font:** ảnh demo CC lifestyle không thay được render sản phẩm
  thật; font Google bị tunnel chặn trong sandbox nên screenshot có thể
  rơi fallback, CSS vẫn trỏ font thật có subset vietnamese.

## 10. Điểm cần sửa validator/CLI/web-base ở bước sau

Đặc tả này cố ý không sửa code trong lượt viết. Các chỗ hiện tại trái mô
hình mới, cần sửa trước khi theme tự do qua được `openc check` mà không
phải khai setting trình bày giả:

1. **`globalSectionRules` trong `section-contracts.json`** đang đòi mọi
   section có `color_scheme` (`requireColorSchemeSetting`), header Motion &
   Effects (`requireMotionEffectsHeader`), setting reveal
   (`requireRevealSetting`), hover settings
   (`requireConditionalHoverSettings`) và wrapper `color-{{ ... }}`
   (`requireColorWrapperInMarkup`). Theme tự do cần bộ rule riêng, ví dụ
   cờ `freeTheme: true` trong manifest để tắt các rule trình bày này,
   giữ rule schema hợp lệ, cấm setting chết, validate template/group JSON.
2. **`requiredSchemaSettings` trong file contracts** đang ép setting trình
   bày như `gallery_layout`, `image_zoom`, `layout_mode`,
   `columns_desktop`, `slider_engine`, `logo_position`,
   `menu_type_desktop`, `sticky_header_type`, `button_hover`, `reveal`,
   `position`, `display_mode`, `panel_style`, `button_tone`. Cần tách
   contract thành hai lớp: hooks/nội dung bắt buộc (giữ) và trình bày
   (bỏ cho theme tự do).
3. **Cổng Shared styles** (`validateThemeSharedStyles.mjs`) cấm section CSS
   restyle primitives dùng chung. Theme tự do viết primitives riêng trong
   `base.css` của nó thì vẫn hợp lệ, nhưng danh sách primitive cứng
   (`qty-control`, `quantity-input`, `ui-select`...) cần rà lại để không
   ép hình thái theme mẫu.
4. **Scheme/Tailwind guards** trong `openc check` kiểm tra color scheme
   alias và scheme chết. Theme không dùng `color_schemes` cần guard biết
   bỏ qua thay vì fail.
5. **`openc new`** scaffold từ `templates/skeleton` (đã sửa 22/12/2026):
   contract-header section, không DOM mẫu, không `--from` theme mẫu,
   JS plugin core đi kèm skeleton, settings chỉ nội dung + token toàn cục.
6. **web-base: đã kiểm tra 21/12/2026** (đọc code tĩnh
   `hieudt007/web-base@23615add` qua GitHub MCP, chưa chạy theme thật):
   renderer/editor **không ép** `color_scheme`, motion settings hay danh
   sách section cứng. Section thiếu `color_scheme` được chèn mặc định
   `scheme-1` vô hại (`liquid-rs/src/schema.rs`), `color_schemes` toàn
   cục là tùy chọn, editor quét `sections/*.liquid` của theme và liệt kê
   động theo schema. Điều kiện phía theme: section muốn thêm qua picker
   phải có `presets`; section header/footer tên lạ khai
   `enabled_on.groups`; `settings_data.json` không chứa id ngoài schema.
   Chưa đọc hết luồng upload/validate lúc cài theme nên cổng đó chưa
   loại trừ được. Kết luận: sửa validator/CLI openc-cli là đủ cho tương
   thích production, không cần sửa web-base.

Cho tới khi các điểm trên được sửa, theme tự do vẫn dựng và kiểm chứng được
ở local, nhưng có thể phải khai một số setting trình bày tối thiểu để qua
cổng contract hiện tại. Nếu phải làm vậy, ghi rõ trong báo cáo là nợ
validator, không coi đó là một phần của mô hình.

## 11. Quy trình redesign/clone theo site tham chiếu (chốt 21/12/2026)

Skill `theme-redesign` đã chia nhỏ thành module, skill chính chỉ điều phối:
`theme-reference-lock` (khảo sát nguồn tham chiếu), `theme-design-token`
(token + icon), `theme-section-build` (đập section viết lại),
`theme-component-audit` (menu/drawer/modal/search/filter/zoom ảnh PDP/
accordion/toast + chuyển động), `theme-liquid-port` (rà contract khi code thẳng Liquid, không port HTML),
`theme-compare-qa` (so sánh 1:1 + cổng cứng). Cả `skills/` và
`.agents/skills/` đồng bộ.

- Có URL tham chiếu → URL là nguồn chính: mở trực tiếp bằng trình duyệt
  cloud Muse, chụp full-page ScreenshotOne desktop/mobile; Refero bổ trợ style/section/flow. Không URL → Refero là nguồn
  token/reference chính.
- Section skeleton chỉ chứa contract header: biến + hook, không DOM mẫu. Trước khi viết lại chạy
  `node scripts/section-contract.mjs <section.liquid|theme-dir>` để liệt
  kê biến Liquid, settings/blocks, `data-*` hook, custom element, id, API,
  locale key phải giữ; DOM/class/layout/tên section tự do đập đi viết lại.
- `templates/*.json` dựng theo cấu trúc site tham chiếu, cấm giữ thứ tự mặc định skeleton. Cổng: hash 0 file Liquid/CSS giống skeleton placeholder, JSON theo reference,
  settings chỉ nội dung, so sánh 1:1 gồm component trạng thái mở và
  hiệu ứng chuyển động, icon thư viện miễn phí phù hợp site gốc.
- Section đặc thù site/ngành hàng mà skeleton chưa có (nhất là ở index và
  product detail: size guide, spec/tech story, lookbook, shop-the-look,
  ingredient, store locator, routine, bundle builder, fit finder/quiz,
  financing, trade-in...) phải được rà soát lúc khóa reference, ghi vào
  bảng đối chiếu design DNA, và **bắt buộc tạo section mới** tự đặt tên,
  settings chỉ nội dung, hook plugin, thêm vào `templates/*.json`
  đúng thứ tự bố cục site tham chiếu. Cổng QA: thiếu section đặc thù là
  fail; chụp so sánh riêng từng section đặc thù desktop/mobile gồm trạng
  thái tương tác.

## 12. Theme skeleton (contract-header) + cờ validator (21/12/2026)

- `templates/skeleton`: scaffold mà mỗi section chỉ chứa header hợp đồng
  (biến Liquid, settings nội dung, hook plugin, custom element, id, API,
  locale key) + body placeholder tối thiểu chạm đúng hook/settings.
  DOM/CSS trống để AI code theo site tham chiếu. Sinh theme mới bằng
  `node scripts/create-skeleton-theme.mjs <slug>`, đọc header hợp đồng ở đầu
  từng section/snippet trước khi sửa.
- JS dùng plugin core đi kèm skeleton (base-core + plugin-*.js), không tự viết
  lại core. Design token toàn cục duy nhất trong
  `config/settings_schema.json`; bỏ schema màu/hiệu ứng/layout từng
  section, settings section chỉ nội dung.
- Header/footer minimal: template JSON khai
  `header_variant`/`footer_variant: "minimal"` cho checkout,
  customers/login, customers/account, customers/order,
  order-confirmation, product.landing. Layout đọc globals
  `header_variant`/`footer_variant`/`is_focused_layout`/`layout_mode`,
  render `snippets/header-minimal`/`footer-minimal` thay
  header-group/footer-group (`"none"` = không render). Section
  header/footer chỉ bản standard; snippet minimal giữ hook
  `data-header-minimal`/`data-cart-count`/`data-drawer-open`,
  `data-footer-minimal` + param `minimal_menu`.
- Validator: manifest `freeTheme: true` / `skeletonTheme: true` (cờ cũ `contractTheme: true` vẫn được chấp nhận) tắt
  rule trình bày (color_scheme, Motion & Effects, reveal, hover, color
  wrapper, requiredSchemaSettings trình bày) và scheme guard trong
  `openc check`; cổng hook/biến/nội dung giữ nguyên, khai setting trình
  bày trong section skeleton/free là fail.
- Kiểm chứng 21/12/2026: scaffold probe + `templates/skeleton` đều
  `openc check` 7/7 (44 section, 162 section settings nội dung, 210 hook).

## 13. Quy trình redesign fork skeleton (chốt 21/12/2026)

- Redesign **fork từ `templates/skeleton`** bằng
  `node scripts/create-skeleton-theme.mjs <slug>`, không fork từ theme mẫu.
  Skeleton chỉ có contract header biến/hook, không DOM mẫu.
- Khi sửa bất kỳ file section/snippet nào **bắt buộc đọc header hợp
  đồng ở đầu file trước** (biến Liquid, settings nội dung, hook plugin,
  custom element, id, API, locale key), code DOM/CSS tự do theo site
  tham chiếu nhưng giữ đủ hợp đồng. Sửa xong chạy
  `node scripts/section-contract.mjs <file|theme-dir>` đối chiếu lại;
  thiếu hook/biến/settings đã khai là fail.
- Design token toàn cục duy nhất trong `config/settings_schema.json`;
  hiệu ứng theo site tham chiếu nằm trong code; JS plugin core đi kèm skeleton giữ
  nguyên (base-core + plugin-*.js), không tự viết lại core.

## 14. Bài học stride (clone nike.com/vn, chốt 21/12/2026 23:32)

Stride tạm ổn sau một tối sửa production liên tục. Bài học cho theme
contract-header về sau:

1. **Contract header giữ máy, không giữ hình.** Header hợp đồng bảo toàn
   biến/hook/settings/API, nhưng DOM/spacing/thứ tự chương/trạng thái ẩn
   phải lấy từ site gốc thật. Fork mà giữ DOM theme mẫu rồi đổi class là độ
   lại; check/E2E xanh vẫn có thể sai hình hoàn toàn.
2. **Động bộ JS core ngay từ đầu.** Giữ nguyên JS plugin core đi kèm skeleton (13 script
   layout đúng thứ tự + marked qua data attr), gắn hook, không tự viết
   core. Patch plugin tối thiểu phải ghi file/lý do, cấm copy đè mất patch.
3. **Khám phá trạng thái ẩn trước khi code** bằng tương tác thật:
   menu/mega/mobile, search, filter, hotspot, quickview,
   added-to-bag, reviews/details sheet, size guide, chat dock.
   Bảng kiểm kê thiếu = tạo mới; modal không trigger = thiếu.
   **Zoom ảnh PDP khảo sát riêng cả desktop + mobile**: trigger mở,
   layout khi mở, controls previous/next/counter, dots/thumbnail,
   pan/pinch/tap/double-tap/wheel/swipe, close bằng X/Escape/backdrop/
   swipe-down và ảnh/index quay lại sau khi đóng. Lưu ảnh reference
   trạng thái zoom đang mở hai viewport vào `.cache/reference/`, evidence
   riêng dòng `pdp-image-zoom` trong compare-progress; thiếu ảnh zoom
   mobile hoặc chưa tương tác pan/close là fail, không suy từ gallery đóng
   hay hành vi mặc định của plugin.
4. **Đo thật mới được báo khớp**: spacing cặp section, button từng loại,
   icon size/center, dots/pause/ring, desktop+mobile, full-page.
   Thiếu đo = FAIL.
5. **Button/icon kỷ luật**: nhỏ ~32px mặc định, to chỉ hành động chính;
   một thư viện icon mảnh; link phụ text gạch chân; không hộp/pill thừa,
   không heading/thanh bước tự vẽ, checkout một trang Shopify.
6. **Dữ liệu + production là cổng thật**: linklist menu object-safe,
   blog/collection binding đúng shape production, demo products có
   collections/flat, dọn tenant cũ, xóa FPC, verify live sau deploy.
   Settings chỉ nội dung + token toàn cục, text nguồn tiếng Anh.

## 15. Bỏ quy trình HTML-trước (chốt 22/12/2026)

Quy trình cũ "dựng HTML/CSS/JS thuần, duyệt hình, bóc ra Liquid" đã bỏ.
Lý do: theme đã chia từng section, mỗi section có contract header
(biến/hook/settings/API) nên code thẳng Liquid không còn thiếu biến/hook,
và script so sánh 1:1 desktop/mobile đo ngay trên theme thật. Lớp HTML
trung gian chỉ thêm việc, thêm chỗ lệch khi port, và không ngăn được lỗi
thật (chép DOM mẫu, spacing/button/icon không đo, trạng thái ẩn không
khám phá).

Quy trình thay thế, áp cho cả theme-create-free lẫn theme-redesign:

1. Fork `templates/skeleton` bằng `create-skeleton-theme.mjs`.
2. Khảo sát site tham chiếu + Refero (URL chính nếu có, Refero bổ trợ), xem
   ảnh thật, khám phá trạng thái ẩn bằng tương tác thật, bảng kiểm kê
   section/component thiếu = tạo mới.
3. Token toàn cục + icon một bộ; coordinator khóa trước khi chia nhóm.
4. Code thẳng Liquid/CSS từng section: đọc contract header trước, DOM mới
   từ reference, CSS riêng `assets/sections/<section>.css`, primitive ở
   base.css, JS plugin core giữ nguyên chỉ gắn hook, settings chỉ nội dung,
   menu linklist thật, text nguồn tiếng Anh.
5. Script so sánh 1:1 từng section/component desktop + mobile: spacing cặp
   section, button từng loại, icon size/center, dots/controls, trạng thái
   ẩn tương tác thật; thiếu đo = FAIL, lệch >7% sửa rồi đo lại.
6. Cổng cứng: contract đối chiếu từng file đã sửa, hash Liquid/CSS 0 file
   giống skeleton placeholder/theme mẫu, templates JSON khớp reference, `openc check`
   7/7, E2E 11/11, tự soi screenshot, người dùng duyệt ảnh trước push.

Cấm kỵ giữ nguyên và nói rõ hơn: không mở theme mẫu để chép DOM rồi
đổi class; skeleton không có DOM mẫu là để AI không có gì mà bám ngoài
reference + contract.

## 16. Cổng cứng nghiệm thu section (22/12/2026)

Bài học atelier: skill yêu cầu nghiệm thu từng section nhưng
`compare-progress.md` toàn `pending`, không ảnh so sánh, không số đo,
agent vẫn báo xong. Quy trình chữ không đủ; nghiệm thu phải là cổng máy.

- Mỗi section/component một dòng trong `.cache/compare-progress.md` đúng
  header `| Section/component | Group | Reference image | Desktop evidence | Mobile evidence | Measurements | Max deviation % | Status |`.
- Ảnh reference là link Refero/site gốc hoặc file local; desktop/mobile
  là screenshot local tồn tại thật (`.cache/evidence/<section>/`);
  measurements ≥3 số đo `key=value` gồm `spacing=`; lệch tối đa ≤7%;
  status chỉ `pass` được nhận. Thiếu dòng/ảnh/số đo, `pending`, lệch
  >7% đều fail.
- Coordinator chỉ nhận một nhóm subagent khi
  `node scripts/check-section-evidence.mjs themes/_system/<slug> --group <page>`
  exit 0. Theme chỉ được báo xong/push/deploy khi bản đầy đủ exit 0;
  cổng này tích hợp trong `scripts/check-free-theme.mjs`.
- Skeleton là placeholder nên không có evidence; cổng áp cho theme dựng
  từ skeleton. Theme cũ chưa có evidence (atelier, stride...) sẽ fail
  cổng này cho tới khi nghiệm thu thật từng section — đó là chủ đích,
  không được ghi evidence giả để qua cổng.

## Nhốt builder vào thư mục theme đang làm — chặn đọc theme mẫu (bắt buộc, 22/12/2026)
Xóa theme mẫu không đủ: builder sẽ tìm theme khác để đọc cấu trúc. Subagent
code section bị **nhốt trong chính thư mục theme đang phát triển**
(`themes/_system/<slug>`, đã fork từ skeleton), design.md + ảnh reference nằm
trong theme đó ở `.cache/`. Không workspace skeleton riêng, không bước chép về:

```bash
node scripts/prepare-isolated-theme.mjs <slug> --design <design.md> \
  --reference <ảnh reference>... [--demo <demo-dir>]
node scripts/run-isolated.mjs <slug> -- <lệnh của builder>
```

- `prepare-isolated-theme` fork skeleton vào `themes/_system/<slug>` nếu theme
  chưa có (không ghi đè code theme đã có), chép design.md vào
  `.cache/design.md`, ảnh vào `.cache/reference/`, ghi `.cache/BRIEF.md` +
  `.cache/isolation-manifest.json` (hash design/reference). Đầu vào trỏ vào
  theme khác bị từ chối (chỉ `demo/` của theme cũ được phép, vì là dữ liệu);
  symlink bị từ chối.
- Lệnh shell của builder chạy qua `run-isolated.mjs` (bubblewrap): chỉ thư mục
  theme được mount ở `/work`; repo, theme anh em và `/home` **không tồn tại**
  trong sandbox, env bị xóa. Verify trước mỗi lần chạy: design/reference
  nguyên vẹn theo manifest, không symlink thoát ra ngoài. bwrap không có thì
  fail đóng, không chạy builder trên host.
- Coordinator giao việc theo trang (index trước, sau đó 1 subagent 1 trang song song), brief chỉ chứa thư mục theme +
  design.md + bảng tiến độ + ảnh reference của trang, không đường dẫn repo/theme nào khác.
- Nhận trang khi cổng evidence của trang exit 0; báo xong/push/deploy chỉ khi
  cổng đầy đủ exit 0, rồi `openc check` + E2E + chụp full-page, người dùng
  duyệt ảnh trước push/deploy.

## 17. Quy trình theo trang — index trước, 1 subagent 1 trang (22/12/2026)

Quy trình chia nhóm section cũ bị thay bằng chia theo **trang**. Khảo sát
không chỉ dựa vào ảnh: từng trang tham chiếu phải đọc ảnh desktop/mobile,
DOM/CSS thật, tương tác trạng thái ẩn và hiệu ứng chuyển động
(trigger, duration, easing, delay, transform/opacity, scroll/hover/click,
reduced-motion) để bóc section/component. Ảnh để đối chiếu thị giác;
DOM/CSS/tương tác mới xác định cấu trúc, thứ tự, trạng thái và motion.
Không suy hiệu ứng từ ảnh tĩnh; không đọc được DOM/hiệu ứng thì ghi rõ
chưa verify, không báo khớp.

### Bảng tiến độ theo trang/section (bắt buộc trước khi code)
Mỗi trang một bảng trong `.cache/page-progress.md` (liên kết evidence ở
`.cache/compare-progress.md`), mỗi section/component/trạng thái ẩn một
dòng riêng:

`| Page | Order | Reference section/component | Skeleton contract | State | Reference evidence | Theme evidence | Status |`

- `Skeleton contract`: section/snippet skeleton tương ứng và contract
  header phải đọc; skeleton chưa có thì ghi `NEW` + contract cần tạo.
- `State`: `existing` (đã code/nghiệm thu), `pending` (đã có contract,
  chưa code), `missing` (cần bổ sung section/component mới), hoặc
  `shared` (dùng chung từ index). Không gộp nhiều section một dòng.
- Ghi thứ tự trang, section đặc thù, component ẩn, hiệu ứng và ảnh
  reference cắt riêng desktop/mobile. Thiếu mapping/contract là chưa
  đủ điều kiện giao code.

### Thứ tự giao việc
1. **Index trước, một mình hoàn thành và nghiệm thu.** Index gồm toàn bộ
   section trang chủ cộng thành phần dùng chung/trạng thái ẩn xuất hiện
   ở giai đoạn này: announcement/header/footer, mega/mobile menu, cart
   drawer hoặc cart entry theo reference, modal/popup, search overlay,
   cookie/newsletter/chat nếu giữ, toast/added-to-bag và hiệu ứng dùng
   chung. Đây là nền khoảng 60% theme; chưa qua evidence index + shared
   component thì không giao trang còn lại.
2. **Sau index mới giao các trang còn lại song song, đúng 1 subagent =
   1 trang** (collection, product, cart, checkout, blog/article, page,
   account/login/order, search, 404/contact... theo inventory thật).
   Không giao một trang cho nhiều agent cùng sửa, không giao nhiều trang
   cho một agent trong cùng lượt. Section dùng chung đã nghiệm thu ở
   index chỉ tái sử dụng; cần sửa shared component thì dừng trang phụ
   thuộc, coordinator xử lý và nghiệm thu lại index trước.
3. Mỗi subagent bị nhốt trong thư mục theme đang phát triển, chỉ nhận
   design/bảng tiến độ/ảnh reference của trang mình. Tự mở **cửa sổ
   trình duyệt riêng**, dùng **port preview riêng** và **thư mục
   evidence riêng** để tránh tranh chấp phiên/cache/dữ liệu. Không dùng
   chung cửa sổ/profile/port/evidence với agent khác.
4. Mỗi subagent tự khảo sát trang reference, tự chụp reference và theme
   desktop + mobile, tự tương tác trạng thái ẩn/hiệu ứng, tự so sánh
   và sửa lệch >7%. Nộp lại cặp ảnh reference/theme từng section/trang,
   số đo spacing/button/icon/title, trạng thái ẩn, motion đã thử và
   bảng tiến độ cập nhật. Coordinator chỉ nhận trang khi evidence của
   trang exit 0 và cặp ảnh/số đo kiểm chứng được; thiếu ảnh mobile,
   DOM/motion chưa verify hoặc pending là trả lại, không báo xong.

## Taxonomy (matches web-base)

- Demo package: declare shop taxonomies in `demo/content/taxonomies.json` (`slug`, `name`, `objectType` product|post, `relation` one|many). Their terms are entries in `categories.json` with `type` = the taxonomy slug. Products and posts point to them with `"taxonomies": { "<slug>": ["<term>"] }`.
- Liquid: `product.taxonomies['<slug>']` and `article.taxonomies['<slug>']` are arrays of `{ title, handle, url }`; there is no `article.topic`.
- Routes: `/<taxonomy>/<term>` renders `templates/<taxonomy>.json`, else `collection` (product) or `category` then `blog` (post). Every theme must ship `collection.json` and `blog.json`.
- Liquid cannot list all terms of a custom taxonomy; use collections or a menu for that.
- `web-base`'s demo importer does not yet create shop taxonomies from `taxonomies.json`.
