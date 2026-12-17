# Skull Server

Skull Server là backend NestJS cho ứng dụng trợ lý AI đa tác nhân. Ứng dụng gửi một yêu cầu qua HTTP, Administrator chọn trợ lý phù hợp và máy chủ trả kết quả theo từng phần qua Server-Sent Events (SSE). MongoDB lưu tài khoản, hạn mức, công việc, kế hoạch và cấu hình trợ lý.

**Bạn có thể xây ứng dụng web hoặc di động riêng và giữ `TELEGRAM_ENABLED=false`.** API hội thoại dùng tài khoản Skull. Người dùng không cần tài khoản Telegram hay liên kết bot.

[Chạy cục bộ](#chạy-cục-bộ) · [Tích hợp ứng dụng](#tích-hợp-ứng-dụng) · [Cấu hình](#cấu-hình) · [Kiểm thử](#kiểm-thử)

## Kiến trúc

| Thành phần | Trách nhiệm |
| --- | --- |
| Administrator | Phân tích yêu cầu, chọn trợ lý và điều phối các lượt gọi công cụ. |
| Skull | Hỗ trợ xử lý thư Gmail khi có kết nối và công cụ tương ứng. |
| Spirit | Tra cứu thông tin, hỗ trợ Google Drive và Docs. |
| Handy | Quản lý công việc, kế hoạch nội bộ và lịch hẹn Google Calendar. |
| Keeper | Quản lý người dùng và hỗ trợ quản trị theo quyền của người gọi. |

[Registry](src/agents/registry/agent.registry.ts) đăng ký bốn trợ lý. [Administrator](src/agents/administrator/administrator.agent.ts) hoạt động riêng. Máy chủ xác định danh tính từ phiên đăng nhập và kiểm tra quyền khi gọi công cụ. Công việc lưu trong Skull và sự kiện trên Google Calendar là hai loại dữ liệu riêng.

### Phạm vi của từng kênh

| Tính năng | API cho ứng dụng riêng | Telegram |
| --- | --- | --- |
| Chọn trợ lý | Administrator tự điều phối | Chat riêng theo bot hoặc dùng quy tắc nhóm |
| Ngữ cảnh | Client gửi lại lịch sử | Máy chủ quản lý hội thoại theo kênh |
| Google Workspace | Có API riêng để đọc, chuẩn bị và xác nhận thao tác | Công cụ Google được gắn theo nhân vật trong chat riêng |
| Hiển thị | Client tự dựng giao diện từ sự kiện SSE | Có thẻ PNG, sticker và nút tương tác |

Khi tắt Telegram, máy chủ vẫn nạp module nhưng không khởi chạy trình nhận tin nhắn. [AppService](src/app.service.ts) vẫn nhập một số thành phần từ `src/telegram`. Nếu muốn chọn trực tiếp Handy và dùng bộ nhớ riêng trong app, cần tách phần xử lý hội thoại theo nhân vật khỏi định dạng Telegram và bổ sung API tương ứng. Thêm `agentName` vào yêu cầu hiện tại không thay đổi cách điều phối.

## Chạy cục bộ

Dùng Node.js 24, pnpm 11 và MongoDB. Để tạo quản trị viên đầu tiên bằng script bên dưới, dùng MongoDB Atlas hoặc replica set hỗ trợ transaction. Cần khóa Gemini để Administrator xử lý câu hỏi.

### 1. Cài đặt

```bash
git clone https://github.com/hieurury/skull-server.git
cd skull-server
pnpm install --frozen-lockfile
cp .env.example .env
openssl rand -base64 32
```

Nếu đã có `.env`, giữ lại tệp hiện tại. Dán chuỗi ngẫu nhiên vừa tạo vào `JWT_SECRET`. Thay địa chỉ MongoDB và khóa API bằng giá trị của môi trường đang dùng.

```dotenv
PORT=3000
MONGO_URI=mongodb://127.0.0.1:27017/skull-db
JWT_SECRET=<chuỗi-ngẫu-nhiên>
GOOGLE_API_KEY=<khóa-Gemini>
APP_PUBLIC_URL=http://localhost:3000
TELEGRAM_ENABLED=false
GOOGLE_OAUTH_ENABLED=false
```

[AppModule](src/app.module.ts) đặt tên cơ sở dữ liệu là `skull-db` kể cả khi URI chỉ định tên khác. Để tách môi trường thử nghiệm, dùng máy chủ hoặc cụm MongoDB riêng.

### 2. Tạo tài khoản đầu tiên

```bash
pnpm build
node scripts/bootstrap-admin.cjs
```

Chỉ chạy [bootstrap](scripts/bootstrap-admin.cjs) trên cơ sở dữ liệu mới. Script từ chối nếu đã có tài khoản hoặc hồ sơ người dùng. Nó tạo bốn cấp quyền và tài khoản `hieurury` cấp 3 với mật khẩu ngẫu nhiên, lưu trong `.local/admin-access.txt`. Nếu đã có tài khoản, bỏ qua lệnh bootstrap.

Đăng nhập tại địa chỉ của máy chủ vừa cấu hình, đổi mật khẩu ở `/change-password` và xóa bản mật khẩu tạm sau khi lưu an toàn. Tránh dùng `pnpm seed:admin` trên môi trường thật vì script cũ chứa mật khẩu cố định.

### 3. Khởi động và kiểm tra

```bash
pnpm start:dev
```

Trong terminal khác, chạy `curl -fsS http://localhost:3000/agent/ping`. Phản hồi gồm `status` bằng `ok` và `timestamp`. Phép thử này chỉ kiểm tra máy chủ HTTP. Hãy gửi một lượt chat để kiểm tra cả mô hình.

- [Đăng nhập](http://localhost:3000/login) và [tài khoản cá nhân](http://localhost:3000/account) dùng phiên cookie.
- [Bảng quản trị](http://localhost:3000/dashboard) dành cho cấp 3 để quản lý tài khoản, hạn mức, cấu hình trợ lý và nhật ký.

## Tích hợp ứng dụng

Các lệnh sau dùng Bash, curl và Node.js. Dùng tài khoản thường cho client. Chỉ giữ khóa nhà cung cấp AI và khóa ký JWT trên máy chủ.

### Đăng nhập và lấy danh sách trợ lý

```bash
BASE=http://localhost:3000
read -rp 'Tài khoản Skull: ' SKULL_USER
read -rsp 'Mật khẩu: ' SKULL_PASS
echo
TOKEN=$(
  SKULL_USER="$SKULL_USER" SKULL_PASS="$SKULL_PASS" node -e '
    const { SKULL_USER: username, SKULL_PASS: password } = process.env;
    process.stdout.write(JSON.stringify({ username, password }))' |
  curl -fsS "$BASE/auth/login" -H 'Content-Type: application/json' --data-binary @- |
  node -pe 'JSON.parse(require("fs").readFileSync(0, "utf8")).access_token'
)
unset SKULL_PASS
curl -fsS "$BASE/agent/agents" -H "Authorization: Bearer $TOKEN"
```

### Gửi câu hỏi và nhận phản hồi

```bash
curl -N -sS "$BASE/agent/stream" \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -H 'Accept: text/event-stream' \
  --data '{"prompt":"Tôi có những công việc nội bộ nào hôm nay?","history":[]}'
```

`prompt` là chuỗi bắt buộc. `history` là mảng tùy chọn gồm các đối tượng có `role` là `user` hoặc `assistant` và `content` là chuỗi. Máy chủ lấy tối đa 12 tin nhắn cuối. Ứng dụng cần lưu hội thoại và gửi lại phần lịch sử cần thiết ở lượt sau.

Trên web, dùng `fetch` với phương thức `POST` và đọc `response.body`. Ghép các phần dữ liệu đến khi gặp dòng trống, rồi phân tích JSON sau tiền tố `data: `. Một lần đọc mạng có thể chứa một phần sự kiện hoặc nhiều sự kiện.

| Sự kiện | Cách xử lý |
| --- | --- |
| `chunk` | Ghép `content` vào câu trả lời theo `agentName`. |
| `emotion`, `tokens` | Cập nhật biểu cảm hoặc thống kê sử dụng nếu cần. |
| `info`, `warning`, `error` | Hiển thị thông báo ngay cả khi HTTP đã trả 200. |
| `done` | Kết thúc phần trả lời của một trợ lý. Tiếp tục đọc luồng. |
| `end` | Kết thúc toàn bộ lượt. |

Xem [kiểu dữ liệu](src/types/types.ts) và [controller](src/app.controller.ts). Máy chủ chờ tối đa 45 giây cho `chunk` đầu tiên và 180 giây cho toàn bộ lượt. Khi triển khai qua reverse proxy, tắt bộ đệm phản hồi cho đường dẫn SSE và đặt thời gian chờ phù hợp.

## Cấu hình

Danh sách đầy đủ nằm trong [.env.example](.env.example). Có thể bật từng tích hợp độc lập.

| Nhóm | Thiết lập |
| --- | --- |
| Xác thực | `JWT_TTL_SECONDS` mặc định 86400, phạm vi 60–604800 giây. Cấp 0–2 chịu hạn mức yêu cầu và token khi chat. |
| Gemini | `GOOGLE_API_KEY` dùng cho AI. Đặt `GEMINI_ROUTER_MODEL` để chọn model điều phối, hoặc `GEMINI_MODEL` cho cấu hình chung. Chọn model tài khoản có quyền dùng. |
| OpenAI | `OPENAI_API_KEY`, `OPENAI_MODEL` và `OPENAI_FALLBACK_ENABLED` điều khiển các trợ lý dùng OpenAI. Khi thiếu khóa, chúng dùng Gemini. Administrator vẫn dùng Gemini. |
| Google Workspace | Bật `GOOGLE_OAUTH_ENABLED`, đặt client ID, client secret, URI callback và `GOOGLE_TOKEN_ENCRYPTION_KEY`. Kết nối tại `/integrations/google/connect`. |
| Telegram | Bật `TELEGRAM_ENABLED`, cấu hình token và username bot. Mỗi bot chỉ chạy một poller. Khai báo nhóm được phép trong `TELEGRAM_GROUP_IDS`. |
| Email khôi phục | Cấu hình `APP_PUBLIC_URL`, `RESEND_API_KEY`, `MAIL_FROM` và `MAIL_ENCRYPTION_KEY`. Dùng địa chỉ gửi thuộc tên miền đã xác minh. |

Tạo khóa mã hóa Google và email riêng biệt bằng `openssl rand -base64 32`. Giữ ổn định các khóa giữa các lần triển khai. Khi chạy bản build, dùng `pnpm build` rồi `pnpm start:prod` từ thư mục gốc và giữ thư mục `assets/` để hiển thị thẻ và sticker.

## Kiểm thử

```bash
pnpm build
pnpm test --runInBand
pnpm test:cov
```

Bộ test Jest dùng mô hình giả lập. Để kiểm tra thủ công, thử đăng nhập, lấy danh sách trợ lý và gửi câu hỏi khi Telegram đang tắt. Nếu gặp HTTP 401, đăng nhập lại. Nếu luồng trả `warning`, kiểm tra hạn mức trong dashboard. Nếu không nhận được văn bản, kiểm tra khóa Gemini, quyền truy cập model và cấu hình proxy.

## Tài liệu kỹ thuật

- [Điều phối agent](docs/agent-execution.md) và [phân quyền công cụ](docs/authorization.md)
- [Cổng quản trị](docs/admin-console.md) và [Google Workspace](docs/workspaces-google.md)
- [Telegram cá nhân](docs/telegram.md), [nhóm](docs/telegram-groups.md) và [vai trò từng bot](docs/bot-roles-and-commands.md)
- [Hội thoại Handy](docs/handy-companion-implementation.md) và [định dạng phản hồi](docs/handy-presentation.md)
