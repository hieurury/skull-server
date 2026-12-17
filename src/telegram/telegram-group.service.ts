import { handyStickerInput } from './handy-sticker-input';
import { HandyMindService } from './handy-mind.service';
import {
  HANDY_CONVERSATION_PROMPT,
  handyDelivery,
  handyNarrative,
} from './handy-conversation';
import { expressEmotionTool } from '../tools/emotions/handy';
import {
  capabilityCard,
  presentReply,
  replyKind,
  systemCard,
} from './agent-presentation';
import { TELEGRAM_STYLE_PROMPT } from './telegram-format';
import { botPolicyPrompt, isBotName } from '../agents/policy/bot-policy';
import { Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { createAgent } from 'langchain';
import { agentRegistry } from '../agents/registry/agent.registry';
import { providerOptions } from '../agents/base/provider-model';
import {
  agentSettings,
  extraInstructions,
} from '../agents/base/runtime-settings';
import { UsersService } from '../users/users.service';
import { TelegramApi, TelegramUpdate } from './telegram-api';
import { TelegramLinksService } from './telegram-links.service';
import { TelegramReceipt, TelegramConversation } from './telegram.schema';

export function addressedText(
  update: TelegramUpdate,
  username: string,
  character?: string,
): string | null {
  const m = update.message;
  if (
    m?.sticker &&
    character === 'handy' &&
    m.reply_to_message?.from?.username?.toLowerCase() ===
      username.toLowerCase() &&
    !m.from?.is_bot
  )
    return handyStickerInput(m.sticker) || null;
  if (
    !m?.text ||
    m.from?.is_bot ||
    !['group', 'supergroup'].includes(m.chat.type)
  )
    return null;
  const command = m.text.match(
    /^\/(chat|new|groupid)@([A-Za-z0-9_]+)(?:\s+([\s\S]*))?$/i,
  );
  if (command) {
    if (command[2].toLowerCase() !== username.toLowerCase()) return null;
    return command[1].toLowerCase() === 'chat'
      ? (command[3] ?? '').trim()
      : '/' + command[1].toLowerCase();
  }
  const mentions = [...m.text.matchAll(/@([A-Za-z0-9_]+)/g)].map((x) =>
    x[1].toLowerCase(),
  );
  // Explicit handles win, then the first character name, then a reply.
  // All bots make the same deterministic choice without invoking a router model.
  if (mentions.length) {
    if (mentions[0] !== username.toLowerCase()) return null;
    return m.text.replace(new RegExp('@' + username + '\\b', 'ig'), '').trim();
  }
  const named = m.text
    .match(/\b(skull|spirit|handy|keeper)\b/i)?.[1]
    .toLowerCase();
  if (named) {
    const ownName =
      character ??
      username
        .toLowerCase()
        .match(/(?:^|_)(skull|spirit|handy|keeper)(?:_|$)/)?.[1];
    return named === ownName ? m.text.trim() : null;
  }
  return m.reply_to_message?.from?.username?.toLowerCase() ===
    username.toLowerCase()
    ? m.text.trim()
    : null;
}

@Injectable()
export class TelegramGroupService {
  constructor(
    private readonly config: ConfigService,
    private readonly links: TelegramLinksService,
    private readonly users: UsersService,
    @InjectModel(TelegramReceipt.name)
    private readonly receipts: Model<TelegramReceipt>,
    @InjectModel(TelegramConversation.name)
    private readonly conversations: Model<TelegramConversation>,
    @Optional() private readonly handyMind?: HandyMindService,
  ) {}
  async handle(
    update: TelegramUpdate,
    signal: AbortSignal,
    api: TelegramApi,
    character = 'skull',
  ) {
    const m = update.message;
    const allowed = (this.config.get<string>('TELEGRAM_GROUP_IDS') ?? '')
      .split(',')
      .map((x) => x.trim());
    if (
      !m ||
      !Number.isSafeInteger(m.from?.id) ||
      !Number.isSafeInteger(update.update_id)
    )
      return;
    const text = addressedText(update, api.username(), character);
    if (text === '/groupid') {
      await api.send(m.chat.id, `Group ID: ${m.chat.id}`, signal);
      return;
    }
    if (!allowed.includes(String(m.chat.id))) return;
    if (text === null) return;
    try {
      await this.receipts.create({
        botId: api.botId(),
        updateId: update.update_id,
        expiresAt: new Date(Date.now() + 7 * 86400000),
      });
    } catch (e: any) {
      if (e.code === 11000) return;
      throw e;
    }
    const send = (s: string) =>
      api.send(m.chat.id, systemCard(character, s), signal, m.message_id);
    if (!agentSettings(character).enabled) {
      await send('Trợ lý đang tạm nghỉ theo cấu hình quản trị.');
      return;
    }
    // All character bots reuse the main bot's verified account link.
    const link = await this.links.resolve(String(m.from!.id));
    if (!link) {
      await send(
        'Hãy liên kết tài khoản trong chat riêng với bot Skull trước.',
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
      await send('Tài khoản không còn hoạt động.');
      return;
    }
    const scope = {
      botId: api.botId(),
      chatId: String(m.chat.id),
      telegramUserId: String(m.from!.id),
    };
    if (text === '/new') {
      await this.conversations.deleteOne(scope).exec();
      if (character === 'handy')
        await this.handyMind?.resetSession(
          String(account._id),
          'group:' + m.chat.id + ':' + m.from!.id,
        );
      await send(
        'Đã bắt đầu hội thoại mới cho bạn với nhân vật này trong nhóm.',
      );
      return;
    }
    if (!text || text.length > 6000 || text.startsWith('/')) {
      await send(
        'Gọi Skull/Spirit/Handy/Keeper hoặc @username kèm nội dung để chat; dùng /new kèm @bot để xóa ngữ cảnh. Tối đa 6000 ký tự.',
      );
      return;
    }
    if (replyKind(text) === 'capabilities') {
      await send(capabilityCard(character));
      return;
    }
    if (detail.user.permission_level < 3) {
      const reserved = await this.users.usageModel
        .findOneAndUpdate(
          {
            userId: detail.user._id,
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
    try {
      const previous = await this.conversations.findOne(scope).exec();
      const characterAgent = agentRegistry.get(character);
      const agent = createAgent({
        ...providerOptions(character, characterAgent.model),
        tools: character === 'handy' ? [expressEmotionTool] : [],
        systemPrompt: `${extraInstructions(character)} ${character === 'handy' ? HANDY_CONVERSATION_PROMPT : ''} ${TELEGRAM_STYLE_PROMPT} Bạn là ${characterAgent.name}. Vai trò: ${characterAgent.role}. Tính cách: ${characterAgent.personality}. Quan hệ: ${characterAgent.relationships}. ${isBotName(character) ? botPolicyPrompt(character) : ''} Bạn đang trò chuyện trong nhóm Telegram. Công cụ Google chỉ dùng trong chat riêng với bot phụ trách, không đọc nội dung riêng của Google vào nhóm. Trả lời bằng văn bản tự nhiên, biểu lộ cảm xúc bằng emoji phù hợp, không giả vờ đã thực hiện thao tác hay truy cập dữ liệu. Bạn không có công cụ dữ liệu hay thao tác Google trong nhóm; nếu được cấp express_emotion thì chỉ dùng để chọn biểu cảm và hình thức phản hồi.`,
      });
      await api.typing(m.chat.id, signal).catch(() => undefined);
      let mindExpression: unknown;
      const groupHistory =
        previous?.accountId === String(account._id) ? previous.history : [];
      const mind =
        character === 'handy' && this.handyMind?.enabled()
          ? await this.handyMind.respond(
              text,
              groupHistory,
              {
                accountId: String(account._id),
                room: 'group:' + m.chat.id + ':' + m.from!.id,
                group: true,
                directory: this.links.botDirectory(),
              },
              signal,
            )
          : undefined;
      if (mind) mindExpression = mind.packet;
      const result = mind
        ? {
            messages: [
              {
                content: mind.packet.reply,
                usage_metadata: { total_tokens: mind.tokens },
              },
            ],
          }
        : await agent.invoke(
            {
              messages: [...groupHistory, { role: 'user', content: text }],
            },
            { signal: AbortSignal.any([signal, AbortSignal.timeout(180000)]) },
          );
      const tokens = result.messages.reduce(
        (sum: number, msg: any) =>
          sum + (msg.usage_metadata?.total_tokens ?? 0),
        0,
      );
      if (tokens && detail.user.permission_level < 3)
        await this.users.addUsage(String(detail.user._id), -tokens, 0);
      const content = result.messages.at(-1)?.content;
      const answerText = (
        typeof content === 'string'
          ? content
          : (content as any[])
              ?.filter((x) => x.type === 'text')
              .map((x) => x.text)
              .join('')
      ).slice(0, 12000);
      let expression: unknown = mindExpression;
      if (character === 'handy')
        for (const msg of result.messages) {
          if (
            (msg as any).name === 'express_emotion' &&
            typeof msg.content === 'string'
          ) {
            try {
              expression = JSON.parse(msg.content);
            } catch {
              /* Optional expression only. */
            }
          }
        }
      const answer =
        character === 'handy'
          ? handyNarrative(answerText, expression)
          : presentReply(character, text, answerText);
      const delivery = handyDelivery({
        expression,
        request: text,
        answer,
        hasResult: false,
        lastStickerAt: previous?.lastStickerAt
          ? new Date(previous.lastStickerAt).getTime()
          : undefined,
      });

      if (!answerText) throw new Error('Empty response');
      await this.conversations
        .findOneAndUpdate(
          scope,
          {
            $set: {
              ...(delivery.sticker ? { lastStickerAt: new Date() } : {}),
              ...(delivery.expression
                ? { mood: delivery.expression.emotion }
                : {}),
              accountId: String(account._id),
              history: [
                ...(mind?.clearHistory ? [] : groupHistory),
                {
                  role: 'user',
                  content: mind?.clearHistory
                    ? 'Tôi đã yêu cầu quên một thông tin.'
                    : text,
                },
                { role: 'assistant', content: answer },
              ].slice(-12),
            },
          },
          { upsert: true },
        )
        .exec();
      if (delivery.text)
        await api.send(m.chat.id, answer, signal, m.message_id);
      if (delivery.sticker) {
        try {
          await api.sendHandySticker(m.chat.id, delivery.sticker, signal);
        } catch {
          if (!delivery.text && !signal.aborted)
            await api.send(m.chat.id, answer, signal, m.message_id);
        }
      }
    } catch {
      if (!signal.aborted)
        await send('Chưa thể trả lời lúc này. Vui lòng thử lại sau.');
    }
  }
}
