---
name: theme-demo-package
description: Quy trình tạo gói demo `<theme-dir>/demo/` (nội dung gốc EN + overlay VI + ảnh free-licence + LICENSES.json) để production tự dựng tenant demo `<theme>-theme-demo.<APP_DOMAIN>` (vd `muse-demo.openc.vn`). Dùng khi theme mới hoàn thiện cần demo, hoặc sửa nội dung demo của theme có sẵn.
---

> Nguồn: web-base `.agents/skills/theme-demo-package/SKILL.md` (master, fetch ngày 2026-12-10 qua GitHub API). Đã thích ứng cho openc-cli: lệnh web-base đổi thành lệnh `openc`, preview qua `openc serve` cổng 3100, không cần Postgres/tenant.


# Theme Demo Package

Mỗi theme hệ thống có 1 gói `demo/`; deploy trên web-base chạy `ensureAllThemeDemoTenants` (bật bằng `THEME_DEMO_AUTO_IMPORT=1`) tạo tenant `<theme>-theme-demo` (workspace "Theme Demos"), up ảnh lên R2, ghi DB. Hash không đổi thì bỏ qua. **Trong openc-cli không có tenant/R2/importer production — gói `demo/` chỉ dùng để seed SQLite khi `openc serve <theme-dir>` (seed lại mỗi lần chạy, mặc định `:memory:`).**

## Luật cứng
- **CẤM lấy sản phẩm/ảnh/chữ từ shop hoặc site mẫu** (kể cả khi theme dựng theo site đó). Dữ liệu demo lấy từ DummyJSON (xem dưới) hoặc tự viết.
- **Ảnh từ DummyJSON hoặc Unsplash** (API chính thức). Pexels tạm ngừng cấp key. Mỗi file ảnh phải có mục trong `demo/media/LICENSES.json` (`source`, `author`, `licence`, `url`); validator chặn nếu thiếu. Ảnh DummyJSON ghi `source: dummyjson`, `licence: not stated by the source`. CẤM scrape trang web khác.
- **EN viết trước, VI dịch sau cùng.** Base locale của tenant là `vi`, `en` là bản dịch. Validator chặn thiếu VI hoặc VI trùng EN.
- **Slug tenant demo = `<theme>-theme-demo`** (vd `muse-theme-demo`, `copper-theme-demo`, `spin-theme-demo`, `tidewater-theme-demo`; host `<theme>-theme-demo.<APP_DOMAIN>`, `demo_url` tự suy từ `manifest.shop.slug`). Theme mặc định `openc` KHÔNG có gói demo/tenant demo (không tạo gói `demo/` cho theme mặc định `openc`. Đổi slug tenant demo đã tồn tại thì đổi tại chỗ (tự động bởi `renameDemoShopInPlace` ở `demoRename.ts` khi seed gặp tenant demo slug cũ) (`TenantShop.slug`+`defaultSubdomain`+`ShopStaff/BillingInvoice/TenantPaymentConfig.shopSlug`+`Option.domain`, giữ schema, xoá cache Redis `route:domain:*`/`tenant:shop:*`/key theo shopId), KHÔNG tạo tenant mới. Helper `demoShopSlug(theme)` ở `src/services/themes/demo/demoSlug.ts`; `validate` chặn `manifest.shop.slug` sai quy ước. Tên theme tự đặt, không dùng tên site mẫu. (Toàn bộ cơ chế tenant demo / rename / Redis cache này thuộc web-base production; trong openc-cli chỉ cần giữ đúng quy ước `manifest.shop.slug` và cấu trúc gói.)
- **Tên theme và tên danh mục sản phẩm CẤM chứa `&`, `and`, `và`.** Mỗi danh mục một khái niệm (`Wheels`/`Mâm xe`, không phải `Wheels & Tires`/`Mâm & Lốp`). Áp cho cả bản EN, bản VI, nhãn menu và `locales/vi.json`. `npx tsx scripts/theme-demo.ts validate <slug>` chặn tên danh mục và tên shop vi phạm (cổng `validate:demo` đã port sang openc-cli; chạy từ thư mục chứa `themes/_system/<slug>`).

## Dữ liệu DummyJSON (nguồn mặc định)

Người dùng duyệt dùng cho cả demo phát hành (2026-12-23). Nguồn không công bố giấy phép cho ảnh và dữ liệu, trong đó có hàng hiệu thật.

```bash
node scripts/fetch-dummy-data.mjs <theme> --category womens-dresses,womens-bags            # xem thử: .cache/dummy và .cache/empty
node scripts/fetch-dummy-data.mjs <theme> --category womens-dresses,womens-bags --package  # ghi vào demo/, tải ảnh, LICENSES.json
```

- `--package` từ chối chạy khi `demo/` còn thay đổi chưa commit.
- Script không dịch: `validate <theme> --todo` liệt kê chuỗi thiếu, dịch xong thì `rehash`.
- Nhóm có: `womens-dresses`, `tops`, `womens-shoes`, `womens-bags`, `womens-jewellery`, `womens-watches`, `mens-shirts`, `mens-shoes`, `mens-watches`, `sunglasses`. Không có áo khoác, blazer, vest, jeans.
- Ngành không có nhóm phù hợp thì tự viết nội dung và lấy ảnh Unsplash.

## Cấu trúc `demo/`
```
manifest.json            theme, shop{slug,name}, locales, sourceCurrency(USD), vndPerUnit, plugins, contentHash
content/categories|products|posts.json    EN, giá USD (importer đổi sang VND, làm tròn 1000)
content/records/menus.json, product_reviews.json
content/theme-overrides.json   { "templates/index.json": { "sections.hero.blocks.slide-1.settings.image": "@media/x.webp" } }
i18n/vi.json             { entityKey: { dottedPath: "văn bản VI" } }  (product:<slug>, category:product:<slug>, post:post:<slug>, record:product_reviews:<id>)
media-plan.json          { "<file>.webp": { query, orientation, width, pick } }
media/*.webp + LICENSES.json
```
Ảnh tham chiếu bằng token `@media/<file>`. Chữ trong template/section/menu (EN) dịch qua `<theme-dir>/locales/vi.json` (khớp nguyên văn).

## Quy trình
1. Viết `content/*`, `manifest.json`, `media-plan.json` (EN).
2. Lấy ảnh: lệnh `npx tsx scripts/theme-demo.ts fetch-media <theme>` đã port sang openc-cli (cần `UNSPLASH_ACCESS_KEY` + cài `sharp`; 50 request/giờ ở chế độ demo, lệnh có thể chạy lại, bỏ qua ảnh đã có) — chạy từ thư mục chứa `themes/_system/<theme>`; nếu không chạy được thì gọi Unsplash API rồi đặt ảnh tay vào `demo/media/` + ghi `LICENSES.json`. Xem ảnh thật bằng mắt rồi đổi `query`/xóa file + mục licence để chọn lại.
3. `npx tsx scripts/theme-demo.ts validate <theme> --todo` (đã port sang openc-cli) liệt kê thiếu sót (`i18n/vi.todo.json`, `dictionary.todo.json`, gitignored) — chạy từ thư mục chứa `themes/_system/<theme>`; kiểm tra contracts bằng `openc build <theme-dir> --check`. Dịch VI vào `i18n/vi.json` và `locales/vi.json`.
4. `npx tsx scripts/theme-demo.ts rehash <theme>` rồi `validate` phải xanh.
5. Preview: `openc serve <theme-dir> --port 3100` seed demo/ vào SQLite; mở `http://localhost:3100/`, kiểm tra ảnh, menu, giá, review. (Lệnh gốc `npm run theme:demo -- import <theme> --force` dựng tenant local thuộc web-base. Lưu ý: preview openc-cli không có `?locale=vi` hay prefix `/en/` — locale mặc định `en`, tiền tệ VND; kiểm tra bản VI trên server web-base thật.)
6. Commit. (Trên web-base, hook pre-commit chạy `validate:demo` khi đụng `demo/`, `locales/`, `templates/`, `sections/*.json`; hook pre-commit của openc-cli chỉ chạy `npm run check` — transpile code CLI.)

## Lệnh
Các lệnh `theme:demo` đã port sang openc-cli `scripts/theme-demo.ts` (chạy bằng `npx tsx scripts/theme-demo.ts <lệnh>`, từ thư mục chứa `themes/_system/<theme>`): `validate <theme>|--all [--todo]` · `fetch-media` · `pack` · `rehash`. Hai lệnh `export` (chụp tenant sẵn có thành gói) và `import [--force]` KHÔNG port được (cần Prisma/tenant web-base) — thay bằng `openc serve <theme-dir>` (seed + preview thay cho `import`), `openc extract <theme-dir>` (chuỗi dịch), `openc build <theme-dir> --check` (kiểm tra contracts).

## Bẫy
- Server dev web-base giữ cache site config trong RAM: sau `import` khởi động lại server mới thấy `siteLanguage` mới. (Trong preview openc-cli không có cache này — mỗi lần `openc serve` seed lại dữ liệu mới.)
- FPC khóa theo đường dẫn; cookie `lang` có thể làm `/` bị cache sai ngôn ngữ trên dev web-base. Dùng `?locale=` hoặc xóa cache khi kiểm tra. (openc-cli không có FPC/Redis cache.)
- Nhãn có `&` khớp từ điển bằng ký tự `&` thường.

## Booking themes

Seed what the theme displays in `demo/content/records/<object>.json` as `[{ "entityId", "data" }]`: `hotel_room_types`, `course_classes`, `course_lessons` (`name`, `productSlug`, `position`, `chapter`, `duration`, `kind`: video|document), `restaurant_slots` (`image` takes `@media/<file>`). Vietnamese text goes in `i18n/vi.json` under `record:<object>:<entityId>` (`data.name`, `data.description`). Never package bookings or enrollments: they hold customer data. Liquid reads `metaobjects.<object>.values`; the form posts to `/api/public/bookings/{course|hotel|restaurant}`.

## Taxonomy riêng

`content/taxonomies.json`: `[{ "slug", "name", "objectType": "product"|"post", "relation": "one"|"many" }]`. Mục của taxonomy là dòng trong `categories.json` với `type` bằng slug taxonomy (khoá dịch `category:<slug taxonomy>:<slug mục>`). Sản phẩm và bài viết trỏ tới mục bằng `"taxonomies": { "<slug>": ["<mục>"] }`. `type: product` và `type: post` vẫn là collection và category.
