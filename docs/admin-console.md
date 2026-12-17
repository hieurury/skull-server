# Cổng tài khoản và bảng quản trị

Đã triển khai ngày 06/11/2026, cùng backend NestJS; không cần thêm frontend server hoặc deploy Vercel cho bản GUI này.

## Đường dẫn

- `/login`: đăng nhập tài khoản Skull, giao diện tối/pixel cùng hệ thống.
- `/account`: tài khoản cá nhân và liên kết Google.
- `/change-password`: đổi mật khẩu bằng mật khẩu hiện tại.
- `/forgot-password`: hướng dẫn yêu cầu quản trị viên cấp link khôi phục; chưa có email khôi phục tự động.
- `/reset-password#token=…`: đặt mật khẩu bằng link một lần, hết hạn 15 phút.
- `/dashboard`: tổng quan, quản lý trợ lý, quản lý người dùng, nhật ký.

Chỉ tài khoản đang hoạt động, quyền chính xác cấp 3, được tải dashboard và gọi mọi API `/admin/*`. Cấp 0–2 vẫn đăng nhập tài khoản cá nhân nhưng không vào dashboard. Quyền lấy mới từ Atlas trên mỗi request; không tin cấp quyền trong JWT cũ. Keeper tiếp tục quản trị bằng principal thật của người gọi, các công cụ quản trị mới yêu cầu cấp 3.

## GUI quản lý

Trợ lý: tạm dừng/mở lại, nguồn ưu tiên OpenAI/Gemini, model, bật/tắt Gemini dự phòng và hướng dẫn bổ sung về cách trả lời. Cấu hình lưu Atlas, nạp lại khi server khởi động, áp dụng cho lượt mới trong tiến trình hiện tại. Chưa đồng bộ cache giữa nhiều tiến trình server. Quyền công cụ và chủ sở hữu Google vẫn cố định trong backend, không thể sửa bằng prompt bổ sung.

Người dùng: tạo tài khoản, sửa tên, cấp 0–3, khóa/mở, hạn mức ngày và số còn lại. Không thể tự khóa/hạ quyền quản trị của chính mình qua bảng này. Cấp 0 theo cấu hình hiện tại không tự reset quota; tên trường `*_per_day` không thay đổi quy tắc reset này. Không thêm nút xóa tài khoản không thể hoàn tác vào GUI.

Khôi phục mật khẩu: mở người dùng → Tạo link đặt lại → gửi riêng cho đúng người đó. Không tự gửi qua Gmail cá nhân của admin. Token chỉ lưu dạng hash trên Atlas, có expiry và dùng một lần; nằm trong fragment của URL để tránh access log/referrer. Trang reset lấy token vào bộ nhớ rồi bỏ fragment khỏi thanh địa chỉ. Đổi/reset tăng phiên bản xác thực, làm mọi JWT web cũ mất hiệu lực. Không thay đổi liên kết Telegram/Google hoặc xóa dữ liệu cá nhân.

Cookie GUI HttpOnly, SameSite=Strict và Secure khi HTTPS; mutation dùng cookie cần Origin phù hợp. Bearer API hiện có vẫn được hỗ trợ. Trang có CSP nonce, no-store, no-referrer; nội dung tài khoản trong GUI được gán bằng textContent. Có giới hạn thử đăng nhập/đổi mật khẩu theo địa chỉ kết nối, nằm trong bộ nhớ tiến trình (sau reverse proxy có thể dùng chung bucket).

Nhật ký ghi thao tác cập nhật agent/người dùng và cấp link qua service quản trị mới. Không ghi key, password, nội dung link. Đây chưa phải audit toàn bộ mọi công cụ cũ của Keeper hoặc mọi endpoint cũ.

## OpenAI

Dán key duy nhất vào `.env` phía server:

```dotenv
OPENAI_API_KEY=
OPENAI_MODEL=gpt-6.1-terra
OPENAI_FALLBACK_ENABLED=true
# Tùy chọn; mặc định suy ra origin từ GOOGLE_REDIRECT_URI.
APP_PUBLIC_URL=https://skullapi.hieurury.id.vn
```

Không dùng `VITE_`/`NEXT_PUBLIC_` cho key. Dashboard chỉ hiển thị đã có key hay chưa, không trả lại key. Thay key/env cần restart.

Mặc định Spirit, Handy, Keeper ưu tiên OpenAI cho agent nghiệp vụ; Skull và hội thoại companion của Handy dùng Gemini nhẹ. Đầu ra công cụ tiếp tục đi qua backend hiện có và cùng kiểm tra quyền. Model ID có thể chỉnh trong GUI; cần bảo đảm tổ chức API có quyền truy cập model đó.

Dùng OpenAI Responses qua LangChain. Dự phòng bao quanh một lần gọi model, không chạy lại cả agent. Không stream một phần text từ lượt OpenAI có thể cần chuyển nhà cung cấp. Một lỗi tạm thời/quota thích hợp cho phép chuyển Gemini một lần; mạch tạm ngừng OpenAI 60 giây rồi thử lại ở lượt sau. Lỗi abort, schema, 400/401/403/404 không chuyển tự động. Công cụ đã chạy không bị gọi lại bởi lớp fallback; cơ chế Google action một lần vẫn giữ nguyên.

Không quay vòng key/project để tăng quota. Chưa thêm kế toán chi phí USD hoặc ngân sách tổng server mới trong lượt này.

## Keeper

Bổ sung công cụ cấp 3: `list_agent_settings`, `update_agent_settings`, `update_managed_user`, `create_password_reset_link`. Công cụ quản trị người dùng hiện có vẫn được giữ. Group không nhận các công cụ này hoặc nội dung khôi phục nhạy cảm.

## Kiểm chứng

- Build thành công, 327 tests / 29 suites qua.
- Runner `scripts/check-admin-portal.cjs`: 13 nhóm kiểm tra API + Chrome thật trên tài khoản QA Atlas, gồm chặn cấp 0–2, tạo tài khoản và lưu agent qua GUI, reset một lần, thu hồi JWT, CSRF, desktop/mobile, hạ quyền mất truy cập ngay. Tài khoản và cấu hình QA được dọn/hoàn nguyên trong finally.
- Preview tại `.local/dashboard-desktop.png`, `.local/dashboard-agents.png`, `.local/dashboard-mobile.png`; kết quả `.local/admin-portal-qa.json`.
- Key đã dán được đọc nhưng phép thử OpenAI trả 429 `credit_balance_exhausted`. Cần nạp/claim API credit trước khi xác minh lượt thành công thực tế trên OpenAI. Không khẳng định OpenAI đã hoạt động với credit hiện tại.
- Thử OpenAI lỗi → Gemini bằng công cụ giả trả QA_OK: thực thi công cụ đúng một lần. Luồng AppService cũng nhận được text và token sau fallback. Không dùng dữ liệu Google thật trong thử nghiệm.

Cập nhật UI: đã sửa thẻ đóng thiếu ở logo của shell trang tài khoản khiến form bị ép ngang. Đã xác nhận trực tiếp trang HTTPS trong trình duyệt người dùng; thêm kiểm tra cấu trúc cho login/account/change/reset/forgot. Tổng kiểm thử hiện 332 / 30 suites.
