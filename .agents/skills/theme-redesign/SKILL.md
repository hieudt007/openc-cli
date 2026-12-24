---
name: theme-redesign
description: Quy trình khép kín 8 bước dựng theme storefront mới trong openc-cli — kết nối tới refero-design (khảo sát mẫu), theme-rules (rule kỹ thuật khi code), theme-aesthetic-judge (giám khảo độc lập) và theme-demo-package (đóng gói demo).
---

# Theme Redesign

**Nguyên tắc cốt lõi:**
- Code giao diện bám sát mẫu tham chiếu; không tự sáng tác khi đã có mẫu và không áp khuôn bố cục cố định của theme khác.
- `openc-cli` là nơi duy nhất tạo/sửa theme (`themes/_system/<slug>`). `web-base` chỉ nhận sync một chiều ở Bước 8 sau khi user duyệt.
- Quy trình chỉ điều phối các bước; **bắt buộc đọc đúng skill chuyên trách** ở từng bước tương ứng bên dưới.

## Nguồn mẫu (theo thứ tự ưu tiên)
1. **Site có sẵn** (URL user đưa): chụp thật desktop + mobile; chỉ bổ sung trang thiếu (checkout, account, states) từ Refero.
2. **Ảnh thiết kế user đưa**: chép vào `.cache/ref/<trang>/`, manifest `"source": "images"`.
3. **Design trên Refero**: **bắt buộc đọc và thực hiện theo [`../refero-design/SKILL.md`](../refero-design/SKILL.md)** để chọn 1 design chính làm xương sống, không pha trộn trung bình nhiều mẫu.

## Quy trình 8 bước

### Bước 1. Khởi tạo
1. Đặt `<slug>` một từ (không chứa `&`, `and`, `và`, không lấy tên thương hiệu mẫu, không trùng `themes/_system/`).
2. Chạy `node scripts/create-skeleton-theme.mjs <slug>` và tạo `.cache/progress.json`.
   - `templates/skeleton/assets/icons/` trống có chủ đích; mỗi theme tự dựng bộ SVG riêng khớp nét/tỉ lệ của mẫu.
3. **Cổng:** `node bin/openc.mjs check themes/_system/<slug>` đạt.

### Bước 2. Khóa tham chiếu & Design DNA
Chụp đầy đủ desktop + mobile các trang: `index`, `collection`, `product`, `cart`, `search`, `blog`, `article`, `page`, **kèm `checkout`, `account`, trạng thái mở** (mega/mobile menu, cart drawer, quick view, search overlay, filter, zoom ảnh PDP, toast, modal/popup) và trạng thái rỗng nếu mẫu có.
- Nếu dựng từ Refero: thực hiện bước nghiên cứu trong [`../refero-design/SKILL.md`](../refero-design/SKILL.md).
- Nếu dựng từ site ngoài: chạy `node scripts/capture-reference.mjs <theme-dir> --url <url>` (cần path/selector riêng thì `--open tên=/path::selector`, `--page product=/path`).
- Ghi `.cache/design_dna.md` các thông số đo được từ `.cache/ref/tokens.json` và ảnh chụp mẫu (bảng màu, font, thang chữ, kích thước nút/input đo thật từ mẫu, nét icon, bo góc, spacing, bố cục và motion từng trang).
- **Cổng:** `node scripts/check-reference.mjs <theme-dir> --always` đạt. Trang mẫu không có chỉ bỏ khi user đồng ý và ghi `"waived"` trong `.cache/ref/manifest.json`.

### Bước 3. Seed dữ liệu & `theme_info`
```bash
node scripts/fetch-dummy-data.mjs <slug> --category <nhóm> --limit <n>
node bin/openc.mjs serve themes/_system/<slug> --data themes/_system/<slug>/.cache/dummy --port 3100
node bin/openc.mjs serve themes/_system/<slug> --data themes/_system/<slug>/.cache/empty --port 3101
```
Bổ sung dữ liệu thử nghiệm khớp mật độ lưới, tỉ lệ ảnh và độ dài tên sản phẩm mẫu. Khai đủ `theme_info` trong `config/settings_schema.json`.
**Cổng:** Không lưới nào trống, mọi link menu/footer mở được.

### Bước 4. Nền dùng chung & Bộ icon
**Bắt buộc đọc [`../theme-rules/SKILL.md`](../theme-rules/SKILL.md) trước khi bắt đầu code.**
1. Khai design token toàn cục (màu, font, radius, spacing) trong `config/settings_schema.json`, `snippets/theme-variables.liquid`, nạp `tokens.css` trước `theme-variables` và `base.css` trong `layout/theme.liquid`.
2. Chuẩn hóa thang đo ở `assets/tokens.css` và reset/nền dùng chung ở `assets/base.css` theo số đo từ mẫu ở Bước 2.
3. Tạo đủ bộ SVG icon riêng trong `assets/icons/*.svg` (`currentColor`) đồng nhất với mẫu.
**Cổng:** `node bin/openc.mjs check themes/_system/<slug>` pass.

### Bước 5. Code từng trang & Giám khảo độc lập
Thứ tự bắt buộc: **`index` trước (gồm header, footer, `snippets/product-card.liquid` và các section trang chủ — xong hoàn chỉnh mới mở rộng)** -> `collection` -> `product` -> `cart` -> `checkout` + `order-confirmation` -> các trang còn lại (chỉ dùng chrome tối giản `header-minimal`/`footer-minimal` nếu mẫu trang checkout/account làm vậy).
- **Khi code mỗi section:** tuân thủ [`../theme-rules/SKILL.md`](../theme-rules/SKILL.md), đọc `section-contracts.json` + contract header của `templates/skeleton/sections/<tên>.liquid`, và tra biến/filter/endpoint bằng `node scripts/validateLiquidEngine.mjs --list` khi cần.
- Mỗi trang xong phải vượt cả 2 cổng:
  1. Đo hình học & evidence: `node bin/openc.mjs check themes/_system/<slug>` + `node scripts/compare-theme.mjs --theme themes/_system/<slug> --url http://localhost:3100 --group <trang>` + `node scripts/check-section-evidence.mjs themes/_system/<slug> --group <trang>`.
  2. **Giám khảo độc lập:** Chụp `node scripts/capture-theme-states.mjs themes/_system/<slug> --url http://localhost:3100 --page <trang> --mask-media` -> gọi subagent mới hoàn toàn (context sạch, không truyền code) **bắt buộc đọc [`../theme-aesthetic-judge/SKILL.md`](../theme-aesthetic-judge/SKILL.md)** để chấm và ghi `verdict.json` -> `node scripts/check-theme.mjs themes/_system/<slug> --group <trang>` exit 0. Không bao giờ tự chấm `verdict.json`.

### Bước 6. Kiểm định toàn theme & Trạng thái ẩn
Thực hiện đầy đủ danh sách kiểm tra component ẩn và bảng `.cache/compare-progress.md` theo [references/qa-evidence.md](references/qa-evidence.md):
```bash
node bin/openc.mjs check themes/_system/<slug>
node bin/openc.mjs build themes/_system/<slug> --check
node scripts/check-free-theme.mjs themes/_system/<slug>
THEME_E2E_URL=http://localhost:3100 node scripts/test-theme-w3c-e2e.mjs
```
Chạy `capture-theme-states.mjs` toàn bộ theme (`--mask-media`) -> gọi **subagent mới đọc [`../theme-aesthetic-judge/SKILL.md`](../theme-aesthetic-judge/SKILL.md)** chấm toàn bộ -> `node scripts/check-theme.mjs themes/_system/<slug>` -> chụp `node scripts/capture-theme-screenshots.mjs <slug>`.

### Bước 7. Đóng gói Demo & User Nghiệm Thu
1. **Bắt buộc đọc [`../theme-demo-package/SKILL.md`](../theme-demo-package/SKILL.md)** để đóng gói `demo/` (EN + overlay VI + `LICENSES.json` + `locales/vi.json` bằng `openc extract --todo` / `--merge`) -> chạy `npx tsx scripts/theme-demo.ts validate <slug>` đạt 100%.
2. Bật `openc serve themes/_system/<slug>` trên dữ liệu `demo/` để tự soi lại `screenshot.png` và các trang chính.
3. Gửi user xem ảnh so sánh, kết quả `verdict.json`, báo cáo kiểm thử và link preview. **Dừng chờ user duyệt.** Không commit, push hay sync `web-base` trước khi được duyệt.

### Bước 8. Phát hành
1. Commit và push trong `openc-cli`.
2. `node scripts/sync-system-themes.mjs <slug> --dry-run` -> chạy thật sang `web-base`. Chỉ commit `themes/_system/<slug>` trong `web-base`.
3. Deploy theo quy trình `web-base` với `THEME_DEMO_AUTO_IMPORT=1`.
