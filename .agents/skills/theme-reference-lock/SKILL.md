---
name: theme-reference-lock
description: Khóa nguồn tham chiếu cho theme: URL là nguồn chính khi có URL, Refero bổ trợ; chụp trang thật desktop/mobile, ghi design DNA với ID/link đầy đủ.
---

# Theme Reference Lock — Khóa nguồn tham chiếu

## Thứ tự nguồn (bắt buộc)
1. **Có URL tham chiếu → URL là nguồn chính.** Mở trực tiếp bằng trình duyệt cloud của Muse (vào được site ngoài; Chromium local trên máy cloud bị tunnel chặn một số domain) và chụp full-page bằng ScreenshotOne connector (`custom.screenshotone`) desktop 1440 + mobile 390. Refero dùng bổ trợ: style, section tương tự, flow.
2. **Không có URL → Refero là nguồn chính** (`refero_search_styles/screens/sections`, bắt buộc `refero_get_screen_image`/`refero_get_section_image` và nhìn ảnh thật; mô tả text chỉ để lọc ứng viên). Thiếu section/trang thì mở site gốc của style.
3. Thư viện UI trong repo (`data/ui/`, `openc ui search`) là nguồn phụ khi không có cả URL lẫn Refero phù hợp.

## Ghi nhận quan sát
- Khảo sát site tham chiếu + Refero.
- Ghi vào `.cache/design_dna.md` URL đã xem và ngôn ngữ/tiền tệ quan sát được nếu có, kèm ngày xem.

## Đầu ra bắt buộc trước khi code
`.cache/design_dna.md` gồm:
- Nguồn chính + URL đã xem + ngôn ngữ/tiền tệ quan sát được nếu có + ngày xem; Refero full UUID + link ảnh preview + URL gốc từng reference (không ghi ID rút gọn).
- Bảng đối chiếu: section/component của theme ← section/screen tham chiếu.
- Benchmark đo từ ảnh thật: tỉ lệ section/viewport, font size/line-height/weight, spacing, gutter, số cột, tỉ lệ card, icon size, accordion row height — desktop và mobile.
- Hiệu ứng chuyển động quan sát được: trigger (hover/scroll/click), duration, easing ước lượng, phần tử chuyển động. Refero không có thông số animation; đọc từ trang thật hoặc ghi rõ là suy luận.
- **Zoom ảnh PDP (bắt buộc, tương tác thật desktop + mobile)**: ngoài menu/modal/cart drawer/search/filter, mở PDP site tham chiếu và bấm zoom thật; ghi trigger mở, layout khi mở, controls previous/next/counter, dots/thumbnail, pan/pinch/tap/double-tap/wheel/swipe, cách đóng (X/Escape/backdrop/swipe-down) và ảnh/index quay lại sau khi đóng. Lưu ảnh reference trạng thái zoom đang mở cho cả desktop và mobile vào `.cache/reference/`; chưa có hai ảnh này thì design DNA chưa đủ để code PDP/zoom.
- Không chép thương hiệu/logo/tên sản phẩm/nội dung của site tham chiếu; chỉ lấy cấu trúc, nhịp, typography, màu.

## Rà soát section đặc thù (bắt buộc, làm lúc khóa reference)
- Đi hết từng trang bắt buộc của site tham chiếu, nhất là **index** và **product detail**, liệt kê mọi section theo thứ tự xuất hiện — không chỉ hero/grid/PDP cơ bản.
- Đánh dấu section **đặc thù site/ngành hàng** mà skeleton chưa có (size guide, spec/tech story, lookbook, shop-the-look, ingredient, store locator, routine, bundle builder, fit finder/quiz, financing, trade-in...). Mỗi section đặc thù là một dòng trong bảng đối chiếu design DNA với nguồn tham chiếu + benchmark, và là đầu việc bắt buộc tạo section mới ở bước [theme-section-build](../theme-section-build/SKILL.md) — không được lặng lẽ bỏ.
- Chụp riêng từng section đặc thù desktop + mobile làm mốc so sánh 1:1 ở bước QA.

## Quy trình theo trang — index trước, 1 subagent 1 trang (22/12/2026)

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
