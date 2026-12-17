# Handy companion — triển khai ngày 06/11/2026

Đã triển khai riêng Handy: trò chuyện theo persona `handy-v3`, trí nhớ có nguồn, trạng thái biểu cảm và bộ 14 sticker. Giữ NestJS/LangChain/Atlas hiện có; chưa cần thêm Mem0, Letta hay dịch vụ Python trên A51.

## Cách hoạt động

- Chat thường dùng một yêu cầu model để sinh lời, nhận diện ý định và chọn biểu cảm bằng đầu ra có cấu trúc. Không nạp bộ công cụ Google vào cuộc trò chuyện xã giao.
- Lệnh công việc rõ ràng đi thẳng vào agent nghiệp vụ hiện có. Yêu cầu công việc diễn đạt gián tiếp được chuyển tiếp sau bước hiểu ý định; do đó không phải mọi lượt đều chỉ có một request.
- Persona nằm ở `assets/personas/handy/persona.json`: điềm tĩnh, ít lời, hài hước nhẹ, quan tâm kín đáo. Không kết thúc mọi câu bằng lời mời giao việc; không bịa kết quả công cụ hoặc trải nghiệm ngoài đời.
- Trí nhớ lưu Atlas theo tài khoản và phạm vi: chat riêng tách nhóm, mỗi người trong nhóm cũng tách nhau. Tối đa 60 dữ kiện có câu nguồn, truy xuất tối đa 6 dữ kiện, tóm tắt phiên tối đa 600 ký tự. Dữ kiện công việc đang diễn ra hết hạn sau 7 ngày; sở thích không có hạn mặc định. Truy xuất hiện dùng từ khóa và độ mới, chưa phải vector RAG.
- Chỉ nhận dữ kiện từ lời người dùng có căn cứ; không biến câu hỏi thành sở thích, không lưu khóa/mật khẩu vào trí nhớ companion. Có thể nói “nhớ là tôi thích…” hoặc “quên chuyện…”. Quên cũng xóa ngữ cảnh phiên để không nhắc lại nội dung vừa bỏ.
- `/new` xóa mạch hội thoại và trạng thái phiên, giữ các sở thích đã nhớ. Cảm xúc phiên trở về nền sau 45 phút không tương tác; cảm xúc không cấp quyền, chặn việc hoặc phạt người dùng.
- Chat tự nhiên dùng text; dữ liệu/công cụ tiếp tục dùng mẫu trả về phù hợp. ID card dành cho hỏi về bản thân/chức năng.
- Sticker được chọn theo trạng thái, chống lệch cảm xúc và hạn chế lặp. Mặc định cách nhau 90 giây; yêu cầu gửi sticker trực tiếp có thể bỏ qua khoảng chờ. Không thay thế thông tin thiết yếu bằng sticker.
- Handy nhận sticker đầu vào dựa trên emoji metadata Telegram, không nhận diện hình ảnh. Trong nhóm chỉ phản hồi sticker khi người dùng reply Handy.

## Bộ hình

Giữ avatar tóc trắng ngắn, mắt hổ phách, sơ mi và nét lạnh nhẹ. Bổ sung 8 sticker: amused, shy, annoyed, sad, tired, caring, thinking, excited; tổng cộng 14 hình đã xuất bản trong [bộ Handy](https://t.me/addstickers/HandyOfficeSkullMember_by_hieurury_handy_bot).

Nguồn ảnh, prompt và manifest được lưu tại `assets/telegram/handy/`. Bản xem tám hình mới: `companion-preview.png`; gói tải: `handy-companion-v3.zip`. Ảnh có nền trong suốt, kích thước 512×512, giữ các sticker cũ.

## Kiểm chứng

- Build thành công; 312 kiểm thử thuộc 26 bộ đã qua, gồm công cụ, hàng đợi, xác nhận, phân tách trí nhớ, quên và sticker.
- 100 tình huống gồm 80 xã giao và 20 giao việc đã qua các kiểm tra tự động về ý định, diễn đạt kỹ thuật không cần thiết, chuyển bot hiển nhiên và nhớ dữ kiện mẫu. Ba lượt lỗi hạn mức nhà cung cấp ở lần đầu đã chạy lại thành công. Đây không phải chứng nhận 100% chất lượng văn phong.
- Thử hội thoại nhiều lượt phát hiện và sửa hai lỗi: nhớ nhầm câu hỏi, tái đưa dữ kiện vừa quên vào lịch sử. Kiểm tra quên cuối cùng chạy đủ 5 lượt và không khôi phục dữ kiện đã bỏ.
- Thử Atlas với dữ liệu QA riêng xác nhận lưu qua phiên service mới, tách chat riêng/nhóm và quên; dữ liệu QA đã được dọn. Không thực hiện thao tác Calendar thật trong các bài đánh giá này.
- Đối chiếu cùng 6 lời nhắn xã giao: luồng cũ 52.759 token, mới 7.953 token, giảm 84,9% trên mẫu này. Không suy rộng thành mức giảm cho mọi tác vụ hoặc cam kết độ trễ.
- Chấm mù bằng model trên 6 cặp chọn bản mới 6/6; điểm tự nhiên/đúng persona/phù hợp của bản mới đều 5/5 trong mẫu nhỏ này. Bản cũ tự kéo về công việc ở 3/6 mẫu, bản mới 0/6. Đây là đánh giá hỗ trợ, vẫn cần quan sát sử dụng thật.
- Giữ `gemini-3.1-flash-lite`: 2.5 Flash không còn dùng được qua endpoint thử; 3.5 Flash có một lỗi 503 rồi thử lại thành công; 3.8 Flash gặp timeout nên không chuyển production. Không gửi lịch sử chat thật trong thử nghiệm model.

Kịch bản nằm ở `test/evals/handy-dialogues.json`; các runner `scripts/eval-handy-*.cjs`. Báo cáo thô nằm trong `.local/evals/` và log `.local/`, không đưa lên git.

## Cấu hình và giới hạn

```dotenv
HANDY_COMPANION_ENABLED=true
GEMINI_CONVERSATION_MODEL=
HANDY_STICKER_COOLDOWN_MS=90000
```

Model để trống dùng model hiện có hoặc mặc định 3.1 Flash Lite. Đặt `HANDY_COMPANION_ENABLED=false` rồi restart để quay về luồng cũ.

Chưa mở companion mới cho Skull/Spirit/Keeper. Quyền Google, chủ sở hữu tài khoản, xác nhận thao tác và cơ chế hàng đợi hiện có được giữ. Chưa thêm Google tools trong nhóm, nhắc lịch/mail nền, tự mở chuyện hoặc dịch vụ tự khởi động backend. Trí nhớ chưa có hợp nhất mâu thuẫn ngữ nghĩa; ưu tiên nguồn mới với ngày ghi nhận. Tiếp tục cải thiện từ hội thoại thực tế thay vì hứa phản ứng như con người ở mọi tình huống.

## Trạng thái chạy

Đã nạp backend mới trên máy tính lúc khoảng 16:58 ngày 06/11/2026. Trang kết nối HTTPS trả HTTP 200; log khởi động xác nhận đủ Skull, Spirit, Handy và Keeper nhận tin Telegram. Companion được bật cho Handy. Chưa có phép thử hội thoại Telegram thật sau deploy; các đánh giá hội thoại ở trên dùng dữ liệu QA.
