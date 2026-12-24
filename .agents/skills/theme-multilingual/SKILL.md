---
name: theme-multilingual
description: Tiêu chuẩn và quy trình chuẩn hóa khi tích hợp, phát triển hoặc tạo theme Shopify OS 2.0 hỗ trợ Đa Ngôn Ngữ (Multi-language) và Đa Tiền Tệ (Multi-currency) trên Web-Base Liquid engine.
---

> Nguồn: web-base `.agents/skills/theme-multilingual/SKILL.md` (master, fetch ngày 2026-12-10 qua GitHub API). Đã thích ứng cho openc-cli: lệnh web-base đổi thành lệnh `openc`, preview qua `openc serve` cổng 3100, không cần Postgres/tenant.


# 🌐 Quy Chuẩn Theme Đa Ngôn Ngữ & Đa Tiền Tệ (Shopify OS 2.0)

Quy định tiêu chuẩn kiến trúc, quy tắc Liquid, Design Tokens CSS, Web Component JS và kiểm thử khi phát triển theme đa ngôn ngữ / đa tiền tệ trên Web-Base engine, preview bằng openc-cli.

---

## 🎯 7 Nguyên Tắc Vàng Bất Di Bất Dịch

1. **1 Switch Duy Nhất (Locale $\iff$ Currency 1-1) & Bảo Vệ Server Full-Page Cache:**
   - Tiền tệ đi liền 1-1 với Ngôn ngữ (ví dụ `vi` $\iff$ VND `₫`, `en` $\iff$ USD `$`).
   - **TUYỆT ĐỐI CẤM TÁCH LÀM 2 SWITCH RIÊNG BIỆT:** Tách 2 switch gây nổ phân mảnh cache toàn trang ($N \times M$ biến thể).
   - **Full-Page Cache Deterministic:** Khi gắn 1-1, khóa cache trang được bảo vệ tối ưu:
     `Cache-Key = ${hostname}:${pathname}:${activeLocale}`
   - **Giao diện 1 Switch hợp nhất:** Hiển thị gộp cả ngôn ngữ lẫn ký hiệu tiền tệ: `Tiếng Việt (₫)` và `English ($)`.

2. **Triết Lý Lingui (Message-as-Key) & Flat Translation Dictionary:**
   - Đồng bộ 100% với chuẩn Lingui của phần Admin (`resources/js/locales/vi.json`): **Dùng chính câu văn/từ ngữ tiếng Anh tự nhiên làm Key** (`"Your cart": "Giỏ hàng của bạn"`, `"Add to Bag": "Thêm vào giỏ"`, `"Subtotal": "Tạm tính"`).
   - **TUYỆT ĐỐI CẤM ép buộc template gánh các nested keys nhân tạo phức tạp** (`sections.cart.remove`, `products.product.add_to_cart_short`).
   - **Zero Raw Key:** Nếu một từ chưa có trong từ điển hoặc khi chạy ở tiếng Anh gốc $\rightarrow$ Hệ thống hiển thị chính câu tiếng Anh đó (`"Add to Bag"`, `"Your cart"`), triệt tiêu hoàn toàn nguy cơ rò rỉ key kỹ thuật thô (`sections.cart.remove`) ra giao diện khách hàng.

3. **Zero DOM-Touch (Bảo Toàn 100% Cấu Trúc Thẻ, Breakpoint CSS & Animations):**
   - **CẤM ĐỤC PHÁ FILE LIQUID LÀM THAY ĐỔI CẤU TRÚC DOM**:
     Ví dụ: Nút bấm có 2 thẻ song song `<span class="cross-sells__text-add-to-cart">Add to Bag</span>` và `<span class="cross-sells__text-add">Add</span>` để CSS điều khiển hiển thị theo breakpoint $\rightarrow$ **BẮT BUỘC GIỮ NGUYÊN VẸN CẢ 2 THẺ SPAN**. Tuyệt đối không được xóa bớt, gộp thẻ hay làm biến dạng markup gốc của tác giả theme.
   - **Server-side Text-Node Pipeline**: Bộ dịch tự động quét các Text Nodes (`>Text<`) và thuộc tính hiển thị (`placeholder`, `aria-label`) sau khi Liquid render, thay thế text tiếng Anh bằng tiếng Việt mà **không chạm vào bất kỳ thẻ HTML, class hay data-attributes nào**.

4. **Kế Thừa Master Platform Locales Độc Lập:**
   - Trong web-base, từ điển chuẩn dùng chung cấp nền tảng được quản lý độc lập tại `src/services/themes/locales/` (`lingui.vi.json`, `vi.json`, `en.default.json`) — hoàn toàn độc lập khỏi mọi theme (kể cả khi xóa Dawn hay bất kỳ theme nào thì hệ thống đa ngôn ngữ vẫn chạy bền vững 100%).
   - Trong openc-cli, từ điển được vendor theo (`src/vendor/` của openc-cli) và theo từng theme (`<theme-dir>/locales/vi.json`, quản lý bằng `openc extract <theme-dir> [--todo|--merge]`); filter `| t` dịch từ `locales/<locale>.json` của theme.
   - Theme con có quyền override từ ngữ riêng tại `<theme-dir>/locales/{lang}.json`; nếu thiếu key, engine tự động fallback về Platform Core.

5. **Zero Server HTML Injection:** Server backend tuyệt đối **CẤM** tiêm bất kỳ HTML nào (`<link>`, `<select>`, `<button>`) vào `<head>` hay `<body>`. Giao diện do theme Liquid làm chủ 100% qua `{% form 'localization' %}`.

6. **URL Prefix Chuẩn Shopify Markets (`Option.siteLanguage` + Plugin `multilingual`):**
   - **Web 1 ngôn ngữ:** Khi plugin `multilingual` tắt hoặc không có `targetLocales` bật, **không dùng URL prefix**, chạy 100% URL gốc theo `Option.siteLanguage`.
   - **Web đa ngôn ngữ:** Ngôn ngữ gốc (`Option.siteLanguage`) giữ URL gốc không prefix (`/`), các ngôn ngữ phụ đang bật trong option `multilang_target_locales` tự mở prefix `/:locale/...` (vd `/en/products/abc`), `redirect 301` nếu truy cập trùng prefix ngôn ngữ gốc (`/vi/...`).
   - **Internal links & Cache:** Toàn bộ internal links HTML tự gắn prefix ngay lúc SSR trên server (không dùng Cookie để rewrite link), giúp **Cloudflare Edge (kèm `hreflang` SEO) và Redis FPC** cache tách biệt sạch 100% theo URL mà không phải bypass Edge CDN.

7. **Zero Magic Numbers:** Toàn bộ CSS (`component-localization-form.css`) bắt buộc dùng 100% Design Tokens. Bắt buộc pass `openc build <theme-dir> --check` (lệnh gốc `npm run validate:theme` thuộc web-base).

8. **Cấm Biến Nhãn UI Cơ Bản Thành Section Settings (Anti-Pattern "UI-Labels-as-Settings"):**
   - Các nhãn giao diện cơ bản (`Sign In`, `Password`, `Enter phone/email`, `Total Orders`, `Subtotal`, `Total`, `Shipping`, `Free`, `Checkout`, `Back to...`, `Product`, `Qty`, `Price`...) **BẮT BUỘC ĐỂ TEXT TỰ NHIÊN TRONG LIQUID** (Text node hoặc `{{ 'Text' | t }}`).
   - **CẤM** đưa nhãn UI cơ bản vào `{% schema %}` settings (như `login_title`, `password_label`, `subtotal_label`, `col_product`...). Việc này vừa làm rác Settings Panel, vừa ghim cứng chuỗi tiếng Anh trong template JSON của tenant khiến Lingui Translator không thể dịch!
   - Section Settings **CHỈ DÀNH CHO MARKETING DYNAMIC SETTINGS** (Tiêu đề chiến dịch, mô tả banner, heading của section blog/collection, nút CTA tiếp thị kèm link do chủ shop chủ động thay đổi).
   - Kiểm định bằng linter: `openc extract <theme-dir>` (lệnh gốc `npx tsx scripts/extractThemeStrings.ts <theme-dir>` thuộc web-base).

9. **Cấm Cú Pháp Range LiquidJS `| default: ('...' | t)`:**
   - LiquidJS hiểu cú pháp `('...' | t)` trong filter default là cú pháp range `(1..5)` $\to$ gây lỗi crash `invalid range syntax` làm trang bị trắng toác.
   - Luôn dùng chuỗi tự nhiên phẳng: `{{ 'Checkout' | t }}` hoặc fallback đơn giản: `{{ var | default: 'Checkout' }}`.

---

## 🏛️ Luồng Dữ Liệu Hệ Thống (Data Flow — server web-base)

> [!IMPORTANT]
> Luồng dưới đây là của server web-base (Fastify + Postgres). Preview openc-cli KHÔNG chạy luồng này: không có `POST /localization`, không cookie locale, không bảng `Translation`, không plugin `multilingual`; tiền tệ cố định VND, `request.locale.iso_code` mặc định `en`, filter `| t` dịch từ `locales/<locale>.json` của theme. Muốn kiểm tra đổi ngôn ngữ / đổi tiền tệ thật thì làm trên server web-base thật.

```
[Khách chọn "English ($)"]
         │
         ▼
[Client POST /localization] ──► Set Cookie "locale=en" (365 ngày) ──► Redirect về URL hiện tại
         │
         ▼
[Fastify Route Handler] ──► Bắt buộc truyền { cookies: request.cookies, query: request.query } vào renderPublic()
         │
         ▼
[themeRenderer.ts]
   ├─► resolveRequestLocale() ──► activeLocale = "en"
   ├─► getCurrencyForLocale() ──► { currency: "USD", symbol: "$", rate, rounding: "0.95" }
   ├─► registerShopifyCompatFilters() ──► Gọi TRƯỚC registerCurrencyFilters()
   ├─► registerCurrencyFilters() ──► ƯU TIÊN CAO NHẤT: override money/money_with_currency
   ├─► hydrateEntityTranslations() ──► Query bảng Translation tráo text
   ├─► buildLocalizationContext() ──► Bơm đối tượng "localization" vào Liquid
   └─► translateHtmlWithLingui() ──► Dịch Text-Node theo chuẩn Lingui (Zero DOM Touch)
         │
         ▼
[Liquid Storefront] ──► Render tiếng Anh/Việt + Giá tiền + Switch active + DOM nguyên bản 100%
```

---

## 🛠️ Checklist Triển Khai 6 Bước

### 1. Kích Hoạt Plugin & Bảng `Translation` (chỉ có trên server web-base)
- Plugin `multilingual` (`src/addons/multilingual/`) quản lý cài đặt ngôn ngữ và bảng `Translation` (`resourceType`, `resourceId`, `locale`, `field`, `value`).
- Đảm bảo plugin được bật trong DB: `await setPluginEnabled('multilingual', true);`.
- openc-cli không có plugin/bảng này — bước này bỏ qua khi preview bằng `openc serve`.

### 2. Bật 1 Switch Hợp Nhất Trong Header & Footer
Trong `sections/header-group.json` và `sections/footer-group.json`:
```json
{
  "enable_country_selector": false,
  "enable_language_selector": true
}
```
Trong `sections/header.liquid` và `footer.liquid`:
```liquid
{%- if section.settings.enable_language_selector and localization.available_languages.size > 1 -%}
  <localization-form>
    {%- form 'localization', id: 'HeaderLanguageForm', class: 'localization-form' -%}
      {%- render 'language-localization', localPosition: 'HeaderLanguage' -%}
    {%- endform -%}
  </localization-form>
{%- endif -%}
```

### 3. Snippet `snippets/language-localization.liquid`
Nút bấm và dropdown hiển thị đồng thời cả tên ngôn ngữ và ký hiệu tiền tệ:
- Button: `<span>{{ localization.language.endonym_name | capitalize }}{% if localization.language.currency %} ({{ localization.language.currency.symbol }}){% endif %}</span>`
- List items: Bắt buộc thuộc tính `data-value="{{ language.iso_code }}"` và class `caption-large`.
- Inputs ẩn bắt buộc trong form:
  ```liquid
  <input type="hidden" name="locale_code" value="{{ localization.language.iso_code }}">
  <input type="hidden" name="return_to" value="{{ request.path }}">
  ```

### 4. CSS Tokens & Web Component Null-Safe
- **CSS (`component-localization-form.css`):** Dùng 100% Design Tokens (`var(--inputs-radius)`, `var(--z-dropdown)`, `var(--shadow-card)`, `var(--color-background)`, `var(--color-foreground)`). Có transition mượt mà (`var(--duration-fast)`, `var(--ease-smooth)`), CẤM hiện ẩn giật cục 0ms.
- **JS (`localization-form.js`):** Custom element `<localization-form>` kế thừa `HTMLElement`. Null-safe khi query elements, toggle attribute `hidden` và cập nhật `aria-expanded`, submit form khi click item.

### 5. Cấu Hình Tỷ Giá & Làm Tròn Tâm Lý (`assets/currencies.json`)
```json
{
  "base": { "currency": "VND", "symbol": "₫", "format": "{{amount_no_decimals}}₫" },
  "rates": {
    "USD": { "name": "US Dollar", "symbol": "$", "rate": 0.00003846, "rounding": "0.95", "format": "${{amount}}" }
  }
}
```
Xuất `window.Shopify.currency` trong `<head>` tại `layout/theme.liquid` để client JS đọc được tỷ giá. (Trong preview openc-cli, tiền tệ cố định VND — không đổi tiền tệ theo locale; kiểm tra đa tiền tệ trên server web-base thật.)

### 6. Quản Lý Từ Điển Lingui Storefront
- Bổ sung các cụm từ mới vào `<theme-dir>/locales/vi.json` (trong openc-cli quản lý bằng `openc extract <theme-dir> [--todo|--merge]`; bản web-base nằm tại `src/services/themes/locales/lingui.vi.json`) theo dạng `Message tiếng Anh -> Bản dịch tiếng Việt`.
- Hệ thống tự động dịch toàn bộ các theme mà **không cần chọc vào sửa code Liquid**.

---

## ⚡ Troubleshooting Nhanh

| Vấn đề | Nguyên nhân | Cách khắc phục |
| :--- | :--- | :--- |
| **Bị hiện key thô (`sections.cart.remove`)** | Dùng nested key kiểu cũ nhưng thiếu locale | Chuyển sang Lingui (Message-as-Key) hoặc thêm fallback: `{{ 'Remove' \| t }}` |
| **Drawer Cart bị vỡ giao diện / mất nút** | Cố tình xóa thẻ `<span>` trong button | Khôi phục nguyên vẹn 2 thẻ `<span>` của button cross-sells, không gộp thẻ |
| **Đổi ngôn ngữ xong F5 vẫn về tiếng Việt** (server web-base) | Controller routes không truyền cookies vào `renderPublic()` | Bổ sung `cookies: request.cookies` vào tham số thứ hai của `renderPublic(template, { cookies: request.cookies, ... })`. Trong preview openc-cli không có đổi ngôn ngữ — đây là giới hạn của preview, kiểm tra trên server web-base thật. |
| **Giá tiền không đổi sang USD** | Trên server web-base: `registerShopifyCompatFilters()` gọi SAU `registerCurrencyFilters()` | Đảo thứ tự: Gọi `registerShopifyCompatFilters()` TRƯỚC, rồi mới gọi `registerCurrencyFilters()`. Trong preview openc-cli, tiền tệ luôn là VND — đây là giới hạn của preview, không phải lỗi theme. |

---

## 📋 Kiểm Thử Bắt Buộc
1. `openc build <theme-dir> --check` $\to$ Bắt buộc pass (contracts + tailwind guard + scheme alias). (Lệnh gốc `npm run validate:theme <theme-dir>/assets/component-localization-form.css` thuộc web-base.)
2. `npx vitest run src/tests/domain/quick-cart-multilingual.spec.ts` $\to$ Bắt buộc 3/3 tests pass (Bảo toàn DOM & Zero Raw Key) — test này thuộc web-base, chạy từ bản checkout web-base.
3. openc-cli không có `npm run typecheck` cho theme; `npm run check` trong repo openc-cli chỉ transpile code CLI. Kiểm tra đa ngôn ngữ đầy đủ (đổi locale, đổi tiền tệ) phải làm trên server web-base thật.
