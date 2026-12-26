# Hướng dẫn Metafields & Custom Objects trong Theme

Tài liệu này mô tả cách theme đọc **Metafield**, làm việc với **Custom Object**, và mở rộng thêm field dữ liệu cho đơn hàng ở trang **Checkout** đúng chuẩn hệ thống `openc` / `web-base`.

---

## 1. Kiến trúc 3 tầng dữ liệu mở rộng

Trên backend (`system-rs`), dữ liệu mở rộng không tự ý thêm cột SQL vào bảng gốc mà tổ chức qua 3 bảng chuẩn theo schema từng tenant:

| Thành phần | Vai trò | Ví dụ |
|---|---|---|
| **`CustomObject`** | Định nghĩa đối tượng nghiệp vụ (`slug`). Các object chuẩn hệ thống gồm `products`, `orders`, `posts`, `pages`, `collections`, `customers`, `local_stores`, v.v. | `orders`, `products`, `local_stores` |
| **`CustomField`** | Khai báo schema từng trường thuộc object: `key`, `label`, `type`, `options`, `namespace` (mặc định `custom`), `isPublic`, `isSystem`. | `key: "gift_note"`, `type: "text"`, `namespace: "custom"`, `isPublic: true` |
| **`CustomRecord`** | Lưu giá trị JSON theo `entityId` đối tượng cha (`product.id`, `order.id`, `post.id`...) hoặc bản ghi độc lập. | `data: { "gift_note": "Gói quà giúp mình" }` |

> [!IMPORTANT]
> Cửa hàng storefront công khai (`POST /cart/checkout`, API công khai không đăng nhập admin) **chỉ chấp nhận lưu field đã khai báo trước trong `CustomField` với `isPublic = true` và `namespace = 'custom'`** (trừ các cột vật lý có sẵn như `CartOrder."pickupAt"`). Backend **không** tự tạo `CustomField` từ request checkout để bảo vệ toàn vẹn CSDL.

---

## 2. Quy chuẩn đọc Metafield trong Liquid (OS 2.0 `.value`)

Tất cả đối tượng chuẩn có hỗ trợ metafield (`product`, `collection`, `article`, `page`, `order`) đều chuẩn hóa về cấu trúc Shopify OS 2.0:

```liquid
object.metafields.<namespace>.<key>.value
```

### Ví dụ chuẩn

```liquid
{%- comment -%} Product metafield {%- endcomment -%}
{%- if product.metafields.custom.material.value != blank -%}
  <p>{{ 'Material' | t }}: {{ product.metafields.custom.material.value | escape }}</p>
{%- endif -%}

{%- comment -%} Article / Page metafield {%- endcomment -%}
{%- if article.metafields.custom.reading_time.value != blank -%}
  <span>{{ article.metafields.custom.reading_time.value | escape }}</span>
{%- endif -%}

{%- comment -%} Order metafield trên main-order-confirmation / main-customer-order {%- endcomment -%}
{%- if order.metafields.custom.gift_note.value != blank -%}
  <p>{{ 'Gift note' | t }}: {{ order.metafields.custom.gift_note.value | escape }}</p>
{%- endif -%}
```

### Phân biệt Field vật lý và Metafield

Các cột vật lý trên bảng chuẩn đọc trực tiếp trên object, **không** dùng `.metafields...value`:

- `order.pickup_at` — cột vật lý `CartOrder."pickupAt"` (`YYYY-MM-DD HH:MM`), dùng trực tiếp `{{ order.pickup_at | escape }}`.
- `order.note`, `order.order_number`, `order.shipping_address`, `order.payment_instructions`.
- `product.title`, `product.price`, `product.variants`.

### Lưu ý khi dùng LiquidJS engine & cổng `openc check`

1. Luôn kiểm tra `!= blank` trực tiếp trên `.value` trước khi in ra HTML.
2. Mọi giá trị text từ DB phải đi qua filter `| escape` (hoặc `| json` khi đưa vào `<script type="application/json">`).
3. Không dùng `(...)` trong biểu thức `{% if ... %}`.
4. Khi cần tra danh sách drop engine hỗ trợ trước lúc code, chạy:
   ```bash
   node scripts/validateLiquidEngine.mjs --list metafields
   node scripts/validateLiquidEngine.mjs --list order
   ```

---

## 3. Các kiểu `CustomField.type` và kiểm tra dữ liệu

Khi khai báo `CustomField` trên Admin (hoặc plugin manifest), backend ép/kiểm định dữ liệu đầu vào theo đúng `type`:

| `CustomField.type` | Quy tắc kiểm định khi gửi dữ liệu |
|---|---|
| `text`, `single_line_text_field`, `multi_line_text_field`, `relation` | Chuỗi scalar (không nhận object/array lồng nhau), tối đa 2.000 ký tự. |
| `number`, `currency`, `number_decimal` | Số hữu hạn (`i64` hoặc `f64`), chấp nhận số JSON hoặc chuỗi số hợp lệ. |
| `number_integer`, `integer` | Số nguyên `i64`. |
| `boolean` | `true` / `false` (boolean hoặc chuỗi `"true"` / `"false"`). |
| `date`, `date_time`, `datetime` | Chuỗi ngày/giờ chuẩn RFC3339, `YYYY-MM-DDTHH:MM(:SS)`, `YYYY-MM-DD HH:MM(:SS)`, hoặc `YYYY-MM-DD`. |
| `select`, `badge` | Chuỗi scalar tối đa 255 ký tự; nếu có cấu hình `options` thì bắt buộc khớp 1 option trong danh sách. |
| `url` | Bắt đầu bằng `https://`, `http://`, hoặc `/`, tối đa 2.000 ký tự. |
| `json` | Object/array JSON hoặc chuỗi JSON parse hợp lệ. |

Nếu key gửi lên chưa khai báo, `isPublic = false`, hoặc sai định dạng so với `type`, request trả `422 Unprocessable Entity` và rollback trước khi tạo đơn / trừ tồn kho. Giá trị rỗng (`""` hoặc `null`) của field không bắt buộc được bỏ qua an toàn.

---

## 4. Cách thêm field tùy biến ở trang Checkout (`main-checkout.liquid`)

Không viết JS riêng để bắt từng input mới và **tuyệt đối không** đặt tên theo kiểu nội bộ như `name="customFields[...]"`.

### Quy trình 5 bước

1. **Khai báo field trên Object `orders`:**
   Trong Admin OpenSale → *Settings → Custom Objects → Orders*, thêm field (ví dụ `key = gift_note`, `type = text`, **bật Public / `isPublic = true`**).
   *(Nếu chỉ cần thời gian nhận hàng tại cửa hàng, dùng luôn cột vật lý sẵn có `name="pickupAt"` — không cần tạo CustomField).*

2. **Đặt control bình thường trong `sections/main-checkout.liquid`:**
   ```liquid
   <label class="co-field" for="CheckoutGiftNote">
     <span>{{ 'Gift note' | t }} <em>{{ 'Optional' | t }}</em></span>
     <input id="CheckoutGiftNote" type="text" name="gift_note" maxlength="200">
   </label>
   ```

3. **Cơ chế thu thập tự động của `assets/plugin-checkout.js`:**
   - Khi submit `<form data-checkout-form>`, `plugin-checkout.js` đọc `FormData(form)`.
   - Mọi field **không** thuộc nhóm cột chuẩn `STANDARD_FORM_KEYS` (`customerName`, `customerPhone`, `customerEmail`, `fulfillmentMethod`, `paymentMethod`, `note`, `couponCode`, `storeId`, địa chỉ giao hàng, turnstile...) và có giá trị khác rỗng sẽ được gắn phẳng trực tiếp vào JSON body `POST /cart/checkout` (`{ ..., "gift_note": "..." }`).
   - **Quy tắc `[hidden]`:** `plugin-checkout.js` tự bỏ qua mọi input nằm bên trong vùng có HTML attribute `hidden` (`el.closest('[hidden]')`), ví dụ `[data-delivery-fields hidden]` hoặc `[data-pickup-fields hidden]`. Nhờ đó, khi khách chuyển giữa "Giao tận nơi" và "Nhận tại cửa hàng", field của phương thức đang ẩn không bị gửi nhầm sang đơn hàng.
   - `<input type="hidden" name="...">` **không** có attribute `hidden` nên vẫn được gửi lên bình thường nếu cần.

4. **Backend tách & xác thực:**
   `POST /cart/checkout` ánh xạ các key chuẩn vào cột `CartOrder` (bao gồm `pickupAt` lưu thành cột `CartOrder."pickupAt"`), gom các key còn lại vào bước `validate_declared_flat_metafields_in_tx(..., "order", ..., public_only = true)` rồi lưu vào `CustomRecord`.

5. **Hiển thị sau khi đặt hàng:**
   Đọc lại trong `sections/main-order-confirmation.liquid` và `sections/main-customer-order.liquid`:
   ```liquid
   {%- if order.pickup_at != blank -%}
     <p>{{ 'Pickup time' | t }}: {{ order.pickup_at | escape }}</p>
   {%- endif -%}
   {%- if order.metafields.custom.gift_note.value != blank -%}
     <p>{{ 'Gift note' | t }}: {{ order.metafields.custom.gift_note.value | escape }}</p>
   {%- endif -%}
   ```

---

## 5. Custom Objects độc lập & Demo Local Dev Server

- Các Custom Object độc lập cho storefront có thể xuất qua `shop.metaobjects.<slug>` hoặc các drop đặc thù theo contract section (như `pickup_stores` từ `local_stores`).
- Khi phát triển theme offline với `openc serve`, xem [docs/theme-dev-server.md](./theme-dev-server.md) để seed dữ liệu giả lập `metafields` trong `demo/content/*.json` và `content/metaobjects.json`.
- Trước khi commit theme, luôn chạy đủ bộ kiểm tra:
  ```bash
  node bin/openc.mjs check themes/_system/<slug>
  node bin/openc.mjs build themes/_system/<slug> --check
  ```
