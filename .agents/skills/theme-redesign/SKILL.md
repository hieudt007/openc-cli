---
name: theme-redesign
description: Điều phối redesign/clone theme theo site tham chiếu — URL là nguồn chính khi có URL, Refero bổ trợ; code từng section skeleton từ trang trắng giữ biến + hook, so sánh 1:1 desktop/mobile gồm cả component và chuyển động. Skill này chỉ điều phối, chi tiết nằm ở các module theme-reference-lock, theme-design-token, theme-section-build, theme-component-audit, theme-compare-qa.
---

# Theme Redesign — Điều phối

> Quy trình cũ "khoác áo mới trên khung theme mẫu, đóng băng JS core, giữ nguyên section/settings" đã bị thay thế ngày 21/12/2026: nó trói bố cục vào theme mẫu. Nay section skeleton chỉ chứa contract header: biến + hook, không DOM mẫu.

## Luồng bắt buộc
1. **Khóa reference** — [theme-reference-lock](../theme-reference-lock/SKILL.md): có URL thì URL là nguồn chính (mở trực tiếp + ScreenshotOne), Refero bổ trợ; không URL thì Refero là chính. Ghi `.cache/design_dna.md` trước khi code.
2. **Chốt token + icon** — [theme-design-token](../theme-design-token/SKILL.md): token từ Refero style/trang thật, thư viện icon miễn phí phù hợp site gốc, primitive dùng chung của theme.
3. **Fork skeleton + code thẳng Liquid/CSS từng section** — [theme-section-build](../theme-section-build/SKILL.md): redesign **fork từ `templates/skeleton`** bằng `node scripts/create-skeleton-theme.mjs <slug>`, **không fork từ theme mẫu** (skeleton chỉ có contract header, không DOM mẫu). Khi sửa bất kỳ file section/snippet nào **bắt buộc đọc header hợp đồng ở đầu file trước**, viết DOM mới từ reference, JS plugin core đi kèm skeleton giữ nguyên, settings chỉ nội dung, design token toàn cục duy nhất, hiệu ứng theo site tham chiếu nằm trong code; sửa xong chạy `node scripts/section-contract.mjs` đối chiếu biến/hook/settings, thiếu hook/biến là fail. `templates/*.json` theo site tham chiếu; section đặc thù site/ngành hàng skeleton chưa có (size guide, spec story, lookbook, ingredient, store locator...) bắt buộc tạo section mới và thêm vào trang đúng bố cục, nhất là index + product detail.
4. **Soi component + chuyển động** — [theme-component-audit](../theme-component-audit/SKILL.md): menu, mobile menu, cart drawer, modal/popup, search, filter, zoom ảnh PDP (trigger/layout/controls/dots-thumbnail/pan-pinch-tap/close, tương tác thật desktop+mobile), accordion, toast; chụp trạng thái mở so sánh.
5. **So sánh 1:1 + cổng cứng** — [theme-compare-qa](../theme-compare-qa/SKILL.md): ảnh ghép, script đo lệch, hash 0 file Liquid/CSS giống skeleton placeholder/theme mẫu (trừ JS plugin core + layout/token snippet khung skeleton), JSON theo reference, settings nội dung, đối chiếu hợp đồng từng section/snippet đã sửa, `openc check` 7/7, E2E 11/11, người dùng duyệt ảnh trước khi push.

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

## Luật không đổi
- Không chép thương hiệu/logo/nội dung site tham chiếu; demo tự viết, ảnh free-license kèm `LICENSES.json`.
- Text nguồn tiếng Anh, vi overlay.
- Tên theme tự đặt, không chứa `&`/`and`/`và`, không trùng slug.
- Gói demo theo [theme-demo-package](../theme-demo-package/SKILL.md); tư duy bố cục [design-taste-frontend](../design-taste-frontend/SKILL.md) (chỉ có ở `skills/`); review thị giác [ui-review-critic](../ui-review-critic/SKILL.md); motion GSAP dùng các skill `gsap-*` khi cần.
- Đặc tả hợp đồng dữ liệu: `docs/theme-create-free.md`.

## Nghiệm thu section là cổng cứng
Mỗi section/component một dòng evidence trong `.cache/compare-progress.md`
(ảnh reference, screenshot desktop+mobile, số đo, lệch ≤7%, status pass).
Coordinator chỉ nhận trang khi
`node scripts/check-section-evidence.mjs themes/_system/<slug> --group <page>`
exit 0; báo xong/push/deploy chỉ khi bản đầy đủ exit 0. Pending là fail.
Chi tiết ở [theme-compare-qa](../theme-compare-qa/SKILL.md).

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
