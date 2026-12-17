import { TelegramChatService } from './telegram-chat.service';
import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { TelegramApi } from './telegram-api';
import { TelegramPoller } from './telegram-poller';
import {
  TelegramInbox,
  TelegramCursor,
  TelegramReceipt,
  TelegramConversation,
} from './telegram.schema';

@Injectable()
export class TelegramFleet implements OnModuleInit, OnModuleDestroy {
  private workers: TelegramPoller[] = [];
  constructor(
    private readonly config: ConfigService,
    private readonly privateChat: TelegramChatService,
    @InjectModel(TelegramCursor.name)
    private readonly cursors: Model<TelegramCursor>,
    @InjectModel(TelegramReceipt.name)
    private readonly receipts: Model<TelegramReceipt>,
    @InjectModel(TelegramConversation.name)
    private readonly conversations: Model<TelegramConversation>,
    @InjectModel(TelegramInbox.name)
    private readonly inbox?: Model<TelegramInbox>,
  ) {}
  async onModuleInit() {
    if (this.config.get('TELEGRAM_ENABLED') !== 'true') return;
    await Promise.all([
      this.cursors.init(),
      this.receipts.init(),
      this.conversations.init(),
    ]);
    const bots: { api: TelegramApi; character: string }[] = [];
    const ids = new Set([new TelegramApi(this.config).botId()]);
    for (const character of ['spirit', 'handy', 'keeper']) {
      const prefix = `TELEGRAM_${character.toUpperCase()}`;
      const token = this.config.get<string>(`${prefix}_BOT_TOKEN`);
      const username = this.config.get<string>(`${prefix}_BOT_USERNAME`);
      if (!token && !username) continue;
      if (!token || !username)
        throw new Error(
          `Configure both ${prefix}_BOT_TOKEN and ${prefix}_BOT_USERNAME`,
        );
      const api = new TelegramApi(
        new ConfigService({
          TELEGRAM_ENABLED: 'true',
          TELEGRAM_BOT_TOKEN: token,
          TELEGRAM_BOT_USERNAME: username,
        }),
      );
      if (ids.has(api.botId()))
        throw new Error(
          'Each Telegram character requires a distinct bot token',
        );
      ids.add(api.botId());
      bots.push({ api, character });
    }
    try {
      for (const { api, character } of bots) {
        const worker = new TelegramPoller(
          api,
          {
            handle: (u, s) => this.privateChat.handle(u, s, { api, character }),
          },
          this.cursors,
          this.inbox,
        );
        this.workers.push(worker);
        await worker.onModuleInit();
      }
    } catch {
      await this.onModuleDestroy();
      throw new Error(
        'Character bot startup failed; check tokens, usernames and webhooks',
      );
    }
  }
  async onModuleDestroy() {
    await Promise.all(this.workers.map((w) => w.onModuleDestroy()));
    this.workers = [];
  }
}
