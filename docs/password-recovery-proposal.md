# Đề xuất khôi phục mật khẩu qua email

Trạng thái 06/11/2026: mới là hướng thiết kế; chưa bật gửi email tự động. Link do admin cấp dùng một lần đã có sẵn.

Chọn một MailService riêng của hệ thống, ưu tiên Resend HTTPS API cho backend Node/NestJS trên máy tính/A51. Nodemailer là thư viện SMTP, không phải dịch vụ phát thư; nếu chọn SMTP về sau thì thêm adapter Nodemailer mà không đổi PasswordService. Không dùng Gmail OAuth của từng người hay quyền của bot Skull để gửi thư khôi phục hệ thống.

## Trải nghiệm

1. Người dùng khai báo và xác minh email khôi phục từ trang tài khoản. Chỉ địa chỉ đã xác minh mới được dùng. Email Google đã liên kết có thể là lựa chọn gợi ý, không tự coi mọi email được nhập là đã xác minh.
2. Trang Quên mật khẩu cho nhập tên tài khoản hoặc email, bấm Gửi link đặt lại. Hiển thị cùng thông báo cho tài khoản tồn tại/không tồn tại; không tiết lộ địa chỉ email đầy đủ trước đăng nhập.
3. Gửi email tên Skull, một nút Đặt lại mật khẩu và dòng hết hạn sau 15 phút. Có bản text, không bật click/open tracking cho thư khôi phục.
4. Trang mới cho nhập mật khẩu mới + nhập lại; không cần username hay mã chép tay. Dùng lại token hash, expiry, atomic consume, tăng authVersion hiện tại; không gửi mật khẩu qua email.
5. Gửi thông báo sau khi đổi thành công. Admin cấp 3 vẫn tạo link thủ công như trước; Keeper cấp 3 cũng dùng cùng service.

## Những phần cần bổ sung

- account recoveryEmail + trạng thái xác minh, email thay đổi phải xác minh lại. Xác minh email mới không tự cấp quyền truy cập dữ liệu Google.
- Verification token riêng mục đích, lưu hash và hạn dùng; quy tắc trùng email phải rõ ràng để không khôi phục nhầm tài khoản.
- Public forgot endpoint: chống dò tài khoản, thời gian phản hồi không phụ thuộc rõ rệt tài khoản có tồn tại, hạn gửi theo IP/tài khoản/email, cooldown, ngăn queue spam.
- MailService và outbox Atlas có lease, retry có giới hạn, idempotency khi provider hỗ trợ; lỗi gửi thư không làm khóa tài khoản hoặc đổi mật khẩu.
- Phần tử UI cho đang gửi, đã nhận yêu cầu, gửi lại sau cooldown, link hết hạn, đổi thành công và liên hệ admin. Không giả vờ đã gửi khi provider chưa được cấu hình.
- Domain/subdomain gửi riêng (ví dụ notify.hieurury.id.vn), cấu hình DNS xác minh SPF/DKIM trên Cloudflare theo provider, DMARC phù hợp; địa chỉ gửi ví dụ Skull <account@notify.hieurury.id.vn>.
- Cấu hình server dự kiến: RESEND_API_KEY, MAIL_FROM, APP_PUBLIC_URL. Không đưa key lên client hoặc dashboard response.

Tham khảo: https://nodemailer.com/smtp, https://resend.com/docs/send-with-nodejs, https://resend.com/docs/dashboard/domains/introduction, https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html.
