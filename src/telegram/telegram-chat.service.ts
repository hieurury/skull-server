import { agentSettings } from '../agents/base/runtime-settings';
import { handyStickerInput } from './handy-sticker-input';
import {
  HANDY_WELCOME,
  HANDY_HELP,
  handyConsent,
  handyConfirmationText,
  handyError,
  handySystemMessage,
} from './handy-language';
import { handyNarrative, handyDelivery } from './handy-conversation';
import {
  capabilityCard,
  presentReply,
  replyKind,
  systemCard,
} from './agent-presentation';
import { googleResultMessage } from './telegram-format';
import { personalCalendarRequest } from '../agents/policy/calendar-request';
import {
  botHelp,
  inferTaskOwner,
  isBotName,
} from '../agents/policy/bot-policy';
import { agentRegistry } from '../agents/registry/agent.registry';
import {
  GoogleBotTools,
  googleToolNames,
  googlePreviewText,
} from '../integrations/google/google-bot-tools';
import { GoogleService } from '../integrations/google/google.service';
import { TelegramGroupService } from './telegram-group.service';
import { Injectable, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AppService } from '../app.service';
import { UsersService } from '../users/users.service';
import { principalFromRequest } from '../auth/execution-context';
import { TelegramApi, TelegramUpdate } from './telegram-api';
import { TelegramLinksService } from './telegram-links.service';
import { TelegramReceipt, TelegramConversation } from './telegram.schema';

const HELP =
  'Skull Assistant\n/google — kiểm tra Google đã liên kết\n/connect — liên kết Skull và Google\n/id — xem Telegram ID\n/link <mã> — liên kết tài khoản\n/new — bắt đầu hội thoại mới\n/unlink — ngắt liên kết\n/help — trợ giúp\nSau khi liên kết, hãy gửi tin nhắn để trò chuyện.';
@Injectable()
export class TelegramChatService {
  constructor(
    @InjectModel(TelegramReceipt.name)
    private readonly receipts: Model<TelegramReceipt>,
    private readonly links: TelegramLinksService,
    private readonly api: TelegramApi,
    private readonly users: UsersService,
    private readonly agents: AppService,
    @Optional() private readonly groups?: TelegramGroupService,
    @Optional() private readonly google?: GoogleService,
    @Optional()
    @InjectModel(TelegramConversation.name)
    private readonly conversations?: Model<TelegramConversation>,
    @Optional() private readonly googleTools?: GoogleBotTools,
  ) {}
  async handle(
    update: TelegramUpdate,
    signal: AbortSignal,
    channel?: { api: TelegramApi; character: string },
  ) {
    const api = channel?.api ?? this.api;
    const character = channel?.character ?? 'skull';
    const displayName = character[0].toUpperCase() + character.slice(1);
    const callback = update.callback_query;
    if (callback) {
      if (!update.callbackAcknowledged)
        await api.answerCallback(callback.id, signal).catch(() => undefined);
      if (
        character !== 'handy' ||
        !/^h[cx]:[A-Za-z0-9_-]{43}$/.test(callback.data || '') ||
        !callback.message ||
        callback.message.chat.type !== 'private' ||
        callback.from.is_bot ||
        callback.from.id !== callback.message.chat.id
      )
        return;
      update = {
        ...update,
        message: {
          ...callback.message,
          from: callback.from,
          text:
            (callback.data!.startsWith('hc:') ? '/confirm ' : '/cancel ') +
            callback.data!.slice(3),
        },
      };
    }
    const message = update.message;
    if (message && ['group', 'supergroup'].includes(message.chat.type)) {
      await this.groups?.handle(update, signal, api, character);
      return;
    }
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
        botId: api.botId(),
        updateId: update.update_id,
        expiresAt: new Date(Date.now() + 7 * 86400000),
      });
    } catch (error: any) {
      if (error.code === 11000) return;
      throw error;
    }
    const text =
      message.text?.trim() ||
      (character === 'handy' ? handyStickerInput(message.sticker) : undefined);
    const send = (reply: string) =>
      api.send(
        message.chat.id,
        systemCard(
          character,
          character === 'handy' ? handySystemMessage(reply) : reply,
        ),
        signal,
      );
    if (!agentSettings(character).enabled) {
      await send(
        'Trợ lý đang tạm nghỉ theo cấu hình quản trị. Bạn thử lại sau nhé.',
      );
      return;
    }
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
    if (command === '/connect') {
      try {
        await send(
          (character === 'handy'
            ? 'Bạn mở đường dẫn này để kết nối tài khoản nhé:\n'
            : 'Đăng nhập Skull và xác nhận Telegram ID của bạn tại:\n') +
            this.links.connectionPageUrl(telegramUserId) +
            '\nKhông chia sẻ mã liên kết hoặc mật khẩu.',
        );
      } catch {
        await send('Chưa cấu hình trang kết nối. Hãy báo quản trị viên.');
      }
      return;
    }
    const startLink = command === '/start' && args[0]?.startsWith('link_');
    if (
      (command === '/start' && !startLink) ||
      command === '/help' ||
      command === '/tools'
    ) {
      if (character === 'handy') {
        await api.send(
          message.chat.id,
          command === '/start' ? HANDY_WELCOME : HANDY_HELP,
          signal,
        );
        return;
      }
      await send(
        displayName +
          ' Assistant\n' +
          (isBotName(character)
            ? botHelp(character, googleToolNames(character)) +
              '\nCông cụ nội bộ: ' +
              agentRegistry
                .get(character)
                .getTools()
                .map((t) => t.name)
                .join(', ')
            : HELP),
      );
      return;
    }
    if (command === '/link' || startLink) {
      try {
        await this.links.consume(
          telegramUserId,
          startLink ? args[0].slice(5) : (args[0] ?? ''),
        );
        await send('Đã liên kết tài khoản. Bạn có thể bắt đầu trò chuyện.');
      } catch {
        await send(
          'Không liên kết được. Hãy tạo mã mới cho đúng Telegram ID và thử lại.',
        );
      }
      return;
    }
    const privateScope = {
      botId: api.botId(),
      chatId: String(message.chat.id),
      telegramUserId,
    };
    if (command === '/unlink') {
      await this.links.unlink(telegramUserId);
      await this.conversations?.deleteMany({ telegramUserId }).exec();
      await send(
        'Đã ngắt liên kết và xóa lịch sử chat Telegram khỏi hệ thống.',
      );
      return;
    }
    const link = await this.links.resolve(telegramUserId);
    if (!link) {
      await send(
        'Chưa liên kết tài khoản. Gửi /connect trong chat riêng với Skull để đăng nhập và liên kết. Không gửi mật khẩu vào Telegram.',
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
      if (character === 'skull') await this.links.reset(link);
      else await this.conversations?.deleteOne(privateScope).exec();
      if (character === 'handy')
        await this.agents.resetHandySession?.(String(account._id));
      await send('Đã bắt đầu hội thoại mới.');
      return;
    }
    if (
      text.startsWith('/') &&
      !['/google', '/confirm', '/cancel'].includes(command)
    ) {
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
    const sendPreview = async (preview: string, confirmation?: string) => {
      if (character === 'handy' && confirmation && this.conversations) {
        await this.conversations
          .findOneAndUpdate(
            privateScope,
            {
              $set: {
                accountId: actor.accountId,
                pendingAction: {
                  confirmation,
                  expiresAt: new Date(Date.now() + 600000),
                },
              },
            },
            { upsert: true },
          )
          .exec();
        const previewMessageId = await api.sendConfirmation(
          message.chat.id,
          handyConfirmationText(preview),
          confirmation,
          signal,
        );
        if (previewMessageId)
          await this.conversations
            .updateOne(
              {
                ...privateScope,
                accountId: actor.accountId,
                'pendingAction.confirmation': confirmation,
              },
              { $set: { 'pendingAction.messageId': previewMessageId } },
            )
            .exec();
      } else if (character === 'handy')
        await send(
          'Tôi chưa chuẩn bị xong yêu cầu này. Bạn nhắn lại giúp tôi nhé.',
        );
      else
        await api.send(message.chat.id, preview, signal, undefined, {
          plain: true,
        });
    };
    const consent = character === 'handy' ? handyConsent(text) : undefined;
    const pending =
      character === 'handy' &&
      (consent || callback || command === '/cancel' || command === '/confirm')
        ? await this.conversations
            ?.findOne({ ...privateScope, accountId: actor.accountId })
            .exec()
        : null;
    const validPending =
      pending?.pendingAction &&
      new Date(pending.pendingAction.expiresAt).getTime() > Date.now()
        ? pending.pendingAction
        : undefined;
    if (callback && (!validPending || validPending.confirmation !== args[0])) {
      await send(
        pending?.pendingAction?.confirmation === args[0]
          ? 'Yêu cầu này đã hết hạn. Bạn nhắn lại việc cần làm nhé.'
          : 'Yêu cầu này đang được xử lý hoặc đã kết thúc. Bạn xem tin nhắn mới nhất nhé.',
      );
      await api
        .clearButtons(message.chat.id, message.message_id, signal)
        .catch(() => undefined);
      return;
    }
    if (
      character === 'handy' &&
      (command === '/cancel' || (consent === 'cancel' && validPending))
    ) {
      try {
        if (!validPending || !this.googleTools) throw new Error('expired');
        await this.googleTools.cancel(
          actor,
          character,
          validPending.confirmation,
        );
        await this.conversations
          ?.updateOne(
            {
              ...privateScope,
              accountId: actor.accountId,
              'pendingAction.confirmation': validPending.confirmation,
            },
            { $unset: { pendingAction: 1 } },
          )
          .exec();
        await api.send(
          message.chat.id,
          'Được, tôi không làm thay đổi đó nữa.',
          signal,
        );
        if (callback || validPending?.messageId)
          await api
            .clearButtons(
              message.chat.id,
              callback ? message.message_id : validPending!.messageId!,
              signal,
            )
            .catch(() => undefined);
      } catch {
        await send('Yêu cầu này đã hết hạn hoặc đã được xử lý.');
      }
      return;
    }
    if (command === '/confirm' || (consent === 'confirm' && validPending)) {
      try {
        if (!this.googleTools) throw new Error('Công cụ Google chưa sẵn sàng.');
        const result = await this.googleTools.confirm(
          actor,
          character,
          command === '/confirm' ? args[0] || '' : validPending!.confirmation,
        );
        if (character === 'handy') {
          await this.conversations
            ?.updateOne(
              {
                ...privateScope,
                accountId: actor.accountId,
                'pendingAction.confirmation':
                  command === '/confirm' ? args[0] : validPending!.confirmation,
              },
              {
                $unset: { pendingAction: 1 },
                $push: {
                  history: {
                    $each: [
                      { role: 'user', content: 'Đồng ý' },
                      {
                        role: 'assistant',
                        content: googleResultMessage(
                          result.operation,
                          result.result,
                        ),
                      },
                    ],
                    $slice: -12,
                  },
                },
              },
            )
            .exec();
          if (callback || validPending?.messageId)
            await api
              .clearButtons(
                message.chat.id,
                callback ? message.message_id : validPending!.messageId!,
                signal,
              )
              .catch(() => undefined);
        }
        await send(googleResultMessage(result.operation, result.result));
      } catch (error: any) {
        await send(
          character === 'handy'
            ? handyError(error.message || '')
            : 'Chưa xác nhận thành công: ' +
                (error.message || 'Kiểm tra lại yêu cầu.'),
        );
      }
      return;
    }
    if (command === '/google') {
      try {
        const result = await this.google?.list(actor);
        const connection = result?.connections.find(
          (c) => c.status === 'connected',
        );
        const scopes = connection?.scopes || [];
        const features = [
          scopes.some((s) => s.endsWith('/calendar.events'))
            ? 'Calendar & Meet'
            : scopes.some((s) => s.endsWith('/calendar.events.readonly'))
              ? 'Calendar (chỉ đọc)'
              : '',
          scopes.some((s) => s.endsWith('/drive.file')) ? 'Drive & Docs' : '',
          scopes.some((s) => s.endsWith('/gmail.readonly')) ? 'Đọc Gmail' : '',
          scopes.some((s) => s.endsWith('/gmail.send')) ? 'Gửi Gmail' : '',
        ].filter(Boolean);
        await send(
          'Skull: ' +
            account.username +
            '\n' +
            (connection
              ? 'Google: ' +
                (connection.email || 'Đã liên kết') +
                '\nQuyền: ' +
                (features.join(', ') || 'Chưa cấp quyền chức năng')
              : 'Chưa kết nối Google. Gửi /connect để cấp quyền.'),
        );
      } catch {
        await send('Chưa kiểm tra được kết nối Google. Thử lại sau nhé.');
      }
      return;
    }
    if (replyKind(text) === 'capabilities') {
      await api.send(message.chat.id, capabilityCard(character), signal);
      return;
    }
    const directory = this.links.botDirectory();
    const normalized = text
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .toLowerCase();
    const requested = ['skull', 'handy', 'spirit', 'keeper']
      .filter((name) => name !== character)
      .find(
        (name) =>
          !(
            character === 'handy' &&
            /\b(khong|dung|chan|ngan)\b/.test(normalized)
          ) &&
          new RegExp('\\b' + name + '\\b').test(normalized) &&
          (/\b(dau|gap|tim|goi|chat|link|noi chuyen|chuyen|duong dan)\b/.test(
            normalized,
          ) ||
            normalized === name),
      );
    const taskOwner = inferTaskOwner(text);
    const target =
      requested ||
      ((character !== 'handy' ||
        /^(?:hay |giup toi )?(?:gui (?:mail|email|thu)|doc (?:mail|email|thu)|soan thu|tao (?:file|google docs)|khoa tai khoan)\b/.test(
          normalized,
        )) &&
      taskOwner !== character
        ? taskOwner
        : undefined);
    if (target) {
      await send(
        directory[target]
          ? `Tôi là ${displayName}. Bạn tìm ${target[0].toUpperCase() + target.slice(1)} thì vào chat riêng ở đây: ${directory[target]}`
          : `Tôi là ${displayName}. Bot ${target} chưa được cấu hình đường dẫn chat.`,
      );
      return;
    }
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
    const personalEvent =
      character === 'handy' ? personalCalendarRequest(text) : null;
    if (personalEvent && this.googleTools) {
      try {
        const tool = this.googleTools
          .forCharacter(character, text)
          .find((t) => t.name === 'calendar_prepare_event');
        if (!tool) throw new Error('Công cụ Calendar chưa sẵn sàng.');
        await api.typing(message.chat.id, signal).catch(() => undefined);
        const raw = await tool.invoke(personalEvent, {
          configurable: { principal: actor },
          signal,
        });
        const result = JSON.parse(String(raw));
        if (result.type === 'google_preview') {
          await sendPreview(googlePreviewText(result), result.confirmation);
          return;
        }
        if (!result.success)
          throw new Error(result.error || 'Google chưa xác nhận tạo lịch.');
        const answer = googleResultMessage('calendar.create', {
          ...result.result,
          title: personalEvent.title,
          start: { dateTime: personalEvent.start },
          end: { dateTime: personalEvent.end },
        });
        await this.conversations
          ?.findOneAndUpdate(
            privateScope,
            {
              $set: {
                accountId: actor.accountId,
                history: [
                  {
                    role: 'user',
                    content: text,
                  },
                  { role: 'assistant', content: answer },
                ],
              },
            },
            { upsert: true },
          )
          .exec();
        await send(answer);
      } catch (error: any) {
        await send(handyError(error.message || ''));
      }
      return;
    }
    const abort = new AbortController();
    const runSignal = AbortSignal.any([signal, abort.signal]);
    const deadline = setTimeout(() => abort.abort(), 180000);
    let response = '';
    let failed = false;
    let expression: unknown;
    let clearedMemoryHistory = false;
    const previews: Array<{ content: string; confirmation?: string }> = [];
    const receipts: Array<{ content: string; kind?: 'data' | 'write' }> = [];
    try {
      const previous =
        character === 'skull'
          ? null
          : await this.conversations?.findOne(privateScope).exec();
      let history =
        character === 'skull'
          ? (link.history ?? [])
          : previous?.accountId === actor.accountId
            ? previous.history
            : [];
      await api.typing(message.chat.id, signal).catch(() => undefined);
      for await (const event of this.agents.streamAgent(
        text,
        history,
        actor,
        runSignal,
        { character, directory },
      )) {
        if (
          event.type === 'tokens' &&
          event.tokens &&
          actor.permission_level < 3
        )
          await this.users.addUsage(actor.userId, -event.tokens, 0);
        if (event.type === 'memory_state' && event.clearHistory) {
          history = [];
          clearedMemoryHistory = true;
        }
        if (event.type === 'answer_start') response = '';
        if (event.type === 'error') failed = true;
        if (event.type === 'emotion' && character === 'handy')
          expression = event.expression;
        if (event.type === 'receipt')
          receipts.push({ content: event.content, kind: event.resultKind });
        if (event.type === 'info')
          previews.push({
            content: event.content,
            confirmation: event.confirmation,
          });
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
      const shownReceipts = receipts.some((r) => r.kind === 'write')
        ? receipts.filter((r) => r.kind === 'write')
        : receipts;
      const answer =
        [...new Set(shownReceipts.map((r) => r.content))].join('\n\n') ||
        (response.trim()
          ? character === 'handy'
            ? handyNarrative(response.trim(), expression)
            : presentReply(character, text, response.trim())
          : '') ||
        (previews.length
          ? 'Bản xem trước đã sẵn sàng, đang chờ bạn xác nhận.'
          : '');
      if (!answer || (failed && !shownReceipts.length && !previews.length)) {
        await send(
          'Chưa hoàn tất yêu cầu. Hãy kiểm tra kết quả trước khi gửi lại nếu có thay đổi dữ liệu.',
        );
        return;
      }
      const delivery = handyDelivery({
        expression: character === 'handy' ? expression : undefined,
        request: text,
        answer,
        hasResult: receipts.length > 0 || previews.length > 0,
        lastStickerAt:
          previous?.accountId === actor.accountId && previous?.lastStickerAt
            ? new Date(previous.lastStickerAt).getTime()
            : undefined,
      });
      // Persist the cooldown before sending: uncertain Telegram failures must not cause a sticker storm.
      const stickerAt = delivery.sticker ? new Date() : undefined;
      if (character === 'skull') await this.links.remember(link, text, answer);
      else
        await this.conversations
          ?.findOneAndUpdate(
            privateScope,
            {
              $set: {
                accountId: actor.accountId,
                ...(stickerAt ? { lastStickerAt: stickerAt } : {}),
                ...(delivery.expression
                  ? { mood: delivery.expression.emotion }
                  : {}),
                history: [
                  ...history,
                  {
                    role: 'user',
                    content: clearedMemoryHistory
                      ? 'Tôi đã yêu cầu cập nhật trí nhớ.'
                      : text,
                  },
                  { role: 'assistant', content: answer },
                ].slice(-12),
              },
            },
            { upsert: true },
          )
          .exec();
      if (!previews.length) {
        // Sticker-only is allowed only for a short social acknowledgement; text is the fallback.
        if (delivery.text) await api.send(message.chat.id, answer, signal);
        if (delivery.sticker) {
          try {
            await api.sendHandySticker(
              message.chat.id,
              delivery.sticker,
              signal,
            );
          } catch {
            if (!delivery.text && !signal.aborted)
              await api.send(message.chat.id, answer, signal);
          }
        }
      }
      for (const preview of previews)
        await sendPreview(preview.content, preview.confirmation);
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
