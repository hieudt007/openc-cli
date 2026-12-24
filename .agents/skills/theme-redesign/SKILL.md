---
name: theme-redesign
description: Quy trình từng bước dựng theme mới trong openc-cli giống một site có sẵn hoặc một design trên Refero — chụp mẫu, fork templates/skeleton, seed dữ liệu, code từng trang có cổng so ảnh, giám khảo chấm, đóng gói demo, user nghiệm thu rồi phát hành. Chạy liền một mạch, chỉ dừng để user nghiệm thu.
---

# Theme Redesign

**Mục đích:** code lại giao diện cho giống một mẫu có sẵn. Không tự sáng tác khi đã có mẫu.

`openc-cli` là nơi duy nhất tạo và sửa theme. `web-base` chỉ nhận một chiều ở Bước 8.

## Nguồn mẫu, theo thứ tự ưu tiên

1. **Site có sẵn** (URL user đưa). Bám site này.
2. **Ảnh thiết kế user đưa.**
3. **Design trên Refero** (skill `refero-design`): khi không có hai nguồn trên. Chọn một design làm mẫu chính, không trộn trung bình nhiều mẫu.

Refero chỉ bù vào chỗ nguồn ưu tiên cao hơn không có.

## Rule chung

- Thiếu mẫu hoặc phong cách thì hỏi. Ngoài ra tự quyết và ghi vào `.cache/progress.json`.
- Trang chỉ có những gì mẫu có. Không tự thêm nút, badge, hiệu ứng. Section mẫu không dùng tới vẫn phải chạy được, không xoá.
- Fork `templates/skeleton`. Không sửa skeleton, JS core, không chép markup hay CSS từ theme khác hoặc từ DOM site mẫu.
- Hook, biến, setting của section nào đọc ở `section-contracts.json` và comment đầu file đó. Rule CSS/Liquid chung: [references/css-rules.md](references/css-rules.md).
- File làm việc nằm trong `<theme-dir>/.cache/`. Mở phiên mới thì đọc `progress.json` và làm tiếp.
- Cổng trượt thì sửa rồi chạy lại, tối đa 3 vòng mỗi trang. Vẫn trượt thì ghi vào `progress.json`, báo ở Bước 7, không nói là đạt.
- Không commit, push, sync, deploy trước khi user duyệt.

## Bước 1. Khởi tạo

1. Đặt slug: một từ, không chứa `&`, `and`, `và`, không lấy tên hay thương hiệu của mẫu, không trùng trong `themes/_system/`.
2. `node scripts/create-skeleton-theme.mjs <slug>`
3. Tạo `.cache/progress.json`.

**Cổng:** `openc check themes/_system/<slug>` đạt.

## Bước 2. Thu thập mẫu

Bắt buộc có ảnh desktop và mobile của: index, collection, product, cart, search, blog, article, page. Chụp thêm checkout, account, mọi phần ẩn (menu, drawer, popup...), trạng thái rỗng và chuyển động nếu mẫu có.

- **Site:** `node scripts/capture-reference.mjs <theme-dir> --url <site mẫu>`. Xem từng ảnh trong `.cache/ref/`. Ảnh mở sai thì chạy lại với `--open tên=/đường-dẫn::selector`; trang không tìm thấy thì `--page product=/đường-dẫn`. Site hỏi mật khẩu thì báo user tự gõ trong cửa sổ Chrome. Không tự viết script chụp khác.
- **Ảnh thiết kế:** chép vào `.cache/ref/<trang>/`, manifest ghi `"source": "images"`.
- **Refero:** lưu lựa chọn và lý do, manifest ghi `{"source": "prompt"}`. Tra thêm offline: `openc ui search "<phong cách>" --json`.

Ghi `.cache/design_dna.md`: màu, font và thang chữ, bo góc và viền, khoảng cách, bố cục header/hero/card/PDP/collection, thứ tự section, chuyển động.

**Cổng:** `node scripts/check-reference.mjs <theme-dir> --always` đạt. Thiếu ảnh thì dừng, hỏi user; chỉ bỏ trang khi user đồng ý và ghi `"waived"` vào `.cache/ref/manifest.json`.

## Bước 3. Seed dữ liệu

```bash
node scripts/fetch-dummy-data.mjs <slug> --category <nhóm> --limit <n>
openc serve themes/_system/<slug> --data themes/_system/<slug>/.cache/dummy --port 3100
openc serve themes/_system/<slug> --data themes/_system/<slug>/.cache/empty --port 3101
```

Script chỉ sinh sản phẩm, danh mục, review. Tự viết phần còn lại trong `demo/content/`: bài viết, trang tĩnh, menu, tên shop, ảnh hero/banner, bản tiếng Việt, taxonomy riêng nếu trang chi tiết cần. Chỉnh cho khớp mẫu: số sản phẩm mỗi lưới, tỉ lệ ảnh, độ dài tên, hết hàng, giảm giá.

Khai `theme_info` trong `config/settings_schema.json`: `theme_name`, `theme_category` (Automotive, Beauty, Education, Electronics, Fashion, Food & Grocery, Footwear, Furniture & Decor, Jewelry, Sports & Outdoors, Travel), `theme_version`, `theme_author`, `theme_description` riêng của theme. Hook pre-commit chặn nếu thiếu.

**Cổng:** mọi link menu và footer mở được, không lưới nào trống.

## Bước 4. Nền dùng chung

Làm trước mọi trang, không chia việc:

1. Màu, font, bo góc, kiểu nút trong `config/`, `layout/theme.liquid`, `snippets/theme-variables.liquid`.
2. Thang đo trong `assets/tokens.css`, control dùng chung trong `assets/base.css`.
3. `snippets/product-card.liquid` và CSS của nó, đúng như thẻ mẫu.
4. Header và footer.

**Cổng:** `openc check` đạt, header/footer/card so ảnh khớp mẫu.

## Bước 5. Code từng trang

Thứ tự: index → collection → product → cart → checkout → còn lại. Mỗi trang:

1. Liệt kê section của trang vào `progress.json`.
2. Code theo ảnh mẫu của đúng trang đó.
3. Chạy cổng:

```bash
openc check themes/_system/<slug>
node scripts/compare-theme.mjs --theme themes/_system/<slug> --url http://localhost:3100 --group <trang>
node scripts/compare-theme.mjs --ref <ảnh mẫu> --build <ảnh build>
```

4. **Gửi giám khảo độc lập** (mục dưới).

**Cổng:** so ảnh (bố cục, không xét chữ và ảnh sản phẩm) và giám khảo đều đạt mới sang trang sau.

Chia subagent chỉ trong một trang: mỗi agent sở hữu riêng cặp `.liquid` + `.css`, không đè nhau. Prompt đưa slug, ảnh mẫu của trang, `design_dna.md`, `section-contracts.json`, [references/css-rules.md](references/css-rules.md).

## Giám khảo độc lập

Bắt buộc sau mỗi trang (Bước 5) và toàn theme (Bước 6). Người viết theme **không được tự chấm**.

1. Chụp: `node scripts/capture-theme-states.mjs themes/_system/<slug> --url http://localhost:3100 --page <trang>` (toàn theme thì bỏ `--page`).
2. **Mở agent mới, context sạch** (subagent không fork, hoặc phiên mới; công cụ nào cũng được). Prompt: "Đọc `../theme-aesthetic-judge/SKILL.md` (ghi đường dẫn thật của file) và làm đúng phần luật giám khảo cho theme `<đường dẫn>`, trang `<trang>`." Không đưa code, không giải thích ý đồ. Agent xem ảnh và ghi `verdict.json`. Luật chấm: [theme-aesthetic-judge](../theme-aesthetic-judge/SKILL.md).
3. `node scripts/check-theme.mjs themes/_system/<slug> --group <trang>` (toàn theme thì bỏ `--group`).
4. FAIL thì sửa, chụp lại, gửi **agent mới** chấm. Không tự sửa `verdict.json`.

Công cụ không có subagent thì dừng, báo user; không tự chấm thay.

## Bước 6. Toàn theme

```bash
openc check themes/_system/<slug>
openc build themes/_system/<slug> --check
THEME_E2E_URL=http://localhost:3100 node scripts/test-theme-w3c-e2e.mjs
```

So lại mọi trang ở desktop, mobile, trạng thái rỗng, phần ẩn; gửi giám khảo độc lập chấm lại toàn bộ. Chụp `node scripts/capture-theme-screenshots.mjs <slug>`.

Preview openc-cli không có route tài khoản và checkout chỉ là giỏ mock: hai phần này kiểm trên web-base thật.

**Cổng:** mọi lệnh đạt (case E2E cần account/checkout được phép fail trên mock), giám khảo pass.

## Bước 7. Đóng gói demo và nghiệm thu

1. Theo skill `theme-demo-package`, đến khi `npx tsx scripts/theme-demo.ts validate <slug>` đạt.
2. Gửi user: ảnh so sánh từng trang, verdict, việc còn nợ, link chạy thử. **Chờ user duyệt.**

## Bước 8. Phát hành

1. Commit và push openc-cli.
2. `node scripts/sync-system-themes.mjs <slug> --dry-run`, rồi chạy thật. Commit và push `web-base` chỉ phần theme đó.
3. Deploy theo quy trình web-base với `THEME_DEMO_AUTO_IMPORT=1`, mở tenant `<slug>-theme-demo` để xác nhận.
