import { randomUUID } from 'crypto';
import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
} from '@nestjs/common';
import { InjectModel, InjectConnection } from '@nestjs/mongoose';
import { Model, Connection, Types } from 'mongoose';
import { MailJob } from './mail.schema';
import { sealMail, openMail, mailKey } from './mail-vault';
import { SecurityMail, securityMailContent } from './mail-content';

export function mailOrigin() {
  const value =
    process.env.APP_PUBLIC_URL ||
    process.env.GOOGLE_REDIRECT_URI?.split('/integrations/')[0] ||
    '';
  const url = new URL(value);
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== '/' ||
    (url.protocol !== 'https:' &&
      !(
        url.protocol === 'http:' &&
        ['localhost', '127.0.0.1'].includes(url.hostname)
      ))
  )
    throw new Error('Invalid mail public origin');
  return url.origin;
}
export function emailLink(
  path: '/verify-email' | '/reset-password',
  token: string,
) {
  return mailOrigin() + path + '#token=' + token;
}
@Injectable()
export class MailService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MailService.name);
  private timer?: ReturnType<typeof setInterval>;
  private running?: Promise<void>;
  private stopping = false;
  constructor(
    @InjectModel(MailJob.name) private readonly jobs: Model<MailJob>,
    @InjectConnection() private readonly db: Connection,
  ) {}
  configured() {
    try {
      mailKey();
      mailOrigin();
      return (
        !!process.env.RESEND_API_KEY?.trim() &&
        /^[^\r\n]+@[^\s<>]+\.[^\s<>]+>?$/.test(process.env.MAIL_FROM || '')
      );
    } catch {
      return false;
    }
  }
  async onModuleInit() {
    if (!this.configured() || process.env.MAIL_WORKER_ENABLED === 'false')
      return;
    await this.jobs.init();
    this.timer = setInterval(() => this.kick(), 2000);
    this.timer.unref();
    this.kick();
  }
  private kick() {
    if (this.running || this.stopping) return;
    this.running = this.drain()
      .catch(() =>
        this.logger.warn(
          'Security mail worker unavailable; pending jobs retained.',
        ),
      )
      .finally(() => {
        this.running = undefined;
      });
  }
  async onModuleDestroy() {
    this.stopping = true;
    if (this.timer) clearInterval(this.timer);
    await this.running;
  }
  async enqueue(
    mail: SecurityMail,
    expiresAt = new Date(Date.now() + 15 * 60000),
  ) {
    if (!this.configured()) throw new Error('Email service is not configured');
    const id = new Types.ObjectId();
    await this.jobs.create({
      _id: id,
      encryptedPayload: sealMail(
        {
          ...mail,
          from: process.env.MAIL_FROM,
          content: securityMailContent(mail),
        },
        String(id),
      ),
      accountId: mail.accountId,
      kind: mail.kind,
      binding: mail.binding,
      status: 'pending',
      attempts: 0,
      nextAttemptAt: new Date(),
      expiresAt,
      purgeAt: new Date(Date.now() + 86400000),
    });
    return String(id);
  }
  async passwordChanged(accountId: string) {
    if (!this.configured()) return;
    try {
      const account = await this.db
        .collection('accounts')
        .findOne({
          _id: new Types.ObjectId(accountId),
          is_active: true,
          recoveryEmailVerifiedAt: { $exists: true },
          recoveryEmail: { $type: 'string' },
        });
      if (account)
        await this.enqueue({
          accountId,
          to: account.recoveryEmail,
          kind: 'changed',
        });
    } catch {
      this.logger.warn('Password changed; notification could not be queued.');
    }
  }
  async latest(accountId: string, binding?: string) {
    if (!binding) return null;
    return this.jobs
      .findOne({ accountId, binding })
      .sort({ createdAt: -1 })
      .select('status errorCode -_id')
      .lean()
      .exec();
  }
  async deliver(mail: SecurityMail, id: string) {
    const content = mail.content || securityMailContent(mail);
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      signal: AbortSignal.timeout(10000),
      headers: {
        Authorization: 'Bearer ' + process.env.RESEND_API_KEY,
        'Content-Type': 'application/json',
        'Idempotency-Key': 'skull-security-' + id,
      },
      body: JSON.stringify({
        from: mail.from || process.env.MAIL_FROM,
        to: [mail.to],
        ...content,
      }),
    });
    const data: any = await res.json().catch(() => ({}));
    if (!res.ok || typeof data.id !== 'string') {
      // Never log provider messages, addresses, URLs or API keys.
      const error: any = new Error('Email provider rejected request');
      error.status = res.status;
      error.retryAfter = Number(res.headers.get('retry-after')) || 0;
      throw error;
    }
    return data.id;
  }
  private async isCurrent(mail: SecurityMail) {
    const account = await this.db
      .collection('accounts')
      .findOne({ _id: new Types.ObjectId(mail.accountId), is_active: true });
    if (!account) return false;
    if (mail.kind === 'verify')
      return (
        account.pendingRecoveryDigest === mail.binding &&
        account.pendingRecoveryEmail === mail.to &&
        (account.authVersion || 0) === mail.version &&
        account.pendingRecoveryExpiresAt > new Date()
      );
    if (account.recoveryEmail !== mail.to || !account.recoveryEmailVerifiedAt)
      return false;
    if (mail.kind === 'reset')
      return (
        (account.authVersion || 0) === mail.version &&
        !!(await this.db
          .collection('passwordrecoveries')
          .findOne({
            digest: mail.binding,
            accountId: mail.accountId,
            expiresAt: { $gt: new Date() },
          }))
      );
    return true;
  }
  async drain() {
    if (!this.configured()) return;
    // Bound each tick; timeout is shorter than lease, retries share Resend idempotency key.
    for (let i = 0; i < 3 && !this.stopping; i++) {
      const now = new Date(),
        leaseId = randomUUID();
      const job = await this.jobs
        .findOneAndUpdate(
          {
            $or: [
              { status: 'pending', nextAttemptAt: { $lte: now } },
              { status: 'sending', leaseUntil: { $lt: now } },
            ],
          },
          {
            $set: {
              status: 'sending',
              leaseId,
              leaseUntil: new Date(Date.now() + 45000),
            },
            $inc: { attempts: 1 },
          },
          { sort: { nextAttemptAt: 1 }, returnDocument: 'after' },
        )
        .select('+encryptedPayload')
        .exec();
      if (!job) return;
      try {
        const mail = openMail(
          job.encryptedPayload,
          String(job._id),
        ) as SecurityMail;
        if (job.expiresAt <= now || !(await this.isCurrent(mail))) {
          await this.jobs
            .updateOne(
              { _id: job._id, leaseId },
              {
                $set: { status: 'cancelled' },
                $unset: { encryptedPayload: 1, leaseUntil: 1, leaseId: 1 },
              },
            )
            .exec();
          continue;
        }
        const providerId = await this.deliver(mail, String(job._id));
        await this.jobs
          .updateOne(
            { _id: job._id, leaseId },
            {
              $set: { status: 'sent', providerId },
              $unset: {
                encryptedPayload: 1,
                leaseUntil: 1,
                leaseId: 1,
                errorCode: 1,
              },
            },
          )
          .exec();
      } catch (e: any) {
        const retryable =
          !e.status || [408, 409, 429, 500, 502, 503, 504].includes(e.status);
        const delay = Math.max(
          2000 * 2 ** job.attempts,
          Math.min((e.retryAfter || 0) * 1000, 60000),
        );
        const retry =
          retryable &&
          job.attempts < 5 &&
          Date.now() + delay < job.expiresAt.getTime();
        await this.jobs
          .updateOne(
            { _id: job._id, leaseId },
            {
              $set: {
                status: retry ? 'pending' : 'failed',
                nextAttemptAt: new Date(Date.now() + delay),
                errorCode: e.status
                  ? 'provider_' + e.status
                  : 'delivery_unavailable',
              },
              $unset: {
                leaseUntil: 1,
                leaseId: 1,
                ...(!retry ? { encryptedPayload: 1 } : {}),
              },
            },
          )
          .exec();
        this.logger.warn(
          `Security mail ${retry ? 'retry scheduled' : 'failed'}; job=${job._id}; code=${e.status || 'transport'}`,
        );
      }
    }
  }
}
