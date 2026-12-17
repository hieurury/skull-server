# Kế hoạch cải thiện nhân vật và hội thoại Handy

Ngày nghiên cứu: 06/11/2026. Trạng thái: đề xuất, chưa thay đổi runtime hoặc cài thư viện.

## Kết luận đề xuất

Giữ NestJS/LangChain, Telegram và Atlas đang có. Thêm lớp nhân vật hội thoại có trí nhớ và trạng thái liên tục; chỉ đưa nghiệp vụ Calendar vào khi người dùng thực sự giao việc. Học cách thiết kế nhân vật của SillyTavern, tham khảo biểu cảm của AIRI, tham khảo tổ chức trí nhớ của Letta/Mem0, và dùng đánh giá nhiều lượt để chọn giải pháp. Không chuyển toàn bộ server sang một framework khác ngay.

## Các nguyên nhân đã kiểm tra trong mã

- `src/agents/handy/infomation.ts` chủ yếu mô tả nghiệp vụ, quyền và quy trình Calendar; hướng dẫn này luôn vào ngữ cảnh.
- `src/app.service.ts` gắn công cụ Google và hướng dẫn nghiệp vụ vào mọi lượt Handy, kể cả xã giao. Đây là yếu tố có thể kéo cuộc trò chuyện về công việc; cần kiểm chứng qua A/B.
- Lịch sử chỉ giữ sáu cặp tin gần nhất; chưa có bản tóm tắt phiên hoặc trí nhớ dài hạn về sở thích và các câu chuyện chung.
- `mood` có được lưu nhưng không được đưa vào lượt model tiếp theo để điều tiết chuyển trạng thái.
- Sticker chủ yếu được cho phép cho chào/cảm ơn hoặc khi yêu cầu rõ; chưa có tài nguyên khớp các trạng thái buồn, giận dỗi, ngại, mệt.
- Sửa bằng ví dụ cho từng câu đã có ích nhưng chưa chứng minh khả năng tổng quát qua nhiều lượt, đổi chủ đề hoặc cách hỏi khác.
- Model mặc định Handy là `google-genai:gemini-3.1-flash-lite`; môi trường hiện không ghi đè. Chưa có so sánh mù về chất lượng hội thoại tiếng Việt với model khác.

## Nguồn tham khảo đã đọc

| Nguồn | Giá trị thực tế | Cách dùng đề xuất |
| --- | --- | --- |
| https://github.com/SillyTavern/SillyTavern | Character cards, lorebooks và hệ sinh thái hội thoại nhân vật | Tham khảo cách tách mô tả, ví dụ đối thoại và thông tin chỉ nạp khi liên quan; không thay Telegram bằng giao diện ST |
| https://docs.sillytavern.app/usage/core-concepts/characterdesign/ | Personality, scenario, first message, dialogue examples | Thiết kế bộ nhân vật Handy có phiên bản; hạn chế nhồi quá nhiều prompt cố định |
| https://docs.sillytavern.app/extensions/expression-images/ | Chọn biểu cảm tương ứng hình ảnh; có nhiều cách phân loại | Ánh xạ trạng thái sang sticker có sẵn, không phát ảnh ngẫu nhiên chỉ để trông có cảm xúc |
| https://github.com/moeru-ai/airi | Dự án nhân vật đồng hành, tương tác giọng nói và hiển thị nhân vật | Tham khảo cách tổ chức tương tác/nhân vật; không đưa toàn bộ stack vào A51 chỉ để làm Telegram text/sticker |
| https://github.com/letta-ai/letta-code | Runtime hiện tại của Letta, trí nhớ, định danh, kỹ năng | Tham khảo tách persona, người dùng và kinh nghiệm; đánh giá SDK nếu trí nhớ tự xây không đạt |
| https://docs.letta.com/agent-sdk/memory | Persona/human memory và củng cố trí nhớ nền | Giữ persona gốc ổn định; học thông tin người dùng riêng, không cho trí nhớ thay quyền thực thi |
| https://github.com/mem0ai/mem0 | Lớp trí nhớ cho người dùng, agent, phiên; SDK và workflow tích hợp | Ứng viên cho thử nghiệm trí nhớ, không phải bộ máy cảm xúc; kiểm tra phiên bản, provider và chi phí trước khi chọn |
| https://github.com/langchain-ai/langmem | Trích xuất và củng cố trí nhớ, tác vụ nền; triển khai chính Python | Tham khảo thiết kế thay vì thêm một dịch vụ Python ngay cho backend TypeScript |
| https://github.com/promptfoo/promptfoo | Đánh giá prompt/model với cấu hình lặp lại được | Chạy trên máy tính để so sánh nhiều lượt, không chạy bộ đánh giá nặng trên A51 |
| https://www.promptfoo.dev/docs/configuration/expected-outputs/model-graded/llm-rubric/ | Chấm bằng rubric | Kết hợp kiểm tra xác định, model chấm và đọc mẫu; điểm model chấm không thay cho chất lượng thực tế |

Letta đã chuyển mã đang phát triển sang `letta-ai/letta-code`; không lập kế hoạch tích hợp từ server V1 cũ theo trí nhớ về MemGPT. Mem0 hiện có skills `mem0-integrate` và `mem0-test-integration`, nhưng đó là hỗ trợ người phát triển tích hợp; cài skill không tự biến Handy thành một nhân vật có cá tính. SillyTavern công bố AGPL-3.0, AIRI MIT, Letta Apache-2.0; việc tham khảo kiến trúc khác với chép module trực tiếp.

## Kiến trúc đề xuất

1. Hồ sơ nhân vật cố định: giọng, cách xưng hô, sở thích, quan điểm nhẹ, kiểu hài hước, điều không thích, cách phản ứng theo quan hệ/ngữ cảnh. Tách khỏi quyền và quy trình Calendar.
2. Trạng thái phiên: chủ đề, nhịp hội thoại, sắc thái gần đây, điều đang nói dở và mức thân mật đã thể hiện. Chuyển trạng thái từ từ; có thời gian trở lại bình thường, không bốc thăm cảm xúc mỗi lượt.
3. Trí nhớ người dùng: điều người dùng thực sự nói, tùy chọn đã xác nhận, câu chuyện cần nối tiếp. Lưu theo account và bot, có nguồn, ngày, độ tin cậy, cơ chế sửa/quên. Không biến suy đoán cảm xúc thành sự thật lâu dài. Nhóm không tự nhận trí nhớ riêng từ chat cá nhân.
4. Hội thoại: phân biệt tâm sự, đùa, hỏi kiến thức, giao việc và kết hợp. Câu nhắc tới công việc chưa phải lệnh. Khi mơ hồ mặc định tiếp tục trò chuyện; hành động thật vẫn qua quyền và xác nhận hiện có.
5. Cách thể hiện: một câu chữ, sticker đơn hoặc kết hợp. Dữ liệu lịch dùng thẻ thật; lời xã giao không bị đóng thẻ. Có thể thêm một câu mang sắc thái sau kết quả nếu hữu ích, không nhắc lại dữ liệu.
6. Bộ nhớ nghiệp vụ riêng: lịch thực phải đọc Google theo độ mới phù hợp. Trí nhớ hội thoại không được tự khẳng định lịch còn đúng hoặc thao tác đã thành công.

## Thứ tự làm và đầu ra

### 0. Ghi đường cơ sở và bộ thử nhiều lượt

Tạo 80–120 tình huống tiếng Việt, gồm chuỗi 5–15 lượt: đùa nhẹ, nói bóng gió, than mệt, đổi chủ đề, kể chuyện, quay lại chuyện hôm trước, xin lỗi, trêu rồi giao việc, giao việc rồi nói chuyện, im lâu quay lại. Chạy trên dữ liệu giả, không thay đổi Google thật. Ghi token, số request, thời gian, tỷ lệ kéo về công việc và chất lượng giọng điệu. Bộ thử được tách phần phát triển và phần chưa dùng để viết ví dụ.

Đầu ra: tập dữ liệu, báo cáo baseline, mẫu lỗi đã phân loại. Các mục tiêu dưới đây là tiêu chí thử nghiệm, không phải kết quả đã đạt.

### 1. Tách nhân vật khỏi nghiệp vụ

Viết bộ persona có phiên bản cho Handy, với nhiều cách biểu đạt mỗi tình huống, không một câu trả lời cố định cho từng từ khóa. Ví dụ tính cách: điềm tĩnh, hài hước khô, quan tâm qua chi tiết, đôi lúc ngại hoặc lười theo cách trêu; không biến vẻ lạnh thành quở trách.

Nạp ít hướng dẫn ở chat thường; chỉ nạp kiến thức/công cụ nghiệp vụ khi thực sự giao việc. Giữ đường xử lý nhanh an toàn cho lệnh Calendar rõ ràng. Phần quyết định phải xét ngữ cảnh, không chỉ regex hoặc sự xuất hiện của từ “lịch”, “mail”, “file”.

Đầu ra: prompt/context builder và bộ persona; giảm phản hồi mời giao việc vô cớ trên phần thử chưa thấy.

### 2. Thêm trí nhớ và củng cố phiên

Bắt đầu bằng Atlas hiện tại: hồ sơ sở thích nhỏ + tóm tắt phiên + một số ký ức có nguồn liên quan. Chỉ truy xuất một lượng nhỏ cần cho câu hiện tại. Củng cố theo lô hoặc khi phiên dài, không gọi một model ghi nhớ riêng sau mọi tin. Khi dữ liệu lớn mới thử semantic retrieval và Mem0 so với baseline này.

Đầu ra: nhớ đúng sau phiên dài/khởi động lại; hỗ trợ người dùng nhắn “nhớ điều này”, “quên chuyện đó”; không lẫn người dùng hoặc kênh riêng/nhóm.

### 3. Trạng thái cảm xúc và biểu cảm

Đưa trạng thái phiên vào model và nhận gợi ý trạng thái mới cùng nội dung trả lời. Giới hạn thay đổi cực đoan, cho phép cảm xúc trở về nền. Trạng thái là cách biểu diễn nhân vật, không phải điểm phạt người dùng hay lý do bỏ việc.

Thiết kế thêm sticker Handy cho thích thú, cười nhẹ, ngại, bực nhẹ, buồn, mệt/lười, quan tâm và suy nghĩ. Mỗi trạng thái có thể có biến thể. Cho phép sticker trong các đoạn đùa/tán gẫu phù hợp, thay cho điều kiện chủ yếu chào/cảm ơn hiện nay; vẫn có chống lặp và không dùng sticker thay thông tin thiết yếu.

Đầu ra: trạng thái có tính liên tục, hình hợp với lời, không spam và không nhảy vui/buồn vô cớ.

### 4. So sánh model và chi phí

Giữ cùng bộ dữ liệu, persona, trí nhớ và công cụ khi so sánh model đang dùng với một đến hai model khác có thể truy cập. Chọn theo tiếng Việt, hiểu ý trêu/nói bóng gió, tính nhất quán, tool correctness, độ trễ và giá thực tế. Không tăng temperature hoặc đổi model theo cảm giác rồi kết luận đã tự nhiên.

Chat thường đặt mục tiêu một lượt gọi model để sinh lời và chọn biểu cảm, không thêm classifier cảm xúc mặc định. Trí nhớ/embedding được lưu và cache có chọn lọc; tác vụ nền có hạn mức. A51 ưu tiên điều phối/API và Atlas; chưa đặt mục tiêu chạy model hội thoại hoặc avatar 3D tại máy.

Đầu ra: báo cáo A/B có ước lượng chi phí theo lưu lượng đo được, rồi mới quyết định có cần Mem0/Letta hay model khác.

### 5. Đưa vào sử dụng có đo lường

Bật riêng Handy sau cờ cấu hình, giữ phương án quay lui. Chạy lại bộ kiểm thử công cụ/queue/xác nhận và bộ hội thoại chưa dùng để phát triển. Mục tiêu ban đầu: không thao tác dữ liệu trong tình huống chỉ tán gẫu; không bịa ký ức; đa số mẫu được chấm ít nhất 4/5 về tự nhiên và đúng nhân vật; tỷ lệ kéo về công việc không cần thiết dưới 5% trên tập đánh giá. Cần đọc mẫu, không chỉ tin model tự chấm. Sau khi đạt mới mở cho Skull/Spirit/Keeper với persona riêng.

## Những gì chưa làm trong lượt nghiên cứu

Chưa cài repo hoặc skill, chưa đổi model, chưa thêm dịch vụ trí nhớ, chưa gửi hội thoại sang nhà cung cấp mới, chưa triển khai thay đổi runtime. Chưa có benchmark phần cứng A51 hay A/B giữa các framework để tuyên bố framework nào nhanh/rẻ hơn. Tự chủ mở chuyện và nhắc việc chủ động là giai đoạn riêng sau khi hội thoại có chất lượng, không thêm các tin nhắn định kỳ để giả lập cảm xúc.

## Cập nhật sau triển khai — 06/11/2026

Đã hoàn thành phiên bản companion đầu tiên cho Handy và bộ 14 sticker, với trí nhớ Atlas, đầu ra xã giao có cấu trúc và kiểm tra hồi quy. Xem [báo cáo triển khai và số đo](handy-companion-implementation.md). Các framework trí nhớ bên ngoài chưa được thêm vì baseline hiện tại đủ để thử nghiệm; chủ động mở chuyện/nhắc nền vẫn là giai đoạn riêng.
