# Rule CSS và Liquid

Đọc khi code (Bước 4, 5). Hook, biến, setting của từng section lấy từ `section-contracts.json` và comment đầu file đó, không chép vào đây.

## Phân tầng
- `assets/tokens.css`: giá trị thang đo. `assets/base.css`: reset, control dùng chung, layout primitive. `assets/sections/<name>.css`: style riêng của một section.
- Đọc hai file đầu để biết token và class đang có, không đoán.
- Dòng đầu mỗi section/snippet nạp đúng file CSS của nó bằng `stylesheet_tag` (`sections/<name>.css`, snippet là `sections/snippet-<name>.css`). Không gộp thành `sections.css`.
- Không Tailwind, `data-style`, biến `--tw-*`, inline style trang trí.
- Mọi giá trị qua token.

## Thành phần dùng chung
- Một thành phần một định nghĩa trong `base.css`. Cần kiểu mới thì thêm modifier ở đó.
- CSS section chỉ đặt vị trí cho chúng.
- Reset thẻ thô bọc `:where(...)` để không đè class.

## Giới hạn
- JS core (`base-core.js`, `plugin-*.js`, `customer-chat.js`) không sửa. Hành vi mới viết vào `assets/theme-custom.js`.
- Setting, block, `data-*`, custom element trong contract: chỉ thêm, không bỏ, không đổi tên.
- Màu khai qua `color_schemes` (9 key: `background`, `surface`, `text`, `text_secondary`, `primary`, `primary_fg`, `border`, `button`, `button_label`), không sửa engine.
- Icon dùng `{% icon %}`. Không ngoặc đơn trong `{% if %}`. Escape text và URL. Text giao diện viết tiếng Anh.

## Bẫy hay gặp
- `gap` không tác dụng lên `<legend>`: thêm `margin-bottom`.
- Input trong cột dọc không đặt `flex: 1`; chỉ bật khi xếp hàng ngang.
- Xoay chevron accordion chỉ nhắm `details[open] > summary > .icon`.
- Vị trí hotspot dùng setting `image_point`, không dùng range.
- Header trong suốt trên hero: `"header_variant": "transparent"` trong `templates/index.json`.
- Hiệu ứng chỉ animate `transform`, `opacity`; tôn trọng `prefers-reduced-motion`. GSAP bọc trong `gsap.matchMedia()` và re-init ở `shopify:section:load`.
