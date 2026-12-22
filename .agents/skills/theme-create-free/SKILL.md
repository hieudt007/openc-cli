---
name: theme-create-free
description: Tạo theme storefront mới từ đầu cho openc-cli/web-base theo mô hình theme tự do chốt 21/12/2026 — fork templates/skeleton, khóa reference bằng ảnh Refero thật (thiếu thì mở site gốc), token từ style Refero, code thẳng Liquid/CSS từng section theo contract header, CSS riêng từng section, JS plugin core, script so sánh 1:1 desktop/mobile. Cấm chép DOM theme mẫu, hash Liquid/CSS giống skeleton placeholder/theme mẫu là fail, settings chỉ chứa nội dung, toàn bộ trình bày nằm trong code. Khóa bằng openc check 7/7 + E2E 11/11 + so hash 0 file Liquid/CSS giống skeleton placeholder + tự soi screenshot, gửi ảnh người dùng duyệt trước khi push. Đặc tả đầy đủ ở docs/theme-create-free.md.
---

# Theme Create Free — Fork Skeleton, Code Thẳng Liquid Theo Contract

> Đọc `docs/theme-create-free.md` trong openc-cli trước khi làm. File đó là
> đặc tả contract; skill này là quy trình thực thi.

> [!IMPORTANT]
> **TRIẾT LÝ CỐT LÕI: "ẢNH REFERENCE QUYẾT ĐỊNH HÌNH, HỢP ĐỒNG QUYẾT ĐỊNH DỮ LIỆU"**
> - Có theme mẫu thì AI bám bố cục mẫu. Cách thoát: **fork `templates/skeleton`** (chỉ contract header, không DOM mẫu), khóa reference, rồi **code thẳng Liquid/CSS từng section** theo contract — biến/hook đã khai sẵn nên không thiếu, bố cục sinh từ reference. Không dựng HTML/CSS trung gian rồi bóc Liquid: đã chia section + contract + script so 1:1 thì lớp HTML trước chỉ thêm việc và thêm chỗ lệch.
> - **Cấm chép DOM theme mẫu**: không copy section/snippet/CSS/
>   layout/DOM của theme mẫu hay theme cũ, không mở theme mẫu để bám bố cục.
>   Ngoại lệ duy nhất là bộ JS plugin core đi kèm skeleton (base-core +
>   plugin-*.js) — động bộ ngay từ đầu, gắn hook đã khai, không tự viết
>   lại core (bài học stride 21/12/2026).
> - **Không chép thương hiệu/nội dung của reference**: chỉ lấy cấu trúc,
>   nhịp chương, typography, màu. Tên shop, sản phẩm, chữ là của theme.
> - **Settings chỉ chứa nội dung**: text, textarea, richtext, image_picker,
>   video, url, link_list, product, collection, blog, page, article,
>   checkbox bật/tắt khối nội dung, number cho số lượng nội dung.
> - **Cấm setting trình bày**: màu, color_scheme, font, layout, columns,
>   biến thể hiển thị, slider engine, hover, reveal, autoplay, range kích
>   thước. Trình bày viết thẳng trong code.
> - **Đặt tên section/JS theo tên theme không tính là khác biệt.** Khác
>   biệt nằm ở bố cục truy được về ảnh reference và code viết mới.

## Khi nào dùng skill này

| Tình huống | Skill |
|---|---|
| Theme mới, muốn đột phá bố cục, settings chỉ nội dung | **theme-create-free (skill này)** |
| Khoác áo mới trên khung theme mẫu, giữ settings/blocks cũ | theme-redesign |
| Sao chép gần 1:1 một website cụ thể | theme-clone |

## Giai đoạn 0 — Brief

Viết brief ngắn trước mọi thứ: bán gì, cho ai, cảm giác muốn đạt, điểm phải
nhớ, ràng buộc, tên theme (tên gốc, không chứa `&`/`and`/`và`, không tên
thương hiệu nguồn). Người dùng giao việc terse kiểu "theme style Apple, tên
halo, làm luôn" nghĩa là chạy trọn quy trình, không hỏi lại từng bước.

## Giai đoạn 1 — Khóa reference bằng ảnh thật

1. Đọc `.agents/skills/refero-design/SKILL.md` và làm theo phương pháp
   research-first của nó: styles trước cho hướng thị giác, sections/screens
   cho mẫu cụ thể, flows cho hành trình nhiều bước.
2. Tra live qua connector Refero, arguments viết thành file JSON:

```bash
python3 ~/workspace/custom-connectors/custom.refero/bin/client.py call-tool --name refero_search_styles --arguments-file <args.json>
python3 ~/workspace/custom-connectors/custom.refero/bin/client.py call-tool --name refero_search_sections --arguments-file <args.json>
python3 ~/workspace/custom-connectors/custom.refero/bin/client.py call-tool --name refero_search_screens --arguments-file <args.json>
```

   `refero_search_styles` cần `query`; `refero_search_screens` và
   `refero_search_flows` cần `query` + `platform` (`web`); chi tiết lấy bằng
   `refero_get_style`, `refero_get_section`, `refero_get_screen` theo ID.
   Đọc `~/workspace/custom-connectors/custom.refero/CONNECTOR.md` nếu cần.
3. Tra 3-5 góc khác nhau, đọc kỹ 3-4 style mạnh nhất. Không copy một
   reference, không pha trộn thành điểm giữa an toàn: một hướng chủ đạo,
   mượn 1-2 chi tiết phụ.
4. **Bắt buộc xem ảnh reference thật, không chỉ đọc mô tả chữ.** Với mỗi
   screen/section định dùng làm nguồn bố cục, gọi
   `refero_get_screen_image` / `refero_get_section_image` và nhìn ảnh:
   tỉ lệ khối, nhịp khoảng trắng, quan hệ header/hero, vị trí CTA, mật
   độ chữ. Mô tả chữ của Refero chỉ để lọc ứng viên; bố cục sinh ra từ
   ảnh đã xem. Chưa xem ảnh thì chưa được dựng section đó.
5. **Refero thiếu thì mở site gốc.** Nếu Refero không có section/trang
   cần thiết, ảnh mờ/cắt cụt không đọc được bố cục, hoặc cần xem trạng
   thái tương tác (hover, drawer, sticky), mở URL gốc (Page URL trong
   bản ghi Refero, hoặc site người dùng chỉ định) ra xem trực tiếp:
   chụp screenshot desktop/mobile, ghi lại thứ tự chương, tỉ lệ, điểm
   neo thị giác. Ghi nguồn site gốc + ngày xem vào design DNA. Tuyệt
   đối không tự bịa bố cục khi chưa xem reference nào.
6. **Ghi nhận quan sát.** Khảo sát site tham
   chiếu + Refero, ghi vào design DNA URL đã xem và ngôn ngữ/tiền tệ
   quan sát được nếu có, kèm ngày xem.
7. Khóa **reference lock**, **decision ledger** và **bảng đối chiếu từng
   section ← reference nguồn** vào
   `themes/_system/<slug>/.cache/design_dna.md`: đặc trưng phải giữ, vai
   trò token (màu nút bấm chỉ dùng cho nút bấm), chiến lược ảnh, thứ phải
   tránh, mỗi quyết định lớn kèm nguồn. **Lưu ID reference đầy đủ và link
   ảnh preview**, không lưu ID rút gọn. Section nào chưa có nguồn trong
   bảng đối chiếu là chưa được dựng.

## Giai đoạn 2 — Token và base CSS của theme

1. Token lấy điểm bắt đầu từ style Refero đã khóa (palette, font), bổ
   sung thang khoảng cách, bo góc, bóng rút từ ảnh section đã xem. Khai
   một chỗ trong `assets/tokens.css`: màu, font có subset
   vietnamese, thang chữ, spacing, radius, shadow. Coordinator khóa
   token trước khi chia nhóm; token đã khóa là luật, nhóm subagent không
   tự đổi, không thêm hex/magic number ngoài token, cần token mới thì
   báo coordinator.
2. **Base CSS primitive của chính theme** (`assets/base.css`, đi kèm skeleton): cái
   dùng từ 2 section trở lên, hoặc có trạng thái tương tác — nút, input,
   card, badge, drawer, quantity, select — định nghĩa một lần ở base.
   Bố cục riêng của một section (hero, lưới riêng, chương riêng) ở CSS
   của section đó. **Không dùng base.css của theme mẫu**; đó là thứ kéo bố
   cục về khung cũ.
3. Fork skeleton: `node scripts/create-skeleton-theme.mjs <slug>`. Skeleton chỉ có contract header + placeholder chạm hook, tokens/base tối thiểu, JS plugin core. Placeholder không phải thiết kế: từng section phải viết DOM mới từ reference, CSS riêng `assets/sections/<section>.css` nạp ở đầu section đó. Cấm gom CSS theo nhóm trang, cấm layout nạp CSS section.

## Giai đoạn 3 — Code thẳng Liquid/CSS từng section theo contract

Code thẳng trong theme đã fork skeleton, không bản HTML trung gian: đọc contract header đầu file section/snippet trước khi sửa, viết DOM Liquid mới từ ảnh reference, giữ đủ biến/settings/hook/custom element/API đã khai, CSS riêng từng section. Đầu vào duy nhất là ảnh reference + contract; không mở theme mẫu để bám.

Coordinator chia nhóm chức năng, mỗi nhóm một subagent chạy song song.
Coordinator giữ token, base primitive, bảng đối chiếu và khâu tích hợp.

| Nhóm | Section phụ trách | Reference phải xem trước khi dựng |
|---|---|---|
| A. Khung | masthead, colophon, nav (drawer mobile) | header/footer section + screen trang chủ nguồn |
| B. Trang chủ | các chương theo reference (hero, lineup, story, index, notes, FAQ, closing...) | screen trang chủ + từng section chương của site nguồn |
| C. Catalogue | catalogue, shelf, results | screen collection/search nguồn |
| D. PDP | product, specs, voices, more, quick-view | screen/section trang sản phẩm nguồn |
| E. Mua hàng | bag, bag-page, checkout, order | screen cart/checkout nguồn, flow nếu có |
| F. Nội dung | journal, article, page, lost, password | screen blog/article/page nguồn |
| G. Tài khoản | account, signin, order-detail | screen account/login nguồn, flow đăng nhập nếu có |
| H. Phụ trợ | find, quick, zoom ảnh PDP, chat, cookie | section search/quick-view nguồn nếu có + ảnh reference zoom đang mở desktop/mobile, khảo sát trigger/layout/controls/dots-thumbnail/pan-pinch-tap/close bằng tương tác thật |

Luật giao việc cho từng nhóm, ghi thẳng vào brief của subagent:

1. **Xem ảnh trước, dựng sau.** Brief kèm ID đầy đủ + link ảnh Refero
   của từng section được giao; subagent phải gọi
   `refero_get_section_image` / `refero_get_screen_image` nhìn ảnh thật
   trước khi viết DOM Liquid. Thiếu section/ảnh không rõ: mở site gốc xem
   trực tiếp, chụp/ghi bố cục, báo coordinator nguồn đã xem. Không bịa
   bố cục.
2. **Không tự đổi token, không viết lại primitive.** Màu/font/spacing/
   radius từ variables đã khóa; nút/input/card/badge/drawer dùng base
   primitive; cần token/primitive mới thì báo coordinator.
3. **Không chép thương hiệu/nội dung reference**, chỉ lấy cấu trúc,
   nhịp, typography, màu. Breadcrumb chữ thường, ít hộp/chip/pill trang
   trí, không tự thêm style ngoài brief/reference (bài học bento), nền
   không ngả vàng bẩn trừ khi reference lock chủ đích.
4. **Text nguồn tiếng Anh.** Mọi text hiển thị (nav, hero, banner, card,
   footer, aria-label, toast) viết tiếng Anh trong locales `en`, overlay
   `vi` phủ lên. Không viết cứng tiếng Việt trong section/JS, không dịch
   máy móc banner reference thành câu kỳ cục. Kiểm tra tự động còn 0 dòng
   tiếng Việt cứng trong Liquid/JS trước khi báo.
5. **Icon phải có chất riêng.** Không dùng bộ icon đại trà mặc định
   generic. Chọn một bộ nét mảnh, tỉ lệ riêng, giấy phép rõ ràng cho
   cả theme (Iconoir MIT, nét 1.5px, đã thử trên bản Nike 21/12/2026
   và được duyệt "khác bọt hẳn"; hoặc Phosphor Light/Thin nếu cần hệ
   độ đậm). Icon đồng bộ một bộ, một độ nét; muốn độc bản hẳn thì vẽ
   bộ riêng. Ghi nguồn + giấy phép icon vào design DNA.
6. CSS riêng từng section (`assets/sections/<section>.css`), mọi giá trị qua token, primitive chung ở base.css; không Tailwind, không bundle, không gom CSS nhóm trang.
   Motion theo reference lock, dùng skill `gsap-*` khi cần, tôn trọng
   `prefers-reduced-motion`; Refero không có thông số animation nên
   motion suy ra từ ảnh + `references/motion.md` của refero-design.
   Dùng `design-taste-frontend` cho gu thẩm mỹ.
7. Mỗi nhóm báo: section đã dựng, reference đã xem (ID + link ảnh hoặc
   URL site gốc), chỗ nào lệch reference và vì sao.

## Giai đoạn 4 — Lớp kiểm tra so sánh, duyệt hình

Đây là một lớp kiểm tra riêng, không phải tự nhìn qua loa: người/nhóm
so sánh tách khỏi người dựng khi có thể, và kết quả so sánh ghi thành
danh sách lệch cụ thể trước khi sửa.

1. Chạy preview, chụp screenshot theme thật từng section/trang chính, **cả desktop
   lẫn mobile**, đặt cạnh ảnh reference tương ứng từng bản, **so và
   sửa chỗ lệch**: tỉ lệ khối, spacing/gutter/row-gap, chia cột, thứ
   tự chương, typography (cỡ, độ đậm, nén), icon, quan hệ
   header/hero, vị trí và độ rõ của CTA. Lặp tới khi khớp nhịp bố cục
   của reference ở cả hai bản; khớp desktop mà mobile lệch là chưa xong.
2. Phân biệt loại lưới khi so cột: tile nổi bật ảnh lớn có thể 2 cột,
   nhưng lưới sản phẩm bán hàng theo reference thường 3 cột trở lên ở
   desktop và 2 cột ở mobile (bài học bản thử Nike 21/12/2026: để lưới
   sản phẩm 2 cột desktop/1 cột mobile là sai nhịp). Đếm cột, gutter
   và row-gap từ ảnh reference, không đoán.
3. Checklist mỗi vòng: nền đúng token style đã khóa (không ngả vàng
   ngoài chủ đích), hero/header tách bạch hay overlay có chủ đích,
   chữ/CTA không chìm vào ảnh hay bị nút nổi che, không render object
   thô (`[OBJECT OBJECT]`, `undefined`, `NaN`), PDP không phải gallery
   trái/thông tin phải mặc định, không đóng hộp thừa, text nguồn tiếng
   Anh còn 0 dòng tiếng Việt. Dùng `ui-review-critic` soi
   spacing/hierarchy.
4. Trước khi báo cáo, chụp **full-page desktop và mobile** để người
   dùng nghiệm thu toàn trang, tự soi hai ảnh đó trước khi gửi.
5. Lệch trên ngưỡng script đo (7%) thì sửa section đó rồi đo lại ngay, không dồn cuối. Coordinator rà bảng đối chiếu
   đủ mọi section, giao lại nhóm sửa chỗ lệch; nhóm nào báo xong mà
   chưa xem ảnh reference là chưa xong.

## Giai đoạn 5 — Gắn contract, demo, dữ liệu thật

Code thẳng Liquid nên không có bước port; giai đoạn này rà soát contract
và dữ liệu trước cổng cứng:

1. Mỗi section/snippet đã sửa chạy `node scripts/section-contract.mjs
   <file|theme-dir>` đối chiếu contract header: thiếu biến/hook/settings/
   custom element/API đã khai là fail. Không bịa object Liquid, không gọi
   API ngoài `allowedApiPrefixes`, chuỗi cố định qua locales.
2. Settings chỉ nội dung; tự kiểm bằng grep schema: thấy `color_scheme`,
   `layout`, `columns`, `reveal`, `hover`, `range` trình bày là sai mô
   hình. `config/settings_schema.json` chỉ design token toàn cục + brand
   (logo/favicon). Menu header/mobile/footer/utility dùng linklist thật.
3. JS plugin core giữ nguyên, chỉ gắn hook đã khai; hành vi mới thật sự
   thiếu thì khai `data-*` trong contract và implement bổ sung nhỏ, ghi
   lý do, không sửa/copy đè core tùy tiện. Tôn trọng
   `prefers-reduced-motion`.
4. Section đặc thù reference có mà skeleton chưa có: tạo section mới,
   settings nội dung, `presets`, thêm vào `templates/*.json` đúng vị trí.
   Tên section theo vai trò; đổi tiền tố tên file không tính khác biệt.
5. Demo package theo skill `theme-demo-package`: khoảng 20 sản phẩm,
   5-6 danh mục, posts, pages, menus có dropdown, reviews có
   `attachmentUrls`, overlay tiếng Việt đầy đủ, ảnh free-licence ghi
   `LICENSES.json` + `media-plan.json` kèm width/height thật. Tên shop
   và sản phẩm tự chế. Đóng zip ảnh demo riêng vì connector GitHub
   không đẩy được binary.

## Giai đoạn 6 — Cổng cứng và nghiệm thu

```bash
# 7 cổng validation
node bin/openc.mjs check themes/_system/<slug>

# Cổng cứng theme tự do (chép code / setting trình bày / rating object /
# bảng đối chiếu reference): exit khác 0 là chưa xong, không báo cáo
node scripts/check-free-theme.mjs themes/_system/<slug>

# Preview cổng 3100 rồi E2E 11/11
node bin/openc.mjs serve themes/_system/<slug>
CHROME_PATH=/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome \
THEME_E2E_URL=http://localhost:3100 \
THEME_E2E_PRODUCT=<slug-san-pham-demo> THEME_E2E_SEARCH=<tu-khoa> \
node scripts/test-theme-w3c-e2e.mjs
```

1. `openc check` phải 7/7 PASS. Nếu fail vì validator còn ép setting
   trình bày (`color_scheme`, reveal, hover...), đối chiếu mục 10 đặc tả:
   hoặc khai tối thiểu và ghi rõ là nợ validator trong báo cáo, hoặc dừng
   và báo điểm cần sửa CLI. Không lặng lẽ thêm setting trình bày rồi coi
   như đúng mô hình.
2. E2E 11/11, log lưu `~/workspace/shots/e2e-<slug>.log`.
3. **Cổng chống chép (bắt buộc, báo số liệu):** so hash SHA-256 toàn bộ
   file Liquid/CSS của theme với `templates/skeleton` (JS plugin core + khung layout/token skeleton không tính) — phải **0 file
   giống hệt**. Có file giống là dừng, viết lại, không báo cáo.
4. **Bảng đối chiếu reference** trong design DNA đầy đủ: từng section ←
   section/screen Refero nguồn (ID đầy đủ + link ảnh) hoặc URL site gốc
   đã xem. Section nào không có nguồn là chưa xong.
5. Screenshot cuối desktop/mobile: home-top, home-mid, home-lower,
   collection, pdp-top, cart-drawer, home-mobile, pdp-mobile vào
   `~/workspace/shots/` đặt tên `<slug>-*.png`. **Tự xem từng ảnh**, so
   với reference lock theo checklist giai đoạn 4. Lệch chỗ nào tự sửa
   chỗ đó, không để người dùng soi hộ. Chụp đúng trạng thái mặc định,
   không chụp trúng hover gây hiểu lầm.
6. **Không push GitHub trước khi người dùng duyệt screenshot.** Báo cáo
   gồm số file so hash, bảng reference áp vào đâu, cấu trúc khác skeleton placeholder/theme mẫu điểm nào, skill đã dùng thật, kết quả check/E2E, screenshot,
   giới hạn và nợ validator nếu có. Thiếu một cổng cứng ở trên thì
   không được báo "xong".

## Cấm kỵ

- Không dựng HTML/CSS trung gian rồi bóc Liquid; code thẳng Liquid/CSS
  từng section từ skeleton + reference + contract.
- Không mở theme mẫu để chép DOM, bố cục, card, filter, modal, menu,
  spacing rồi đổi class.
- Không copy bố cục/markup/CSS/JS/section/snippet/layout của theme mẫu hay
  theme cũ dưới bất kỳ lý do nào, kể cả "phần máy không phải bố cục".
- Không giữ bố cục khung của script scaffold rồi đổi màu gọi là theme
  mới; khung script chỉ là contract tối thiểu, không phải thiết kế.
- Không chép thương hiệu/nội dung của reference.
- Không setting trình bày dưới bất kỳ tên nào, kể cả ngụy trang thành
  checkbox/select nội dung.
- Không đóng hộp/pill/chip trang trí thừa, breadcrumb không đóng hộp.
- Không tự thêm style người dùng không yêu cầu.
- Không viết logic nghiệp vụ, không gọi API ngoài `allowedApiPrefixes`.
- Không viết cứng text tiếng Việt trong section/JS; text nguồn tiếng
  Anh, dịch qua locales/Liquid.
- Không dùng bộ icon đại trà mặc định; icon một bộ có chất riêng,
  ghi nguồn và giấy phép.
- Không báo cáo chất lượng khi chưa tự xem screenshot; không nói đã dùng
  skill nào nếu chưa dùng thật.
- Không lưu ID reference rút gọn; luôn ID đầy đủ + link ảnh + site nguồn.
- Không dựng section khi chưa xem ảnh reference của nó; không bịa bố
  cục khi Refero thiếu — mở site gốc ra xem.
- Nhóm subagent không tự đổi token coordinator đã khóa, không viết lại
  primitive đã có ở base CSS của theme.

## Liên quan: redesign/clone theo site tham chiếu
Quy trình code từng section skeleton từ trang trắng theo URL/Refero nằm ở skill
`theme-redesign` (điều phối) + module `theme-reference-lock`,
`theme-design-token`, `theme-section-build`, `theme-component-audit`,
`theme-compare-qa`, `theme-liquid-port` (rà contract khi code thẳng, không port HTML). Liệt kê biến/hook phải giữ bằng
`node scripts/section-contract.mjs <section.liquid|theme-dir>`.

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
