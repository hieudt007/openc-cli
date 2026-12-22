---
name: theme-component-audit
description: Soi và chụp so sánh component ngoài trang chính: menu, mobile menu, cart drawer, modal/popup, search, filter, zoom ảnh PDP, accordion, toast, hiệu ứng chuyển động.
---

# Theme Component Audit — Soi component & chuyển động

Ngoài các trang bắt buộc (home, collection, PDP, cart, search, journal, account...), bắt buộc soi từng component trên site tham chiếu, chụp trạng thái mở, và chụp so sánh với bản dựng desktop + mobile:

- Menu/nav desktop: dropdown/mega menu, trạng thái hover, sticky behavior.
- Mobile menu drawer: cấu trúc cấp, nút đóng, animation trượt.
- Cart drawer: dòng hàng, qty stepper, free-shipping bar, empty state.
- Hệ thống modal/popup: quick view, newsletter popup, cookie consent, chat launcher/panel.
- Zoom ảnh PDP: trigger, layout full-screen/sheet, controls, dots/thumbnail, pan/pinch/tap, close — khảo sát riêng bằng tương tác thật desktop + mobile (mục dưới).
- Search overlay/drawer: predictive results, popular searches, trạng thái rỗng.
- Filter/sort collection: sidebar/pill, accordion filter, trạng thái active.
- Accordion (PDP FAQ, filter): row height, padding, icon +/chevron, hairline.
- Toast/thông báo, badge, breadcrumb (chữ thường, không đóng hộp).

## Hiệu ứng chuyển động
Với mỗi component ghi vào design DNA: trigger, duration, easing, hướng/độ mờ khi mở-đóng, stagger nếu có, hành vi `prefers-reduced-motion`. Đọc từ trang thật khi mở được; Refero chỉ có ảnh tĩnh nên phần motion từ Refero phải ghi rõ là suy luận. Dựng lại bằng CSS/JS của theme (GSAP skill trong repo khi cần choreography), không chép code site gốc.

## Đầu ra
Bảng component ← reference (ảnh/link) + benchmark kích thước/spacing + ảnh ghép so sánh trạng thái mở. Component nào site tham chiếu không có thì ghi rõ không có, không tự bịa.

## Trạng thái ẩn — bắt buộc tương tác thật
Ảnh tĩnh (Refero, screenshot full-page) không thấy trạng thái ẩn: modal zoom PDP, thông báo thêm vào giỏ (added-to-bag), size guide, search mở, mega/mobile menu, popup, toast. Bắt buộc vào site tham chiếu tương tác thật bằng trình duyệt (cloud browser của Muse vào được trang ngoài; Chromium local có thể bị tunnel chặn) và chụp từng trạng thái sau khi bấm: zoom ảnh, add to bag, chọn size lỗi, mở search/menu/popup, đóng bằng X/Escape/backdrop. Refero flows/screens chỉ bổ trợ khi tương tác thật không tới được, ghi rõ nguồn nào là tương tác thật, nguồn nào là ảnh tĩnh. Thiếu bằng chứng trạng thái ẩn là chưa audit xong, không báo cáo hoàn thành.

## Zoom ảnh PDP — khảo sát riêng, bắt buộc tương tác thật (22/12/2026)

Ngoài menu/modal/cart drawer/search/filter, chế độ zoom ảnh PDP là một
component/trạng thái ẩn độc lập phải khảo sát trước khi code, không suy từ
ảnh gallery tĩnh, Refero screen hay hành vi mặc định của plugin. Vào PDP
site tham chiếu và tương tác thật cả desktop lẫn mobile (cloud browser;
mobile viewport/thiết bị thật khi có), ghi vào design DNA và một dòng
evidence riêng `pdp-image-zoom` trong `.cache/compare-progress.md`:

- **Trigger mở**: bấm/tap vào ảnh chính, nút kính lúp/expand riêng, hover
  magnifier tại chỗ hay mở overlay/full-screen; vị trí, kích thước icon,
  cursor, có mở đúng ảnh/variant đang chọn không.
- **Layout khi mở**: full-screen/sheet/modal, nền trắng/đen/mờ, ảnh chiếm
  bao nhiêu viewport, tỉ lệ/crop, có giữ header/info/thumbnail không,
  animation mở-đóng và trạng thái loading ảnh độ phân giải cao.
- **Controls**: previous/next (vị trí, kích thước, ẩn ở ảnh đầu/cuối hay
  vòng lặp), counter `1 / N`, dots/progress bar, thumbnail rail (dọc/ngang,
  trạng thái active), nút zoom in/out hoặc toggle 100%, rotate/share nếu có.
- **Pan/pinch/tap**: desktop click để phóng/thu, kéo pan khi đã phóng,
  wheel/double-click, giới hạn scale và biên pan; mobile tap/double-tap,
  pinch-to-zoom, kéo pan, swipe đổi ảnh khi chưa phóng và khi đã phóng,
  xung đột scroll trang. Ghi rõ hành vi nào site không có, không tự bịa.
- **Đóng và quay lại**: X, Escape, backdrop, swipe-down, nút back; đóng xong
  gallery PDP giữ đúng ảnh/index nào, scroll/focus có khôi phục không.
- **Evidence ảnh reference**: lưu ảnh chụp trạng thái zoom đang mở desktop
  và mobile (`.cache/reference/pdp-image-zoom-desktop.*`,
  `.cache/reference/pdp-image-zoom-mobile.*` hoặc link ảnh site gốc/Refero
  đầy đủ), kèm ảnh bản dựng `.cache/evidence/pdp-image-zoom/desktop.png`
  + `mobile.png`, số đo spacing/control/icon/dots-thumbnail và lệch ≤7%.
  Thiếu một trong hai viewport, chưa tương tác trigger/pan/close, hoặc chỉ
  có ảnh gallery đóng là chưa khảo sát zoom — evidence gate phải fail,
  không báo PDP/zoom khớp reference.

## Kiểm kê section/component thiếu — không bỏ qua (21/12/2026)
- Audit phải kèm bảng kiểm kê trong `.cache/compare-progress.md`: section/component reference + contract skeleton ↔ theme, trạng thái có / tương đương / cố ý không làm kèm lý do / thiếu.
- Thiếu thì tạo mới và gắn đúng chỗ (hotspot/shop-the-look, quickview trigger...), chụp trạng thái mở desktop + mobile. Không kết luận hoàn thành khi bảng còn dòng "thiếu" chưa xử lý hoặc chưa được người dùng duyệt bỏ.
- Component có modal/section nhưng không trigger tới được (quickview không nút mở) tính là thiếu.

## Bài học stride — component ẩn quyết định đẳng cấp (21/12/2026 23:32)
- Khám phá trước khi code: mobile menu trượt phải + cấp menu, mega menu hover, search overlay, filter pill/sidebar, hotspot hai lớp, quickview trigger, zoom trắng full-screen, added-to-bag bottom-sheet mobile/panel desktop, Reviews accordion inline + sheet, product details sheet, size guide popup, chat dock popover desktop/full-screen mobile, cookie/newsletter/popup có thật hay cố ý bỏ. Refero/ảnh tĩnh chỉ bổ trợ; trạng thái ẩn phải tương tác site gốc.
- Cart theo reference: Nike không cart drawer, bag về /cart + added-to-bag modal; không giữ drawer mặc định vì plugin có sẵn. Component reference không có thì ghi không có, không tự bịa (thanh bước checkout, Shop Now/plus quick-add, heading thừa).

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
