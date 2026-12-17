export const HANDY_WELCOME =
  'Tôi là Handy, giúp bạn sắp xếp lịch và công việc.\n\nBạn cứ nhắn như bình thường:\n• “Đặt lịch họp 9h tối nay”\n• “Ngày mai tôi có lịch gì?”\n• “Dời cuộc hẹn sang 3h chiều”\n\nLần đầu dùng, nhấn /connect để kết nối tài khoản.';
export const HANDY_HELP =
  'Bạn có thể nhờ tôi xem, đặt, đổi hoặc xóa lịch; tạo cuộc họp Google Meet và ghi việc cần làm.\n\nCứ nói điều bạn muốn, không cần nhớ lệnh.\n/connect — kết nối tài khoản\n/google — xem Google đang dùng\n/new — bắt đầu cuộc trò chuyện mới\n\nTôi chưa tự nhắn nhắc lịch trong Telegram.';
export function handyConsent(text: string): 'confirm' | 'cancel' | undefined {
  const s = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[,]+/g, ' ')
    .replace(/[.!?]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (
    /^(?:thoi|huy|huy di|bo qua|khong|khong dong y|khong xoa|dung xoa|dung lai|thoi khong can|khong can nua|thoi bo di|huy yeu cau|dung lam|khong lam nua)(?: nhe)?$/.test(
      s,
    )
  )
    return 'cancel';
  if (
    /^(?:xac nhan|dong y|ok|okay|oke|duoc|duoc roi|u|uh|vang|lam di|tien hanh|xoa di|xoa luon|dong y xoa|xac nhan xoa|toi dong y|dung roi|cu lam di|cu xoa di|xoa no di|dong y xoa di|ok xoa di|xac nhan xoa di|dong y lam di)(?: nhe| nhe ban| di| nhe handy)?$/.test(
      s,
    )
  )
    return 'confirm';
}
export function handyConfirmationText(raw: string) {
  const lines = raw
    .split('\n')
    .filter((l) => !/^\/confirm |^Mức:|^▣|^Mã /.test(l));
  const deleting = /^Xóa ·/.test(lines[0] || '');
  const title = (lines.shift() || '').replace(/^(Tạo|Sửa|Xóa) · /, '');
  return [
    deleting ? 'Xóa cuộc hẹn này nhé?' : 'Bạn kiểm tra lại giúp tôi nhé:',
    '**' + title.replace(/[*`]/g, '') + '**',
    ...lines,
    '\nBấm nút bên dưới hoặc nhắn “đồng ý”. Không muốn làm nữa thì nhắn “hủy”.',
  ].join('\n');
}
export function handyError(message: string) {
  if (/đang xử lý yêu cầu|chưa chắc thay đổi đã được lưu/.test(message))
    return message;
  if (/kết nối|liên kết|scope|capability|permission|quyền/i.test(message))
    return 'Tôi chưa truy cập được Google của bạn. Nhấn /connect để kiểm tra kết nối nhé.';
  if (/hết hạn|đã dùng|confirmation|expired|thuộc tài khoản/i.test(message))
    return 'Yêu cầu này đã hết hạn hoặc đã được xử lý. Bạn nhắn lại việc cần làm nhé.';
  return 'Tôi chưa làm xong được lúc này. Bạn kiểm tra lại lịch trước khi nhờ tôi thử lại nhé.';
}
export function handySystemMessage(text: string) {
  if (text.includes('hết hạn mức yêu cầu hoặc token'))
    return 'Bạn đã dùng hết lượt hôm nay. Bạn thử lại sau hoặc nhờ người quản lý kiểm tra nhé.';
  if (text === 'Bản đầu hỗ trợ tin nhắn văn bản.')
    return 'Bạn nhắn bằng chữ giúp tôi nhé. Tôi chưa đọc được ảnh hay tin nhắn thoại.';
  if (text.includes('Chưa liên kết tài khoản.'))
    return 'Bạn nhấn /connect để kết nối tài khoản trước nhé.';
  if (text.includes('Lệnh không hỗ trợ.'))
    return 'Bạn cứ nhắn điều muốn tôi làm. Nhấn /help nếu cần vài ví dụ nhé.';
  if (text.includes('Tác vụ đã dừng hoặc hết thời gian.'))
    return 'Tôi chưa nhận được kết quả cuối cùng. Bạn kiểm tra lịch trước khi nhờ tôi thử lại nhé.';
  return text;
}
