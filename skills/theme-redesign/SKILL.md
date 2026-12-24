---
name: theme-redesign
description: Quy trình khép kín tạo theme mới trong openc-cli từ site mẫu (URL), ảnh thiết kế hoặc mô tả phong cách — fork templates/skeleton, thu thập ADN và ảnh từng section, seed dữ liệu dummy, code từng trang có cổng so sánh ảnh, giám khảo chấm, đóng gói demo, user nghiệm thu rồi phát hành. Chạy liền một mạch, chỉ dừng để user nghiệm thu.
---

# Theme Redesign — Theme Mới Từ Skeleton

`openc-cli` là nơi DUY NHẤT tạo và sửa theme. `web-base` chỉ nhận một chiều ở giai đoạn 7; không đọc, không sửa theme ở đó.

## Quy trình 8 giai đoạn (chạy liền, không hỏi giữa chừng)

| GĐ | Việc | Cổng tự qua |
|---|---|---|
| 0. Khởi tạo | đặt tên, fork skeleton, tạo `.cache/progress.json` | `openc check <theme-dir>` đạt |
| 1. Thu thập | ảnh, ADN, chuyển động của site mẫu | mỗi section có ảnh mẫu hoặc ghi rõ nguồn thay thế |
| 2. Seed dummy | dữ liệu theo ADN ở GĐ 1 | server mở mọi trang có dữ liệu; bộ rỗng mở được |
| 3. Code từng trang | token + phần dùng chung, rồi từng trang | so ảnh đạt mới sang trang sau |
| 4. Toàn theme | so lại, tinh chỉnh, giám khảo chấm | pass |
| 5. Đóng gói demo | dummy vào `demo/`, tải ảnh, bản VI | `theme-demo.ts validate` đạt |
| 6. Nghiệm thu | gửi user ảnh so sánh và link chạy thử | **user duyệt** |
| 7. Phát hành | commit, push, sync, deploy | tenant `<slug>-theme-demo` mở được |

**Luật chạy liền:**
- Đầu vào duy nhất cần hỏi (nếu thiếu): site mẫu hoặc phong cách. Ngoài ra tự quyết, ghi quyết định vào `progress.json`.
- `<theme-dir>/.cache/progress.json` ghi giai đoạn, từng trang, từng section, kết quả cổng, việc còn nợ. Mở phiên mới thì đọc file này và làm tiếp, không làm lại.
- Cổng trượt thì sửa rồi chạy lại. Tối đa 3 vòng cho một trang; vẫn trượt thì ghi vào `progress.json` (ảnh, lý do) và đi tiếp. Báo đủ các mục đó ở GĐ 6, không nói là đạt.
- Không commit, push, sync, deploy trước khi user duyệt ở GĐ 6.

Mọi ảnh chụp, ADN, tiến độ, file làm việc nằm trong `<theme-dir>/.cache/` (gitignored).

> [!IMPORTANT]
> **TRIẾT LÝ CỐT LÕI: "PURE DESIGN-TOKEN CSS-FIRST — TỰ DO SÁNG TẠO UI, BẢO TOÀN LÕI JS (CHỈ THÊM, CẤM BỚT)"**
> - **Viết thẳng `sections/*.liquid` + `assets/sections/<name>.css` thuần ngay từ đầu:** Không viết Tailwind utilities, không chạy `tailwind.js` runtime, không dùng `data-style`, không sinh biến rác `--tw-*`.
> - **Phân tầng CSS rõ ràng:** `tokens.css` (giá trị thang đo + 4 semantic gap tokens) $\rightarrow$ `base.css` (`:where()` reset thẻ thô + controls dùng chung + layout primitives `.container`, `.stack--*`, `.cluster`, `.grid-*`) $\rightarrow$ `assets/sections/<name>.css` (chỉ style riêng của từng section, **nạp riêng từng file** bằng `{{ 'sections/<name>.css' | asset_url | stylesheet_tag }}` ở dòng đầu section/snippet — **CẤM gộp thành `sections.css`**).
> - **Thành phần dùng chung = 1 định nghĩa duy nhất:** `.button`, `.icon-button`, `.badge`, `.field__input`, `<quantity-input>`, `.cart-qty`, `.choice-card`... chỉ được định nghĩa kiểu dáng trong `base.css`. Cần biến thể → thêm **modifier class dùng chung** vào `base.css` (`icon-button--overlay`, `button--overlay`, `badge--square`...). Section chỉ được đặt vị trí (margin/flex/grid/position/width) cho chúng. Cổng kiểm: `openc build <theme-dir> --check` (cổng `validate:shared` riêng chạy qua `openc check`).
- **Skeleton là nền duy nhất:** giữ nguyên **JS Core (`base-core.js`, `plugin-*.js`, `customer-chat.js`)**, toàn bộ `section.settings` / `section.blocks`, `data-*` và Custom Elements trong hợp đồng. Code ĐỦ mọi section và block, kể cả cái site mẫu không dùng tới. Markup và CSS viết từ ảnh mẫu, **không chép từ theme khác**.

---

## Giai Đoạn 0: Khởi Tạo

1. **Tên:** một từ tự đặt (vd `stride`, `atelier`), không chứa `&`, `and`, `và`, không lấy tên, thương hiệu hay tên miền của site mẫu. Kiểm trùng trong `themes/_system/` của openc-cli (chỉ ở đây).
2. **Fork:** `node scripts/create-skeleton-theme.mjs <slug>` → `themes/_system/<slug>`. Không sửa `templates/skeleton`, không sửa JS core; hiệu ứng riêng viết vào `assets/theme-custom.js` qua `window.ThemeBus`.
3. Tạo `.cache/progress.json`.

---

## Giai Đoạn 1: Thu Thập Từ Site Mẫu & Lập `Design DNA`

Site mẫu là nguồn chính; Refero chỉ bù chỗ site mẫu không có; không có site mẫu thì dùng Refero (skill `refero-design`).

**Phải chụp** (desktop `1280x900` và mobile `390x844`, lưu `.cache/ref/<trang>/`):
- mọi trang của theme: index, collection, product, cart, search, checkout, blog, article, page, account;
- mọi phần ẩn: menu, drawer, popup, modal, accordion, tab, quick view, lightbox, sticky bar;
- trạng thái rỗng (giỏ trống, tìm không ra, danh mục trống) và trạng thái có dữ liệu;
- chuyển động: ghi trigger, thuộc tính, thời lượng, easing đọc từ computed style vào `design_dna.md`.

Trang bị chặn hoặc cần đăng nhập thì ghi vào `progress.json` và lấy Refero thay, không dừng.

Phân nhánh theo loại đầu vào của người dùng và **bắt buộc ghi ra file nháp thiết kế tại `<theme-dir>/.cache/design_dna.md`** trước khi sửa bất kỳ `.liquid` hay `.css` nào:

### Nhánh A — Đầu vào là URL Web mẫu
1. Mở URL bằng Chrome thật (`chrome-devtools-plugin` hoặc `puppeteer`) ở cả **Desktop (`1280x900`)** và **Mobile (`390x844`)**.
2. Chụp ảnh full-page + đọc computed styles thực tế để trích:
   - **Color System (60-30-10):** Canvas nền chính, surface phụ, màu chữ chính/phụ, màu accent thương hiệu, độ mờ hairline border.
   - **Typography:** Cặp font Heading/Body (chọn font Google Fonts / `.woff2` open-source khớp vibe), scale heading/body, tracking, `line-height`, viết hoa hay thường cho kicker/CTA.
   - **Geometry & Rhythm:** `surface_radius` (`sharp` `0px` / `soft` / `rounded`), `button_shape` (`pill` / `rounded` / `sharp`), có đóng viền hay Borderless Editorial, bảng 4 cấp khoảng cách (`--gap-micro`, `--gap-component`, `--gap-block`, `--gap-section`).
   - **Layout Blueprint từng vùng:** Kiểu Header (sticky transparent / logo giữa / 2 tầng / drawer), Hero (editorial overlay / split 50-50 / lookbook video), `product-card` (tỉ lệ `4:5` / `3:4` / `1:1`, vị trí badge & nút Quick Add, metadata), thứ tự section trang chủ, bố cục PDP & Collection.
3. **CẤM** copy DOM hoặc class BEM từ web nguồn. Chỉ trích **Design DNA** và cấu trúc thị giác.

### Nhánh B — Đầu vào là Ảnh Thiết Kế / Screenshot
1. Đọc kỹ ảnh đầu vào bằng thị giác, bóc tách đủ: bảng màu hex 60-30-10, cặp font tương đương, mật độ chữ/khoảng thở, kiểu bo góc/viền/shadow, cấu trúc cột lưới Desktop & Mobile, và các section hiện diện trong ảnh.
2. Chuẩn hóa thành bản `.cache/design_dna.md` gồm thông số cụ thể để toàn bộ Subagent nhìn chung 1 nguồn chuẩn.

### Nhánh C — Đầu vào là Mô Tả Phong Cách (Prompt Style)
1. **Tra cứu thư viện UI offline tích hợp sẵn trong `openc-cli` (KHÔNG đoán mò token/bố cục):**
   ```bash
   openc ui search "<ngành hàng hoặc phong cách, vd: luxury jewelry editorial>" --json
   # Hoặc bật trình duyệt tra cứu trực quan offline tại cổng 3101:
   openc ui serve --port 3101
   ```
   Lệnh trả đồng thời **Visual Styles + UI Components + Catalog References (Qiaomu)** và **bảng màu, cặp font, landing pattern, motion rules (UIUX CSV BM25)**.
2. Kích hoạt tư duy từ 👉 **[theme-design-craft](../theme-design-craft/SKILL.md)** + 👉 **[design-taste-frontend](../design-taste-frontend/SKILL.md)**:
   - Nhịp điệu 1 section / 1 màn hình, lề đồng đều, ảnh thật / UI thật, chống chữ sáo rỗng AI-slop, chống card lồng card, tối đa 1 Hero entrance + 1–2 khoảnh khắc đắt giá.
   - **Ranh giới bắt buộc:** Chỉ lấy tư duy bố cục & copy từ `design-taste-frontend` — **CẤM** dùng Tailwind/React/màu cứng; shader/3D chỉ dùng cho tech/game/software. Mọi giá trị quy đổi 100% thành token trong `tokens.css` & `base.css`.
3. Định nghĩa rõ tỷ lệ khung ảnh card, cặp font Google Fonts, bố cục từng section trong `.cache/design_dna.md`.

---

## Giai Đoạn 2: Seed Dữ Liệu Dummy

Seed TRƯỚC khi code để trang nào cũng có dữ liệu để so.

```bash
node scripts/fetch-dummy-data.mjs <slug> --category <nhóm hợp ngành site mẫu> --limit <số sản phẩm>
openc serve themes/_system/<slug> --data themes/_system/<slug>/.cache/dummy --port 3100
openc serve themes/_system/<slug> --data themes/_system/<slug>/.cache/empty --port 3101
```

- Fork skeleton đã có `demo/` thì script dùng ngay; chưa có thì tạo `demo/` tối thiểu (manifest, menu, trang) trước.
- Chỉnh `.cache/dummy` cho khớp ADN: danh mục, số sản phẩm mỗi lưới, tỉ lệ ảnh, độ dài tên, có hết hàng và giảm giá.
- Cổng 3100 là trạng thái có dữ liệu, 3101 là trạng thái rỗng.

**Danh sách dữ liệu seed bắt buộc** (script dummy chỉ sinh sản phẩm, danh mục sản phẩm và review; phần còn lại tự viết trong `demo/content/`, số lượng theo lưới của site mẫu):

| Dữ liệu | File | Tối thiểu |
|---|---|---|
| Sản phẩm: ảnh, giá, giảm giá, biến thể, hết hàng | `products.json` | đủ hai trang phân trang |
| Danh mục sản phẩm (có danh mục con, ảnh bìa, mô tả) | `categories.json` `type: product` | mọi danh mục mà menu và section trỏ tới |
| Review | `records/product_reviews.json` | vài sản phẩm có, vài sản phẩm không |
| Danh mục bài viết | `categories.json` `type: post` | 2 |
| Taxonomy riêng của ngành (khoá học: giảng viên; tour: điểm đến), chỉ khi trang chi tiết cần | `taxonomies.json`, `categories.json` `type: <slug>`, `taxonomies` trong `products.json` | mỗi mục mở được `/<slug>/<mục>` |
| Bài viết: ảnh bìa, tóm tắt, thân bài dài | `posts.json` | 6 |
| Trang tĩnh: about, contact, faq, chính sách vận chuyển, đổi trả, bảo mật, điều khoản | `pages.json` | mọi link trong header và footer |
| Menu chính (có cấp con), menu footer | `records/menus.json` | không link nào ra 404 |
| Tên shop, tiền tệ | `options.json` | |
| Ảnh cho hero, banner, ô danh mục | `theme-overrides.json`, `media/` | mọi setting ảnh trong `templates/*.json` |
| Bản tiếng Việt của tất cả phần trên | `i18n/vi.json`, `locales/vi.json` | `validate` không báo thiếu |

Taxonomy: theme đọc `product.taxonomies['<slug>']` và `article.taxonomies['<slug>']` (mỗi mục có `title`, `handle`, `url`). Route `/<slug>/<mục>` dùng `templates/<slug>.json`, không có thì sản phẩm dùng `collection`, bài viết dùng `category` rồi `blog`; theme bắt buộc có `collection.json` và `blog.json`. Liquid không liệt kê được mọi mục của taxonomy riêng, lưới ở trang chủ vẫn dùng collection hoặc menu.

**Khai báo theme (hook pre-commit chặn nếu thiếu).** Trong `config/settings_schema.json`, nhóm `theme_info` phải có `theme_name`, `theme_category`, `theme_version`, `theme_author`, `theme_description` (viết riêng cho theme, không giữ câu của skeleton). `theme_category` chọn một trong: Automotive, Beauty, Education, Electronics, Fashion, Food & Grocery, Footwear, Furniture & Decor, Jewelry, Sports & Outdoors, Travel. Slug là tên folder. Trang chủ xong thì chụp `screenshot.png` (full page, web-base hiện ở trang chọn theme) và commit cùng theme:

```bash
node scripts/capture-theme-screenshots.mjs <slug>
```

Chụp lại khi trang chủ đổi.

Cổng GĐ 2: mở từng link trong menu và footer, không link nào 404, không lưới nào trống.

---

## Giai Đoạn 3: Code Từng Trang

Làm tuần tự: token và phần dùng chung trước, rồi index → collection → product → cart → checkout → trang còn lại. Mỗi trang: liệt kê đủ section vào `progress.json`, code theo ảnh mẫu, rồi chạy cổng:

```bash
openc check themes/_system/<slug>
node scripts/compare-theme.mjs --ref .cache/ref/<trang>/<ảnh>.png --build <ảnh build>.png
node scripts/compare-theme.mjs --theme themes/_system/<slug> --url http://localhost:3100 --group <trang>
```

So ảnh xét bố cục, không xét chữ và ảnh sản phẩm. Đạt mới sang trang sau.

### 3a. Nền dùng chung (làm trước trang đầu tiên)

**Coordinator tự thực hiện trọn vẹn Giai đoạn 2 TRƯỚC KHI gọi Subagent**, để mọi Subagent ở Giai đoạn 3 đều kế thừa đúng 1 hệ Design System CSS thuần thống nhất:

1. **Cập nhật Global Config (`config/`):**
   - `config/settings_schema.json`: cập nhật `"theme_name"` / description trong `theme_info`, giữ nguyên toàn bộ cấu trúc global settings hợp đồng (`pagination_mode`, `lazy_load_steps`, `card_image_ratio`, `card_image_fit`...).
   - `config/settings_data.json`: đổ đúng bảng màu `color_schemes` + fallback tokens, `type_header_font` / `type_body_font`, `surface_radius`, `button_shape`, `card_image_ratio`, `card_image_fit`, `motion_preset`, `pagination_mode`, `lazy_load_steps`.
   - **Màu do theme tự khai báo qua settings schema, KHÔNG sửa engine (`themeSettings.ts` dùng chung cho mọi theme; openc-cli vendor lại trong `src/theme-dev/settings.ts`).** `color_schemes` dùng đủ **9 key** engine đã hỗ trợ: `background`, `surface`, `text`, `text_secondary`, `primary`, `primary_fg`, `border`, `button`, `button_label` (trong cả `settings_schema.json` lẫn `settings_data.json`). Khai báo trực tiếp các màu phụ (`surface`, `text_secondary`, `primary`, `primary_fg`, `border`) trong scheme thay vì suy ra bằng `color-mix()` từ `text`/`background` — bản web-base cũ ghi sai là "chỉ 4 key". Quy tắc scheme: scheme 1–2 bám màu Global; scheme 2 giữ nền/bề mặt riêng; scheme 3+ giữ màu riêng. Cấm thêm key tùy biến vào scheme nếu engine không truyền qua.
2. **Nối Font & Khóa Thang Đo (`layout/theme.liquid`, `assets/tokens.css`, `snippets/theme-variables.liquid`):**
   - Nạp font mới trong `layout/theme.liquid` và ánh xạ vào `--font-heading-family` / `--font-body-family` trong `snippets/theme-variables.liquid`.
   - Trong `assets/tokens.css`: giữ đủ biến chuẩn (`--color-*`, `--space-0-5`..`--space-32`, `--font-size-*`, `--line-height-*`, `--tracking-*`, `--radius-*`, `--control-height-*`, `--container-*`, `--duration-*`, `--ease-*`) và **khai báo đủ 4 Semantic Spacing Tokens + `--page-gutter`** khớp thang 4 cấp:
     ```css
     --gap-micro: var(--space-2);       /* 8px: icon-label, giá-giá cũ */
     --gap-component: var(--space-3-5); /* 14px: label-input, heading-text-form */
     --gap-block: var(--space-6);       /* 24px: giữa cards, cột grid, cụm form */
     --gap-section: var(--space-14);    /* 56px mobile / var(--space-20) desktop */
     --page-gutter: var(--space-4);     /* lề ngang mobile >= 16px */
     ```
3. **Chuẩn hóa `assets/base.css` (Reset an toàn + Controls + Layout Primitives):**
   - **Reset thẻ thô bọc `:where(...)` `(0,0,0)`** để không bao giờ đè class section hay modifier:
     - `:where(h1, h2, h3, h4, h5, h6, p) { margin: 0; }`
     - `:where(input[type="text"], input[type="email"], input[type="tel"], input[type="number"], input[type="password"], input[type="search"], input[type="url"], select, textarea) { ... }`
   - **Tùy biến Controls dùng chung** (`.button` + `--sm`/`--lg`/`--outline`/`--ghost`/`--full`, `.icon-button`, `.field` / `.field__label`, `.field__input` với `.field__input.field__input--sm` & `--lg`, `<ui-select>`, `<quantity-input>`, `.cart-qty`, `.cart-remove`, `.file-dropzone`, `.choice-card`, `.filter-popover`, `.badge`, `.card`, `.accordion__summary`, `details[open] > summary > .icon`, `.h1`–`.h6`, `.eyebrow`, `.rte`) theo đúng `surface_radius`, hairline border, typography của `.cache/design_dna.md`.
   - **Cung cấp sẵn Layout Primitives trong `base.css`** để Subagents dùng trực tiếp trong Liquid mà không phải viết lại flexbox/grid boilerplate:
     - `.container` (`margin-inline: auto; max-width: var(--container-max-width); padding-inline: var(--page-gutter);`), `.section-pad`
     - `.stack`, `.stack--micro`, `.stack--component`, `.stack--block` (`display: flex; flex-direction: column; gap: ...`)
     - `.cluster` (`display: flex; flex-wrap: wrap; align-items: center; gap: var(--gap-micro)`)
     - `.grid-2`, `.grid-3`, `.grid-4`
     - `.tabular-nums`, `.sr-only`, `.hidden` (`!important`)
   - **Biến thể dùng chung nằm trong `base.css`, không nằm trong section:** đặt sẵn các modifier mà nhiều section sẽ cần — `icon-button--{xs,sm,lg,outline,secondary,primary,ink,muted,bare,solid,overlay}`, `button--{sm,lg,outline,ghost,full,overlay,overlay-ghost,muted,attached}`, `badge--{sm,lg,primary,success,warning,danger}` + `a.badge:hover`, `field__input--{sm,lg}`, stepper `quantity-input`/`.cart-qty` (một bộ viền + padding duy nhất cho PDP/quick view/sticky cart/cart drawer/cart page). Cần kiểu mới ở giai đoạn sau → **thêm modifier vào `base.css`** rồi gọi trong Liquid, không viết `border/background/color/height/padding` cho các class này trong CSS section.
   - **Hiệu ứng dùng chung trong `base.css`:** banner scroll-in (`[data-banner-media]` zoom 1.08→1, `[data-banner-content] > *` stagger) và drawer stagger (`.drawer[data-open="true"] .drawer__panel > *`), đều tôn trọng `data-scroll-reveal`, preset `minimal`, `prefers-reduced-motion` và `data-reveal-override="none"`. Section chỉ cần gắn `data-banner-media` / `data-banner-content`.
   - **Bắt buộc:** Zero Magic Numbers trong `base.css` (100% giá trị qua `var(--*)` hoặc `calc()` từ biến).
4. **Định hình trước `snippets/product-card.liquid` + `assets/sections/snippet-product-card.css`:**
   - Viết HTML semantic (`card__*` + controls trong `base.css`) kèm file CSS thuần `assets/sections/snippet-product-card.css` theo đúng DNA (tỷ lệ ảnh, Quick Add, badge, giá `tabular-nums`, min-height chống nhấp nhô), đồng thời **giữ nguyên 100% hooks trong `section-contracts.json`**: `data-product-card`, `data-card-media`, `data-card-quick`, `data-quick-view-trigger`, `data-quick-view-url`, `data-quick-add`, `data-card-rating`, `data-media-secondary`.

---

### 3b. Code section (chỉ chia subagent trong phạm vi MỘT trang)

Bảng nhóm dưới đây dùng để phân quyền sở hữu file, không phải để làm mọi trang cùng lúc.

Để tăng tốc độ mà **không đè file lẫn nhau**, Coordinator đọc `.cache/design_dna.md` + `section-contracts.json`, áp dụng nguyên tắc điều phối gọn token từ 👉 **[cavecrew](../cavecrew/SKILL.md)** & **[caveman](../caveman/SKILL.md)** (mỗi Subagent báo cáo ngắn gọn theo bullet kỹ thuật, tránh tràn context), phân chia rạch ròi theo **4 nhóm không chồng chéo** (mỗi nhóm sở hữu độc quyền cả **file `.liquid`** lẫn **file `assets/sections/<name>.css` tương ứng**), rồi gọi **`invoke_subagent` song song trong cùng 1 lượt**.

> [!TIP]
> **Motion nâng cao với GSAP (`gsap-core`, `gsap-scrolltrigger`, `gsap-timeline`, `gsap-performance`):**
> Nếu `design_dna.md` yêu cầu Hero choreography, scroll-pinning hoặc parallax mượt 60fps:
> - Đọc thêm 👉 **[gsap-core](../gsap-core/SKILL.md)**, **[gsap-scrolltrigger](../gsap-scrolltrigger/SKILL.md)** và **[gsap-performance](../gsap-performance/SKILL.md)**.
> - Chỉ animate `transform` / `opacity`, bọc trong `gsap.matchMedia()` để tôn trọng `prefers-reduced-motion` và tách desktop/mobile.
> - Viết toàn bộ code GSAP trong `assets/theme-custom.js` (hook qua `data-*` và re-init trên sự kiện `shopify:section:load`), **TUYỆT ĐỐI KHÔNG** sửa `assets/base-core.js` hay `assets/plugin-*.js`.

### Phân công 4 Nhóm Subagent Song Song

| Nhóm Subagent | File `.liquid` & `assets/sections/*.css` sở hữu độc quyền | Trọng tâm Redesign | Hooks & Contracts Bắt Buộc Giữ |
| :--- | :--- | :--- | :--- |
| **SA-1: Chrome & Điều hướng** | `sections/header.liquid` + `header.css`<br>`snippets/header-nav.liquid` + `snippet-header-nav.css`<br>`snippets/header-drawer.liquid` + `snippet-header-drawer.css`<br>`snippets/header-minimal.liquid` + `snippet-header-minimal.css`<br>`sections/footer.liquid` + `footer.css`<br>`sections/announcement-bar.liquid` + `announcement-bar.css` | Dựng lại bố cục Header (logo trái/giữa, 1 tầng/2 tầng, dropdown/mega panel), Announcement bar, và bố cục cột/newsletter Footer theo đúng DNA mới. | `data-header-root`, `data-sticky-header`, `data-header-nav`, `data-header-menu*`, `data-drawer-open`, `data-modal-open`, `data-cart-count`, `data-nav-drawer`, `data-overlay*`, `data-locale-select`, `data-cookie-consent-reopen`, `storefront-form`. |
| **SA-2: Trang chủ & Sections Marketing** | `sections/hero-banner.liquid` + `hero-banner.css`<br>`sections/slideshow.liquid` + `slideshow.css`<br>`snippets/hero-slide.liquid` + `snippet-hero-slide.css`<br>`sections/featured-collection.liquid` + `featured-collection.css`<br>`sections/collection-list.liquid` + `collection-list.css`<br>`sections/image-with-text.liquid` + `image-with-text.css`<br>`sections/rich-text.liquid` + `rich-text.css`<br>`sections/multicolumn.liquid` + `multicolumn.css`<br>`sections/video.liquid` + `video.css`<br>`sections/newsletter.liquid` + `newsletter.css`<br>`sections/collapsible-content.liquid` + `collapsible-content.css`<br>`sections/contact-form.liquid` + `contact-form.css` | Viết lại HTML semantic + CSS thuần riêng của từng section (split hero, editorial grid, spacing 4 cấp `--gap-*`, surface shift xen kẽ, typography scale, motion overrides). Có thể thêm section/snippet mới và file `.css` tương ứng nếu mẫu yêu cầu. | `ui-slider`, `data-slider-*`, `data-reveal*`, `data-*-hover-override`, `data-banner`, `data-banner-media`, `storefront-form`, `data-form-status`, `{% render 'product-card' %}`. |
| **SA-3: Sản phẩm & Khám phá (PDP & Listing)** | `sections/main-collection.liquid` + `main-collection.css`<br>`sections/main-products-list.liquid` + `main-products-list.css`<br>`sections/main-list-collections.liquid` + `main-list-collections.css`<br>`sections/main-search.liquid` + `main-search.css`<br>`sections/main-product.liquid` + `main-product.css`<br>`sections/product-details.liquid` + `product-details.css`<br>`sections/product-reviews.liquid` + `product-reviews.css`<br>`sections/related-products.liquid` + `related-products.css`<br>`sections/quick-view.liquid` + `quick-view.css`<br>`sections/sticky-cart.liquid` + `sticky-cart.css`<br>`snippets/pagination.liquid` + `snippet-pagination.css` | Viết lại bố cục Gallery PDP (2 cột editorial ảnh dọc / slider / thumbs), Buy-box, thanh Filter Collection, Review cards & Related Products bằng Pure CSS + primitives `base.css`. | `collection-facets`, `data-sort-select`, `data-filter-*`, `data-price-*`, `data-paginated-grid`, `pagination`, `<template data-lazy-batch-items>`, `product-gallery`, `variant-picker`, `quantity-input`, `product-form`, `stock-notify`, `product-reviews`, `product-tabs`, `data-sticky-cart*`, `data-review-*`, `data-pdp-*`, `data-wishlist-toggle`. |
| **SA-4: Cart, Checkout & Overlays** | `sections/cart-drawer.liquid` + `cart-drawer.css`<br>`sections/main-cart.liquid` + `main-cart.css`<br>`sections/main-checkout.liquid` + `main-checkout.css`<br>`sections/main-order-confirmation.liquid` + `main-order-confirmation.css`<br>`sections/search-drawer.liquid` + `search-drawer.css`<br>`sections/predictive-search.liquid` + `predictive-search.css`<br>`sections/newsletter-popup.liquid` + `newsletter-popup.css`<br>`sections/cookie-consent.liquid` + `cookie-consent.css`<br>`sections/floating-contact.liquid` + `floating-contact.css` | Tinh chỉnh lại bố cục HTML + CSS thuần cho drawers, checkout summary, search spotlight, cookie banner, launcher chat đồng bộ DNA mới mà không đụng logic JS. | `data-cart-*`, `data-shipping-*`, `template[data-cart-icons]`, `checkout-flow`, `data-checkout-*`, `data-fulfillment-options`, `data-payment-methods`, `predictive-search`, `newsletter-popup`, `cookie-consent`, `floating-contact`, `customer-chat` toàn bộ hooks trong `section-contracts.json`. |

> [!NOTE]
> **Giới hạn preview openc-cli với SA-4:** `main-checkout` / `main-order-confirmation` chỉ render template với giỏ mock (không có thanh toán / tạo đơn thật); `main-customer-login` / `main-customer-account` / `main-customer-order` không có route trong `openc serve` — các flow checkout / tài khoản phải kiểm tra trên server web-base thật.

> [!NOTE]
> **Nhóm trang tiện ích (`main-customer-login`, `main-customer-account`, `main-customer-order`, `main-blog`, `main-article`, `main-page`, `main-404`, `main-password`, `related-posts`, `snippets/product-zoom-modal`, `templates/article-locked`, `templates/gift_card`, `templates/landing`):** Mặc định chuyển dần hoặc rà sạch mọi utility Tailwind cũ thành CSS thuần (trong `assets/sections/*.css` hoặc `base.css`). Nếu Design DNA chỉnh bố cục blog/tài khoản/article-locked/gift-card, gán luôn file `.liquid` + `.css` tương ứng cho 1 Subagent sở hữu độc quyền.

### Luật Bắt Buộc Ghi Trong Prompt Cho Mọi Subagent
Khi `invoke_subagent`, Coordinator **BẮT BUỘC** nhúng đủ 7 luật sau vào prompt của từng Subagent:
1. **Đọc `<theme-dir>/.cache/design_dna.md`, `section-contracts.json`, `assets/tokens.css` và `assets/base.css` trước khi sửa.**
2. **Bảo toàn Lõi (Chỉ được thêm, Cấm bớt — JS Core & `data-*` Attributes):** Giữ nguyên vẹn `assets/base-core.js`, `assets/plugin-*.js`, `assets/customer-chat.js` và 100% Custom Elements, `data-*` attributes (`requiredElements`, `requiredDataAttrs`, `requiredVariables`) dù có đảo vị trí DOM. Muốn thêm hành vi mới thì **viết thêm** vào `assets/theme-custom.js` và gắn `data-*` mới (cấm xóa/đổi tên hook cũ). Giữ đủ case `is_gift`, `compare_at_price`, `available == false`, Onboarding `blank` vs Empty State `0` kết quả.
3. **100% Semantic Liquid + `assets/sections/<name>.css` thuần (ZERO Tailwind, ZERO `data-style`, ZERO `--tw-*`):**
   - Đặt class BEM `<section>__<element>` (KHÔNG bắt buộc prefix theme; theme cũ giữ prefix hiện có như `sy-`, `imp-`) kết hợp primitives dùng chung từ `base.css` (`.container`, `.section-pad`, `.stack--*`, `.cluster`, `.grid-*`, `.button`, `.field__input`, `.badge`, `.card`...).
   - **TUYỆT ĐỐI CẤM** gõ bất kỳ class Tailwind nào (`flex`, `grid`, `px-*`, `py-*`, `mt-*`, `mb-*`, `space-y-*`, `text-sm`, `text-4xl`, `sm:*`, `md:*`, `lg:*`...), kể cả trên thẻ động `<{{ s_heading_tag }}>` và trong `templates/*.liquid`.
   - **Cấm** dùng `data-style`, **cấm** inline `style="..."` trang trí tĩnh, và **cấm** mọi biến `--tw-*` trong CSS.
   - Quy ước tên file CSS: section `sections/<name>.liquid` đi cặp với `assets/sections/<name>.css`; snippet `snippets/<name>.liquid` đi cặp với `assets/sections/snippet-<name>.css`. **Dòng đầu tiên** của mỗi file `.liquid` phải là `{{ 'sections/<name>.css' | asset_url | stylesheet_tag }}` (snippet: `sections/snippet-<name>.css`).
   - **Thành phần dùng chung (button, icon-button, badge, field, stepper, choice-card, cart-remove...):** gọi class chung + modifier của `base.css`; **CẤM** trong CSS section viết `border`, `background`, `color`, `height`, `padding`, `font-*`, `box-shadow`, `opacity`, `transition` lên các class đó (kể cả qua class riêng của section gắn trên cùng phần tử). Cần biến thể mới → báo Coordinator thêm modifier vào `base.css`. CSS section chỉ được đặt vị trí. Tránh định nghĩa cùng một kiểu (ví dụ nút overlay) ở hai section.
   - **Hotspot/điểm đánh dấu trên ảnh:** dùng setting `{"type":"image_point","id":"top","x_id":"left","image_id":"image"}` (mobile: thêm `image_fallback_id`) để admin kéo thả vị trí; xuất ra CSS var `--hotspot-x/--hotspot-y`, không dùng range/number tự chế.
   - **Transparent header trên hero:** đặt `"header_variant": "transparent"` trong `templates/index.json`; CSS chỉ chỉnh màu chữ/icon qua selector ngữ cảnh `[data-header-root]:not([data-scrolled])` trong `header.css`.
4. **Zero Magic Numbers & Spacing Đúng Thang Đo (4 Bẫy CSS Bắt Buộc Tránh):**
   - Mọi `padding`, `margin`, `gap`, `font-size`, `font-weight`, `line-height`, `letter-spacing`, `border-radius`, `width`/`height` cố định, màu sắc, `opacity`, `transition` bắt buộc dùng Design Tokens (`var(--gap-*)`, `var(--space-*)`, `var(--font-*)`, `var(--color-*)`, `var(--control-*)`, `var(--radius-*)`, `var(--border-hairline)`...).
   - **Container-Driven Spacing (`flex-direction: column; gap`):** Luôn dùng `display: flex; flex-direction: column; gap: var(--gap-*)` (hoặc `.stack--*`) thay cho `space-y-*` / margin stacking; **CẤM viết `:where(... > :not(:last-child))`**. Riêng khối nội dung tự do (`.rte` / mô tả dài) dùng `& > :not(:last-child) { margin-block-end: var(--gap-component); }`.
   - **Ngoại lệ `<fieldset>` + `<legend>`:** Trình duyệt bỏ qua `gap` trên `<legend>`. Mọi `<fieldset>` dùng `gap` **bắt buộc** thêm `& > legend { margin-bottom: var(--space-*); }`.
   - **Input Mobile & Responsive Row:** Không đặt `flex: 1;` lên `<input>` ở trạng thái mặc định `flex-direction: column` (chỉ bật `flex: 1; width: auto;` trong `@media` xếp hàng ngang; mobile giữ `width: 100%;`), đảm bảo chiều cao input tương xứng với nút bấm cạnh nó.
   - **Accordion Chevron:** Quy tắc xoay icon chỉ nhắm chevron con trực tiếp (`details[open] > summary > .icon`), không xoay nhầm icon trang trí lồng trong label.
5. **Tự do Sáng tạo Layout & Mở rộng Schema ("Chỉ được thêm, Cấm bớt"):**
   - Giữ nguyên mọi `section.settings` & `section.blocks` sẵn có và đảm bảo chúng có tác dụng thật trên markup/CSS mới (qua class modifier hoặc `data-*` attribute). Chỉ được cập nhật `default` hoặc thêm mới.
   - Zero dead schema settings; **không** tự bọc `<section>` hay `#os-section-{{ section.id }}` bên trong `sections/*.liquid`; giữ đủ `color_scheme` + wrapper `color-{{ scheme }}` + header `"Motion & Effects"` + `reveal` + hover overrides.
6. **Tuân thủ Engine Web-Base:** Zero inline `<svg>` (`{% icon '<name>' %}` trong `assets/icons/`, cấm `shopping-bag`), **cấm ngoặc đơn `(...)` trong `{% if / elsif / unless %}`**, bắt buộc `| escape` cho biến text/URL/attr (trừ `richtext`/JSON `| json`), viết text UI **tiếng Anh tự nhiên** (chuẩn Lingui, cấm tiếng Việt cứng).
7. **Tự kiểm định trước bàn giao:** Trên nhóm file sở hữu, Subagent chạy ngay:
   ```bash
   openc build <theme-dir> --check
   # Các cổng web-base validateThemeCss / validateThemeLiquid / validate:shared không có
   # trong openc-cli; lỗi cú pháp Liquid/JS lộ ra khi render qua openc serve —
   # kiểm tra thêm bằng mắt trên http://localhost:3100.
   ```
   Báo cáo lại ngay nếu cần thêm icon SVG hoặc thêm section/block để Coordinator cập nhật `section-contracts.json` & `templates/*.json`.

---

## Giai Đoạn 4: Toàn Theme

Ngay khi tất cả Subagents hoàn tất:

1. **Lắp ráp cấu trúc trang (`templates/*.json`, `sections/*-group.json`) & rà `templates/*.liquid`:**
   - Cập nhật `templates/index.json`, `sections/header-group.json`, `sections/footer-group.json`, `sections/overlay-group.json` và các template con khớp 100% với `{% schema %}` mới.
   - Rà nhanh `templates/*.liquid` (`article-locked.liquid`, `gift_card.liquid`, `landing.liquid`) và các thẻ động `<{{ ... }}>` để chắc chắn không sót Tailwind class hay link tới `tailwind.js`.
2. **Nối CSS theo từng section (KHÔNG bundle):**
   ```bash
   # Đã port sang openc-cli scripts/inject-section-css-links.mjs — chạy:
   # node scripts/inject-section-css-links.mjs <theme-dir>
   # (hoặc tự kiểm tra mỗi section/snippet có đúng 1 dòng stylesheet_tag ở đầu file):
   grep -L "stylesheet_tag" <theme-dir>/sections/*.liquid <theme-dir>/snippets/*.liquid
   ```
   Mỗi section/snippet có file CSS cặp phải có đúng 1 dòng `stylesheet_tag` ở đầu file. Không tạo `assets/sections.css`.
3. **Tầng 1 — Static, Contract, Pure-CSS, Redesign Guards & Caveman Diff Review (Bắt buộc exit `0` toàn bộ):**
   ```bash
   openc check <theme-dir>
   openc build <theme-dir> --check
   ```
   - `openc check` tự kiểm luôn hex màu cứng trong `assets/sections/*.css` và cảnh báo GSAP thiếu `gsap.matchMedia()` / `shopify:section:load`.
   - Trước khi chuyển sang chụp Chrome thật, chạy rà soát nhanh theo chuẩn 👉 **[caveman-review](../caveman-review/SKILL.md)** (1 dòng/lỗi: `file:line | lỗi | cách sửa`).
   *(Đồng thời kiểm tra bằng tìm kiếm toàn cục chắc chắn **0** class Tailwind còn sót ở `<{{ ... }}>` hoặc `templates/*.liquid`, **0** biến `--tw-*` trong `assets/sections/*.css`, và **không** có `assets/sections.css` / `stylesheet_tag` của nó trong layout.)*
4. **Tầng 2 — Chrome E2E Regression Suite trên giao diện mới (`11/11` PASS):**
   ```bash
   openc serve <theme-dir> --port 3100
   # Suite E2E scripts/test-theme-w3c-e2e.mjs đã port sang openc-cli — chạy với
   # THEME_E2E_URL=http://localhost:3100 (xem header file: các case checkout/account
   # không có trên mock nên sẽ fail — kiểm tra checkout/account trên server web-base thật),
   # hoặc kiểm thử khói bằng Playwright/Chromium trực tiếp trên http://localhost:3100.
   ```
   - Mọi fail từ `T1`–`T11` sửa trực tiếp trong `assets/sections/*.css` / `assets/base.css` (hoặc cấu trúc Liquid giữ nguyên `data-*` hook), rồi chạy lại `openc check <theme-dir>`.

---

### Cổng thẩm mỹ bắt buộc (mỗi trang ở GĐ 3, và toàn theme ở GĐ 4)
Xong trang nào chụp và chấm ngay trang đó bằng [theme-aesthetic-judge](../theme-aesthetic-judge/SKILL.md) (`capture-theme-states.mjs --page <page>`, agent context sạch, rồi `check-theme.mjs --group <page>`). FAIL thì chưa được sang trang khác. Trước khi bàn giao chấm lại toàn bộ không `--page`.

### Kiểm định thị giác và spacing đa trang (`ui-review-critic`)

> [!IMPORTANT]
> **LUẬT SẮT HẬU CHUYỂN ĐỔI:** Mọi tinh chỉnh giao diện (spacing, font-size, grid, alignment, responsive, màu sắc, hover...) **BẮT BUỘC sửa trực tiếp trong file CSS thuần** (`assets/sections/<name>.css` hoặc `assets/base.css`; thành phần dùng chung thì sửa modifier ở `base.css`), **TUYỆT ĐỐI CẤM** đưa Tailwind vào `.liquid`.

1. **Chạy Live Chrome DOM Spacing Audit đa trang (Mobile `390x844` + Desktop `1280x900`):**
   ```bash
   openc serve <theme-dir> --port 3100
   # Script audit:theme-spacing thuộc web-base — chạy từ bản checkout web-base với
   # --theme <theme-dir> --url http://localhost:3100, hoặc dùng Playwright/Chromium
   # tự đo DOM spacing trên http://localhost:3100 (Desktop 1280x900 + Mobile 390x844).
   ```
2. **Chụp màn hình thực tế** ở cả Desktop (`1280x900`) và Mobile (`390x844`) cho: Trang chủ `/` (full-page), `/collections/all`, PDP có nhiều biến thể `/product/...` (mở cả accordion tabs), `#CartDrawer`, `#QuickViewModal`, `/checkout` (chỉ render template với giỏ mock — không có flow thanh toán thật). `/account/login` và các trang tài khoản KHÔNG có route trong openc-cli — kiểm tra trên server web-base thật.
3. **Đánh giá bằng 7 Trụ cột của 👉 [ui-review-critic](../ui-review-critic/SKILL.md):**
   - Độ khớp với Design DNA & khác biệt rõ rệt so với skeleton.
   - Căn trục, chống nhấp nhô card, nhịp điệu khoảng thở 4 cấp, bo góc lồng nhau, hairline border / anti box-in-box, `tabular-nums`, lề mobile $\ge 16\text{px}$.
   - **Tương phản scheme tối:** footer/overlay đọc được chữ phụ, placeholder, bản quyền (kiểm computed color, không chỉ nhìn).
   - **Một thành phần = một kiểu:** stepper, nút đóng, mũi tên, badge giống nhau ở PDP, drawer, quick view, trang giỏ.
   - **Hiệu ứng:** mọi banner/section có zoom + chữ hiện lần lượt khi cuộn tới; drawer/panel/accordion có hiệu ứng khi mở; không phần tử nào kẹt `opacity: 0` (đo sau khi cuộn chậm; nhớ pane trình duyệt ẩn sẽ làm animation/IntersectionObserver chạy chậm).
   - **Không để chữ "No image" dưới nhãn:** placeholder SVG phải ẩn caption (`svg[class*="placeholder"] text`).
4. Nếu có điểm nào chưa đạt $\rightarrow$ sửa trực tiếp CSS thuần, chạy lại `openc build <theme-dir> --check`, kiểm tra spacing trên `http://localhost:3100`, và suite E2E (nếu có bản checkout web-base) rồi mới bàn giao.

---

## Giai Đoạn 5: Đóng Gói Demo

Theo skill `theme-demo-package`. Commit trước hoặc để `demo/` sạch, rồi:

```bash
node scripts/fetch-dummy-data.mjs <slug> --category <nhóm> --limit <n> --package
npx tsx scripts/theme-demo.ts validate <slug> --todo
npx tsx scripts/theme-demo.ts rehash <slug>
npx tsx scripts/theme-demo.ts validate <slug>
```

Giữa hai lần validate: dịch các mục thiếu vào `demo/i18n/vi.json` và `locales/vi.json`.

## Giai Đoạn 6: Nghiệm Thu (điểm dừng duy nhất)

Gửi user: ảnh so sánh từng trang, verdict của giám khảo, danh sách việc còn nợ trong `progress.json`, link chạy thử. Chờ user duyệt.

## Giai Đoạn 7: Phát Hành (sau khi được duyệt)

1. Commit và push openc-cli.
2. `node scripts/sync-system-themes.mjs <slug> --dry-run`, xem danh sách rồi chạy không `--dry-run`. Commit và push `web-base` chỉ phần theme đó.
3. Deploy web-base theo quy trình của repo đó với `THEME_DEMO_AUTO_IMPORT=1`; tenant `<slug>-theme-demo` được tạo từ `demo/`. Mở tenant để xác nhận.
