# Quy Trình QA, Component Ẩn & Cổng Evidence

Đọc ở Bước 5 và Bước 6 để kiểm chứng từng section, component ẩn và toàn bộ theme trước khi bàn giao.

## 1. Bảng Tiến Độ & Evidence (`.cache/compare-progress.md`)
Không gộp nhiều section vào 1 dòng. Mỗi section (`sections/*.liquid`) và component ẩn độc lập có **1 dòng riêng** với đúng header:
`| Section/component | Group | Reference image | Desktop evidence | Mobile evidence | Measurements | Max deviation % | Status |`

- `Desktop evidence` / `Mobile evidence`: đường dẫn file PNG chụp thật từ bản dựng (ví dụ `.cache/evidence/<section>/desktop.png`).
- `Measurements`: tối thiểu 3 cặp số đo thật `key=value` (bắt buộc có `spacing=`), lấy từ `node scripts/compare-theme.mjs --theme ...`.
- `Max deviation %`: ≤ 7%. Chỉ `Status = pass` mới đạt cổng `node scripts/check-section-evidence.mjs themes/_system/<slug>`.

## 2. Kiểm Tra Component Ngoài Trang Chính & Trạng Thái Ẩn
Ảnh tĩnh full-page không thấy hết hành vi ẩn. Bắt buộc tương tác thật và chụp kiểm chứng cả desktop lẫn mobile nếu site mẫu có:
1. **Menu / Mega menu / Mobile drawer**: mở-đóng, focus/ESC, phân cấp link, scroll lock.
2. **Cart drawer / Added-to-bag modal / Empty state**: thêm sản phẩm, tăng giảm số lượng, free-shipping bar, upsell, xóa sạch giỏ hàng.
3. **`pdp-image-zoom` (Zoom ảnh PDP — dòng evidence riêng):**
   - Kiểm tra cả desktop & mobile: trigger mở (click ảnh hoặc nút expand), đúng biến thể đang chọn, next/prev hoặc thumbnail/dots, phóng to/pan/pinch (hoặc scroll), đóng bằng `×`/ESC/backdrop quay về đúng ảnh cũ.
4. **Search overlay / predictive results / empty search** và **Filter / sort bar** trên trang Collection.
5. **Quick view, Modal/Popup (newsletter, cookie, review form), Accordion PDP/FAQ, Toast/thông báo lỗi chọn thiếu size.**
6. **Checkout & Order Confirmation:** Thử submit checkout chọn `bank_transfer` để xác nhận trang `/order-confirmation/...` hiển thị QR chuyển khoản và chi tiết ngân hàng sạch sẽ.

## 3. Tự Soi Trước Khi Gửi Giám Khảo
Mở ảnh chụp từ `.cache/evidence/` và `screenshot.png` kiểm tra:
- Đối chiếu ảnh mẫu desktop/mobile ở Bước 2: tỉ lệ chữ và nút khớp thiết kế gốc, chữ không cắt cụt vô lý hay rớt dòng lủng củng, hàng lưới không lệch nhịp, không có `[OBJECT OBJECT]`, `undefined`, `NaN` hay khung ảnh trống.
- Sửa xong mọi lỗi mới chạy `capture-theme-states.mjs --mask-media` (dùng data tiếng Anh `.cache/dummy` để tránh trộn ngôn ngữ khi giám khảo chấm) và gọi subagent mới đọc `../../theme-aesthetic-judge/SKILL.md` để chấm `verdict.json`.
- Chốt bằng `node scripts/check-theme.mjs themes/_system/<slug>`, `node scripts/check-free-theme.mjs themes/_system/<slug>`, `THEME_E2E_URL=http://localhost:3100 node scripts/test-theme-w3c-e2e.mjs` (12/12 PASS), và `node scripts/capture-theme-screenshots.mjs <slug>`.
