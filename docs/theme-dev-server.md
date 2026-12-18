# Theme dev server (mock server chạy theme offline)

> Tài liệu này mô tả CLI `openc` — server giả lập để chạy và xem theme
> Liquid ngay trên máy local, **không cần PostgreSQL, Redis, tenant hay
> `.env`**. Mọi tên lệnh, đường dẫn và cờ (flag) trong tài liệu này giữ
> nguyên tiếng Anh như khi gõ trên terminal.
>
> CLI này từng sống trong web-base (PR #32) và đã chuyển hẳn sang repo
> `openc-cli` để cài và dùng độc lập (`npm install -g`). Xem hướng dẫn cài
> đặt ở [README.md](../README.md).

## Vì sao cần nó

Chạy storefront thật (`npm run dev`) đòi hỏi đủ hạ tầng: PostgreSQL với
schema tenant riêng cho từng shop, Redis, file `.env` đầy đủ
(`DATABASE_URL`, `SITE_ENGINE_SECRET`, …) và một tenant đã được provision.
Chỉ để xem thử một section mới sửa, hoặc kiểm tra theme có render đúng
không, chừng đó là quá nặng.

Theme dev server giải quyết đúng điểm đau này:

- **Chạy offline, không cần DB thật.** Dữ liệu demo nằm trong
  `themes/_system/<slug>/demo/` được seed vào SQLite ngay khi khởi động.
- **Không cần tenant.** Mở `http://<slug>.localhost:3100` là xem được
  storefront của theme đó.
- **Sửa là thấy ngay.** Sửa file `.liquid` / `.css` trong theme rồi refresh
  trình duyệt, không cần build lại hay restart server.
- **Dùng được làm target cho E2E.** Chạy `node scripts/test-theme-w3c-e2e.mjs` trỏ vào
  server này thay vì đợi provision tenant thật (xem mục
  [Dùng làm target cho E2E](#dùng-làm-target-cho-e2e)).

## Yêu cầu

- Node.js `>= 22` (khai báo trong `engines` của `package.json`).
- `tsx` là dependency runtime của gói — cài `openc-cli` là có sẵn, không cần cài thêm gì.
- Không cần `.env`, không cần `DATABASE_URL`, không cần PostgreSQL/Redis.

## Lệnh

Entry point duy nhất là lệnh `openc` (chạy `src/cli.ts` qua `tsx`), với 6 subcommand
`serve` | `build` | `render` | `extract` | `new` | `check`:

| Lệnh | Việc làm |
|---|---|
| `openc serve <theme>` | Chạy server xem theme (mặc định cổng `3100`) |
| `openc build <theme>` | Build tĩnh theme ra thư mục `.cache/theme-dev-build/` (không chạy server) |
| `openc render <theme>` | Render một trang/template ra output mà không chạy server (xem chi tiết cờ bằng `--help`) |
| `openc extract <theme>` | Quét chuỗi text trong theme để dịch + lint anti-pattern (không chạy server, mặc định chỉ báo cáo) |
| `openc new <slug>` | Tạo theme mới từ theme nền đóng gói `templates/openc` (hoặc `--from <path>` để nhân bản theme khác) |
| `openc check <theme>` | Chạy toàn bộ cổng validation trên một thư mục theme, exit non-zero khi có cổng fail |

`<theme>` là slug của theme trong `themes/_system/` (ví dụ `muse`, `copper`)
hoặc đường dẫn tới thư mục theme (ví dụ `openc serve ./my-theme`).

### Ví dụ

```bash
# Chạy theme muse, mở http://muse.localhost:3100
openc serve muse

# Đổi cổng (khi 3100 đã bị chiếm)
openc serve muse --port 3042

# Dùng bộ dữ liệu demo khác thay cho demo/ mặc định của theme
openc serve muse --data themes/_system/copper/demo

# Lưu SQLite seed ra file thay vì bộ nhớ tạm (xem mục Dữ liệu demo)
openc serve muse --db ./tmp/muse.db

# Vừa chạy vừa kiểm tra contract của theme (fail nếu vi phạm)
openc serve muse --check

# Xem đầy đủ cờ và cách dùng
openc --help

# Build tĩnh theme muse
openc build muse

# Render thử một trang, không chạy server
openc render muse

# Quét chuỗi text để dịch trong theme muse (chỉ báo cáo, không ghi file)
openc extract muse

# Quét rồi ghi chuỗi mới của riêng theme vào locales/lingui.vi.json
openc extract muse --write

# Tạo theme mới tên copper từ theme nền đóng gói
openc new copper

# Kiểm tra toàn bộ cổng validation của theme muse
openc check muse
```

### Các cờ thường dùng

| Cờ | Mặc định | Ý nghĩa |
|---|---|---|
| `--port <n>` | `3100` | Cổng HTTP của server. |
| `--data <đường-dẫn>` | `themes/_system/<slug>/demo/` | Thư mục demo JSON dùng làm nguồn dữ liệu. |
| `--db <đường-dẫn>` | `:memory:` | File SQLite seed từ demo JSON. Không truyền thì dùng bộ nhớ tạm, tắt server là mất. |
| `--check` | tắt | Chạy kiểm tra contract của theme trước khi serve (xem mục [Kiểm tra tĩnh](#kiểm-tra-tĩnh-validation-gates)). |
| `--write` | tắt | (Chỉ `extract`) Ghi chuỗi mới của riêng theme vào `themes/_system/<slug>/locales/lingui.vi.json`. Không có cờ này, `extract` chỉ báo cáo và không ghi file nào. |
| `--help` | — | In hướng dẫn sử dụng rồi thoát. |

### Trích chuỗi dịch (`extract`)

`openc extract <theme>` quét toàn bộ text viết cứng trong
theme bằng regex và lint chống anti-pattern — đúng tool của repo gốc
web-base (file `src/vendor/extractThemeStrings.ts` trong gói này), không
phải bản copy:

- **Tái sử dụng, không copy regex.** Script gốc là code top-level
  (đọc `process.argv` và chạy ngay khi import, không export gì), nên
  CLI gọi nó như subprocess (chạy bằng chính `tsx` kèm theo gói, với
  `src/vendor/extractThemeStrings.ts <theme-dir> [--write]`) thay vì
  import hay copy-paste regex. Nhờ vậy `extract` của CLI luôn giống hệt
  bản gốc trong web-base và không bao giờ lệch nhau khi script gốc đổi.
- **Báo cáo gồm:** số chuỗi text tự nhiên tìm được, tỉ lệ đã dịch
  (phủ bởi Platform Master `src/vendor/locales/lingui.vi.json` — bản
  copy kèm theo gói — và bởi từ điển riêng của theme), danh sách chuỗi chưa dịch phân loại
  theo "đề xuất vào Platform" (từ vựng e-commerce chung) hay "thuộc về
  riêng theme" (copy marketing), và cảnh báo anti-pattern khi nhãn UI
  cơ bản (Sign In, Subtotal, Password…) bị đưa vào section settings
  hoặc template JSON.
- **Mặc định chỉ báo cáo, không ghi file.** Thêm `--write` mới ghi các
  chuỗi chưa dịch thuộc về riêng theme vào
  `themes/_system/<slug>/locales/lingui.vi.json` (text tiếng Anh làm
  placeholder, dịch sau). Chuỗi đề xuất vào Platform chỉ được liệt kê,
  không tự ghi.
- **Không cần demo data, không chạy server.** `extract` chỉ đọc file
  `.liquid`/`.json` của theme nên chạy được cả với theme không có gói
  `demo/` như `openc`.
- **Không tự chạy trong watch mode hay `--check`.** Trích chuỗi là thao
  tác chủ động khi dev muốn cập nhật từ điển, nên không gắn vào serve
  hay watch reload để tránh làm chậm server hoặc tự ghi file lúc đang
  chạy thử.

## Dữ liệu demo là nguồn sự thật, SQLite chỉ là bản sao

Luồng dữ liệu của server:

```
themes/_system/<slug>/demo/*.json   (nguồn sự thật — commit vào git)
        │ seed lại mỗi lần khởi động
        ▼
SQLite (:memory: mặc định, hoặc file qua --db)
        │ mock API + Liquid template đọc từ đây
        ▼
Storefront render ra HTML
```

- **Demo JSON là nguồn sự thật.** Muốn đổi sản phẩm, bài viết, collection
  hiển thị thì sửa file JSON trong `themes/_system/<slug>/demo/`, rồi
  **restart server** để seed lại — server chỉ seed một lần lúc khởi động,
  sửa JSON giữa chừng sẽ không tự cập nhật.
- **SQLite được seed lại mỗi lần chạy.** Mọi thay đổi bạn tạo ra lúc chạy
  thử (thêm vào giỏ, gửi review…) chỉ tồn tại trong bản SQLite đó, không
  bao giờ ghi ngược vào demo JSON.
- **Mặc định dùng `:memory:`** — tắt server là dữ liệu seed biến mất,
  lần chạy sau lại sạch như mới. Truyền `--db ./tmp/muse.db` nếu muốn giữ
  lại file SQLite giữa các lần chạy (ví dụ để soi dữ liệu bằng công cụ
  SQLite). File `.db` / `.sqlite` / `.sqlite3` đã được thêm vào
  `.gitignore` nên không lo commit nhầm.

## Contract simulator: đủ bề mặt, không logic nghiệp vụ

Triết lý của server này: **giả lập hợp đồng (contract), không sao chép
backend**. Theme code trên CLI chạy được thì lên production chạy được —
không phải vì CLI xử lý giống production, mà vì CLI có **đủ bề mặt**
(object/biến Liquid và API storefront) với **đúng shape** của production.

- **Đủ object/biến Liquid.** Mọi drop theme có thể chạm tới đều tồn tại
  trong context render: `shop` (kèm `metaobjects`, `metafields`),
  `settings`, `routes`, `collections`, `products`, `all_products`
  (map handle → sản phẩm), `pages` (map handle → page) + drop `page`
  cho route `/pages/:handle`, `customer` (stub — xem dưới),
  `localization` (ngôn ngữ + danh sách ngôn ngữ từ demo),
  `cart`, `linklists`, `blogs`/`articles`, `search` (kèm `performed` và
  `resources`), `paginate`, `recommendations` (PDP cross-sell),
  `request`, `content_for_header`, `canonical_url`,
  `active_plugins` (xem dưới).
- **Menu dạng cây kiểu Shopify.** `linklists[<handle>].links` trả cây link
  dựng từ `parent_id`: mỗi link có `title` (lấy từ `label`), `url`,
  `links` (mảng con, rỗng nếu không có con), `levels` (1 nếu không có
  con, cộng 1 mỗi tầng con), `active`/`child_active`/`current` (luôn
  `false` khi preview). Nhờ đó header-nav render được dropdown/mega menu
  và chữ link, thay vì link phẳng chữ trống như trước.
- **`active_plugins`.** Biến global liệt kê plugin của shop đang bật trong
  production; CLI chỉ bật các plugin mà nó đã stub backend tương ứng.
  Hiện tại chỉ có `'product-review'` — section product-reviews của theme
  chỉ render nội dung khi biến này chứa `'product-review'` (hoặc
  `always_show` bật). Thêm key mới vào đây chỉ cùng lúc với stub backend
  của nó, để section bị cổng bởi plugin không bao giờ render rỗng hoặc
  hỏng.
- **Review có ảnh.** Bảng `product_reviews` có cột `attachments` (JSON);
  seeder map trường `attachmentUrls` từ demo JSON
  `content/records/product_reviews.json`; view review trả
  `attachmentUrls` (mảng, mặc định rỗng) nên template render được nút
  xem ảnh `[data-review-media-trigger]`. Review gửi qua API cũng lưu
  `attachmentUrls` nếu có. Demo gốc của muse không có review nào kèm
  ảnh, nên muốn thấy thumbnail phải thêm `attachmentUrls` vào demo
  (xem mục E2E bên dưới).
- **Theme overrides (`demo/content/theme-overrides.json`).** File này map
  `templates/<name>.json` → đường dẫn dotted
  (`sections.hero.blocks.slide-1.settings.image`) → giá trị
  (`@media/<file>`, handle collection/product…); CLI áp lên template JSON
  trước khi render, nên ảnh hero/tile/category lấy từ demo media thay vì
  để trống. Trước đây file chỉ được nạp vào store mà không ai áp — hero
  của muse cũng từng rỗng vì vậy.
- **Product view đúng shape Shopify.** `product.price` là giá HIỆN TẠI
  (giá sale khi có sale, như variant đã làm), `compare_at_price` là giá
  gốc; `product.collections` là mảng object nhẹ `{ id, slug, handle,
  title, name, url }` (không có `products` lồng nhau) để breadcrumb PDP
  và badge category đọc được `.url`/`.title`; `product.tags` lấy từ
  `flat.tags` (badge NEW); review có thêm alias `customerName` bên cạnh
  `customer_name`.
- **Blog picker giữ nguyên handle.** `hydratePickers` KHÔNG resolve
  setting kiểu `blog` thành object nữa: production giữ handle string và
  theme tra `blogs[section.settings.blog]` — resolve thành object làm
  lookup trả blank, featured-blog/related-posts rơi về 3 card placeholder.
  Các picker `collection`/`product`/`page`/`link_list` vẫn được resolve
  vì theme dùng chúng như object trước (có fallback lookup).
- **Mọi menu đều là linklist.** `linklists` chứa TẤT CẢ menu trong demo
  (qua `store.listMenuHandles()`), không chỉ `main-menu`/`footer` — footer
  dùng menu `footer-menu` cũng resolve được.
- **`?section_id=<type>` trả đúng section.** Route trang honour query
  này: render section theo TYPE bằng schema defaults, dùng context của
  trang (nên `product` có sẵn trên PDP), KHÔNG kèm layout. Quick-view
  modal fetch `/products/<slug>?section_id=quick-view` — trước đây CLI
  trả cả trang đầy đủ nên modal chứa nguyên header + announcement.
- **Metafield.** Sản phẩm, collection và bài viết có drop `metafields`
  đọc từ bảng `metafields` (seed từ trường `metafields` tùy chọn trong
  demo JSON, dạng `{ namespace: { key: value } }`); `shop.metafields`
  và `collection.metafields` tồn tại (rỗng nếu demo không định nghĩa).
  Riêng `product.metafields.reviews.rating` (`{ value }`) và
  `rating_count` được **tự tính từ bảng review đã duyệt** của demo, nên
  sao đánh giá hiện được ngay cả khi demo không khai metafield. Filter
  `metafield_tag` render giá trị text, các kiểu khác trả rỗng.
  Metaobject đọc từ file demo tùy chọn `content/metaobjects.json`
  (mặc định `{}`) và hiện qua `shop.metaobjects`.
- **Đủ API, đúng format thì 200, sai format thì 400.** Xem bảng ở mục
  dưới. Ví dụ: `POST /cart/checkout` validate giỏ + tên + số điện thoại
  + địa chỉ rồi trả `200 { orderId, redirectUrl }` với mã đơn giả
  `MOCK…`; gửi thiếu trường thì 400.
- **Không logic nghiệp vụ.** Không thanh toán thật, không trừ kho, không
  gửi mail, không duyệt review, không auth/OTP thật. Đơn giả chỉ nằm
  trong Map của process (tắt server là mất); review gửi lên lưu với
  status `pending`; chat trả lời bằng câu mẫu cố định (không có AI);
  upload nhận file rồi trả URL giả (không lưu file); phí ship là
  30.000₫ cố định khi giao hàng. Việc **lưu dữ liệu và trả response kiểu
  gì là việc riêng của CLI** (SQLite `:memory:`, Map trong RAM) — code
  không bắt chước web-base, chỉ shape response là phải khớp production.

Cái **cố tình không có** (dù theme có gọi): OTP/đăng nhập khách hàng
(`/api/customer/otp`, `/api/customer/login`, `/api/customer/register`,
`/api/customer/auth`), admin, webhook, API đơn hàng (`/api/orders`).
`shop.turnstile` cố tình để nil (key captcha của production, không giả
lập). `customer` là stub chỉ để preview (tên/email demo, địa chỉ mặc
định, `orders` = các đơn giả đã tạo trong phiên chạy) — **không phải
đăng nhập thật**.

Mở rộng dữ liệu demo cho các object trên (đều tùy chọn, thiếu thì object
vẫn tồn tại rỗng):

| File demo | Tác dụng |
|---|---|
| `content/products.json` → mỗi product thêm `metafields: { custom: { faq: [...], specs: [...] } }` | Seed vào `product.metafields` |
| `content/categories.json` / `content/posts.json` → thêm `metafields` tương tự | Seed vào `collection.metafields` / `article.metafields` |
| `content/pages.json` (mảng `{ slug, title, body, excerpt, coverImage, status, layout }`) | Tạo drop `pages` + route `/pages/:handle` |
| `content/metaobjects.json` (object JSON tự do) | Hiện qua `shop.metaobjects` |

## Mock API — cái gì có, cái gì không

Server phục vụ các trang storefront và một tập mock API đủ để theme chạy
được như trên server thật. Bảng dưới đây liệt kê theo hợp đồng của CLI;
nguồn sự thật cuối cùng cho danh sách endpoint là
`src/cli.ts` — nếu tài liệu này và file code lệch nhau
thì tin file code.

### Trang (GET)

| Đường dẫn | Trang |
|---|---|
| `/` | Trang chủ |
| `/collections/all` | Trang collection |
| `/products/:handle` | Trang chi tiết sản phẩm (PDP) |
| `/cart` | Trang giỏ hàng |
| `/checkout` | Trang checkout — render giao diện + submit tạo đơn giả (`MOCK…`), xem mục dưới |
| `/contact` | Trang liên hệ |
| `/order-confirmation/:code` | Trang xác nhận đơn hàng (đơn giả đã tạo trong phiên) |
| `/pages/:handle` | Trang tĩnh — template `page.<handle>.json` nếu có, không thì `page.json` với drop `page` |
| `/account` | Trang tài khoản — render với customer stub (không cần đăng nhập) |
| `/account/login` | Trang đăng nhập — chỉ render form, OTP không triển khai |

### API (mock, dữ liệu từ SQLite seed)

| Method | Đường dẫn | Mục đích |
|---|---|---|
| `GET` | `/search/suggest` | Gợi ý tìm kiếm nhanh (predictive search, case E2E T4). Không `section_id` → JSON; `?section_id=predictive-search` → HTML của section đã render (theme JS chèn thẳng vào khung kết quả) |
| `GET` | `/api/cart/recommendations?ids=...` | Sản phẩm gợi ý cho giỏ hàng (cross-sell, T9) — các sản phẩm cùng collection với sản phẩm trong giỏ, trừ chính các sản phẩm đó |
| `POST` | `/api/cart/add` | Thêm sản phẩm vào giỏ (T9) |
| `POST` | `/api/cart/change` | Đổi số lượng / biến thể trong giỏ (T9) |
| `POST` | `/api/cart/update` | Cập nhật giỏ hàng (T9) |
| `GET` | `/api/health` | Kiểm tra server mock đang chạy |
| `GET` | `/cart.js`, `/cart.json` | Đọc giỏ hàng (T9) |
| `POST` | `/cart/add.js` | Thêm sản phẩm vào giỏ (T9) |
| `POST` | `/cart/change.js` | Đổi số lượng / biến thể trong giỏ (T9) |
| `POST` | `/cart/update.js` | Cập nhật giỏ hàng (T9) |
| `POST` | `/cart/clear.js` | Xóa giỏ hàng |
| `GET` | `/products.json`, `/products/:handle.json` | Danh sách / chi tiết sản phẩm |
| `GET` | `/collections.json`, `/collections/:handle.json` | Danh sách / chi tiết collection |
| `GET` | `/api/search?q=...` | Tìm kiếm đầy đủ (sản phẩm + collection + bài viết) |
| `GET` | `/recommendations/products?product_id=...` | Sản phẩm gợi ý cùng collection |
| `GET`/`POST` | `/api/customer/wishlist` | Wishlist (theo giỏ, không cần đăng nhập) |
| `GET` | `/favicon.ico` | Favicon SVG nội tuyến (tránh 404 console ở mọi trang) |
| `GET` | `/api/cart/payment-methods` | Danh sách phương thức thanh toán giả (COD, chuyển khoản) |
| `GET` | `/api/cart/fulfillment-methods` | Danh sách hình thức nhận hàng (`delivery`, `pickup`) + tỉnh + cửa hàng lấy hàng |
| `GET` | `/api/cart/shipping-preview?fulfillmentMethod=&province=&subtotal=` | Phí ship giả: 30.000₫ khi giao hàng có tỉnh, 0 khi lấy tại cửa hàng |
| `POST` | `/api/cart/apply-coupon` | Validate mã giảm giá — demo không có coupon nên mã nào cũng trả `{ ok: false, error: "Invalid coupon code." }`; thiếu mã thì 400 |
| `GET` | `/api/address-autocomplete?input=` | Gợi ý địa chỉ giả theo tỉnh |
| `POST` | `/contact` | Nhận liên hệ/newsletter: email hợp lệ → 200 (JSON nếu gọi bằng fetch, redirect `?contact_posted=true` nếu submit form thường); sai email → 400 |
| `POST` | `/api/customer-chat/init` | Khởi tạo phiên chat giả → `{ sessionId, hmacToken }` |
| `GET` | `/api/customer-chat?sessionId&hmacToken&limit=` | Lịch sử chat — preview không lưu tin nhắn nên luôn trả `{ history: [], nextCursor: null }`; thiếu session/hmac thì 400 |
| `POST` | `/api/customer-chat` | Gửi tin chat → stream SSE với câu trả lời mẫu cố định (không có AI); thiếu `sessionId` → 400 |
| `POST` | `/api/customer-chat/lead` | Lưu thông tin liên hệ của phiên chat (cần ít nhất 1 trong tên/số/email) |
| `POST` | `/api/customer-chat/upload` | Nhận file chat → trả URL giả (không lưu file); không có file → 400 |
| `POST` | `/api/customer-chat/reaction` | Like/dislike tin nhắn chat |
| `POST` | `/api/reviews/upload` | Nhận ảnh review → trả danh sách URL giả; không có file → 400 |
| `POST` | `/products/:handle/reviews` | Gửi review (tên + rating 1–5 bắt buộc) → lưu với status `pending`; sai format → 400, sai sản phẩm → 404 |
| `POST` | `/api/storefront/stock-notification` | Đăng ký báo khi có hàng (cần đúng sản phẩm + email hợp lệ) |
| `POST` | `/api/posts/:slug/unlock` | Mở bài viết khóa (mật khẩu bất kỳ khác rỗng đều mở trong preview) |
| `POST` | `/api/customer/logout` | Đăng xuất giả → `{ ok: true }` (không có session thật) |
| `POST` | `/cart/checkout` | Submit checkout: validate giỏ + tên + số điện thoại + địa chỉ/tỉnh (giao hàng) hoặc cửa hàng (lấy hàng) → 200 `{ orderId, orderCode, redirectUrl: /order-confirmation/MOCK… }`; sai format → 400, sai sản phẩm → 404 |

Trang collection phân trang theo `?page=` (mặc định trang 1) và `?sort_by=`
(`price-ascending`, `price-descending`, `title-ascending`,
`title-descending`, `created-descending`…), số sản phẩm mỗi trang lấy từ
`products_per_page` của section `main-collection` trong
`templates/collection.json` (mặc định 12). Context Liquid có thêm drop
`paginate` (`pages`, `current_page`, `previous`, `next`, `parts`) cho
snippet pagination; `collection.products_count` vẫn là tổng số sản phẩm.

### KHÔNG triển khai (cố tình)

| Tính năng | Vì sao không có |
|---|---|
| Thanh toán thật / trừ kho / gửi mail | Đây là contract simulator: checkout submit chỉ validate format rồi trả mã đơn giả `MOCK…`, không xử lý tiền hay tồn kho. |
| Đăng nhập khách hàng / OTP | Không có tài khoản khách hàng, không gửi OTP. Trang `/account` render bằng customer stub; `/api/customer/otp`, `/api/customer/login`, `/api/customer/register`, `/api/customer/auth` trả 404. |
| Trang `/admin` và mọi API admin | Đây là server xem theme, không phải backoffice. |
| Webhook, API đơn hàng (`/api/orders`) | Không có hệ thống nhận webhook hay quản lý đơn thật. |

Nói ngắn gọn: server này giả lập **đủ bề mặt storefront** — object/biến
Liquid và API đều có mặt với đúng shape của production — nhưng **không
viết logic nghiệp vụ**. Bất cứ thứ gì cần tiền thật, tài khoản thật hay
ghi dữ liệu bền đều không có — và sẽ không bao giờ có.

## Watch / reload

- **Sửa file theme (`.liquid`, `.css`, `.js` trong `themes/_system/<slug>/`)
  rồi refresh trình duyệt là thấy ngay.** Server đọc lại file theme ở mỗi
  request, nên không cần restart server hay chạy lệnh build.
- **Sửa demo JSON thì phải restart server** (xem mục trên) vì SQLite chỉ
  seed một lần lúc khởi động.
- Nếu refresh mà vẫn thấy bản cũ: thử hard refresh (`Ctrl+Shift+R` /
  `Cmd+Shift+R`) để bỏ qua cache trình duyệt; kiểm tra lại xem có đang sửa
  đúng theme đang chạy không (đúng `<slug>` trên URL).

## Dùng làm target cho E2E

Script E2E `scripts/test-theme-w3c-e2e.mjs` (chạy bằng `puppeteer-core`
với Chrome thật) đọc URL đích từ biến môi trường `THEME_E2E_URL`, mặc
định là `http://luster.localhost:3100`. Trỏ nó vào theme dev server thay cho
server thật:

```bash
# Terminal 1: chạy mock server ở cổng 3100
openc serve muse

# Terminal 2: chạy E2E trỏ vào mock server
THEME_E2E_URL=http://muse.localhost:3100 node scripts/test-theme-w3c-e2e.mjs
```

Quy ước cổng là `3100` (khác cổng `3040` của `npm run dev` và cổng `3041` mà test E2E của web-base dùng mặc định — đổi sang 3100 để tránh đụng cổng). Nếu chạy
server ở cổng khác thì đổi `THEME_E2E_URL` theo cổng đó.

Hai biến môi trường khác của script E2E (xem đầu file
`scripts/test-theme-w3c-e2e.mjs`):

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `THEME_E2E_PRODUCT` | `aurelia-signet-ring` | Handle sản phẩm dùng cho case PDP (T7). Nếu demo JSON của theme không có sản phẩm này, truyền handle có thật trong demo. |
| `THEME_E2E_SEARCH` | `ring` | Từ khóa dùng cho case tìm kiếm (T4). Nên là từ có kết quả trong demo JSON. |

### Case E2E nào mock server đáp ứng được

| Case | Kết quả trên mock server |
|---|---|
| T1 Preloader, Scroll Reveal & Viewport Overflow | ✅ Chạy được — chỉ cần trang render đúng. |
| T2 Slider Controls | ✅ Chạy được. |
| T3 Sticky Header, Mega Menu & Mobile Drawer | ✅ Chạy được. |
| T4 Overlay Focus Lock & Predictive Search Fetch | ✅ Chạy được — qua mock `GET /search/suggest`. |
| T5 Collection Facets, `<ui-select>` & Pagination | ✅ Chạy được — dữ liệu collection từ demo JSON. |
| T6 Quick View Modal & ThemeAutoMount | ✅ Chạy được. |
| T7 PDP Variants, Sticky Cart, Gallery Zoom & Review Lightbox | ✅ Chạy được (đổi `THEME_E2E_PRODUCT` nếu demo không có sản phẩm mặc định). |
| T8 Review File Dropzone & Live Upload/Submit | ✅ Chạy được — upload trả URL giả, submit lưu review `pending` (cần `POST /products/:handle/reviews`). Lưu ý: case vẫn fail nếu markup form review của theme thiếu wrapper `.file-dropzone` (lỗi của theme, không phải của mock). |
| T9 Cart Drawer Add, Qty +/-, Free Shipping Bar, Recommendations & Note | ✅ Chạy được — qua mock `/api/cart/*`. |
| T10 Checkout Fulfillment, Address, Payment & Live Submit | ✅ Chạy được — fulfillment/payment/shipping-preview/coupons là stub giả, submit trả đơn `MOCK…` rồi redirect về `/order-confirmation/<mã>`. |
| T11 Wishlist, Cookie Consent, Newsletter & Customer Chat | ✅ Chạy được — wishlist qua `/api/customer/wishlist`, newsletter qua `POST /contact`, chat qua `POST /api/customer-chat/init` (stub). |

## Kiểm tra tĩnh (validation gates)

- `openc check <theme-dir>` — chạy toàn bộ cổng validation đã port sang
  `scripts/` trên một thư mục theme, in kết quả từng cổng và **exit
  non-zero khi có cổng fail**: Liquid (`validateThemeLiquid.ts`, chuẩn
  Zero Inline SVG), CSS (`validateThemeCss.ts`, chuẩn Zero Magic
  Numbers), JS (`validateThemeJs.ts`), Multilingual
  (`validateThemeMultilingual.ts`, nạp cả từ điển platform
  `src/vendor/locales/lingui.vi.json`), Shared styles
  (`validateThemeSharedStyles.mjs`), DOM lock
  (`validateCloneDomLock.ts`, skip khi theme chưa khóa), Contracts +
  scheme/Tailwind guards (`validateThemeContracts.mjs --strict`).
  Cổng Metadata bị skip có lý do (xem dưới).
- `openc build <theme> --check` — build tĩnh rồi chạy đúng bộ cổng trên
  (dùng chung logic với `openc check`, không duplicate code). Build vẫn
  exit 0 ngay cả khi check fail, khác với `openc check`.
- `openc serve <theme> --check` — chỉ chạy kiểm tra contract
  (`validateThemeContracts --strict`) nền cho theme đang chạy;
  **không chặn serve**: pass/fail chỉ log ra console, server vẫn chạy
  tiếp.
- Chạy từng cổng riêng lẻ (từ thư mục gốc openc-cli):
  - `npx tsx scripts/validateThemeLiquid.ts <theme-dir>`
  - `npx tsx scripts/validateThemeCss.ts <theme-dir>`
  - `npx tsx scripts/validateThemeJs.ts <theme-dir>`
  - `npx tsx scripts/validateThemeMultilingual.ts <theme-dir>`
  - `node scripts/validateThemeSharedStyles.mjs <theme-dir>`
  - `node src/vendor/validateThemeContracts.mjs <theme-dir> --strict`
  - `npx tsx scripts/theme-demo.ts validate <slug>` — kiểm tra gói demo
    (chạy từ thư mục chứa `themes/_system/<slug>`, vd. sau `openc new`).
- Cổng Metadata (`scripts/validate-metadata.mjs`) **không chạy được**
  trong openc-cli: nó quét `src/graphql/metadata/objects` của web-base,
  thư mục này không có trong repo này — `openc check` báo SKIP với lý
  do.

## Theme nền đóng gói và `openc new`

Repo đóng gói theme nền `openc` (bản copy của web-base
`themes/_system/openc`, xem `templates/openc/PROVENANCE.md`) để làm điểm
xuất phát cho theme mới và cho skill `theme-redesign`:

```bash
openc new copper                    # tạo ./themes/_system/copper từ templates/openc
openc new copper --from ./my-theme  # nhân bản một theme khác thay vì theme nền
```

`openc new` đổi `theme_name` trong `config/settings_schema.json`
(`theme_info`) và `theme`/`description` trong `section-contracts.json`
theo slug mới; từ chối nếu thư mục đích đã tồn tại, và từ chối slug chứa
`&`, `and`, `và` (luật của skill). Theme mới **chưa có gói `demo/`** —
tạo gói demo theo skill `theme-demo-package` trước khi preview
(`openc serve` sẽ fail-closed nếu không có demo).

Theme mới **kế thừa Tailwind từ theme nền** (`assets/tailwind.min.css`,
38KB pre-compiled, các section đang dùng utility class của nó), nên
`openc check` sẽ fail cổng Tailwind guard cho tới khi Tailwind được gỡ
theo skill `theme-redesign` (Giai đoạn 3) — guard chỉ whitelist theme
đúng tên `openc`. Đây là hành vi đúng của guard, không phải bug của
`openc new`. Theme mới cũng kế thừa 1 lỗi Multilingual của theme nền
(`sections/newsletter-popup.liquid`, `data-success-message` viết cứng).

Bản copy đóng gói là ảnh chụp tại thời điểm fetch (ngày ghi trong
`PROVENANCE.md`); nó không tự cập nhật theo web-base. Muốn lấy bản mới,
fetch lại qua GitHub API — **không** dùng git chéo repo, repo này không
có lệnh nào gọi git sang web-base.

## Audit, visual baseline và demo

Các script audit/E2E/visual đã port sang `scripts/`, chạy từ thư mục gốc
openc-cli với preview ở cổng `3100`:

```bash
openc serve muse --port 3100   # terminal 1: mock server

# terminal 2: kiểm tra spacing (cần Chrome thật qua puppeteer-core)
node scripts/auditThemeSpacing.mjs --theme <theme-dir> --url http://localhost:3100
# cổng runtime gate (route trả 200, không lỗi JS nghiêm trọng)
node scripts/verify_theme_runtime_gate.mjs --base-url http://localhost:3100 --routes "/,/collections/all"
# chụp baseline hình ảnh để so sánh giữa các lần sửa
node scripts/verify_theme_visual_baseline.mjs --capture --base-url http://localhost:3100 --routes "/,/collections/all"
# E2E đầy đủ (xem mục Dùng làm target cho E2E; T10/T11 chạy được qua stub checkout/chat)
THEME_E2E_URL=http://muse.localhost:3100 node scripts/test-theme-w3c-e2e.mjs
# demo: validate / pack / rehash (export/import cần tenant web-base nên bị chặn)
npx tsx scripts/theme-demo.ts validate <slug>
```

Cần Chrome thật (biến `CHROME_PATH` hoặc `PUPPETEER_EXECUTABLE_PATH`)
cho E2E, runtime gate và visual baseline. `theme-demo.ts` lấy theme theo
slug dưới `themes/_system/` của thư mục hiện tại — chạy từ thư mục chứa
layout đó (vd. sau `openc new`).

## Hạn chế đã biết

- **Liquid adapter không phải engine production 1-1.** Engine production
  khởi tạo qua factory cần tenant context, nên adapter của dev server
  tái dùng các filter/tag production ở những chỗ import được, và tự cài
  đặt lại phần còn lại. Kết quả render có thể lệch với production ở các
  filter/tag tự cài đặt lại. **Danh sách chính xác filter/tag nào được tái
  dùng và filter/tag nào được cài đặt lại nằm ở header của
  `scripts/theme-dev/liquid.ts`** — đọc file đó trước khi kết luận một
  khác biệt render là bug của theme hay của adapter.
- **Dữ liệu demo là tĩnh.** Không có đồng bộ sản phẩm từ LeadBase, không
  có tồn kho thật, giá trong demo JSON là giá hiển thị.
- **Không có i18n động.** Chuỗi dịch lấy từ demo JSON (`demo/i18n/`),
  không qua hệ thống dịch của server thật.
- **Chỉ dùng local.** Server này không có auth, rate-limit hay hardening
  của production — đừng expose ra ngoài máy dev.

## Troubleshooting

### `Theme directory not found` / `Theme ... not found`

- Kiểm tra slug gõ đúng chưa: thư mục phải tồn tại ở
  `themes/_system/<slug>/` (ví dụ `muse`, `copper`).
- Lỗi hay gặp: gõ `openc serve muse/` (thừa dấu `/`) hoặc sai
  chính tả slug.

### `Missing demo` / không tìm thấy demo JSON

- Theme đó không có thư mục `demo/` trong `themes/_system/<slug>/`.
  Server **fail-closed** (báo lỗi và thoát) chứ không tự bịa dữ liệu.
- Trường hợp đã biết: **theme nền đóng gói `templates/openc` không có gói `demo/`** nên
  `openc serve ./templates/openc` sẽ lỗi. Chọn theme có demo (ví dụ `muse`,
  `copper`) hoặc truyền bộ demo khác qua `--data`:
  ```bash
  openc serve ./templates/openc --data themes/_system/muse/demo
  ```
  (Lưu ý: render bằng demo của theme khác chỉ để xem layout chung, nội
  dung sẽ là của theme được lấy demo.)

### `EADDRINUSE` / `Port 3100 is already in use`

- Cổng đã có process khác giữ (có thể là một lần chạy `openc serve` trước
  đó chưa tắt, hoặc server thật đang chạy). Dừng process cũ, hoặc đổi
  cổng:
  ```bash
  openc serve muse --port 3042
  ```
  Nhớ đổi `THEME_E2E_URL` theo nếu đang chạy E2E.

### Sửa file mà trình duyệt không đổi

- Chắc chắn đang sửa đúng theme đang chạy (đúng `<slug>`).
- Sửa demo JSON thì **phải restart server** (SQLite chỉ seed lúc khởi
  động).
- Hard refresh trình duyệt để bỏ cache.

### E2E fail ở T10 (Checkout)

- T10 submit đơn giả qua stub `POST /cart/checkout` rồi redirect về
  `/order-confirmation/MOCK…`. Nếu fail, kiểm tra: giỏ hàng có món
  không (T9 chạy trước phải pass), tỉnh đã chọn chưa, và server có
  đang chạy code mới không (sửa `src/theme-dev/api.ts` thì phải
  restart server). Thanh toán thật / OTP vẫn không có trên mock
  theo thiết kế.

### File `.db` lọt vào `git status`

- Kiểm tra `.gitignore` có khối `# theme dev CLI (local mock server)`
  với `*.db` / `*.sqlite` / `*.sqlite3` chưa; file `.db` tạo trước khi
  thêm rule có thể đã bị track — gỡ bằng
  `git rm --cached <file>.db` (không xóa file local).

## Xem thêm

- Entry point CLI: `src/cli.ts` (subcommand
  `serve` | `build` | `render` | `extract` | `new` | `check`).
- Adapter Liquid: `src/theme-dev/liquid.ts` (header file liệt kê
  filter/tag tái dùng / tự cài đặt lại).
- Seed SQLite từ demo JSON: `src/theme-dev/` (cùng thư mục với
  adapter).
- Skills phát triển theme: `.agents/skills/` (7 skill, xem README).
- Theme nền đóng gói: `templates/openc/` (`PROVENANCE.md` ghi nguồn).
- Validator contract: `src/vendor/validateThemeContracts.mjs`
  (`node src/vendor/validateThemeContracts.mjs [themeDir] [--strict]`).
- E2E suite: `scripts/test-theme-w3c-e2e.mjs`
  (`THEME_E2E_URL=http://<slug>.localhost:3100 npm run test:theme-e2e`).
