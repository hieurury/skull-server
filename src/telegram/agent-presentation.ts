import { handyCalendarData } from './handy-results';
import { BOT_POLICY, isBotName } from '../agents/policy/bot-policy';
export type ReplyKind = 'chat' | 'capabilities' | 'list' | 'detail' | 'task';
function normalized(text: string) {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}
export function replyKind(request: string): ReplyKind {
  const s = normalized(request);
  if (
    !/\b(khi|neu|khong|tai sao|vi sao|lam the nao|trong mat|theo ban|nguoi khac)\b/.test(
      s,
    ) &&
    /\b(ban co the lam gi|co the lam gi|ban lam duoc gi|ban la ai|gioi thieu ban than|thong tin ve ban|chuc nang cua|kha nang cua|giup duoc gi|ho tro nhung gi)\b/.test(
      s,
    )
  )
    return 'capabilities';
  if (
    /\b(liet ke|danh sach|xem lich|lich hom nay|lich ngay mai|lich trinh cua toi|bieu do|thong ke|tim email|tim mail|file cua toi|cac cong viec)\b/.test(
      s,
    )
  )
    return 'list';
  if (
    /\b(tom tat|doc mail|doc thu|doc email|doc docs|doc tai lieu|kiem tra|han muc|quyen cua toi|ho so cua toi|chi tiet|bao cao)\b/.test(
      s,
    )
  )
    return 'detail';
  if (
    /\b(tao|xoa|cap nhat|chinh sua|doi lich|doi gio|dat lich|soan thu|gui mail|gui email|gui thu|ghi file|luu file|them cong viec|khoa tai khoan)\b/.test(
      s,
    )
  )
    return 'task';
  return 'chat';
}
const CAPABILITIES: Record<string, string[]> = {
  skull: ['Tìm, đọc và tóm tắt Gmail', 'Soạn thư, gửi mail theo quyền đã cấp'],
  spirit: [
    'Tra cứu thông tin, thời tiết và lịch điện',
    'Đọc/tạo file Drive và Google Docs',
    'Thêm nội dung vào Docs, sửa file văn bản',
  ],
  handy: [
    'Xem, tạo, sửa và xóa sự kiện Calendar',
    'Tạo lịch họp kèm Google Meet',
    'Quản lý công việc và kế hoạch nội bộ',
  ],
  keeper: [
    'Xem hồ sơ, quyền và hạn mức của bạn',
    'Quản trị tài khoản Skull theo quyền admin',
    'Kiểm soát truy cập, khóa và điều chỉnh hạn mức',
  ],
};
export function capabilityCard(character: string) {
  if (!isBotName(character)) return '';
  const name = character.toUpperCase();
  const pending =
    character === 'skull'
      ? 'Nhắc thư tự động: chưa bật'
      : character === 'handy'
        ? 'Nhắc lịch tự động: chưa bật'
        : character === 'keeper'
          ? 'Không truy cập Google riêng của người khác'
          : 'File phải được cấp quyền cho ứng dụng';
  return [
    `\`▣ ${name} · CHỨC NĂNG\``,
    BOT_POLICY[character].role,
    ...CAPABILITIES[character].map((x) => '▪ ' + x),
    '▫ ' + pending,
  ].join('\n');
}
export function presentReply(character: string, request: string, text: string) {
  const kind = replyKind(request);
  if (kind === 'capabilities') return capabilityCard(character) || text;
  if (kind === 'chat') return text.replace(/^`?[▣■][^\n]*`?\n?/, '').trim(); // Real conversation never receives a forced status card.
  if (/^(?:`)?[▣■]/.test(text.trim())) {
    if (character !== 'handy') return text;
    text = text.replace(/^`?[▣■][^\n]*`?\n?/, '').trim();
  }
  const label =
    kind === 'list' ? 'DANH SÁCH' : kind === 'detail' ? 'THÔNG TIN' : 'TÁC VỤ';
  return `\`▣ ${character.toUpperCase()} · ${label}\`\n${text.trim()}`;
}
export function systemCard(character: string, text: string) {
  if (/^(?:`)?[▣■]/.test(text.trim())) return text;
  const s = normalized(text);
  const state =
    /\b(khong|chua|het|bi khoa|that bai|khong con|khong the)\b/.test(s)
      ? 'CHƯA HOÀN TẤT'
      : 'TRẠNG THÁI';
  return `\`▣ ${character.toUpperCase()} · ${state}\`\n${text}`;
}
export function googleDataCard(
  character: string,
  operation: string,
  data: any,
  request = '',
) {
  if (character === 'handy' && operation.startsWith('calendar.'))
    return handyCalendarData(operation, data, request);
  const lines = [
    `\`▣ ${character.toUpperCase()} · ${operation.endsWith('.list') ? 'DANH SÁCH' : 'THÔNG TIN'}\``,
  ];
  const items = data.items || data.files || data.messages;
  if (Array.isArray(items)) {
    if (!items.length) lines.push('Không có kết quả trong phạm vi đã tra cứu.');
    for (const item of items.slice(0, 12)) {
      let label =
        item.summary ||
        item.name ||
        item.snippet ||
        (data.messages ? 'Email · ' + item.id : item.id);
      const start = item.start?.dateTime || item.start?.date;
      if (start) {
        const date = new Date(start);
        if (!Number.isNaN(date.getTime()))
          label +=
            ' · ' +
            new Intl.DateTimeFormat('vi-VN', {
              timeZone: 'Asia/Ho_Chi_Minh',
              dateStyle: 'short',
              timeStyle: 'short',
            }).format(date);
      }
      lines.push('▪ ' + String(label).replace(/[\r\n]/g, ' '));
    }
    if (items.length > 12 || data.nextPageToken)
      lines.push('▫ Có thêm kết quả; có thể thu hẹp theo ngày/từ khóa.');
  } else if (data.headers) {
    for (const h of data.headers.filter((x: any) =>
      ['from', 'subject'].includes(x.name.toLowerCase()),
    ))
      lines.push(
        (h.name.toLowerCase() === 'from' ? 'Từ: ' : 'Tiêu đề: ') + h.value,
      );
    lines.push(
      String(data.text || data.snippet || '(Không có nội dung văn bản)').slice(
        0,
        1800,
      ),
    );
  } else if (typeof data.text === 'string')
    lines.push(
      data.title || data.file?.name || 'Nội dung',
      data.text.slice(0, 1800),
    );
  else if (data.summary)
    lines.push(data.summary, data.start?.dateTime || data.start?.date || '');
  else return ''; // Unknown shapes stay with the specialist; never dump arbitrary objects/secrets.
  return lines.join('\n');
}
