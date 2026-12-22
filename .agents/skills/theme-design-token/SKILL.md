---
name: theme-design-token
description: Chốt design token từ Refero style hoặc URL tham chiếu: palette, typography, spacing, radius, motion, thư viện icon miễn phí phù hợp.
---

# Theme Design Token — Token từ nguồn tham chiếu

## Nguồn token
- **Refero style là nguồn token chính** khi không có URL: palette, font, vai trò màu (CTA chỉ dùng cho hành động) lấy từ `refero_get_style`.
- **Có URL: token đọc từ trang thật** (ảnh chụp + computed style khi mở được), Refero style gần nhất dùng để chuẩn hóa tên token và lấp chỗ ảnh không cho thấy.
- Spacing/radius/shadow/motion scale suy từ ảnh section thật, ghi benchmark kèm theo.

## Việc phải chốt trước khi viết section
1. Biến token riêng của theme (không dùng `tokens.css`/`base.css` của theme mẫu): màu nền/chữ/accent/hairline, font heading/body (subset vietnamese), thang font-size, spacing, radius, shadow, duration/easing.
2. Primitive dùng chung của theme: button, input, card, badge, drawer, accordion — định nghĩa một lần, section chỉ đặt vị trí. Cấm đóng hộp/chip/pill trang trí thừa; nền không ngả vàng bẩn trừ khi style khóa yêu cầu.
3. **Thư viện icon miễn phí phù hợp site tham chiếu**, không dùng bộ icon mặc định generic: Iconoir (MIT, nét 1.5px), Phosphor Light/Thin (MIT), Lucide (ISC) là ứng viên mặc định. Chọn theo độ dày nét/phong cách icon của site gốc, ghi nguồn + license + phiên bản vào design DNA, để SVG trong `assets/icons/` của theme.
4. Text nguồn tiếng Anh, vi overlay qua locales; cấm hardcode tiếng Việt trong section.

## Token toàn cục duy nhất (contract-header)
- Design token chỉ khai một nơi: `config/settings_schema.json` nhóm "Design tokens" (màu nền/surface/chữ/accent/border, font heading/body, radius, spacing) + Brand (logo/favicon). Section không khai schema màu/font/hiệu ứng riêng; user không chọn lung tung từng section.
- Section dùng `var(--token-*)` (snippets/theme-variables.liquid bơm từ settings). Hiệu ứng chuyển động theo site tham chiếu, nằm trong code, không setting.

## Quy tắc kích thước button (21/12/2026)
- **Size nhỏ là mặc định duy nhất** cho Shop, tile, Xem nhanh/quick view, popover/hotspot, filter, cookie, search, review, link hành động phụ: pill cao ~32px, font 16 semibold, padding ngang ~16px (đo trên Nike VN mobile: Shop 69x32px). Định nghĩa một primitive button dùng chung; cấm section tự phóng padding/height.
- **Size to chỉ cho hành động chính**: Add to Bag + Buy now ở PDP/quickview (~60px), Checkout (~60px), Đăng nhập (~56px). Ngoài bốn hành động này, dùng button to là lạm dụng — rà toàn theme và hạ xuống size nhỏ.
- Script so sánh phải đo button từng loại (tile Shop, hotspot quick view, PDP Add/Buy, checkout, login) desktop+mobile; thiếu đo là FAIL, không báo khớp.
