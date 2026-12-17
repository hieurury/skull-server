import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { HandyExpression } from './handy-conversation';
import {
  isPixelCard,
  renderPixelCard,
  pixelCardContentFits,
  pixelCardLinks,
} from './pixel-card-renderer';
import { formatTelegramMessages } from './telegram-format';
import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
export type TelegramUpdate = {
  update_id: number;
  callbackAcknowledged?: boolean;
  callback_query?: {
    id: string;
    data?: string;
    from: { id: number; is_bot?: boolean };
    message?: { message_id: number; chat: { id: number; type: string } };
  };
  message?: {
    message_id: number;
    date?: number;
    text?: string;
    sticker?: { emoji?: string; file_unique_id?: string };
    reply_to_message?: {
      from?: { id: number; username?: string; is_bot?: boolean };
    };
    chat: { id: number; type: string };
    from?: { id: number; is_bot?: boolean };
  };
};
export class TelegramApiError extends Error {
  constructor(readonly code: number) {
    super(`Telegram API request failed (${code})`);
  }
}
export function splitTelegramText(text: string): string[] {
  // 2000 code points are at most 4000 UTF-16 units, without splitting surrogate pairs.
  const points = Array.from(text);
  const result: string[] = [];
  for (let i = 0; i < points.length; i += 2000)
    result.push(points.slice(i, i + 2000).join(''));
  return result;
}
@Injectable()
export class TelegramApi {
  constructor(private readonly config: ConfigService) {}
  enabled() {
    return this.config.get<string>('TELEGRAM_ENABLED') === 'true';
  }
  username() {
    const name =
      this.config.get<string>('TELEGRAM_BOT_USERNAME') ?? 'hieurury_skull_bot';
    if (!/^[A-Za-z0-9_]{5,32}$/.test(name))
      throw new ServiceUnavailableException('Invalid Telegram bot username');
    return name;
  }
  private token() {
    const token = this.config.get<string>('TELEGRAM_BOT_TOKEN') ?? '';
    if (!/^\d+:[A-Za-z0-9_-]{20,}$/.test(token))
      throw new ServiceUnavailableException(
        'Telegram bot token is not configured',
      );
    return token;
  }
  botId() {
    return this.token().split(':')[0];
  }
  private async call<T>(
    method:
      | 'getMe'
      | 'getWebhookInfo'
      | 'getUpdates'
      | 'sendMessage'
      | 'getStickerSet'
      | 'sendSticker'
      | 'answerCallbackQuery'
      | 'editMessageReplyMarkup'
      | 'sendChatAction',
    input: object,
    signal?: AbortSignal,
  ): Promise<T> {
    const token = this.token();
    try {
      const response = await fetch(
        `https://api.telegram.org/bot${token}/${method}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
          signal: signal
            ? AbortSignal.any([signal, AbortSignal.timeout(35000)])
            : AbortSignal.timeout(15000),
        },
      );
      const json: any = await response.json();
      if (!response.ok || !json.ok)
        throw new TelegramApiError(json.error_code ?? response.status);
      return json.result;
    } catch (error) {
      // Never expose fetch errors: they may embed the token-bearing request URL.
      if (error instanceof TelegramApiError) throw error;
      throw new TelegramApiError(0);
    }
  }
  async verify(signal: AbortSignal) {
    const me = await this.call<{ id: number; username: string }>(
      'getMe',
      {},
      signal,
    );
    if (
      String(me.id) !== this.botId() ||
      me.username.toLowerCase() !== this.username().toLowerCase()
    )
      throw new Error('Telegram bot identity does not match configuration');
    const webhook = await this.call<{ url: string }>(
      'getWebhookInfo',
      {},
      signal,
    );
    if (webhook.url)
      throw new Error('Telegram webhook is active; long polling cannot start');
  }
  updates(offset: number, signal: AbortSignal) {
    return this.call<TelegramUpdate[]>(
      'getUpdates',
      {
        offset,
        timeout: 20,
        limit: 20,
        allowed_updates: ['message', 'callback_query'],
      },
      signal,
    );
  }
  async send(
    chatId: number,
    text: string,
    signal?: AbortSignal,
    replyToMessageId?: number,
    options?: { plain?: boolean },
  ) {
    if (
      !options?.plain &&
      isPixelCard(text) &&
      pixelCardContentFits(text) &&
      pixelCardLinks(text) !== null &&
      process.env.TELEGRAM_PIXEL_IMAGES !== 'false'
    ) {
      let photo: Uint8Array | undefined;
      try {
        photo = await renderPixelCard(text);
      } catch {
        /* Rendering failure must not prevent a text reply. */
      }
      if (photo) {
        try {
          await this.sendCardPhoto(
            chatId,
            photo,
            text,
            signal,
            replyToMessageId,
          );
          return;
        } catch (error) {
          if (!(error instanceof TelegramApiError) || error.code !== 400)
            throw error;
          // 400 means rejected, not delivered: safely fall back to the text card once.
        }
      }
    }
    const messages = options?.plain
      ? splitTelegramText(text).map((plain) => ({ html: plain, plain }))
      : formatTelegramMessages(text);
    for (const part of messages) {
      const payload = {
        chat_id: chatId,
        text: options?.plain ? part.plain : part.html,
        ...(!options?.plain ? { parse_mode: 'HTML' } : {}),
        link_preview_options: { is_disabled: true },
        ...(replyToMessageId
          ? {
              reply_parameters: {
                message_id: replyToMessageId,
                allow_sending_without_reply: true,
              },
            }
          : {}),
      };
      try {
        await this.call('sendMessage', payload, signal);
      } catch (error) {
        // A 400 rejection is not delivered; fall back once. Never retry network/429 failures.
        if (
          !options?.plain &&
          error instanceof TelegramApiError &&
          error.code === 400
        )
          await this.call(
            'sendMessage',
            { ...payload, text: part.plain, parse_mode: undefined },
            signal,
          );
        else throw error;
      }
    }
  }

  private async sendCardPhoto(
    chatId: number,
    photo: Uint8Array,
    text: string,
    signal?: AbortSignal,
    replyToMessageId?: number,
  ) {
    const form = new FormData();
    form.set('chat_id', String(chatId));
    form.set(
      'photo',
      new Blob([Buffer.from(photo)], { type: 'image/png' }),
      'skull-card.png',
    );

    if (replyToMessageId)
      form.set(
        'reply_parameters',
        JSON.stringify({
          message_id: replyToMessageId,
          allow_sending_without_reply: true,
        }),
      );
    const links = pixelCardLinks(text) || [];
    if (links.length)
      form.set(
        'reply_markup',
        JSON.stringify({ inline_keyboard: links.map((link) => [link]) }),
      );
    try {
      const response = await fetch(
        `https://api.telegram.org/bot${this.token()}/sendPhoto`,
        {
          method: 'POST',
          body: form,
          signal: signal
            ? AbortSignal.any([signal, AbortSignal.timeout(35000)])
            : AbortSignal.timeout(35000),
        },
      );
      const result: any = await response.json();
      if (!response.ok || !result.ok)
        throw new TelegramApiError(result.error_code ?? response.status);
    } catch (error) {
      if (error instanceof TelegramApiError) throw error;
      throw new TelegramApiError(0);
    }
  }
  answerCallback(id: string, signal?: AbortSignal) {
    return this.call(
      'answerCallbackQuery',
      { callback_query_id: id, text: 'Đã nhận. Tôi đang xử lý nhé.' },
      signal,
    );
  }
  processingButtons(chatId: number, messageId: number, signal?: AbortSignal) {
    return this.call(
      'editMessageReplyMarkup',
      {
        chat_id: chatId,
        message_id: messageId,
        reply_markup: {
          inline_keyboard: [[{ text: 'Đang xử lý…', callback_data: 'busy' }]],
        },
      },
      signal,
    );
  }
  clearButtons(chatId: number, messageId: number, signal?: AbortSignal) {
    return this.call(
      'editMessageReplyMarkup',
      {
        chat_id: chatId,
        message_id: messageId,
        reply_markup: { inline_keyboard: [] },
      },
      signal,
    );
  }
  async sendConfirmation(
    chatId: number,
    text: string,
    confirmation: string,
    signal?: AbortSignal,
  ) {
    if (!/^[A-Za-z0-9_-]{43}$/.test(confirmation))
      throw new Error('Invalid confirmation');
    const parts = formatTelegramMessages(text);
    let messageId: number | undefined;
    for (let i = 0; i < parts.length; i++) {
      const result = await this.call<{ message_id: number }>(
        'sendMessage',
        {
          chat_id: chatId,
          text: parts[i].html,
          parse_mode: 'HTML',
          link_preview_options: { is_disabled: true },
          ...(i === parts.length - 1
            ? {
                reply_markup: {
                  inline_keyboard: [
                    [
                      { text: 'Đồng ý', callback_data: 'hc:' + confirmation },
                      { text: 'Hủy', callback_data: 'hx:' + confirmation },
                    ],
                  ],
                },
              }
            : {}),
        },
        signal,
      );
      messageId = result.message_id;
    }
    return messageId;
  }
  private stickerIds?: { expires: number; ids: Map<string, string> };
  async sendHandySticker(
    chatId: number,
    name: NonNullable<HandyExpression['sticker']>,
    signal?: AbortSignal,
  ) {
    if (!this.stickerIds || this.stickerIds.expires < Date.now()) {
      const manifest = JSON.parse(
        await readFile(
          join(process.cwd(), 'assets/telegram/handy/manifest.json'),
          'utf8',
        ),
      );
      const set = await this.call<{
        stickers: Array<{ file_id: string; file_unique_id: string }>;
      }>('getStickerSet', { name: manifest.telegram.name }, signal);
      const ids = new Map<string, string>();
      for (const entry of manifest.stickers) {
        const found = set.stickers.find(
          (s) => s.file_unique_id === entry.fileUniqueId,
        );
        if (found) ids.set(entry.name, found.file_id);
      }
      this.stickerIds = { expires: Date.now() + 3600000, ids };
    }
    const sticker = this.stickerIds.ids.get(name);
    if (!sticker) throw new Error('Handy sticker unavailable');
    await this.call(
      'sendSticker',
      { chat_id: chatId, sticker, disable_notification: true },
      signal,
    );
  }
  typing(chatId: number, signal?: AbortSignal) {
    return this.call(
      'sendChatAction',
      { chat_id: chatId, action: 'typing' },
      signal,
    );
  }
}
