import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ConfigService } from '@nestjs/config';
import { Model } from 'mongoose';
import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { Principal, requireAccess } from '../auth/execution-context';
import { validate } from '../tasks/input-validation';
import { UsersService } from '../users/users.service';
import { TelegramApi } from './telegram-api';
import { TelegramLink, TelegramLinkCode } from './telegram.schema';
const hash = (value: string) =>
  createHash('sha256').update(value).digest('hex');
@Injectable()
export class TelegramLinksService {
  constructor(
    @InjectModel(TelegramLink.name) private readonly links: Model<TelegramLink>,
    @InjectModel(TelegramLinkCode.name)
    private readonly codes: Model<TelegramLinkCode>,
    private readonly users: UsersService,
    private readonly api: TelegramApi,
    private readonly config: ConfigService,
  ) {}
  botDirectory(): Record<string, string> {
    const directory: Record<string, string> = {};
    for (const name of ['skull', 'spirit', 'handy', 'keeper']) {
      const username =
        name === 'skull'
          ? this.api.username()
          : this.config.get<string>(
              `TELEGRAM_${name.toUpperCase()}_BOT_USERNAME`,
            );
      if (username && /^[A-Za-z0-9_]{5,32}$/.test(username))
        directory[name] = `https://t.me/${username}`;
    }
    return directory;
  }
  connectionPageUrl(telegramUserId: string) {
    if (!/^[1-9]\d{0,15}$/.test(telegramUserId))
      throw new UnauthorizedException('Invalid Telegram ID');
    const url = new URL(this.config.get<string>('GOOGLE_REDIRECT_URI') || '');
    if (
      url.protocol !== 'https:' &&
      !(
        url.protocol === 'http:' &&
        ['localhost', '127.0.0.1'].includes(url.hostname)
      )
    )
      throw new UnauthorizedException('Connection page requires HTTPS');
    if (url.username || url.password)
      throw new UnauthorizedException('Invalid connection page');
    url.pathname = '/integrations/google/connect';
    url.search = '';
    url.hash = '';
    url.searchParams.set('telegramUserId', telegramUserId);
    return url.href;
  }
  async issue(actor: Principal, input: unknown) {
    requireAccess(actor);
    const { telegramUserId } = validate(
      z.object({ telegramUserId: z.string().regex(/^[1-9]\d{0,15}$/) }),
      input,
    );
    const code = randomBytes(24).toString('base64url');
    await this.codes
      .deleteMany({ botId: this.api.botId(), accountId: actor.accountId })
      .exec();
    await this.codes.create({
      botId: this.api.botId(),
      accountId: actor.accountId,
      telegramUserId,
      codeHash: hash(code),
      expiresAt: new Date(Date.now() + 600000),
    });
    return {
      command: `/link ${code}`,
      expiresInSeconds: 600,
      bot: this.api.username(),
    };
  }
  private async bind(telegramUserId: string, accountId: any) {
    const existing = await this.links
      .findOne({ botId: this.api.botId(), telegramUserId })
      .exec();
    if (existing && existing.accountId.toString() !== accountId.toString())
      throw new ConflictException('Telegram identity is already linked');
    try {
      return await this.links
        .findOneAndUpdate(
          { botId: this.api.botId(), telegramUserId, accountId },
          {
            $set: { active: true },
            $setOnInsert: {
              botId: this.api.botId(),
              telegramUserId,
              accountId,
              history: [],
            },
          },
          { upsert: true, returnDocument: 'after' },
        )
        .exec();
    } catch (error: any) {
      if (error.code === 11000)
        throw new ConflictException(
          'Account is already linked to another Telegram identity',
        );
      throw error;
    }
  }
  async consume(telegramUserId: string, code: string) {
    if (!/^[A-Za-z0-9_-]{32}$/.test(code))
      throw new UnauthorizedException('Invalid link code');
    const entry = await this.codes
      .findOneAndDelete({
        botId: this.api.botId(),
        telegramUserId,
        codeHash: hash(code),
        expiresAt: { $gt: new Date() },
      })
      .exec();
    if (!entry)
      throw new UnauthorizedException(
        'Link code expired, already used or belongs to another Telegram user',
      );
    if (
      !(await this.users.accountModel
        .exists({ _id: entry.accountId, is_active: true })
        .exec())
    )
      throw new UnauthorizedException('Account inactive');
    return this.bind(telegramUserId, entry.accountId);
  }
  async resolve(telegramUserId: string) {
    let link = await this.links
      .findOne({ botId: this.api.botId(), telegramUserId })
      .exec();
    // Optional explicit owner mapping for the first local setup. Never infer identity from usernames sent in chat.
    if (
      !link &&
      telegramUserId === this.config.get<string>('TELEGRAM_OWNER_ID')
    ) {
      const username = this.config.get<string>('TELEGRAM_OWNER_USERNAME');
      if (username) {
        const account = await this.users.accountModel
          .findOne({ username, is_active: true })
          .exec();
        if (account) link = await this.bind(telegramUserId, account._id);
      }
    }
    return link && link.active !== false ? link : null;
  }
  async reset(link: TelegramLink) {
    await this.links
      .updateOne({ _id: link._id, active: true }, { $set: { history: [] } })
      .exec();
  }
  async remember(link: TelegramLink, prompt: string, answer: string) {
    await this.links
      .updateOne(
        { _id: link._id, accountId: link.accountId, active: true },
        {
          $push: {
            history: {
              $each: [
                { role: 'user', content: prompt.slice(0, 6000) },
                { role: 'assistant', content: answer.slice(0, 12000) },
              ],
              $slice: -12,
            },
          },
        },
      )
      .exec();
  }
  async unlink(telegramUserId: string) {
    await this.codes
      .deleteMany({ botId: this.api.botId(), telegramUserId })
      .exec();
    await this.links
      .updateOne(
        { botId: this.api.botId(), telegramUserId },
        { $set: { active: false, history: [] } },
      )
      .exec();
  }
}
