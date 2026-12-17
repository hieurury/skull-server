import {
  actionImpact,
  inferImpact,
  maxImpact,
  actionNeedsConfirmation,
} from '../../agents/policy/impact';
import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
  ConflictException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { createHash, randomBytes } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import { Principal, requireAccess } from '../../auth/execution-context';
import { objectId, validate } from '../../tasks/input-validation';
import { GoogleService } from './google.service';
import { GoogleCapability } from './google-client.factory';
import { GoogleAction } from './google.schema';
import { TokenVault } from './token-vault';
import {
  GoogleRead,
  GoogleWrite,
  readInput,
  writeInput,
} from './workspace-input';
const digest = (s: string) => createHash('sha256').update(s).digest('hex');
const GOOGLE = 'https://www.googleapis.com';
export function encodeMail(input: {
  to: string[];
  subject: string;
  body: string;
}) {
  const subject = `=?UTF-8?B?${Buffer.from(input.subject).toString('base64')}?=`;
  const body =
    Buffer.from(input.body)
      .toString('base64')
      .match(/.{1,76}/g)
      ?.join('\r\n') ?? '';
  return Buffer.from(
    `To: ${input.to.join(', ')}\r\nSubject: ${subject}\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${body}`,
  ).toString('base64url');
}
function capability(op: string): GoogleCapability {
  return op.startsWith('calendar.')
    ? 'calendar'
    : op === 'gmail.send'
      ? 'gmail_send'
      : op.startsWith('gmail.')
        ? 'gmail_read'
        : 'drive';
}
@Injectable()
export class GoogleWorkspaceService {
  constructor(
    private readonly google: GoogleService,
    private readonly config: ConfigService,
    private readonly vault: TokenVault,
    @InjectModel(GoogleAction.name)
    private readonly actions: Model<GoogleAction>,
  ) {}
  private async client(actor: Principal, connectionId: string, op: string) {
    requireAccess(actor, 1);
    if (op === 'calendar.list' || op === 'calendar.get') {
      try {
        return await this.google.clientForOwner(
          actor,
          connectionId,
          'calendar_readonly',
        );
      } catch (e: any) {
        if (e.getStatus?.() !== 403) throw e;
      }
    }
    return this.google.clientForOwner(actor, connectionId, capability(op));
  }
  private async request(
    client: OAuth2Client,
    url: string,
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE' = 'GET',
    data?: any,
    responseType: 'json' | 'text' = 'json',
    headers?: Record<string, string>,
  ) {
    // URLs are constructed exclusively from fixed Google origins and encoded identifiers.
    try {
      return (
        await client.request<any>({
          url,
          method,
          data,
          responseType,
          headers,
          retry: false,
          timeout: 20000,
        })
      ).data;
    } catch (e: any) {
      const status = Number(e.response?.status);
      throw new ServiceUnavailableException(
        status === 412
          ? 'Sự kiện đã thay đổi sau bản xem trước. Hãy tra cứu và chuẩn bị lại, chưa áp dụng thay đổi này.'
          : status === 403
            ? 'Google từ chối thao tác. Kiểm tra API đã bật, quyền OAuth và quyền với dữ liệu.'
            : status === 404
              ? 'Google không tìm thấy dữ liệu hoặc tài khoản chưa được cấp quyền.'
              : 'Google chưa xác nhận thao tác thành công. Kiểm tra kết quả trước khi thử lại.',
      );
    }
  }
  async prepare(
    actor: Principal,
    connectionId: string,
    input: unknown,
    context?: { userMessage: string },
  ) {
    const payload = validate(writeInput, input);
    const client = await this.client(actor, connectionId, payload.operation);
    let calendarSnapshot: any;
    if (
      payload.operation === 'calendar.delete' ||
      payload.operation === 'calendar.update'
    ) {
      const event = await this.request(
        client,
        `${GOOGLE}/calendar/v3/calendars/primary/events/${encodeURIComponent(payload.data.eventId)}`,
      );
      if (!event.etag || event.status === 'cancelled')
        throw new BadRequestException(
          'Sự kiện không còn hoạt động hoặc không có phiên bản để đối chiếu.',
        );
      if (event.recurrence?.length)
        throw new BadRequestException(
          'Chưa hỗ trợ thay đổi toàn bộ chuỗi lặp. Chọn đúng một lần hẹn trong danh sách lịch.',
        );
      calendarSnapshot = {
        id: event.id,
        title: event.summary || '(Không có tiêu đề)',
        start: event.start,
        end: event.end,
        url: event.htmlLink,
        etag: event.etag,
        guestCount: event.attendees?.length || 0,
        recurringInstance: Boolean(event.recurringEventId),
        privateProperties: event.extendedProperties?.private || {},
        impact: maxImpact(
          event.extendedProperties?.private?.skullImpact,
          inferImpact(event.summary || ''),
        ),
      };
    }
    const impact = actionImpact(
      payload.operation,
      context?.userMessage || '',
      payload.data,
      calendarSnapshot,
    );
    const confirmation = randomBytes(32).toString('base64url');
    const confirmationHash = digest(confirmation);
    await this.actions.create({
      ownerUserId: actor.userId,
      ownerAccountId: actor.accountId,
      connectionId,
      confirmationHash,
      impact,
      encryptedPayload: this.vault.encrypt(
        JSON.stringify({ payload, calendarSnapshot, impact }),
        `action:${actor.userId}:${confirmationHash}`,
      ),
      operation: payload.operation,
      status: 'pending',
      expiresAt: new Date(Date.now() + 600000),
    });
    return {
      impact,
      confirmationRequired: actionNeedsConfirmation(
        payload.operation,
        impact,
        payload.data,
        calendarSnapshot,
      ),
      confirmation,
      preview: calendarSnapshot
        ? {
            ...payload,
            event: calendarSnapshot,
            notice: calendarSnapshot.guestCount
              ? 'Google sẽ thông báo thay đổi/hủy tới khách mời.'
              : 'Chỉ thay đổi sự kiện này trên lịch chính của bạn.',
          }
        : payload,
      expiresInSeconds: 600,
      notice:
        'Xem nội dung trước khi xác nhận. Thao tác chỉ được thực hiện một lần.',
    };
  }
  async cancel(
    actor: Principal,
    connectionId: string,
    confirmation: string,
    allowedOperations: string[],
  ) {
    requireAccess(actor, 1);
    validate(objectId, connectionId);
    if (!/^[A-Za-z0-9_-]{43}$/.test(confirmation))
      throw new BadRequestException('Invalid confirmation');
    const action = await this.actions
      .findOneAndUpdate(
        {
          ownerUserId: actor.userId,
          ownerAccountId: actor.accountId,
          connectionId,
          confirmationHash: digest(confirmation),
          operation: { $in: allowedOperations },
          status: 'pending',
          expiresAt: { $gt: new Date() },
        },
        { $set: { status: 'cancelled' } },
        { returnDocument: 'after' },
      )
      .exec();
    if (!action) throw new ConflictException('Yêu cầu đã dùng hoặc hết hạn.');
  }
  async confirm(
    actor: Principal,
    connectionId: string,
    confirmation: string,
    allowedOperations?: string[],
  ) {
    requireAccess(actor, 1);
    validate(objectId, connectionId);
    if (!/^[A-Za-z0-9_-]{43}$/.test(confirmation))
      throw new BadRequestException('Invalid confirmation');
    const action = await this.actions
      .findOneAndUpdate(
        {
          ownerUserId: actor.userId,
          ownerAccountId: actor.accountId,
          connectionId,
          confirmationHash: digest(confirmation),
          ...(allowedOperations
            ? { operation: { $in: allowedOperations } }
            : {}),
          status: 'pending',
          expiresAt: { $gt: new Date() },
        },
        { $set: { status: 'executing' } },
        { returnDocument: 'after' },
      )
      .select('+encryptedPayload')
      .exec();
    if (!action) {
      const previous = await this.actions
        .findOne({
          ownerUserId: actor.userId,
          ownerAccountId: actor.accountId,
          connectionId,
          confirmationHash: digest(confirmation),
          ...(allowedOperations
            ? { operation: { $in: allowedOperations } }
            : {}),
        })
        .select('+encryptedResult')
        .exec();
      if (previous?.status === 'succeeded' && previous.encryptedResult)
        return JSON.parse(
          this.vault.decrypt(
            previous.encryptedResult,
            `action-result:${actor.userId}:${digest(confirmation)}`,
          ),
        );
      if (previous?.status === 'executing')
        throw new ConflictException(
          'Tôi đang xử lý yêu cầu này. Bạn chờ tin nhắn kết quả nhé.',
        );
      if (previous?.status === 'uncertain')
        throw new ConflictException(
          'Tôi chưa chắc thay đổi đã được lưu. Bạn kiểm tra lại lịch trước khi thử tiếp nhé.',
        );
      throw new ConflictException(
        'Yêu cầu đã dùng, hết hạn hoặc không thuộc tài khoản này.',
      );
    }
    try {
      const stored = JSON.parse(
        this.vault.decrypt(
          action.encryptedPayload,
          `action:${actor.userId}:${action.confirmationHash}`,
        ),
      );
      const payload = validate(writeInput, stored.payload || stored);
      const client = await this.client(actor, connectionId, payload.operation);
      const result = await this.write(
        client,
        payload,
        stored.calendarSnapshot,
        stored.impact,
      );
      const receipt = {
        success: true,
        operation: payload.operation,
        result,
        impact: stored.impact || 'normal',
      };
      await this.actions
        .updateOne(
          { _id: action._id },
          {
            $set: {
              status: 'succeeded',
              encryptedResult: this.vault.encrypt(
                JSON.stringify(receipt),
                `action-result:${actor.userId}:${action.confirmationHash}`,
              ),
            },
            $unset: { encryptedPayload: 1 },
          },
        )
        .exec();
      return {
        success: true,
        operation: payload.operation,
        result,
        impact: stored.impact || 'normal',
      };
    } catch (e) {
      // A network timeout may happen after Google committed a write. Never retry automatically.
      await this.actions
        .updateOne(
          { _id: action._id },
          { $set: { status: 'uncertain' }, $unset: { encryptedPayload: 1 } },
        )
        .exec();
      throw e;
    }
  }
  private async write(
    client: OAuth2Client,
    payload: GoogleWrite,
    snapshot?: any,
    impact = 'normal',
  ): Promise<any> {
    switch (payload.operation) {
      case 'calendar.delete':
      case 'calendar.update': {
        if (!snapshot?.etag || snapshot.id !== payload.data.eventId)
          throw new BadRequestException(
            'Thiếu bản xem trước sự kiện; chuẩn bị lại yêu cầu.',
          );
        const url = `${GOOGLE}/calendar/v3/calendars/primary/events/${encodeURIComponent(payload.data.eventId)}?sendUpdates=${snapshot.guestCount ? 'all' : 'none'}`;
        if (payload.operation === 'calendar.delete') {
          await this.request(client, url, 'DELETE', undefined, 'text', {
            'If-Match': snapshot.etag,
          });
          return {
            id: snapshot.id,
            title: snapshot.title,
            start: snapshot.start,
            end: snapshot.end,
            deleted: true,
          };
        }
        const c = payload.data.changes;
        const body = {
          extendedProperties: {
            private: { ...snapshot.privateProperties, skullImpact: impact },
          },
          ...(c.title !== undefined ? { summary: c.title } : {}),
          ...(c.description !== undefined
            ? { description: c.description }
            : {}),
          ...(c.start
            ? {
                start: {
                  dateTime: c.start,
                  timeZone:
                    c.timeZone ||
                    snapshot.start?.timeZone ||
                    'Asia/Ho_Chi_Minh',
                },
                end: {
                  dateTime: c.end,
                  timeZone:
                    c.timeZone || snapshot.end?.timeZone || 'Asia/Ho_Chi_Minh',
                },
              }
            : {}),
        };
        if (c.timeZone && !c.start)
          throw new BadRequestException(
            'Đổi múi giờ cần kèm giờ bắt đầu và kết thúc.',
          );
        const result = await this.request(client, url, 'PATCH', body, 'json', {
          'If-Match': snapshot.etag,
        });
        return {
          id: result.id,
          title: result.summary,
          start: result.start,
          end: result.end,
          url: result.htmlLink,
        };
      }
      case 'calendar.create': {
        const d = payload.data;
        const result = await this.request(
          client,
          `${GOOGLE}/calendar/v3/calendars/primary/events?conferenceDataVersion=1&sendUpdates=${d.attendees.length ? 'all' : 'none'}`,
          'POST',
          {
            extendedProperties: { private: { skullImpact: impact } },
            summary: d.title,
            description: d.description,
            start: { dateTime: d.start, timeZone: d.timeZone },
            end: { dateTime: d.end, timeZone: d.timeZone },
            attendees: d.attendees.map((email) => ({ email })),
            ...(d.meet
              ? {
                  conferenceData: {
                    createRequest: {
                      requestId: randomBytes(16).toString('hex'),
                      conferenceSolutionKey: { type: 'hangoutsMeet' },
                    },
                  },
                }
              : {}),
          },
        );
        return {
          id: result.id,
          title: result.summary,
          url: result.htmlLink,
          start: result.start,
          end: result.end,
          meetUrl: result.hangoutLink,
          conferenceStatus:
            result.conferenceData?.createRequest?.status?.statusCode,
        };
      }
      case 'docs.create': {
        const d = await this.request(
          client,
          'https://docs.googleapis.com/v1/documents',
          'POST',
          { title: payload.data.title },
        );
        return {
          id: d.documentId,
          title: d.title,
          url: `https://docs.google.com/document/d/${d.documentId}/edit`,
        };
      }
      case 'docs.append': {
        const id = encodeURIComponent(payload.data.fileId);
        await this.request(
          client,
          `https://docs.googleapis.com/v1/documents/${id}:batchUpdate`,
          'POST',
          {
            requests: [
              {
                insertText: {
                  endOfSegmentLocation: {},
                  text: payload.data.text,
                },
              },
            ],
          },
        );
        return { id: payload.data.fileId, appended: true };
      }
      case 'drive.createText': {
        const boundary = 'skull_' + randomBytes(16).toString('hex');
        const multipart = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name: payload.data.title, mimeType: 'text/plain' })}\r\n--${boundary}\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n${payload.data.text}\r\n--${boundary}--`;
        try {
          const { data } = await client.request<any>({
            url: `${GOOGLE}/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink`,
            method: 'POST',
            headers: {
              'Content-Type': `multipart/related; boundary=${boundary}`,
            },
            data: multipart,
            timeout: 20000,
            retry: false,
          });
          return data;
        } catch {
          throw new ServiceUnavailableException(
            'Chưa xác nhận tạo file thành công. Kiểm tra Drive trước khi thử lại.',
          );
        }
      }
      case 'drive.replaceText': {
        await this.textMetadata(client, payload.data.fileId);
        try {
          const { data } = await client.request<any>({
            url: `${GOOGLE}/upload/drive/v3/files/${encodeURIComponent(payload.data.fileId)}?uploadType=media&fields=id,name,webViewLink`,
            method: 'PATCH',
            headers: { 'Content-Type': 'text/plain; charset=UTF-8' },
            data: payload.data.text,
            timeout: 20000,
            retry: false,
          });
          return data;
        } catch {
          throw new ServiceUnavailableException(
            'Chưa xác nhận cập nhật file thành công. Kiểm tra Drive trước khi thử lại.',
          );
        }
      }
      case 'gmail.send': {
        const result = await this.request(
          client,
          `${GOOGLE}/gmail/v1/users/me/messages/send`,
          'POST',
          { raw: encodeMail(payload.data) },
        );
        return { id: result.id, threadId: result.threadId };
      }
    }
  }
  private async textMetadata(client: OAuth2Client, fileId: string) {
    const file = await this.request(
      client,
      `${GOOGLE}/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,size,capabilities`,
    );
    if (file.mimeType !== 'text/plain' || Number(file.size ?? 0) > 200000)
      throw new BadRequestException(
        'Chỉ hỗ trợ file văn bản text/plain tối đa 200 KB. Google Docs dùng chức năng tài liệu riêng.',
      );
    return file;
  }
  async read(
    actor: Principal,
    connectionId: string,
    input: unknown,
  ): Promise<any> {
    const payload = validate(readInput, input);
    const client = await this.client(actor, connectionId, payload.operation);
    switch (payload.operation) {
      case 'calendar.get':
        return this.request(
          client,
          `${GOOGLE}/calendar/v3/calendars/primary/events/${encodeURIComponent(payload.data.eventId)}?fields=id,summary,description,start,end,htmlLink,hangoutLink,status,recurringEventId,recurrence`,
        );
      case 'calendar.list': {
        const from = payload.data.from ?? new Date().toISOString();
        const to =
          payload.data.to ??
          new Date(Date.parse(from) + 7 * 86400000).toISOString();
        if (
          Date.parse(to) <= Date.parse(from) ||
          Date.parse(to) - Date.parse(from) > 93 * 86400000
        )
          throw new BadRequestException('Khoảng ngày phải từ 1 đến 93 ngày.');
        const q = new URLSearchParams({
          timeMin: from,
          timeMax: to,
          singleEvents: 'true',
          orderBy: 'startTime',
          maxResults: '30',
          fields:
            'items(id,summary,start,end,htmlLink,hangoutLink,status),nextPageToken',
        });
        const result = await this.request(
          client,
          `${GOOGLE}/calendar/v3/calendars/primary/events?${q}`,
        );
        return { ...result, range: { from, to } };
      }
      case 'drive.list':
        return this.request(
          client,
          `${GOOGLE}/drive/v3/files?${new URLSearchParams({ q: 'trashed = false', pageSize: '30', fields: 'files(id,name,mimeType,webViewLink),nextPageToken', orderBy: 'modifiedTime desc' })}`,
        );
      case 'drive.readText': {
        const file = await this.textMetadata(client, payload.data.fileId);
        const text = await this.request(
          client,
          `${GOOGLE}/drive/v3/files/${encodeURIComponent(payload.data.fileId)}?alt=media`,
          'GET',
          undefined,
          'text',
        );
        return { file, text: String(text).slice(0, 200000) };
      }
      case 'docs.read': {
        const doc = await this.request(
          client,
          `https://docs.googleapis.com/v1/documents/${encodeURIComponent(payload.data.fileId)}`,
        );
        const fragments: string[] = [];
        const walk = (value: any) => {
          if (!value || typeof value !== 'object') return;
          if (value.textRun?.content) fragments.push(value.textRun.content);
          for (const [key, item] of Object.entries(value)) {
            if (key === 'textRun') continue;
            if (Array.isArray(item)) item.forEach(walk);
            else if (item && typeof item === 'object') walk(item);
          }
        };
        walk(doc.body);
        return {
          id: doc.documentId,
          title: doc.title,
          text: fragments.join('').slice(0, 100000),
          url: `https://docs.google.com/document/d/${doc.documentId}/edit`,
        };
      }
      case 'gmail.list':
        return this.request(
          client,
          `${GOOGLE}/gmail/v1/users/me/messages?${new URLSearchParams({ q: payload.data.query, maxResults: '10' })}`,
        );
      case 'gmail.read': {
        const data = await this.request(
          client,
          `${GOOGLE}/gmail/v1/users/me/messages/${encodeURIComponent(payload.data.messageId)}?format=full`,
        );
        // Gmail HTML is never rendered by our UI; it is returned as data only.
        const plain: string[] = [];
        const visit = (p: any) => {
          if (p?.mimeType === 'text/plain' && p.body?.data)
            plain.push(Buffer.from(p.body.data, 'base64url').toString('utf8'));
          for (const part of p?.parts ?? []) visit(part);
        };
        visit(data.payload);
        return {
          id: data.id,
          threadId: data.threadId,
          snippet: data.snippet,
          headers: data.payload?.headers?.filter((h: any) =>
            ['from', 'to', 'subject', 'date'].includes(h.name.toLowerCase()),
          ),
          text: plain.join('\n').slice(0, 50000),
        };
      }
    }
  }
  async picker(actor: Principal, connectionId: string) {
    const client = await this.client(actor, connectionId, 'drive.list');
    const apiKey = this.config.get<string>('GOOGLE_PICKER_API_KEY');
    const appId = this.config.get<string>('GOOGLE_CLOUD_PROJECT_NUMBER');
    if (!apiKey || !/^\d+$/.test(appId ?? ''))
      throw new ServiceUnavailableException(
        'Google Picker chưa được cấu hình.',
      );
    try {
      const token = await client.getAccessToken();
      if (!token.token) throw new Error('missing token');
      // Browser-only access token for this authenticated owner; no refresh token exposed.
      return {
        apiKey,
        appId,
        accessToken: token.token,
        expiresAt: client.credentials.expiry_date,
      };
    } catch {
      throw new ServiceUnavailableException(
        'Không lấy được phiên Google Picker. Hãy kết nối Google lại.',
      );
    }
  }
}
