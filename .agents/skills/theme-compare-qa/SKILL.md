---
name: theme-compare-qa
description: So sánh 1:1 với bản gốc bằng script đo tỉ lệ/font/spacing và ảnh ghép, cổng hash/settings/JSON, check + E2E, tự soi screenshot.
---

# Theme Compare QA — So sánh 1:1 & cổng kiểm tra

## Lớp so sánh độc lập với người dựng
1. Chụp bản gốc (ScreenshotOne/trình duyệt cloud) và bản dựng cùng viewport desktop + mobile, full-page cho trang, trạng thái mở cho component.
2. Ghép ảnh cạnh nhau cùng tỉ lệ crop: trái bản gốc, phải bản dựng.
3. Script đo hình học/typography/spacing: tỉ lệ section/viewport, font size/line-height/weight, padding chương, gutter, số cột, tỉ lệ card, icon size, accordion row. Phân biệt tile nổi bật (2 cột) với lưới sản phẩm (3+ cột desktop, 2 cột mobile). Lệch trên 7% phải sửa và đo lại; mốc đọc từ ảnh có sai số vài px, ghi rõ.
4. Tự soi screenshot theo checklist: nền khớp token, hero/header quan hệ có chủ đích, CTA không chìm/bị che, không `[OBJECT OBJECT]`/undefined/NaN, PDP không mặc định gallery-trái/info-phải nếu reference khác, icon đúng thư viện đã chọn. Sửa chỗ lệch trước khi báo cáo; không để người dùng soi từng chỗ.

## Cổng cứng (fail là dừng)
- Hash SHA-256 Liquid/CSS so `templates/skeleton`: **0 file giống hệt placeholder**, báo số file đã so (JS plugin core đi kèm skeleton giữ nguyên theo mô hình fork skeleton, không tính vào cổng hash).
- **Cổng hợp đồng**: mọi section/snippet đã sửa phải được đối chiếu bằng `node scripts/section-contract.mjs` với header hợp đồng ở đầu file; thiếu biến/hook/settings đã khai = fail. Fork phải từ `templates/skeleton` (`create-skeleton-theme.mjs`), không fork từ theme mẫu.
- Design token toàn cục duy nhất; hiệu ứng khớp site tham chiếu (duration/easing/trigger) kiểm tra ở trạng thái mở của component, không có setting hiệu ứng từng section.
- Cấu trúc `templates/*.json` theo reference, không giữ thứ tự mặc định skeleton, và khớp thứ tự section site tham chiếu.
- Settings chỉ nội dung: 0 setting trình bày (`node scripts/check-free-theme.mjs themes/_system/<slug>`).
- `openc check` 7/7, E2E 11/11, demo validate vi+en.
- Design DNA có full UUID/link reference + bảng đối chiếu section/component.
- Người dùng duyệt ảnh trước khi push. Không push theme/skill khi chưa được duyệt.

## Cổng section đặc thù
- Đối chiếu danh sách section đặc thù đã rà ở reference-lock với theme thật: mọi section đặc thù của index/product detail (và trang khác) phải **có mặt** dưới dạng section mới tự đặt tên, nằm đúng vị trí trong `templates/*.json` theo bố cục site tham chiếu. Thiếu một section đặc thù = fail cổng, trừ khi người dùng duyệt bỏ và ghi rõ trong design DNA.
- Chụp so sánh riêng từng section đặc thù desktop + mobile (ảnh ghép trái gốc/phải dựng, script đo lệch như section thường), gồm trạng thái tương tác nếu có (modal size guide mở, tab spec, slider lookbook...).
- Kiểm tra section mới: settings chỉ nội dung, có `presets`, hook plugin chạy thật (click/hover), không `[OBJECT OBJECT]`/undefined, dữ liệu demo hiển thị đủ.

## Bài học stride — đo thật, không báo khớp khi chưa đo (21/12/2026 23:32)
- Script so sánh bắt buộc đo: spacing từng cặp section, button từng loại, icon size/center offset, dots/pause/ring vị trí, tile/grid/slider đúng loại (featured xếp dọc, sport lưới 2 cột — không lạm dụng carousel), trạng thái ẩn bằng tương tác thật (zoom ảnh PDP desktop+mobile: trigger, layout, controls, dots/thumbnail, pan/pinch/tap, close; added-to-bag sheet, hotspot popover/View entire look, Reviews accordion trong main PDP + See Reviews sheet, size guide, search gõ ẩn popular terms, wishlist active, chat scroll/dock). Thiếu một phép đo = FAIL; báo "khớp" khi chưa đo là gian dối.
- So cả desktop+mobile, full-page nghiệm thu, tự soi screenshot trau chuốt (radius/shadow/typography/crop/z-index) trước khi gửi. Check 7/7 + E2E 11/11 chỉ là cổng máy, không thay mắt người dùng duyệt ảnh.
- Verify production tenant sau deploy: live HTML/CSS, menu/blog/collection/checkout/PDP, xóa FPC/theme_config, backup trước rsync. Local/production/repo lệch nhau phải ghi rõ; chưa push thì nói chưa push.

## Cổng cứng nghiệm thu section — evidence, không pending (22/12/2026)

Skill ghi quy trình mà không có cổng máy thì agent bỏ qua rồi báo xong
(atelier: compare-progress toàn pending vẫn báo hoàn thành). Từ nay
nghiệm thu từng section/component là cổng script, không phải lời hứa:

- Mỗi section (`sections/*.liquid`) và mỗi component/trạng thái ẩn phải
  có **một dòng riêng** trong `.cache/compare-progress.md` đúng header:
  `| Section/component | Group | Reference image | Desktop evidence | Mobile evidence | Measurements | Max deviation % | Status |`
  Dòng gộp kiểu `announcement/header/footer` không tính cho section nào.
- `Reference image`: link ảnh Refero/site gốc hoặc file ảnh local.
  `Desktop evidence`/`Mobile evidence`: file screenshot local tồn tại
  thật (khuyến nghị `.cache/evidence/<section>/desktop.png|mobile.png`),
  URL không tính. `Measurements`: ít nhất 3 số đo `key=value`, bắt buộc
  có `spacing=` (spacing cặp section, button, icon, title...).
  `Max deviation %` ≤ 7. `Status` chỉ `pass` mới được nhận;
  `pending`/`fail`/thiếu dòng/thiếu ảnh/thiếu số đo/lệch >7% đều fail.
- Coordinator giao trang kèm ảnh reference từng section; agent của trang nộp việc
  xong phải chạy `node scripts/check-section-evidence.mjs themes/_system/<slug> --group <page>`
  exit 0 mới được coordinator nhận. Nhóm chưa đủ evidence thì trả lại
  sửa, không tích hợp, không báo tiến độ xong.
- Trước khi báo theme xong/push/deploy phải chạy bản đầy đủ
  `node scripts/check-section-evidence.mjs themes/_system/<slug>` exit 0;
  cổng này cũng nằm trong `scripts/check-free-theme.mjs`. `openc check`
  7/7 + E2E 11/11 không thay cổng evidence.
- Skeleton là template placeholder, không phải theme đã nghiệm thu nên
  không có compare-progress; cổng evidence áp cho theme dựng từ skeleton.
- Zoom ảnh PDP là dòng evidence riêng `pdp-image-zoom`, không gộp vào
  `main-product`: reference image phải là ảnh zoom đang mở (desktop và
  mobile), measurements gồm spacing, control/icon size, dots/thumbnail;
  QA phải tương tác trigger, đổi ảnh, pan/pinch/tap và close trên bản dựng
  cả hai viewport. Thiếu ảnh reference zoom mobile hoặc chưa thử pan/close
  là fail, dù gallery PDP đóng đã khớp.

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
