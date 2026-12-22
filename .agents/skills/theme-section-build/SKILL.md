---
name: theme-section-build
description: Code từng section skeleton từ trang trắng từ trang trắng theo reference: giữ biến + hook, phá DOM, settings chỉ nội dung, templates JSON khớp site tham chiếu.
---

# Theme Section Build — Đập section, viết lại

## Nguyên tắc
- Section skeleton **chỉ chứa contract header: biến và hook JS, không DOM mẫu**. Cấm copy file Liquid/CSS từ theme mẫu/theme cũ (JS plugin core skeleton là ngoại lệ duy nhất), cấm giữ nguyên DOM rồi đổi class, cấm giữ nguyên thứ tự `templates/*.json` mặc định của skeleton.
- Trước khi viết lại một section, chạy script contract để biết chính xác cái gì phải giữ:
  ```bash
  node scripts/section-contract.mjs templates/skeleton/sections/<section>.liquid
  node scripts/section-contract.mjs themes/_system/<slug> --section <name> --json
  ```
  Script liệt kê biến Liquid, settings/blocks schema, `data-*` hook, custom element, id, API endpoint, locale key, icon, form. Giữ các thứ đó; DOM, class, layout, tên section được tự do thiết kế lại.
- JS plugin core đi kèm skeleton giữ nguyên (base-core + plugin-*.js): hiệu ứng drawer/modal/search/slider đã có cơ chế, chỉ gắn đúng hook đã khai. Không tự viết lại core JS trong mô hình redesign fork skeleton.
- Section tự đặt tên, tự quyết số lượng theo site tham chiếu. Đặt tên theo tên theme không tính là khác biệt.
- Settings chỉ chứa nội dung (text, ảnh, link, chọn sản phẩm/danh mục); biến thể hiển thị/hiệu ứng/bố cục nằm trong code, không setting trình bày.
- `templates/*.json` dựng theo thứ tự section của site tham chiếu (home, collection, PDP...), không giữ thứ tự mặc định skeleton.
- Ảnh demo thật, ghi `LICENSES.json`; cấm khối màu CSS giả sản phẩm, cấm placeholder.
- Chia subagent theo trang: index trước gồm shared component/trạng thái ẩn và nghiệm thu xong; sau đó 1 subagent 1 trang còn lại chạy song song, mỗi agent cửa sổ trình duyệt/port/evidence riêng. Coordinator khóa token trước, các trang không tự đổi token.

## Section đặc thù site/ngành hàng chưa có trong skeleton (bắt buộc tạo mới)
- Rà soát từng trang của site tham chiếu, nhất là **index** và **product detail**: hai trang này thường có section đặc thù theo site/ngành hàng mà skeleton chưa có — ví dụ size guide, spec/tech story, lookbook, shop-the-look, ingredient/thành phần, store locator, routine/how-to-use, bundle/kit builder, sustainability/traceability, fit finder/quiz, reviews theo ngành, financing/installment, trade-in, warranty/service.
- Section nào reference có mà skeleton chưa có → **bắt buộc tạo section mới**, cấm bỏ qua vì "skeleton không có", cấm nhồi vào section cũ không đúng vai. Đây là phần tạo khác biệt thật so với skeleton placeholder.
- Section mới: tự đặt tên theo vai trò (không theo tên theme cho có), settings chỉ nội dung (text, ảnh, link, chọn sản phẩm/danh mục/blog; block nội dung lặp được), không setting trình bày. Khai `presets` để thêm được qua picker; header/footer tên lạ khai `enabled_on.groups`.
- Tương tác của section mới (tab, accordion, slider, modal size guide, chọn bundle...) dùng hook plugin core đi kèm skeleton khi khớp; cần hành vi mới thì khai `data-*` hook rõ ràng trong header hợp đồng và implement bổ sung, không sửa core plugin. Dữ liệu lấy từ biến Liquid/metafield/demo data sẵn có; thiếu dữ liệu thì bổ sung demo package + metafield, ghi vào design DNA.
- Thêm section mới vào `templates/*.json` đúng vị trí/thứ tự như bố cục site tham chiếu (index, product.json...), không dồn xuống cuối trang cho đủ mặt.
- Ghi vào bảng đối chiếu trong `.cache/design_dna.md`: section mới ← section/trang tham chiếu (full UUID/link ảnh nếu từ Refero, URL + ngày xem nếu từ site thật), kèm benchmark đo.

## Theme skeleton — contract-header (mô hình fork plugin, chốt 21/12/2026)
- **Redesign fork từ `templates/skeleton`, không fork từ theme mẫu**: `node scripts/create-skeleton-theme.mjs <slug>` (mẫu sẵn ở `templates/skeleton`). Skeleton chỉ có contract header biến/hook, không có khung DOM/layout để bám.
- **Bắt buộc đọc hợp đồng trước khi sửa**: khi sửa bất kỳ file section/snippet nào, đọc header hợp đồng ở đầu file trước (biến Liquid, settings nội dung, hook plugin, custom element, id, API, locale key), code DOM/CSS tự do theo site tham chiếu nhưng giữ đủ hợp đồng. Sửa xong chạy `node scripts/section-contract.mjs <file|theme-dir>` đối chiếu lại biến/hook/settings; **thiếu hook/biến/settings đã khai là fail**, phải bổ sung trước khi báo cáo.
- Design token toàn cục duy nhất trong `config/settings_schema.json` (màu, font, radius, spacing); hiệu ứng theo site tham chiếu nằm trong code, không setting hiệu ứng từng section. Mỗi section chỉ chứa header hợp đồng ở đầu file — biến Liquid, settings nội dung, hook JS/plugin, custom element, id, API, locale key — khai sẵn trong skeleton; DOM/CSS tối thiểu để AI tự do code theo site tham chiếu, không bị DOM mẫu kéo theo.
- Sinh lại header cho một section: `node scripts/section-contract.mjs templates/skeleton/sections/<name>.liquid`.
- **Header/footer minimal là hợp đồng layout, không phải setting section**: template JSON khai `header_variant`/`footer_variant: "minimal"` cho checkout, customers/login, customers/account, customers/order, order-confirmation, product.landing. Layout đọc globals `header_variant`/`footer_variant`/`is_focused_layout`/`layout_mode`, render `snippets/header-minimal.liquid`/`footer-minimal.liquid` **thay** header-group/footer-group (`"none"` = không render, còn lại = group đầy đủ); section header/footer chỉ là bản standard, cấm nhồi DOM minimal vào đó. Snippet minimal giữ hook `data-header-minimal`/`data-cart-count`/`data-drawer-open` và `data-footer-minimal` (+ param `minimal_menu`); placeholder header/footer chạm variant + render snippet để validator thấy hợp đồng. Sinh lại header bằng `contract-header.mjs` tự gắn contract này cho header/footer/header-minimal/footer-minimal.
- JS dùng plugin core đi kèm skeleton (base-core + plugin-*.js): hiệu ứng drawer/modal/search/slider đã có cơ chế, chỉ gắn đúng hook. Không tự viết lại core JS trong mô hình này.
- Bỏ schema màu/hiệu ứng/layout từng section (color_scheme, motion, reveal, hover, columns...). Settings section chỉ nội dung. Manifest `section-contracts.json` khai `freeTheme: true, skeletonTheme: true` để validator tắt rule trình bày và scheme guard, giữ cổng hook/biến/nội dung; khai setting trình bày trong section là fail.

## Kiểm kê section thiếu — không bỏ qua (21/12/2026)
- Trước khi báo hoàn thành, lập bảng kiểm kê trong `.cache/compare-progress.md`: mọi section/component của site tham chiếu + contract skeleton đối chiếu section theme hiện có, trạng thái: có / tương đương (ghi section nào gánh) / cố ý không làm (ghi lý do reference không có, ví dụ cart drawer) / thiếu.
- Section thiếu là việc phải làm, không phải ghi chú: tạo section mới, gắn vào template đúng vị trí, tương tác thật chụp trạng thái mở. Ví dụ đã lọt: hotspot/shop-the-look không có section nào, quickview có modal nhưng không còn trigger mở được — cả hai đều bị coi là chưa xong dù check/E2E xanh.
- Modal/overlay có file nhưng không có trigger thật trên trang người dùng tới được = thiếu. Kiểm tra trigger bằng tương tác, không chỉ grep tên section.

## Quy tắc kích thước button (21/12/2026)
- **Size nhỏ là mặc định duy nhất** cho Shop, tile, Xem nhanh/quick view, popover/hotspot, filter, cookie, search, review, link hành động phụ: pill cao ~32px, font 16 semibold, padding ngang ~16px (đo trên Nike VN mobile: Shop 69x32px). Định nghĩa một primitive button dùng chung; cấm section tự phóng padding/height.
- **Size to chỉ cho hành động chính**: Add to Bag + Buy now ở PDP/quickview (~60px), Checkout (~60px), Đăng nhập (~56px). Ngoài bốn hành động này, dùng button to là lạm dụng — rà toàn theme và hạ xuống size nhỏ.
- Script so sánh phải đo button từng loại (tile Shop, hotspot quick view, PDP Add/Buy, checkout, login) desktop+mobile; thiếu đo là FAIL, không báo khớp.

## Bài học stride — contract header không tự cứu bố cục (21/12/2026 23:32)
- Contract header chỉ giữ biến/hook/settings; nó **không** quyết định DOM, spacing, thứ tự chương, trạng thái ẩn. Fork skeleton mà giữ DOM placeholder/theme mẫu/card/filter/modal/menu/spacing cũ rồi đổi class là độ lại, dù check/E2E xanh. Trước khi code phải khám phá site gốc thật (desktop+mobile, tương tác trạng thái ẩn), lập bảng kiểm kê section/component: có / tương đương / cố ý không làm kèm lý do / thiếu=tạo mới. Modal có file nhưng không trigger = thiếu.
- **JS core động bộ ngay từ đầu**: giữ nguyên bộ JS plugin core đi kèm skeleton trong theme (13 script layout đúng thứ tự: preloader, base-core, ui, reveal, cart, swiper, slider, commerce, reviews, engagement, customer-chat, account, checkout; `marked.min.js` qua `data-marked-url`), giữ hook plugin, không tự viết core. Tự viết JS (stride.js) làm overlay/drawer/modal/search/chat/zoom không chạy thật. Patch plugin khi thật cần phải ghi rõ file/lý do trong compare-progress, cấm copy đè mất patch (stride: cart page guard, checkout normalize API production, commerce filter/search, slider pause+progress ring, ui filter popover).
- Settings chỉ nội dung + token toàn cục; bỏ color_scheme/motion/layout từng section. Text nguồn tiếng Anh, vi overlay; announcement ngắn một dòng một link; không heading giới thiệu trang (checkout), không thanh bước tự vẽ, không đóng hộp/pill/chip thừa, breadcrumb/link phụ là text gạch chân.
- Phân cấp button: nhỏ ~32px mặc định (Shop/tile/filter/popover/review), to chỉ Add to Bag/Buy now PDP, Checkout/Pay now, Login. Icon là đẳng cấp: một thư viện mảnh thống nhất, đo size/center offset; social footer icon nền tảng nhỏ, chat chỉ icon tròn hiện sau scroll ~600px, wishlist active tim đầy đồng bộ JS+CSS+aria.
- Dữ liệu là một nửa theme: menu header/mobile/footer/utility/category phải dùng linklist thật (object-safe `.handle/.slug`), blog/stories đọc `settings.blog.articles`, collection ảnh `featured_image` fallback, products.json có `collections/flat`, dọn dữ liệu tenant cũ. Local xanh không chứng minh production: hydrate object, API shape, FPC cache, section type contract (`main-customer-login`...) đều chỉ lộ trên tenant thật.
- Checkout một trang kiểu Shopify: summary thu gọn trên đầu mobile (chevron sát text, toggle xoay, không text thừa), Contact+Sign in cùng hàng, Delivery, Shipping method, Payment hiện radio thật luôn (không giấu sau Continue/accordion khóa), Pay now. Ship mặc định ẩn pickup store. Quantity PDP gỡ bằng block, không xóa code component.

## CSS chia theo section — cấm gom theo nhóm trang (21/12/2026 23:39)
- Phân tầng bắt buộc: `assets/tokens.css` (hoặc `<slug>-variables.css`) → `assets/base.css` của chính theme (reset + primitive dùng từ 2 section trở lên/có trạng thái tương tác: button, input, card, badge, drawer, modal shell) → `assets/sections/<section-name>.css` cho bố cục riêng từng section, nạp bằng `{{ 'sections/<section-name>.css' | asset_url | stylesheet_tag }}` ở đầu đúng section đó (script `scripts/inject-section-css-links.mjs` gắn tự động khi file CSS cặp đã tồn tại; snippet dùng `assets/sections/snippet-<name>.css`).
- Cấm gom CSS theo nhóm trang kiểu `<slug>-pages.css` / `<slug>-chapters.css` / `<slug>-commerce.css` rồi cho hàng chục section cùng `stylesheet_tag` một file, và cấm layout nạp sẵn file nhóm trang đó (nạp trùng + sửa một section đụng section khác + trang nào cũng tải CSS trang khác). Layout chỉ nạp tokens + base (+ thư viện như Swiper).
- Stride là ví dụ sai đã kiểm chứng 21/12/2026: 5 file CSS riêng 3.548 dòng (variables 251, stride.css 760, chapters 348, pages 1.345, commerce 844), 29 section cùng trỏ `stride-pages.css`/`stride-commerce.css`, layout lại nạp `stride-pages.css` + `stride-chapters.css` toàn cục. Theme sau không lặp lại; theme cũ chỉ tách khi người dùng duyệt, tách xong phải check/E2E + chụp lại các trang chính vì thứ tự cascade đổi.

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
