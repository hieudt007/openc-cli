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

# Quét rồi ghi chuỗi mới của riêng theme vào locales/lingui.vi.json
openc extract muse --write

# Xem đầy đủ cờ và cách dùng
openc --help
```

Dữ liệu demo của theme (nằm trong `demo/` của theme: `products.json`,
`categories.json`, …) được seed vào SQLite lúc khởi động; API mock gồm
sản phẩm, collection, tìm kiếm, giỏ hàng kiểu Shopify (`/cart.js`),
wishlist. Chi tiết đầy đủ xem [docs/theme-dev-server.md](docs/theme-dev-server.md).

## Phát triển

```bash
npm install   # cài devDependencies, đồng thời kích hoạt hook qua `prepare`
npm run check # kiểm tra transpile 7 file .ts (không phải typecheck đầy đủ)
```

Repo dùng [husky](https://typicode.github.io/husky/) (`prepare`: `husky`,
giống web-base) với hook `.husky/pre-commit` chạy `npm run check` trước
mỗi commit — lỗi transpile thì commit bị chặn. Hook **không** chạy kiểm tra
contracts của theme (`validateThemeContracts.mjs`) vì repo này không chứa
theme nào và validator đó bắt buộc cần thư mục theme có
`section-contracts.json`; kiểm tra contracts bằng `openc serve <theme>
--check` trên theme thật. Khi cần bỏ qua hook (chỉ dùng trong trường hợp
đặc biệt): `git commit --no-verify`.

## Giới hạn đã biết

- Không có checkout/thanh toán thật, đăng nhập khách hàng, admin hay
  webhook — các endpoint đó trả 404 JSON theo thiết kế.
- Theme cần có gói `demo/` (hoặc trỏ `--data` tới dữ liệu khác) thì server
  mới có dữ liệu để hiển thị. Theme nền `openc` không có `demo/`.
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
openc extract muse --write
```

Requires Node.js `>= 22` (`node:sqlite` needs `>= 22.5`). Demo data from the
theme's `demo/` package is seeded into SQLite at startup; mocked storefront
APIs cover products, collections, search, Shopify-style cart and wishlist.
Checkout, payments, customer auth, admin and webhooks are intentionally not
mocked (404 JSON). Full guide: [docs/theme-dev-server.md](docs/theme-dev-server.md).

## License

Private. Code moved from the private `hieudt007/web-base` repository; see
[`src/vendor/README.md`](src/vendor/README.md) for the provenance of each
vendored file. All rights reserved.
