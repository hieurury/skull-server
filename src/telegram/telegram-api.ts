import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
export type TelegramUpdate = {
  update_id: number;
  message?: {
    message_id: number;
    date?: number;
    text?: string;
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
      { offset, timeout: 20, limit: 20, allowed_updates: ['message'] },
      signal,
    );
  }
  async send(chatId: number, text: string, signal?: AbortSignal) {
    for (const part of splitTelegramText(text))
      await this.call('sendMessage', { chat_id: chatId, text: part }, signal);
  }
  typing(chatId: number, signal?: AbortSignal) {
    return this.call(
      'sendChatAction',
      { chat_id: chatId, action: 'typing' },
      signal,
    );
  }
}
