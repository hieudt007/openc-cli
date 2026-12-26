# openc-cli

**Tiếng Việt** | [English](#english)

CLI chạy và build theme Liquid kiểu Shopify cho hệ thống OpenC/web-base —
**không cần PostgreSQL, Redis, tenant hay `.env`**. Mở theme lên xem và test
API storefront ngay trên máy local.

> Xuất phát từ CLI theme dev server trong web-base (PR #32, branch
> `feature/theme-dev-cli`), đã chuyển hẳn sang repo này để dùng độc lập.
> Xem nguồn gốc từng file trong [`src/vendor/README.md`](src/vendor/README.md).

## Cài đặt

Yêu cầu Node.js `>= 22` (SQLite dùng `node:sqlite`, cần Node `>= 22.5`).

```bash
# Cài toàn hệ thống từ GitHub
npm install -g git+https://github.com/hieudt007/openc-cli.git

# Hoặc chạy thử không cần cài
npx github:hieudt007/openc-cli --help

# Hoặc clone rồi link local
git clone https://github.com/hieudt007/openc-cli.git
cd openc-cli
npm install
npm link
```

## Cách dùng

Theme được chỉ bằng **slug** (theme nằm trong `./themes/_system/`, kiểu
web-base) hoặc bằng **đường dẫn thư mục theme** (tương đối hoặc tuyệt đối).

```bash
# Chạy server xem theme muse (mở http://muse.localhost:3100)
openc serve muse

# Chạy theme ở một thư mục bất kỳ
openc serve ./my-theme --port 3042

# Dùng bộ dữ liệu demo khác thay cho demo/ mặc định của theme
openc serve muse --data ./my-demo

# Lưu SQLite seed ra file thay vì bộ nhớ tạm
openc serve muse --db ./tmp/muse.db

# Vừa chạy vừa kiểm tra contract của theme
openc serve muse --check

# Build tĩnh theme ra HTML
openc build muse

# Render thử một template ra stdout
openc render muse --template index

# Quét chuỗi text để dịch (chỉ báo cáo, không ghi file)
openc extract muse

# Xuất chuỗi chưa dịch ra .cache/translate.todo.json; dịch xong chạy --merge (ghi vào locales/vi.json)
openc extract muse --todo

# Tạo theme mới fork từ templates/skeleton (contract header, không DOM mẫu)
openc new copper

# Kiểm tra toàn bộ cổng validation của một theme (exit non-zero khi fail)
openc check muse

# Xem đầy đủ cờ và cách dùng
openc --help
```

Dữ liệu demo của theme (nằm trong `demo/` của theme: `products.json`,
`categories.json`, …) được seed vào SQLite lúc khởi động; API mock gồm
sản phẩm, collection, tìm kiếm, giỏ hàng kiểu Shopify (`/cart.js`),
wishlist, checkout giả (đơn `MOCK…`), chat giả, gửi review và đầy đủ
object Liquid (`all_products`, `pages`, `customer` stub,
`localization`, metafield, `active_plugins`). Đây là **contract simulator**: đủ bề mặt
để theme code chạy được thì lên production chạy được, nhưng không viết
logic nghiệp vụ (không thanh toán thật, không trừ kho, không OTP).
Chi tiết đầy đủ xem [docs/theme-dev-server.md](docs/theme-dev-server.md). Quy chuẩn Metafield (`.value`), `CustomObject` / `CustomField` và mở rộng field trang Checkout xem [docs/metafields-and-custom-objects.md](docs/metafields-and-custom-objects.md).

## Phát triển

```bash
npm install   # cài devDependencies, đồng thời kích hoạt hook qua `prepare`
npm run check # kiểm tra transpile 48 file .ts/.mjs trong src/ và scripts/ (không phải typecheck đầy đủ)
```

Repo dùng [husky](https://typicode.github.io/husky/) (`prepare`: `husky`,
giống web-base) với hook `.husky/pre-commit` chạy `npm run check` trước
mỗi commit — lỗi transpile thì commit bị chặn. Hook **không** chạy kiểm tra theme (các validator cần một thư mục theme cụ thể); kiểm tra theme bằng `openc check <theme-dir>` hoặc `openc build <theme-dir> --check`. Khi cần bỏ qua hook (chỉ dùng trong trường hợp
đặc biệt): `git commit --no-verify`.

## Skills phát triển theme

Repo đóng gói 7 skill phát triển theme (adapt từ web-base
`.agents/skills/`, xem header provenance trong từng file) ở
`.agents/skills/`: `shopify-theme-dev`, `theme-redesign`,
`theme-clone`, `theme-multilingual`, `theme-design-craft`,
`ui-review-critic`, `theme-demo-package`. Các skill viết lệnh theo
`openc` + cổng `3100` và trỏ vào các script đã port sang `scripts/`
(xem [docs/theme-dev-server.md](docs/theme-dev-server.md)).

## Giới hạn đã biết

- Không có thanh toán thật, trừ kho, gửi mail, duyệt review hay đăng
  nhập khách hàng/OTP — các endpoint đó trả 404 JSON theo thiết kế, hoặc
  trả stub giả (đơn `MOCK…`, chat trả lời mẫu) như ghi trong docs. Không
  có admin hay webhook.
- Theme cần có gói `demo/` (hoặc trỏ `--data` tới dữ liệu khác) thì server
  mới có dữ liệu để hiển thị. Repo chỉ đóng gói `templates/skeleton`
  (contract header, không DOM mẫu, JS plugin core đi kèm); skeleton không
  có `demo/` nên `openc serve templates/skeleton` sẽ fail-closed — tạo
  theme mới bằng `openc new <slug>` rồi tạo gói demo theo skill
  `theme-demo-package` trước khi preview.
- Chưa chạy `typecheck`/`test` đầy đủ cho repo này; mức kiểm chứng hiện tại
  là transpile-only (`npm run check`) + chạy thử với theme `muse`.

## English

`openc-cli` is an offline dev server for OpenC/web-base Liquid themes:
preview, static build, render and string extraction — no database, no
tenant, no `.env` needed.

```bash
npm install -g git+https://github.com/hieudt007/openc-cli.git
openc serve muse            # open http://muse.localhost:3100
openc serve ./my-theme      # or pass a theme directory path
openc build muse
openc extract muse --todo
openc new copper            # fork templates/skeleton (contract headers, no sample DOM)
openc check muse            # run every validation gate on a theme
```

Requires Node.js `>= 22` (`node:sqlite` needs `>= 22.5`). Demo data from the
theme's `demo/` package is seeded into SQLite at startup; mocked storefront
APIs cover products, collections, search, Shopify-style cart, wishlist, fake
checkout (`MOCK…` orders), fake chat and review submission, plus the full
Liquid object surface (`all_products`, `pages`, stub `customer`,
`localization`, metafields, `active_plugins`). This is a **contract simulator**: enough surface
for theme code that runs here to run on production, with no business logic
(no real payments, inventory, or customer auth — those stay 404).
Full guide: [docs/theme-dev-server.md](docs/theme-dev-server.md).

## License

Private. Code moved from the private `hieudt007/web-base` repository; see
[`src/vendor/README.md`](src/vendor/README.md) for the provenance of each
vendored file. All rights reserved.
