import {
  Injectable,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { setTimeout as delay } from 'node:timers/promises';
import { TelegramApi, TelegramApiError } from './telegram-api';
import { TelegramChatService } from './telegram-chat.service';
import { TelegramCursor } from './telegram.schema';
@Injectable()
export class TelegramPoller implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TelegramPoller.name);
  private readonly abort = new AbortController();
  private running?: Promise<void>;
  constructor(
    private readonly api: TelegramApi,
    private readonly chat: TelegramChatService,
    @InjectModel(TelegramCursor.name)
    private readonly cursors: Model<TelegramCursor>,
  ) {}
  async onModuleInit() {
    if (!this.api.enabled()) return;
    await this.api.verify(this.abort.signal);
    const cursor = await this.cursors
      .findOneAndUpdate(
        { botId: this.api.botId() },
        { $setOnInsert: { botId: this.api.botId(), offset: 0 } },
        { upsert: true, returnDocument: 'after' },
      )
      .exec();
    this.running = this.poll(cursor?.offset ?? 0).catch(() =>
      this.logger.error(
        'Telegram polling stopped; check configuration and restart.',
      ),
    );
    this.logger.log(
      `Telegram long polling enabled for @${this.api.username()}`,
    );
  }
  private async poll(offset: number) {
    const signal = this.abort.signal;
    while (!signal.aborted) {
      try {
        const updates = await this.api.updates(offset, signal);
        for (const update of updates) {
          if (signal.aborted) return;
          await this.chat.handle(update, signal);
          if (Number.isSafeInteger(update.update_id)) {
            offset = Math.max(offset, update.update_id + 1);
            await this.cursors
              .updateOne({ botId: this.api.botId() }, { $max: { offset } })
              .exec();
          }
        }
      } catch (error) {
        if (signal.aborted) return;
        if (
          error instanceof TelegramApiError &&
          [401, 403, 409].includes(error.code)
        )
          throw error;
        this.logger.warn(
          'Telegram poll failed; retrying without replaying processed updates.',
        );
        await delay(3000, undefined, { signal }).catch(() => undefined);
      }
    }
  }
  async onModuleDestroy() {
    this.abort.abort();
    await this.running;
  }
}
