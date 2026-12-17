import { pixelCalendarCard } from './pixel-templates';
type Span = { text: string; open?: string; close?: string };
const escape = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
/** A conservative Markdown subset. Raw HTML is always treated as text. */
function inline(text: string): Span[] {
  const spans: Span[] = [];
  const tokens =
    /(`[^`\n]+`|\*\*[^*\n]+\*\*|__[^_\n]+__|~~[^~\n]+~~|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|(?<!\w)\*[^*\n]+\*(?!\w))/g;
  let cursor = 0;
  for (const match of text.matchAll(tokens)) {
    if (match.index! > cursor)
      spans.push({ text: text.slice(cursor, match.index) });
    const value = match[0];
    if (value.startsWith('`'))
      spans.push({
        text: value.slice(1, -1),
        open: '<code>',
        close: '</code>',
      });
    else if (value.startsWith('**') || value.startsWith('__'))
      spans.push({ text: value.slice(2, -2), open: '<b>', close: '</b>' });
    else if (value.startsWith('~~'))
      spans.push({ text: value.slice(2, -2), open: '<s>', close: '</s>' });
    else if (value.startsWith('[')) {
      const parts = value.match(/^\[([^\]]+)\]\((.+)\)$/)!;
      try {
        const url = new URL(parts[2]);
        if (
          !['https:', 'http:'].includes(url.protocol) ||
          url.username ||
          url.password
        )
          throw Error();
        spans.push({
          text: parts[1],
          open: `<a href="${escape(url.href)}">`,
          close: '</a>',
        });
      } catch {
        spans.push({ text: value });
      }
    } else spans.push({ text: value.slice(1, -1), open: '<i>', close: '</i>' });
    cursor = match.index! + value.length;
  }
  if (cursor < text.length) spans.push({ text: text.slice(cursor) });
  return spans;
}
function parse(text: string): Span[] {
  const spans: Span[] = [];
  let code: string[] | null = null;
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  for (const [i, line] of lines.entries()) {
    const newline = i < lines.length - 1 ? '\n' : '';
    if (/^\s*```[^`]*$/.test(line)) {
      if (code) {
        spans.push(
          {
            text: code.join('\n'),
            open: '<pre><code>',
            close: '</code></pre>',
          },
          { text: newline },
        );
        code = null;
      } else code = [];
      continue;
    }
    if (code) {
      code.push(line);
      continue;
    }
    const heading = line.match(/^#{1,6}\s+(.+)$/);
    if (heading)
      spans.push({
        text: heading[1].replace(/^\*\*|\*\*$/g, ''),
        open: '<b>',
        close: '</b>',
      });
    else spans.push(...inline(line.replace(/^\s*[-*]\s+/, '• ')));
    if (newline) spans.push({ text: newline });
  }
  if (code)
    spans.push({
      text: code.join('\n'),
      open: '<pre><code>',
      close: '</code></pre>',
    });
  return spans;
}
export function formatTelegramMessages(
  text: string,
): Array<{ html: string; plain: string }> {
  const messages: Array<{ html: string; plain: string }> = [];
  let html = '',
    plain = '';
  const flush = () => {
    if (plain.length) messages.push({ html, plain });
    html = '';
    plain = '';
  };
  for (const span of parse(text)) {
    let piece = '';
    const append = () => {
      if (piece) {
        html += (span.open || '') + escape(piece) + (span.close || '');
        plain += piece;
        piece = '';
      }
    };
    for (const point of Array.from(span.text)) {
      if (plain.length + piece.length + point.length > 3500) {
        append();
        flush();
      }
      piece += point;
    }
    append();
  }
  flush();
  return messages;
}
export const TELEGRAM_STYLE_PROMPT = `TRÌNH BÀY TELEGRAM: Phân biệt giao tiếp xã giao và kết quả công việc. Chào hỏi, cảm xúc, trò chuyện tự nhiên: văn bản thông thường, không nhãn pixel/tiêu đề/bullet gượng ép. Giới thiệu chức năng, danh sách, dữ liệu, trạng thái, báo cáo hoặc thao tác: thẻ pixel gọn. Phong cách pixel tối giản cho các thẻ tác vụ, nhãn trạng thái dạng ▣ TÊN BOT · TRẠNG THÁI, tối đa 4–6 dòng cho một kết quả đơn. Không tự vẽ bảng/khung rộng, không thêm báo cáo lặp lại nếu backend đã đưa thẻ kết quả. Báo kết quả hoặc câu trả lời chính ở đầu. Dùng đoạn ngắn, tối đa một tiêu đề ngắn khi cần; dùng **in đậm** cho trạng thái/nhãn quan trọng và bullet cho các mục song song. Chỉ dùng 0–1 emoji phù hợp, giữ cá tính nhưng không rườm rà. Không dùng bảng Markdown, tiêu đề nhiều cấp, dấu phân cách dài hay JSON thô trong câu trả lời thông thường. Ngày giờ ghi rõ và thống nhất, link dùng nhãn ngắn [Mở trên Google](URL). Không lộ ID kỹ thuật hoặc tên tool nếu người dùng không hỏi. Không thêm câu hỏi xã giao “bạn có cần gì nữa không” sau mỗi kết quả.`;

/** User-facing receipt; provider IDs remain in storage, not the default chat presentation. */
export function googleResultMessage(operation: string, result: any): string {
  if (operation.startsWith('calendar.'))
    return pixelCalendarCard(operation, result);
  const labels: Record<string, string> = {
    'calendar.create': 'Đã tạo lịch trên Google Calendar',
    'calendar.update': 'Đã cập nhật lịch trên Google Calendar',
    'calendar.delete': 'Đã xóa sự kiện trên Google Calendar',
    'docs.create': 'Đã tạo Google Docs',
    'docs.append': 'Đã thêm nội dung vào Google Docs',
    'drive.createText': 'Đã tạo file trên Drive',
    'drive.replaceText': 'Đã cập nhật file trên Drive',
    'gmail.send': 'Đã gửi email',
  };
  const lines = [`**${labels[operation] || 'Đã hoàn tất'}**`];
  if (result.title || result.name) lines.push(result.title || result.name);
  const date = (v: any) =>
    v?.dateTime
      ? new Intl.DateTimeFormat('vi-VN', {
          timeZone: 'Asia/Ho_Chi_Minh',
          dateStyle: 'short',
          timeStyle: 'short',
        }).format(new Date(v.dateTime))
      : v?.date;
  if (result.start) lines.push('• Bắt đầu: ' + date(result.start));
  if (result.end) lines.push('• Kết thúc: ' + date(result.end));
  if (result.start) lines.push('• Múi giờ: Việt Nam');
  if (result.conferenceStatus === 'pending')
    lines.push('Google đang tạo link Meet.');
  for (const [value, label] of [
    [result.url || result.webViewLink, 'Mở trên Google'],
    [result.meetUrl, 'Vào Google Meet'],
  ]) {
    if (!value) continue;
    try {
      const url = new URL(value);
      if (url.protocol === 'https:' && /(^|\.)google\.com$/.test(url.hostname))
        lines.push(`[${label}](${url.href})`);
    } catch {
      /* No untrusted link rendering. */
    }
  }
  return lines.join('\n');
}
