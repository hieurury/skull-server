import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AppService } from '../app.service';
import { UsersService } from '../users/users.service';
import { principalFromRequest } from '../auth/execution-context';
import { TelegramApi, TelegramUpdate } from './telegram-api';
import { TelegramLinksService } from './telegram-links.service';
import { TelegramReceipt } from './telegram.schema';

const HELP =
  'Skull Assistant\n/id — xem Telegram ID\n/link <mã> — liên kết tài khoản\n/new — bắt đầu hội thoại mới\n/unlink — ngắt liên kết\n/help — trợ giúp\nSau khi liên kết, hãy gửi tin nhắn để trò chuyện.';
@Injectable()
export class TelegramChatService {
  constructor(
    @InjectModel(TelegramReceipt.name)
    private readonly receipts: Model<TelegramReceipt>,
    private readonly links: TelegramLinksService,
    private readonly api: TelegramApi,
    private readonly users: UsersService,
    private readonly agents: AppService,
  ) {}
  async handle(update: TelegramUpdate, signal: AbortSignal) {
    const message = update.message;
    if (
      !Number.isSafeInteger(update.update_id) ||
      !message ||
      message.chat.type !== 'private' ||
      !message.from ||
      message.from.is_bot ||
      !Number.isSafeInteger(message.from.id) ||
      message.from.id !== message.chat.id
    )
      return;
    const telegramUserId = String(message.from.id);
    // At-most-once execution: do not rerun partially executed tool writes after a crash.
    try {
      await this.receipts.create({
        botId: this.api.botId(),
        updateId: update.update_id,
        expiresAt: new Date(Date.now() + 7 * 86400000),
      });
    } catch (error: any) {
      if (error.code === 11000) return;
      throw error;
    }
    const text = message.text?.trim();
    const send = (reply: string) =>
      this.api.send(message.chat.id, reply, signal);
    if (!text) {
      await send('Bản đầu hỗ trợ tin nhắn văn bản.');
      return;
    }
    const [rawCommand, ...args] = text.split(/\s+/);
    const command = rawCommand.split('@')[0].toLowerCase();
    if (command === '/id') {
      await send(`Telegram ID của bạn: ${telegramUserId}`);
      return;
    }
    if (command === '/start' || command === '/help') {
      await send(HELP);
      return;
    }
    if (command === '/link') {
      try {
        await this.links.consume(telegramUserId, args[0] ?? '');
        await send('Đã liên kết tài khoản. Bạn có thể bắt đầu trò chuyện.');
      } catch {
        await send(
          'Không liên kết được. Hãy tạo mã mới cho đúng Telegram ID và thử lại.',
        );
      }
      return;
    }
    if (command === '/unlink') {
      await this.links.unlink(telegramUserId);
      await send(
        'Đã ngắt liên kết và xóa lịch sử chat Telegram khỏi hệ thống.',
      );
      return;
    }
    const link = await this.links.resolve(telegramUserId);
    if (!link) {
      await send(
        'Chưa liên kết tài khoản. Gửi /id để lấy ID và cấu hình tài khoản chủ hoặc tạo mã liên kết trong hệ thống. Không gửi mật khẩu vào Telegram.',
      );
      return;
    }
    const account = await this.users.accountModel
      .findById(link.accountId)
      .exec();
    const detail = account?.is_active
      ? await this.users.getUserAndCheckReset(String(account._id))
      : null;
    if (!account?.is_active || !detail?.user) {
      await send('Tài khoản đã bị khóa hoặc không còn tồn tại.');
      return;
    }
    if (command === '/new') {
      await this.links.reset(link);
      await send('Đã bắt đầu hội thoại mới.');
      return;
    }
    if (text.startsWith('/')) {
      await send('Lệnh không hỗ trợ. Gửi /help để xem hướng dẫn.');
      return;
    }
    if (text.length > 6000) {
      await send('Tin nhắn quá dài. Vui lòng gửi tối đa 6000 ký tự mỗi lần.');
      return;
    }
    const actor = principalFromRequest({
      accountId: String(account._id),
      userId: String(detail.user._id),
      permission_level: detail.user.permission_level,
      username: account.username,
      name: detail.user.name,
    });
    if (actor.permission_level < 3) {
      const reserved = await this.users.usageModel
        .findOneAndUpdate(
          {
            userId: actor.userId,
            current_request: { $gt: 0 },
            current_tokens: { $gt: 0 },
          },
          { $inc: { current_request: -1 } },
        )
        .exec();
      if (!reserved) {
        await send('Bạn đã hết hạn mức yêu cầu hoặc token.');
        return;
      }
    }
    const abort = new AbortController();
    const runSignal = AbortSignal.any([signal, abort.signal]);
    const deadline = setTimeout(() => abort.abort(), 180000);
    let response = '';
    let failed = false;
    try {
      await this.api.typing(message.chat.id, signal).catch(() => undefined);
      for await (const event of this.agents.streamAgent(
        text,
        link.history ?? [],
        actor,
        runSignal,
      )) {
        if (
          event.type === 'tokens' &&
          event.tokens &&
          actor.permission_level < 3
        )
          await this.users.addUsage(actor.userId, -event.tokens, 0);
        if (event.type === 'error') failed = true;
        if (event.type === 'chunk' || event.type === 'warning') {
          if (response.length < 12000)
            response += event.content.slice(0, 12000 - response.length);
          if (event.type === 'warning') response += '\n';
        }
        if (event.type === 'done' && response && !response.endsWith('\n'))
          response += '\n';
      }
      if (runSignal.aborted) {
        await send(
          'Tác vụ đã dừng hoặc hết thời gian. Một thao tác đã hoàn tất có thể vẫn được lưu; hãy kiểm tra trước khi yêu cầu lại.',
        );
        return;
      }
      const answer = response.trim();
      if (!answer || failed) {
        await send(
          'Chưa hoàn tất yêu cầu. Hãy kiểm tra kết quả trước khi gửi lại nếu có thay đổi dữ liệu.',
        );
        return;
      }
      await this.links.remember(link, text, answer);
      await send(answer);
    } catch {
      if (!signal.aborted)
        await send(
          'Không thể hoàn tất yêu cầu lúc này. Vui lòng kiểm tra kết quả trước khi thử lại.',
        );
    } finally {
      clearTimeout(deadline);
      abort.abort();
    }
  }
}
