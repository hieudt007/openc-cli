---
name: theme-liquid-port
description: Rà contract khi code thẳng Liquid từ skeleton — gắn biến/hook/API theo contract header, settings nội dung, locales. Không còn quy trình HTML trước rồi bóc Liquid.
---

# Theme Liquid Contract — Code thẳng, không port HTML

Quy trình HTML/CSS trước rồi bóc Liquid đã bỏ 22/12/2026: đã chia section,
có contract header từng section và script so sánh 1:1 thì lớp HTML trung
gian chỉ thêm việc và thêm chỗ lệch. Code thẳng Liquid/CSS trong theme fork
từ `templates/skeleton`, theo ảnh reference đã khóa.

1. Trước khi sửa section/snippet: đọc contract header đầu file. Viết DOM
   Liquid mới từ reference, giữ biến, `data-*` hook, custom element, id,
   API, locale key đã khai; đối chiếu bằng `scripts/section-contract.mjs`,
   thiếu là fail.
2. CSS riêng từng section `assets/sections/<section>.css` nạp ở đầu section;
   primitive chung ở `assets/base.css`, token ở `assets/tokens.css`. Cấm gom
   CSS theo nhóm trang, cấm chép CSS/DOM theme mẫu.
3. Settings schema chỉ nội dung; preset cho section thêm qua picker;
   header/footer tên lạ khai `enabled_on.groups`; header/footer minimal theo
   `header_variant`/`footer_variant` trong template JSON.
4. Text tiếng Anh trong locales `en`, overlay `vi`; kiểm tra 0 dòng tiếng
   Việt cứng trong Liquid/JS.
5. JS plugin core giữ nguyên, chỉ gắn hook; kiểm tra rating dùng
   `product.avg_rating`, không render object `metafields.reviews.rating`.
6. Chạy script so sánh 1:1 desktop/mobile từng section, `openc check` 7/7,
   E2E 11/11, hash Liquid/CSS 0 file giống skeleton placeholder/theme mẫu; lệch là sửa section đó
   rồi đo lại, không báo khớp khi chưa đo.
