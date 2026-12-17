import { calendarRequestedTiming } from '../../agents/policy/calendar-request';
import { calendarReadRange } from '../../agents/policy/calendar-read-range';
import { impactLabel, Impact } from '../../agents/policy/impact';
import { canAutoExecute } from '../../agents/policy/autonomy';
import { z } from 'zod';
import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { tool } from 'langchain/tools';
import {
  principalFromConfig,
  Principal,
  requireAccess,
} from '../../auth/execution-context';
import { BOT_POLICY, isBotName } from '../../agents/policy/bot-policy';
import { GoogleService } from './google.service';
import { GoogleWorkspaceService } from './google-workspace.service';
import { readInput, writeInput } from './workspace-input';

const definitions: Record<string, [string, string]> = {
  'gmail.list': [
    'gmail_search',
    'Tìm thư Gmail của người đang gọi, trả ID để dùng gmail_read.',
  ],
  'gmail.read': [
    'gmail_read',
    'Đọc nội dung văn bản email theo messageId thuộc Gmail người gọi.',
  ],
  'gmail.send': [
    'gmail_prepare_send',
    'Soạn bản xem trước email để người dùng xác nhận gửi. Chưa gửi mail.',
  ],
  'drive.list': [
    'drive_list',
    'Liệt kê file Drive ứng dụng có quyền của người gọi.',
  ],
  'drive.readText': [
    'drive_read_text',
    'Đọc file text/plain có ID được cấp quyền cho ứng dụng.',
  ],
  'docs.read': ['docs_read', 'Đọc Google Docs theo fileId được cấp quyền.'],
  'docs.create': [
    'docs_prepare_create',
    'Tạo Google Docs mới theo yêu cầu. Nếu backend trả success thì đã tạo; google_preview thì đang chờ xác nhận.',
  ],
  'docs.append': [
    'docs_prepare_append',
    'Chuẩn bị thêm văn bản vào cuối Docs; không thay toàn bộ tài liệu.',
  ],
  'drive.createText': [
    'drive_prepare_create_text',
    'Tạo file văn bản .txt mới trên Drive theo yêu cầu; đọc trạng thái success/preview trong kết quả.',
  ],
  'drive.replaceText': [
    'drive_prepare_replace_text',
    'Chuẩn bị thay toàn bộ nội dung file .txt; phải xem trước và xác nhận.',
  ],
  'calendar.get': [
    'calendar_get_event',
    'Đọc chi tiết sự kiện Google theo eventId. Nếu chưa biết ID, dùng calendar_list_events để tìm, không bắt người dùng tự đi lấy ID.',
  ],
  'calendar.update': [
    'calendar_prepare_update',
    'Chuẩn bị sửa sự kiện Google: eventId lấy từ lịch thật, changes gồm title/description hoặc cả start/end ISO. Không sửa chuỗi lặp. Backend tự thực hiện mức thấp/bình thường; chỉ google_preview mới cần xác nhận.',
  ],
  'calendar.delete': [
    'calendar_prepare_delete',
    'Chuẩn bị xóa đúng một sự kiện Google theo eventId từ tra cứu thật. Nếu nhiều sự kiện phù hợp thì hỏi chọn, không đoán ID. Luôn trả bản hỏi lại cho việc xóa. Người dùng bấm Đồng ý hoặc nhắn xác nhận tự nhiên, không chép mã. Không xóa toàn bộ lịch.',
  ],
  'calendar.list': [
    'calendar_list_events',
    'Xem lịch Google của người gọi trong khoảng from/to ISO; mặc định 7 ngày tới. Không cộng thêm 7 giờ vào UTC iso; giờ địa phương phải giữ +07:00. Khoảng tương đối đơn giản do backend tính lại.',
  ],
  'calendar.create': [
    'calendar_prepare_event',
    'Tạo sự kiện Google Calendar. start ISO bắt buộc; end không có thì backend dùng thời lượng 60 phút. Mặc định giờ Việt Nam, không khách mời. Lịch cá nhân theo yêu cầu rõ ràng được tạo ngay; có khách mời thì trả bản xem trước. Đọc trạng thái kết quả, không hỏi duyệt thời lượng mặc định.',
  ],
};
export function googleToolNames(character: string): string[] {
  if (!isBotName(character)) return [];
  return [...BOT_POLICY[character].read, ...BOT_POLICY[character].write].map(
    (op) => definitions[op][0],
  );
}
export function googlePreviewText(value: {
  confirmation: string;
  impact?: string;
  preview: { operation: string; data: any; event?: any; notice?: string };
}) {
  if (value.preview.event || value.preview.operation === 'calendar.create') {
    const e = value.preview.event || {
      title: value.preview.data.title,
      start: { dateTime: value.preview.data.start },
      end: { dateTime: value.preview.data.end },
      guestCount: value.preview.data.attendees?.length || 0,
    };
    const date = (v: any) =>
      v?.dateTime
        ? new Intl.DateTimeFormat('vi-VN', {
            timeZone: 'Asia/Ho_Chi_Minh',
            dateStyle: 'short',
            timeStyle: 'short',
          }).format(new Date(v.dateTime))
        : v?.date || '';
    const changes = value.preview.data.changes;
    const lines = [
      '▣ HANDY · CHỜ XÁC NHẬN',
      (value.preview.operation === 'calendar.delete'
        ? 'Xóa · '
        : value.preview.operation === 'calendar.create'
          ? 'Tạo · '
          : 'Sửa · ') + e.title,
      date(e.start) + ' → ' + date(e.end),
    ];
    if (changes?.title !== undefined) lines.push('Tên mới: ' + changes.title);
    if (changes?.start)
      lines.push(
        'Giờ mới: ' +
          date({ dateTime: changes.start }) +
          ' → ' +
          date({ dateTime: changes.end }),
      );
    if (changes?.description !== undefined)
      lines.push('Mô tả: ' + changes.description);
    lines.push(
      'Mức: ' + (impactLabel[value.impact as Impact] || 'Bình thường'),
    );
    if (e.guestCount) lines.push('Có thông báo tới khách mời.');
    lines.push('/confirm ' + value.confirmation);
    return lines.join('\n');
  }
  return `CHƯA THỰC HIỆN — ${value.preview.operation}\nKiểm tra nội dung bên dưới. Để xác nhận tại chính bot này, gửi:\n/confirm ${value.confirmation}\nMã chỉ dùng một lần trong 10 phút. Không gửi mã nếu bạn muốn hủy.\n\n${JSON.stringify(value.preview, null, 2)}`;
}
@Injectable()
export class GoogleBotTools {
  constructor(
    private readonly google: GoogleService,
    private readonly workspace: GoogleWorkspaceService,
  ) {}
  private async connection(actor: Principal) {
    requireAccess(actor, 1);
    const list = await this.google.list(actor);
    const connection = list.connections.find((c) => c.status === 'connected');
    if (!connection)
      throw new ServiceUnavailableException(
        'Chưa kết nối Google. Gửi /connect để cấp quyền.',
      );
    return String(connection._id);
  }
  forCharacter(character: string, userMessage = '') {
    if (!isBotName(character)) return [];
    const policy = BOT_POLICY[character];
    const completed = new Map<string, unknown>();
    return [...policy.read, ...policy.write].map((operation) => {
      const writing = (policy.write as readonly string[]).includes(operation);
      const schema = (writing ? writeInput.options : readInput.options).find(
        (o) => o.shape.operation.value === operation,
      )!.shape.data;
      const agentSchema =
        operation === 'calendar.create'
          ? z
              .object({
                title: z.string().min(1).max(200),
                start: z.string().datetime({ offset: true }),
                end: z.string().datetime({ offset: true }).optional(),
                timeZone: z.string().default('Asia/Ho_Chi_Minh'),
                description: z.string().max(50000).default(''),
                attendees: z.array(z.string().email()).max(20).default([]),
                meet: z.boolean().default(false),
              })
              .strict()
          : schema;
      return tool(
        async (data: any, config) => {
          try {
            const actor = principalFromConfig(config);
            const connectionId = await this.connection(actor);
            if (writing) {
              if (operation === 'calendar.create')
                data = { ...data, ...calendarRequestedTiming(userMessage) };
              if (operation === 'calendar.create' && !data.end)
                data = {
                  ...data,
                  end: new Date(Date.parse(data.start) + 3600000).toISOString(),
                };
              const fingerprint = JSON.stringify({ operation, data });
              if (completed.has(fingerprint))
                return JSON.stringify(completed.get(fingerprint));
              if (JSON.stringify(data).length > 5000)
                throw new Error(
                  'Nội dung quá dài để xem trước trong chat; rút gọn còn tối đa 5000 ký tự.',
                );
              completed.set(fingerprint, {
                success: false,
                error:
                  'Yêu cầu này đã bắt đầu trong lượt hiện tại. Không tự chạy lại; kiểm tra kết quả trước khi thử lại.',
              });
              const preview = await this.workspace.prepare(
                actor,
                connectionId,
                { operation, data },
                { userMessage },
              );
              if (
                !preview.confirmationRequired &&
                operation !== 'calendar.delete' &&
                canAutoExecute(operation, data, userMessage)
              ) {
                const result = await this.workspace.confirm(
                  actor,
                  connectionId,
                  preview.confirmation,
                  [...policy.write],
                );
                const receipt = { ...result, type: 'google_receipt' };
                completed.set(fingerprint, receipt);
                return JSON.stringify(receipt);
              }
              const result = { type: 'google_preview', ...preview };
              completed.set(fingerprint, result);
              return JSON.stringify(result);
            }
            const result = await this.workspace.read(actor, connectionId, {
              operation,
              data:
                operation === 'calendar.list'
                  ? { ...data, ...calendarReadRange(userMessage) }
                  : data,
            });
            return JSON.stringify({ type: 'google_data', operation, result });
          } catch (error: any) {
            return JSON.stringify({
              success: false,
              error: error.message || 'Không hoàn tất yêu cầu Google.',
            });
          }
        },
        {
          name: definitions[operation][0],
          description: definitions[operation][1],
          schema: agentSchema as any,
        },
      );
    });
  }
  async cancel(actor: Principal, character: string, confirmation: string) {
    if (!isBotName(character) || !BOT_POLICY[character].write.length)
      throw new Error('Không thể hủy yêu cầu này.');
    return this.workspace.cancel(
      actor,
      await this.connection(actor),
      confirmation,
      [...BOT_POLICY[character].write],
    );
  }
  async confirm(actor: Principal, character: string, confirmation: string) {
    if (!isBotName(character) || !BOT_POLICY[character].write.length)
      throw new Error('Bot này không có quyền xác nhận thao tác Google.');
    const id = await this.connection(actor);
    return this.workspace.confirm(actor, id, confirmation, [
      ...BOT_POLICY[character].write,
    ]);
  }
}
