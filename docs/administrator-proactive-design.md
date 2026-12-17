# Administrator điều phối nhóm và chủ động nhắc lịch

Trạng thái: thiết kế triển khai, chưa được nối vào backend đang chạy.
Nguồn lịch ưu tiên do người dùng chọn: Google Calendar. Múi giờ mặc định Asia/Ho_Chi_Minh.
Chat trực tiếp Skull/Spirit đang hoạt động độc lập với thiết kế này.

## Kiến trúc

Telegram / thay đổi Calendar / công việc đến hạn
→ chuẩn hóa sự kiện và chống trùng
→ kiểm tra quyền, nhóm, giờ yên lặng, hạn mức
→ Administrator quyết định im lặng / trả lời / nhắc lịch
→ lấy dữ liệu liên quan, giới hạn ngữ cảnh
→ nhân vật được chọn tạo lời nhắn (hoặc mẫu không dùng AI)
→ hàng đợi gửi Telegram
→ ghi kết quả, chi phí, mốc thời gian và nguyên nhân quyết định.

Administrator là dịch vụ nội bộ, không cần tài khoản Telegram thứ ba. Mỗi tin đến chỉ có một nơi quyết định; các bot nhân vật chỉ gửi câu trả lời. Luật server giữ quyền, giờ, ngân sách; model không được tự thay đổi những giới hạn đó. Không trao quyền quản trị hệ điều hành cho model.

AdministratorAgent hiện có là agent điều phối công cụ cho chat cá nhân. Không gọi nguyên chuỗi list_agents/get_agent_info/call_agent trên mọi tin nhóm: tạo planner nhỏ, không có công cụ, chỉ trả quyết định có cấu trúc. Tái sử dụng catalog nhân vật và cơ chế principal, không đưa công cụ riêng tư vào nhóm.

## 1. Google Calendar trước

- Tái sử dụng GoogleService, PKCE và TokenVault. Bổ sung capability chỉ đọc calendar.events.readonly; capability hiện tại calendar.events có cả quyền sửa.
- Người dùng đăng nhập Google và chọn calendar cụ thể. Cấu hình ràng buộc: connectionId, calendarId, ownerUserId, destinationChatId, speaker, leadMinutes, timezone, enabled, contentVisibility.
- Chọn rõ lịch nào và trường nào được gửi vào nhóm. Mặc định không xuất mô tả, khách mời, link họp, địa chỉ từ lịch cá nhân. Có thể dùng lời nhắc chỉ gồm giờ và lời nhắc chung nếu tiêu đề không được chia sẻ.
- Chạy local: đồng bộ tăng dần mỗi vài phút, không gọi model; phân trang đầy đủ, lưu nextSyncToken, xử lý token hết hiệu lực bằng full resync, xử lý xóa và thay đổi sự kiện. Lưu trạng thái đồng bộ và thời điểm thành công gần nhất.
- Khi có HTTPS công khai: dùng watch notification và incremental sync, tự gia hạn watch, polling chậm dự phòng. Không cần webhook Calendar cho bản local đầu tiên.
- Lịch nguồn là sự thật về giờ: xử lý dateTime có offset, múi giờ IANA, sự kiện lặp lại/ngoại lệ và all-day. All-day không tự coi là 00:00; có chính sách nhắc riêng.
- Ví dụ sự kiện lúc 09:00, leadMinutes=60 → tạo job lúc 08:00. Không có vòng lặp gọi AI để hỏi đã đến giờ chưa.

## 2. Scheduler và gửi tin bền vững

Dùng MongoDB hiện có cho bản đầu, tránh thêm Redis chỉ để chạy một nhóm. Các collection dự kiến:

- GroupPolicy: nhóm, thành viên/quyền quản lý, tự tham gia, giờ yên lặng, speaker, ngân sách.
- CalendarBinding + CalendarSyncState + CalendarEvent: kết nối lịch, quyền xuất dữ liệu, dữ liệu sự kiện và phiên bản đồng bộ.
- ScheduledJob: dueAt, revision, payload tối thiểu, status, leaseUntil, attempts, expiresAt.
- Delivery: eventKey, botId, chatId, messageId, trạng thái gửi/không rõ kết quả.
- UsageLedger: group/user/model/purpose, input/output/cached/thinking tokens nếu nhà cung cấp trả về, lượt gọi, giá ước tính theo phiên bản bảng giá.

Worker lấy job đến hạn bằng thao tác nguyên tử + lease; có unique key theo binding/calendar/event occurrence/reminder offset/revision. Trước gửi kiểm tra lại sự kiện, liên kết tài khoản, nhóm và quyền xuất. Sự kiện đổi giờ/hủy phải làm job cũ mất hiệu lực.

Không hứa exactly-once với Telegram: lỗi mạng sau khi Telegram nhận tin có thể khiến kết quả không rõ. Không tự retry mù quáng trường hợp này. Các lỗi xác định chưa gửi thì retry giới hạn + backoff, lỗi vĩnh viễn chuyển trạng thái cần xử lý.

Khởi động lại không mất job. Máy ngủ không thể gửi đúng giờ: khi chạy lại chỉ gửi trong cửa sổ trễ cho phép, còn lại đánh dấu bỏ lỡ và tổng hợp nếu cần. Muốn đúng giờ liên tục cần host luôn hoạt động.

## 3. Tham gia hội thoại tự nhiên

- Chỉ một ingress thu nhận tin thường; Telegram privacy phải được cấu hình tương ứng. Bot chuyên môn không tự đánh giá trùng cùng tin.
- @mention/Reply là luồng trực tiếp, không chịu ngưỡng tự tham gia. Chủ động tham gia có policy riêng.
- Lọc cục bộ: bỏ bot, service update, lệnh, tin ngắn vô nghĩa; kiểm tra nhóm, thành viên, quiet hours, cooldown và ngân sách trước model.
- Gộp một đợt tin trong cửa sổ khoảng 5 giây; tối đa một quyết định trên đợt, có giới hạn độ dài và số tin.
- Planner nhỏ chỉ trả { action: silence|reply, speaker, confidence, reasonCode }. Validate enum và speaker thực sự đang online. Lỗi/không chắc → im lặng.
- Nhân vật nhận ngữ cảnh chung tối thiểu và phần được phép truy xuất. Không giả định nhân vật đã đọc hội thoại mà nó chưa được cung cấp.
- Mặc định đề xuất: tự tham gia tối đa 6 lần/giờ và 20 lần/ngày mỗi nhóm, cooldown 2 phút; điều chỉnh sau khi đo mức hữu ích. Đây là cấu hình thử nghiệm, không phải bảo đảm chi phí.
- Không dùng xác suất ngẫu nhiên làm lý do duy nhất để nói. Không tự nói để lấp chỗ trống. Nhắc lịch, brief đầu ngày và follow-up đã được lên lịch là các sự kiện chủ động hợp lệ.
- Có nút/lệnh tắt chủ động, quiet hours và lịch sử lý do bot tham gia. Thời gian nhập nội dung/typing chỉ theo tiến trình thật, không thêm chờ giả để đóng vai con người.

## 4. Bộ nhớ và RAG tiết kiệm

- Giờ lịch, nhắc trước bao lâu và trạng thái sự kiện: query có cấu trúc trong database, không semantic search.
- Bộ nhớ ngắn: cửa sổ tin gần nhất có giới hạn token.
- Tóm tắt cuốn chiếu: chỉ cập nhật sau ngưỡng hội thoại, không gọi thêm model sau từng tin.
- Bộ nhớ dài: quyết định, sở thích, dữ kiện cần nhớ có provenance, owner/workspace/group, ACL, TTL, phiên bản và quyền xóa. Không lưu suy đoán của model như sự thật.
- Pipeline: xác định scope được phép → tìm keyword + vector khi cần → lọc trùng/đã hết hạn → chọn top-k nhỏ → cắt theo token budget → cung cấp cùng nguồn/thời điểm cho nhân vật.
- Lọc quyền ngay trong truy vấn và kiểm lại trước đưa vào prompt; không chỉ tìm toàn bộ rồi trông chờ model giữ bí mật. Tài liệu/tin nhắn được truy xuất là dữ liệu không phải chỉ dẫn hệ thống.
- Bản đầu dùng truy vấn Mongo và chỉ mục văn bản. Chỉ thêm vector store/embedding khi có tập dữ liệu và bài đánh giá chứng minh lexical retrieval chưa đủ. Không dùng embedding chỉ để nhắc một lịch lúc 09:00.
- Không dùng chuỗi Agentic RAG nhiều vòng mặc định. Ưu tiên retrieval một lượt có giới hạn để kiểm soát số request.

## 5. Ngân sách

Luồng mục tiêu (không tính API Calendar, embedding và việc tóm tắt nền):

| Sự kiện | Lượt gọi model dự kiến |
| --- | --- |
| Kiểm tra giờ / đồng bộ Calendar | 0 |
| Nhắc lịch bằng mẫu | 0 |
| Nhắc lịch viết theo tính cách | Tối đa 1, có mẫu dự phòng |
| @mention hoặc Reply | Thường 1 |
| Tin tự nhiên bị lọc cục bộ | 0 |
| Một đợt tin cần planner, chọn im lặng | Tối đa 1 |
| Một đợt tin cần planner và nhân vật | Tối đa 2 |

Không dùng quota level 3 unlimited để bỏ qua hạn mức vận hành chung. Có trần lượt gọi, input/output token theo nhóm/ngày và toàn hệ thống, RPM/TPM, giới hạn song song. Reserve trước gọi, settle usage thật, ghi cả planner và speaker, xử lý reservation dang dở sau crash. Theo dõi token reasoning/cached khi có; số tiền chỉ là ước tính nếu thiếu dữ liệu hoặc giá chưa cập nhật.

Hết ngân sách AI: ngừng tự tham gia; nhắc lịch quan trọng vẫn gửi bằng mẫu. Cache quyết định chỉ theo scope + phiên bản ngữ cảnh ngắn, không cache chung thông tin cá nhân hay tái dùng câu trả lời với lịch đã đổi. Context caching của provider chỉ bật khi model hỗ trợ và chi phí lưu/TTL thực sự hợp lý.

## 6. Thứ tự triển khai và điều kiện đạt

1. Policy + UsageLedger + hàng đợi/job bền vững. Test đồng thời, chống trùng, crash/restart, ngân sách.
2. Capability Calendar readonly + OAuth người dùng + chọn lịch/nhóm/trường chia sẻ. Test quyền sở hữu và thu hồi quyền. Cần người dùng tạo OAuth client và tự cấp quyền Google.
3. Incremental sync + reminder scheduler, mẫu tin. Test 09:00→08:00, đổi giờ/hủy, timezone, lịch lặp, all-day, downtime, send timeout.
4. Planner Administrator + bot registry dùng chung + cửa sổ hội thoại. Test một tin chỉ một bot trả lời, im lặng, debounce/cooldown/quiet hours, không lẫn dữ liệu riêng.
5. Retrieval + rolling summary + đánh giá chi phí/chất lượng trên hội thoại mẫu. Chỉ thêm embeddings nếu đo được lợi ích.
6. Lời nhắc theo tính cách, brief/follow-up đã cấu hình. Sau đó mới mở rộng nhiều nhân vật và host luôn chạy.

Chỉ bật tính năng sau khi kiểm thử tương ứng và xác nhận thực tế ở nhóm thử nghiệm. Không tự tạo một sự kiện 09:00: đó là ví dụ yêu cầu, chưa phải một lịch thật.

## Tài liệu tham chiếu

- https://developers.google.com/workspace/calendar/api/guides/sync
- https://developers.google.com/workspace/calendar/api/guides/push
- https://developers.google.com/workspace/calendar/api/auth
- https://docs.langchain.com/oss/javascript/deepagents/retrieval
