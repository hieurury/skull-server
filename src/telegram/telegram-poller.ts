import {
  Injectable,
  Optional,
  Inject,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { setTimeout as delay } from 'node:timers/promises';
import { TelegramApi, TelegramApiError } from './telegram-api';
import { TelegramChatService } from './telegram-chat.service';
import { TelegramCursor, TelegramInbox } from './telegram.schema';
@Injectable()
export class TelegramPoller implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TelegramPoller.name);
  private readonly abort = new AbortController();
  private running?: Promise<void>;
  private worker?: Promise<void>;
  private active = new Set<Promise<void>>();
  private busyChats = new Set<string>();
  private wake?: () => void;
  constructor(
    private readonly api: TelegramApi,
    @Inject(TelegramChatService)
    private readonly chat: Pick<TelegramChatService, 'handle'>,
    @InjectModel(TelegramCursor.name)
    private readonly cursors: Model<TelegramCursor>,
    @Optional()
    @InjectModel(TelegramInbox.name)
    private readonly inbox?: Model<TelegramInbox>,
  ) {}
  async onModuleInit() {
    if (!this.api.enabled()) return;
    await this.api.verify(this.abort.signal);
    if (this.inbox) {
      await this.inbox.init();
      this.worker = this.work().catch(() =>
        this.logger.error('Telegram inbox worker stopped; restart required.'),
      );
    }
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
          this.logger.log(
            `@${this.api.username()} received update ${update.update_id}; chat=${update.message?.chat.id ?? 'none'} type=${update.message?.chat.type ?? 'none'}`,
          );
          if (signal.aborted) return;
          if (this.inbox) await this.enqueue(update);
          else await this.chat.handle(update, signal);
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
  /** Persist before advancing Telegram's cursor; acknowledge buttons without waiting for an agent. */
  private async enqueue(update: import('./telegram-api').TelegramUpdate) {
    if (!Number.isSafeInteger(update.update_id)) return;
    const callback = update.callback_query;
    const signal = this.abort.signal;
    if (callback) {
      await this.api
        .answerCallback(
          callback.id,
          AbortSignal.any([signal, AbortSignal.timeout(2500)]),
        )
        .catch(() => undefined);
      update = { ...update, callbackAcknowledged: true };
    }
    if (
      callback?.message &&
      /^h[cx]:[A-Za-z0-9_-]{43}$/.test(callback.data || '') &&
      callback.message.chat.type === 'private' &&
      callback.from.id === callback.message.chat.id
    ) {
      await this.api
        .processingButtons(
          callback.message.chat.id,
          callback.message.message_id,
          AbortSignal.any([signal, AbortSignal.timeout(2500)]),
        )
        .catch(() => undefined);
    }
    const chat = callback?.message?.chat ?? update.message?.chat;
    await this.inbox!.updateOne(
      { botId: this.api.botId(), updateId: update.update_id },
      {
        $setOnInsert: {
          botId: this.api.botId(),
          updateId: update.update_id,
          chatKey: String(chat?.id ?? callback?.from.id ?? update.update_id),
          payload: update,
          status: 'pending',
          expiresAt: new Date(Date.now() + 7 * 86400000),
        },
      },
      { upsert: true },
    ).exec();
    this.wake?.();
  }
  private async work() {
    const signal = this.abort.signal;
    while (!signal.aborted) {
      try {
        // Expired leases are visible as uncertain; never replay a possible Google mutation.
        const interrupted = await this.inbox!.findOneAndUpdate(
          {
            botId: this.api.botId(),
            status: 'processing',
            leaseUntil: { $lt: new Date() },
          },
          { $set: { status: 'uncertain' } },
          { returnDocument: 'after' },
        )
          .select('+payload')
          .exec();
        if (interrupted) {
          const callback = (
            interrupted.payload as import('./telegram-api').TelegramUpdate
          ).callback_query;
          if (callback?.message)
            await this.api
              .clearButtons(
                callback.message.chat.id,
                callback.message.message_id,
                signal,
              )
              .catch(() => undefined);
          const u =
            interrupted.payload as import('./telegram-api').TelegramUpdate;
          const chat = u.callback_query?.message?.chat ?? u.message?.chat;
          if (chat?.type === 'private')
            await this.api
              .send(
                chat.id,
                'Máy chủ đã bị gián đoạn khi xử lý yêu cầu trước. Tôi chưa chắc thay đổi đã được lưu; bạn kiểm tra lại lịch trước khi thử tiếp nhé.',
                signal,
              )
              .catch(() => undefined);
        }
        while (this.active.size < 2 && !signal.aborted) {
          const job = await this.inbox!.findOneAndUpdate(
            {
              botId: this.api.botId(),
              status: 'pending',
              chatKey: { $nin: [...this.busyChats] },
            },
            {
              $set: {
                status: 'processing',
                leaseUntil: new Date(Date.now() + 240000),
              },
            },
            { sort: { updateId: 1 }, returnDocument: 'after' },
          )
            .select('+payload')
            .exec();
          if (!job) break;
          this.busyChats.add(job.chatKey);
          const task = this.runJob(job).finally(() => {
            this.busyChats.delete(job.chatKey);
            this.active.delete(task);
            this.wake?.();
          });
          this.active.add(task);
        }
      } catch {
        if (!signal.aborted)
          this.logger.warn(
            'Telegram inbox temporarily unavailable; pending updates retained.',
          );
      }
      await new Promise<void>((resolve) => {
        const finish = () => {
          clearTimeout(timer);
          signal.removeEventListener('abort', finish);
          this.wake = undefined;
          resolve();
        };
        const timer = setTimeout(finish, 15000);
        this.wake = finish;
        signal.addEventListener('abort', finish, { once: true });
        if (signal.aborted) finish();
      });
    }
    await Promise.allSettled([...this.active]);
  }
  private async runJob(job: TelegramInbox) {
    const signal = this.abort.signal;
    const heartbeat = setInterval(() => {
      void this.inbox!.updateOne(
        { _id: job._id, status: 'processing' },
        { $set: { leaseUntil: new Date(Date.now() + 240000) } },
      )
        .exec()
        .catch(() => undefined);
    }, 30000);
    try {
      await this.chat.handle(
        job.payload as import('./telegram-api').TelegramUpdate,
        signal,
      );
      await this.inbox!.updateOne(
        { _id: job._id, status: 'processing' },
        signal.aborted
          ? { $set: { leaseUntil: new Date(0) } }
          : { $set: { status: 'done' }, $unset: { leaseUntil: 1, payload: 1 } },
      ).exec();
    } catch {
      await this.inbox!.updateOne(
        { _id: job._id, status: 'processing' },
        {
          ...(signal.aborted
            ? { $set: { leaseUntil: new Date(0) } }
            : {
                $set: { status: 'uncertain' },
                $unset: { leaseUntil: 1, payload: 1 },
              }),
        },
      )
        .exec()
        .catch(() => undefined);
      const u = job.payload as import('./telegram-api').TelegramUpdate;
      const chat = u.callback_query?.message?.chat ?? u.message?.chat;
      if (!signal.aborted && chat?.type === 'private')
        await this.api
          .send(
            chat.id,
            'Tôi chưa nhận được kết quả cuối cùng. Bạn kiểm tra lại lịch trước khi thử lại nhé.',
            signal,
          )
          .catch(() => undefined);
    } finally {
      clearInterval(heartbeat);
      const callback = (job.payload as import('./telegram-api').TelegramUpdate)
        .callback_query;
      if (!signal.aborted && callback?.message)
        await this.api
          .clearButtons(
            callback.message.chat.id,
            callback.message.message_id,
            signal,
          )
          .catch(() => undefined);
    }
  }
  async onModuleDestroy() {
    this.abort.abort();
    await this.running;
    await this.worker;
  }
}
