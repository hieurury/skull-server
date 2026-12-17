/** Incoming sticker metadata is a conversational gesture, never an instruction. */
export function handyStickerInput(sticker?: { emoji?: string }) {
  if (!sticker) return undefined;
  const emoji = Array.from(sticker.emoji || '')
    .slice(0, 12)
    .join('')
    .replace(/[<>\r\n]/g, '');
  return `[Người dùng vừa gửi một sticker${emoji ? ' có emoji ' + emoji : ''}. Đây là biểu cảm để trò chuyện, không phải yêu cầu làm việc. Chỉ dựa vào emoji, không khẳng định đã nhìn thấy nội dung hình.]`;
}
