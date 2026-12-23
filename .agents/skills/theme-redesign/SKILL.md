---
name: theme-redesign
description: Quy trình redesign/tạo theme từ templates/skeleton theo URL tham chiếu và Refero (5 bước thẳng hàng, 4 script chính).
---

# Theme Redesign (Fork Skeleton)

> **Chỉ có 2 luồng dựng theme:**
> - **Clone nguyên DOM website gốc** → dùng [theme-clone](../theme-clone/SKILL.md).
> - **Redesign (fork `templates/skeleton` dựng sẵn khung nền + contract header)** → dùng **skill này** (cho cả có URL tham chiếu lẫn chỉ có Refero/style).

## 4 script chính
1. `node scripts/create-skeleton-theme.mjs <slug>` — fork `templates/skeleton` vào `themes/_system/<slug>`.
2. `node scripts/compare-theme.mjs` — so 2 ảnh/URL (`Ref | Build | EdgeDiff`) + đo DOM & trạng thái ẩn (`<= 7%`).
3. `node scripts/check-theme.mjs themes/_system/<slug> [--group <page>]` — kiểm tra hợp đồng, hash skeleton, settings nội dung, design DNA, evidence, page-progress.
4. `node scripts/test-theme-w3c-e2e.mjs` — chạy E2E 11/11.

---

## Quy trình 5 bước

### Bước 1 — Brief & Fork Skeleton
- **Brief ngắn**: bán gì, cho ai, cảm giác muốn đạt, tên theme (không `&`/`and`/`và`, không tên thương hiệu nguồn).
- **Fork skeleton trước để có thư mục theme + `.cache/`**:
  ```bash
  node scripts/create-skeleton-theme.mjs <slug>
  ```
  *(Cấm fork/copy DOM từ theme mẫu; mọi file khảo sát `.cache/*` từ bước 2 đều lưu vào `themes/_system/<slug>/.cache/`.)*

### Bước 2 — Khóa Reference & Chốt Token / Icon
- **Có URL tham chiếu**: URL là nguồn bố cục/DOM/CSS chính (mở trình duyệt thật desktop `1440` + mobile `390`, chụp **full-page** lưu `.cache/reference/` — nếu site gốc chặn bot thì lưu HTML `Webpage, Complete` qua browser thật rồi chạy local server + Puppeteer `fullPage: true` — và tương tác các trạng thái ẩn). Dùng [refero-design](../refero-design/SKILL.md) (`refero_search_styles`, `refero_search_screens`/`sections`, bắt buộc xem ảnh thật) để chốt gu thị giác và bổ trợ section thiếu.
- **Không có URL**: `refero-design` là nguồn chính (styles → screens/sections → flows, xem ảnh thật).
- **Khảo sát trạng thái ẩn bằng tương tác thật** (không suy từ ảnh tĩnh): mega/mobile menu, cart drawer/entry, search overlay, filter/sort, quick view, toast, và **`pdp-image-zoom`** (trigger, layout, controls, dots/thumbnail, pan/pinch/tap, close — lưu ảnh zoom mở desktop + mobile vào `.cache/reference/`).
- **Ghi `themes/_system/<slug>/.cache/design_dna.md`**: URL gốc + ngày xem, full UUID + link ảnh Refero, bảng đối chiếu section ← reference, benchmark đo (tỉ lệ, font, spacing, gutter, số cột, card ratio, button/icon size), motion (trigger/duration/easing/reduced-motion), danh sách section đặc thù bắt buộc tạo mới.
- **Ghi `themes/_system/<slug>/.cache/page-progress.md`** trước khi code (mỗi section/trạng thái ẩn 1 dòng):
  `| Page | Order | Reference section/component | Skeleton contract | State | Reference evidence | Theme evidence | Status |`
- **Chốt token & primitive**: khai **1 bộ design token duy nhất** trong `config/settings_schema.json` + `assets/tokens.css` (màu, font subset vietnamese, thang chữ, spacing, radius, shadow); primitive dùng chung viết 1 lần ở `assets/base.css`.
- **Phân cấp button**: mặc định pill nhỏ ~32px (Shop, tile, filter, quick view, hotspot); chỉ nút chính ~56–60px (Add to Bag, Buy now, Checkout, Login).
- **Icon**: chọn 1 bộ nét mảnh đồng bộ có license rõ ràng (Iconoir MIT 1.5px, Phosphor Light, Lucide) để ở `assets/icons/`.
- **Tiếng Anh là ngôn ngữ gốc (bắt buộc)**: toàn bộ text hiển thị trong Liquid/JS, `locales/en.default.json`, `settings_schema.json`, `templates/*.json` và nội dung gốc `demo/` phải viết **tiếng Anh**; tiếng Việt chỉ nằm ở overlay `locales/vi.json` và `demo/` overlay `vi` (cấm hardcode tiếng Việt trong section/snippet/JS). Xem [theme-demo-package](../theme-demo-package/SKILL.md) và [theme-multilingual](../theme-multilingual/SKILL.md).

### Bước 3 — Build theo trang (Index trước, 1 subagent = 1 trang)
1. **Index + shared components trước theo kiểu cuốn chiếu từng section**:
   - Dựng `Announcement + Header` → reload local preview → chụp ảnh build (`0..buildH`) so với phần `0..buildH` của ảnh full-page gốc (`compare-theme.mjs --ref .cache/reference/home-desktop.png --build ...`) cả desktop & mobile → đạt mới thêm `Hero` → so tiếp `0..buildH` → cứ thế cuốn chiếu đến `Footer` để section trước không bao giờ bị lệch khi thêm section sau.
   - Nghiệm thu xong index (`check-theme.mjs --group home`) mới giao các trang còn lại.
2. **Các trang còn lại chạy song song** (`collection`, `product`, `cart`, `checkout`, `blog/article`, `page`, `account/login`, `search`...), đúng **1 subagent = 1 trang**, mỗi agent browser/port/evidence riêng. *(Trên Linux có `bwrap`, nhốt builder bằng `prepare-isolated-theme.mjs` + `run-isolated.mjs`.)*
   - **Xong trang nào chấm thẩm mỹ ngay trang đó, FAIL thì chưa được sang trang khác:**
     ```bash
     node scripts/capture-theme-states.mjs themes/_system/<slug> --url http://localhost:3100 --page <page> --mask-media
     ```
     gọi agent `theme-aesthetic-judge` (đường dẫn theme + tên trang), rồi `node scripts/check-theme.mjs themes/_system/<slug> --group <page>`. Index cũng vậy (`--page home`).
3. **Luật code**:
   - Đọc contract header ở đầu mỗi file `sections/*.liquid` / `snippets/*.liquid` trước khi sửa; giữ đủ biến Liquid, `data-*` hook, custom element, API.
   - Giữ nguyên bộ **JS plugin core** đi kèm skeleton (`base-core.js`, `plugin-*.js`); chỉ gắn đúng hook.
   - **CSS riêng từng section**: `assets/sections/<section-name>.css`, nạp ở đầu section đó (cấm gom CSS theo nhóm trang).
   - **Settings chỉ chứa nội dung** (cấm `color_scheme`, `layout`, `columns`, `reveal`, `hover`, `spacing`, `padding`, `margin`...).
   - Section đặc thù site gốc có mà skeleton chưa có → tạo section mới có `presets`, đặt đúng vị trí trong `templates/*.json`.

### Bước 4 — So & Sửa 1:1 (`compare-theme.mjs`)
- So ảnh full-page cuốn chiếu (`Ref | Build | EdgeDiff` + tách section & cột `extractStructuralSections` trên `0..commonH`, bỏ qua nội dung ảnh/chữ):
  ```bash
  node scripts/compare-theme.mjs --ref themes/_system/<slug>/.cache/reference/home-desktop.png --build themes/_system/<slug>/.cache/evidence/home/desktop.png --out themes/_system/<slug>/.cache/evidence/home
  node scripts/compare-theme.mjs --ref-url <url_goc> --build-url <url_preview> --hide-demo --viewport desktop
  ```
- Đo DOM thật + test trạng thái ẩn + chụp evidence vào `.cache/evidence/`:
  ```bash
  node scripts/compare-theme.mjs --theme themes/_system/<slug> --url http://localhost:3100 --strict
  ```
- Ghi đủ từng section + trạng thái ẩn (kể cả `pdp-image-zoom`) vào `.cache/compare-progress.md`:
  `| Section/component | Group | Reference image | Desktop evidence | Mobile evidence | Measurements | Max deviation % | Status |`
  *(Ít nhất 3 số đo gồm `spacing=`, ảnh local tồn tại, lệch `<= 7%`, không `pending`.)*
- Tự soi screenshot cùng [ui-review-critic](../ui-review-critic/SKILL.md) (chống `[OBJECT OBJECT]`/`undefined`/`NaN`, CTA chìm, đóng hộp thừa).

### Bước 5 — Giám khảo thẩm mỹ độc lập (bắt buộc)
Lượt này chấm lại toàn bộ sau khi từng trang đã qua ở bước 3 (sửa chrome/CSS chung có thể làm hỏng trang đã đạt). So ảnh chỉ trả lời "giống hay không". Đẹp hay xấu do agent [theme-aesthetic-judge](../theme-aesthetic-judge/SKILL.md) quyết định:
```bash
node scripts/capture-theme-states.mjs themes/_system/<slug> --url http://localhost:3100 --mask-media
```
- Gọi agent mới (context sạch), chỉ đưa đường dẫn theme; không kể đã sửa gì, không gợi ý kết quả.
- Người build **cấm** viết hoặc sửa `verdict.json`. FAIL thì sửa theme, chụp lại, chấm lại; chụp lại làm verdict cũ hết hiệu lực.
- Script chụp mọi giao diện ẩn theo cả **rỗng** (khách mới) và **có dữ liệu** (giỏ có hàng, wishlist, đã xem): drawer/trang giỏ, checkout, account, search, overlay, popup, chat, filter/sort, size, zoom, hover. Theme có thêm giao diện ẩn mới thì thêm 1 dòng vào `states` trong script.
- State `MISSED` (theme có nhưng không chụp được) làm cổng FAIL; `absent` là theme không có giao diện đó, phải đối chiếu lại với reference.

### Bước 6 — Chốt cổng cứng & Duyệt ảnh
```bash
node scripts/check-theme.mjs themes/_system/<slug>
node bin/openc.mjs check themes/_system/<slug>
THEME_E2E_URL=http://localhost:3100 THEME_E2E_PRODUCT=<handle> THEME_E2E_SEARCH=<tu-khoa> node scripts/test-theme-w3c-e2e.mjs
```
- Yêu cầu: `check-theme.mjs` PASS (0 file giống skeleton, 0 setting trình bày, đủ contract + DNA + evidence + page-progress), `openc check` 7/7, E2E 11/11.
- Gửi ảnh full-page desktop + mobile cho người dùng duyệt **trước khi push/deploy**.
