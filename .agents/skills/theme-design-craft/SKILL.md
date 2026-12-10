---
name: theme-design-craft
description: Tiêu chuẩn và chỉ dẫn thiết kế mặt tiền (Storefront) và Landing Page thương mại điện tử độc bản, có gu, loại bỏ các thiết kế mặc định/thông dụng nhàm chán cho các phần tử và tính năng.
---

> Nguồn: web-base `.agents/skills/theme-design-craft/SKILL.md` (master, fetch ngày 2026-12-10 qua GitHub API). Đã thích ứng cho openc-cli: lệnh web-base đổi thành lệnh `openc`, preview qua `openc serve` cổng 3100, không cần Postgres/tenant.


# 🎨 Theme Design Craft: Phá Vỡ Thiết Kế Mặc Định & Loại Bỏ "AI-Slop"

Tiếp cận mọi tác vụ thiết kế Storefront và Landing Page với tư cách là một **Lead Designer & Art Director**: Chủ động tránh xa các giải pháp template thông dụng nhàm chán, kiến tạo trải nghiệm thị giác độc bản và đắt giá.

> [!NOTE]
> Skill này cung cấp **Triết lý thẩm mỹ, Theme Motion DNA và Hướng tiếp cận độc bản**. Thông số kỹ thuật chi tiết của từng component được quản lý tại khối `AI CONTRACT` ở đầu file `.liquid` tương ứng và 👉 **[shopify-theme-dev](../shopify-theme-dev/SKILL.md)**.

---

## 1. Bản Sắc Ngành Hàng (Ground Your Design In The Subject Matter)

* **Thời trang cao cấp, nước hoa:** Tĩnh lặng, tôn trọng khoảng trống (negative space), đường nét thanh mảnh, hình ảnh chiếm trọn spotlight.
* **Cơ khí, thiết bị công nghiệp, thể thao chuyên nghiệp:** Dứt khoát, thông số kỹ thuật rõ ràng, tương phản cao, cảm giác cơ học đầm chắc.
* **Mỹ phẩm thiên nhiên, hữu cơ:** Mộc mạc, tông màu tự nhiên, minh bạch thành phần, bề mặt lì (matte).
* **Streetwear, giới trẻ:** Phá cách, bố cục bất đối xứng, nhịp điệu nhanh, kiểu chữ cá tính.

> **Quy tắc thử nghiệm:** Nếu thay logo của trang này bằng logo ngành hàng khác mà giao diện nhìn vẫn "hợp lý", thì thiết kế đó quá chung chung và thất bại.

---

## 2. Đồng Bộ Nhịp Thở Chuyển Động (Theme Motion DNA)

Mọi component trong theme phải di chuyển đồng bộ theo một nhịp thở duy nhất qua Design Tokens:

* **Luxury & Editorial (Xa xỉ, Mỹ phẩm, Tạp chí):** Điềm đạm, êm ái. Easing: `var(--ease-smooth)` hoặc `var(--ease-out-expo)`. Thời lượng: `var(--duration-normal)` (200ms) – `var(--duration-medium)` (300ms). CẤM nảy hoạt hình.
* **Bold & Streetwear (Trẻ trung, Thể thao):** Snappy, dứt khoát, đàn hồi xúc giác. Easing: `var(--ease-spring)`. Thời lượng: `var(--duration-fast)` (150ms) – `var(--duration-normal)` (200ms).
* **Industrial & Technical (Công nghiệp, Thiết bị):** Chuẩn xác, phản hồi tức thì. Easing: `var(--ease-default)`. Thời lượng: `var(--duration-fast)` (150ms).

> **Kỹ thuật thực thi:** Mọi chuyển động co giãn chiều cao, trượt phần tử, cuộn trang được chuyển thể qua `window.ThemeMotion` (WAAPI trên GPU compositor thread) trong `global.js`. Tự động triệt tiêu chuyển động về 0ms khi người dùng bật `prefers-reduced-motion: reduce`.

---

## 3. Bảng Đối Chiếu: Tránh Thiết Kế Mặc Định Cho Từng Phần Tử

| Phần tử UI | ❌ Thiết kế thông dụng nhàm chán (Generic Default) | ✨ Hướng tiếp cận độc bản, có gu (Distinctive Direction) |
| :--- | :--- | :--- |
| **Slider Pagination & Dots** | Hàng chấm tròn đen/xám đổi màu giật cục; 2 mũi tên tròn xám xịt to đùng đè lên ảnh. | **Thanh tiến trình (Progress Line):** Ray mảnh tự động rót đầy theo thời gian slide.<br>**Hạt biến hình (Morphing Pill):** Chấm mờ co giãn thành viên thuốc khi active.<br>**Bộ đếm tối giản:** Phân số `01 / 04` dùng `tabular-nums`.<br>*(Vùng bấm $\ge 44\text{px}$ WCAG 2.2, CSS scroll-snap)*. |
| **Nút Play Video** | Hình tròn đỏ/đen đặc với icon tam giác nhọn đè giữa màn hình. | **Kính mờ quang học (Frosted Glass):** Bán trong suốt hòa vào nền video.<br>**Cân bằng quang học:** Dịch nhẹ icon sang phải để tâm hình học trùng tâm mắt nhìn.<br>**Nút ngữ cảnh:** Kèm nhãn thời lượng ("Xem phim ngắn • 1:20") hoặc vầng hào quang thở nhẹ. |
| **Hero / Đầu trang** | Chia đôi 50/50: Trái là Headline + 1 chữ gradient + 3 số liệu ảo; Phải là ảnh mockup lơ lửng. | **Mở màn bằng thứ đặc trưng nhất:** Video lookbook tràn viền, tuyên ngôn thương hiệu đanh thép, góc chụp macro phóng đại chất liệu, hoặc bộ sưu tập trượt ngang. |
| **Thẻ Sản Phẩm (Card)** | Đóng hộp viền xám đục, lơ lửng bóng đổ nặng, nút Add to Cart to đùng nhồi nhét dưới đáy. | **Borderless Editorial:** Ảnh sản phẩm đứng tự do trên nền trang, phân cấp chữ tinh tế.<br>**Tỷ lệ khung hình tôn dáng (4:5 hoặc 3:4):** Thanh thoát hơn hình vuông 1:1.<br>**Hành động mua tinh tế:** Nút chọn size/mua trượt êm theo hover. |
| **Tóm Tắt Sản Phẩm** | Dàn trải rời rạc mỗi thứ 1 dòng (SKU 1 dòng, rating 1 dòng làm trang trống hoác); bộ chọn số lượng trôi nổi. | **Tổ chức thông tin tích hợp:** Gộp meta phụ thành 1 hàng phân tách bằng dấu chấm (`•`).<br>**Nút hành động đồng bộ:** Tích hợp bộ chọn số lượng liền khối vào cụm nút mua hàng đầm tay. |
| **Biến Thể (Swatches)** | Dropdown thả xuống mặc định hoặc các ô vuông viền đen thô kệch. | **Swatch xúc giác:** Bo góc tinh xảo, viền kép phản hồi, gạch chéo hết hàng quang học thanh mảnh.<br>**Pill kích thước:** Dạng thẻ viên thuốc đầm tay, có gợi ý size thông minh. |
| **Bộ Lọc (Filters)** | Sidebar chiếm 25% diện tích với hàng chục checkbox bẹp dí lưới sản phẩm. | **Horizontal Filter Bar:** Chip lọc tinh gọn nằm ngang, mở popover thanh lịch.<br>**Filter Drawer:** Trượt êm từ bên phải, giữ trọn 100% diện tích cho sản phẩm. |
| **Chuyển Động (Motion)** | Cuộn tới đâu bay lượn `fade-and-slide-up` tới đó; card phóng to lơ lửng; gradient tím xanh lòe loẹt. | **Chuyển động có chủ đích:** Không bay lượn tự động. Chỉ chuyển động để **phản hồi ngón tay/chuột** (mở drawer, mở accordion, đổi ảnh). Dùng gia tốc quán tính (`--ease-out-expo`, Spring). |

---

## 4. Mười Điều Răn Chống Rập Khuôn (The 10 Anti-AI-Slop Commandments)

1. **CẤM màu nền kem nhạt rập khuôn (`#F4F1EA`) và gradient tím-xanh:** Chọn bảng màu bắt nguồn từ sản phẩm.
2. **CẤM in nghiêng hoặc đổi màu gradient đúng 1 chữ trong tiêu đề chính** (`"Trải nghiệm *đỉnh cao*"`).
3. **CẤM lạm dụng ALL-CAPS cho mọi nhãn:** Chỉ dùng in hoa cho kicker/eyebrow siêu nhỏ có dãn `tracking`.
4. **CẤM đánh số thứ tự giả tạo `01 / 02 / 03`** lên card nếu không phải quy trình tuần tự.
5. **CẤM hiệu ứng cuộn bay lượn (`fade-and-slide-up`) tràn lan trên mọi section.**
6. **CẤM hội chứng "Đóng chuồng" (Box-in-Box):** Cấm đóng khung viền 4 cạnh cho Card sản phẩm và Section; cấm các khối Card bo góc bong bóng quá đà (`rounded-3xl`) và kính mờ đục vô duyên.
7. **CẤM văn mẫu sáo rỗng kiểu AI:** Tránh các câu vô nghĩa (*"Nâng tầm phong cách sống"*). Viết thông số, tính năng, cam kết bảo hành thực tế.
8. **CẤM gắn icon ngôi sao lấp lánh (`Sparkles`) trang trí bừa bãi.**
9. **CẤM Spacing phẳng (Flat Spacing):** Phải tuân thủ quy tắc khoảng cách cha luôn lớn hơn con (`Level 4 > 3 > 2 > 1`).
10. **CẤM huy hiệu bằng chứng xã hội giả tạo** ("Được tin dùng bởi 10.000+ chuyên gia" mà không có kiểm chứng).

---

## 5. Tỷ Lệ Phối Màu 60-30-10 & Triết Lý "Product-as-Color"

Mọi Storefront và Landing Page cao cấp phải tuân thủ nghiêm ngặt nguyên tắc phối màu có kiềm chế:

* **60% Nền chủ đạo (Canvas / Negative Space):**
  - Đóng vai trò là "bức tường bảo tàng", tuyệt đối tĩnh lặng và thuần khiết: Trắng tinh khiết (`#FFFFFF`), trắng ngà vi mô (`#FAF9F6`), hoặc than chì sâu (`#0F1115`).
  - **Triết lý "Product-as-Color":** Giao diện tiệm cận phong cách vô sắc (Monochrome). Màu sắc rực rỡ và sống động nhất trên màn hình phải thuộc về **chính bức ảnh chụp sản phẩm**, không phải các mảng màu đồ họa cạnh tranh thị giác.
* **30% Cấu trúc & Typography:**
  - Tiêu đề và nội dung chính dùng sắc độ than chì trầm (`#111827` hoặc `#1A1A1A`). Tuyệt đối **không dùng đen tuyền `#000000`** trên nền trắng vì tương phản quá gắt gây mỏi mắt.
  - Văn bản phụ, nhãn meta, divider: Dùng độ mờ quang học thanh lịch (`rgba(var(--color-foreground), 0.60 - 0.70)`).
* **10% Điểm nhấn chuyển đổi (Accent / Conversion):**
  - **Chỉ phục vụ hành động & Nhận diện:** Dành độc quyền cho nút kêu gọi hành động chính (Primary CTA: *"Thêm vào giỏ"*, *"Mua ngay"*), giá khuyến mãi, sao đánh giá, badge ưu đãi và trạng thái active/focus.
  - **Tuyệt đối CẤM:** Vung vãi màu nhấn lên tiêu đề, nền card, icon linh tinh hay viền section.

### 5.1. Đồng Bộ Nhất Quán Màu Thương Hiệu (Brand Accent Harmony)
Triệt tiêu triệt để hội chứng "Bảng màu rạp xiếc" (Color Circus) thường thấy ở các theme cấp thấp (dùng đỏ cho giá sale, vàng chóe cho sao, xanh lá cho tag, cam cho countdown...):

1. **Sale Price (Giá khuyến mãi):** Dùng **Màu Thương Hiệu Chủ Đạo (`var(--color-primary)`)** hoặc Design Tokens của theme thay vì màu đỏ generic siêu thị (`#DC2626`). Giá gốc gạch ngang dùng sắc độ mờ quang học (`rgba(var(--color-foreground), 0.4)`).
2. **Star Rating (Sao đánh giá):** Ngôi sao rating nhuộm **Màu Thương Hiệu (`var(--color-primary)`)** hoặc sắc độ trung tính cao cấp, triệt tiêu sao màu vàng chanh `#f59e0b` đồ chơi gây lệch tone tổng thể.
3. **Savings & Sale Badges:** Dùng nền tint thương hiệu (`color-mix(in srgb, var(--color-primary) 10%, transparent)`) kết hợp chữ Màu Thương Hiệu (`var(--color-primary)`) hoặc token tương ứng của theme.

---

## 6. Bố Cục Phi Biên Giới (Borderless Editorial) & Triệt Tiêu Hội Chứng "Đóng Chuồng" (Anti Box-in-Box)

Trong thương mại điện tử cao cấp, **đường kẻ viền là thứ gây nhiễu thị giác nặng nhất (Visual Noise)**.

* **Triệt tiêu hội chứng Đóng Chuồng (Box-in-Box):**
  - **Card sản phẩm phi biên giới:** Ảnh sản phẩm đứng tự do trên nền trang, không đóng khung viền 4 cạnh (`border: none`).
  - **Không đóng hộp Section:** Cấm bao viền quanh section. Mọi sự chuyển tiếp giữa các section phải mượt mà, tự nhiên.
* **Phân cách bằng Khoảng thở (Negative Space / Gestalt Proximity):**
  - Thay vì dùng đường kẻ, sử dụng Spacing 4 cấp (`Micro < Component < Block < Section`) để mắt người tự gom nhóm nội dung một cách vô thức.
  - Khoảng cách giữa các card (Block: 24px - 32px), giữa các section (Section: 64px - 80px).
* **Chuyển tiếp bằng vi biến sắc độ nền (Subtle Surface Shift):**
  - Khi cần phân biệt 2 section liền kề, chỉ đổi nhẹ màu nền (lệch 2-3% độ sáng, ví dụ từ `#FFFFFF` sang `rgba(var(--color-foreground), 0.02)`), tạo nhịp thở thị giác êm ái thay vì dùng vạch kẻ ngăn đôi thô bạo.
* **Ngoại lệ duy nhất cho Border (Interactive Affordance):**
  - **Accordion (Đóng/Mở):** Chỉ dùng **duy nhất 1 đường `border-bottom: 1px` hairline** (`rgba(var(--color-foreground), 0.08)` hoặc `var(--border-hairline)`). TUYỆT ĐỐI CẤM bao khung 4 cạnh (`border: 1px solid`) tạo thành các hộp rời rạc bóp nghẹt nội dung.
  - **Form Controls (Input, Search, Select):** Được phép có viền hairline mỏng để xác định vùng nhập liệu xúc giác, sáng nhẹ khi `:focus-visible`.
