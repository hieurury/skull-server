import {
  Injectable,
  BadRequestException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { randomBytes, createHash, randomInt } from 'crypto';
import { setTimeout as pause } from 'timers/promises';
import * as bcrypt from 'bcryptjs';
import { z } from 'zod';
import { UsersService } from '../users/users.service';
import { PasswordService, digestResetToken } from './password.service';
import { RecoveryLimit } from '../mail/mail.schema';
import { MailService, emailLink } from '../mail/mail.service';
export const FORGOT_REPLY =
  'Nếu thông tin khớp tài khoản có email khôi phục đã xác minh, bạn sẽ nhận được link đặt lại mật khẩu. Hãy kiểm tra cả thư rác.';
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
export function recoveryAddress(value: unknown): string {
  const parsed = z
    .string()
    .trim()
    .toLowerCase()
    .max(254)
    .email()
    .safeParse(value);
  if (!parsed.success)
    throw new BadRequestException('Địa chỉ email chưa hợp lệ.');
  return parsed.data;
}
@Injectable()
export class RecoveryService {
  constructor(
    private readonly users: UsersService,
    private readonly passwords: PasswordService,
    private readonly mail: MailService,
    @InjectModel(RecoveryLimit.name)
    private readonly limits: Model<RecoveryLimit>,
  ) {}
  private ready() {
    if (!this.mail.configured())
      throw new ServiceUnavailableException(
        'Gửi email đang tạm ngừng. Bạn liên hệ quản trị viên để nhận link đặt lại nhé.',
      );
  }
  async allowed(scope: string, value: string, windowMs: number, max: number) {
    const bucket = Math.floor(Date.now() / windowMs),
      key = hash(scope + ':' + value + ':' + bucket);
    try {
      const row = await this.limits
        .findOneAndUpdate(
          { key, count: { $lt: max } },
          {
            $inc: { count: 1 },
            $setOnInsert: {
              expiresAt: new Date((bucket + 1) * windowMs + 60000),
            },
          },
          { upsert: true, returnDocument: 'after' },
        )
        .exec();
      return !!row;
    } catch (e: any) {
      if (e.code === 11000) return false;
      throw e;
    }
  }
  async state(accountId: string) {
    const a = await this.users.accountModel
      .findById(accountId)
      .select(
        '+recoveryEmail +recoveryEmailVerifiedAt +pendingRecoveryEmail +pendingRecoveryDigest +pendingRecoveryExpiresAt',
      )
      .lean()
      .exec();
    return {
      configured: this.mail.configured(),
      email: a?.recoveryEmail || null,
      verified: !!a?.recoveryEmailVerifiedAt,
      pendingEmail:
        a?.pendingRecoveryExpiresAt && a.pendingRecoveryExpiresAt > new Date()
          ? a.pendingRecoveryEmail || null
          : null,
      delivery: await this.mail.latest(accountId, a?.pendingRecoveryDigest),
    };
  }
  async requestVerification(
    accountId: string,
    email: unknown,
    currentPassword: unknown,
  ) {
    this.ready();
    const address = recoveryAddress(email);
    const account = await this.users.accountModel
      .findById(accountId)
      .select('+recoveryEmail +recoveryEmailVerifiedAt')
      .exec();
    if (
      !account?.is_active ||
      typeof currentPassword !== 'string' ||
      currentPassword.length > 1000 ||
      !account.password ||
      !(await bcrypt.compare(currentPassword, account.password))
    )
      throw new BadRequestException('Mật khẩu hiện tại chưa đúng.');
    if (account.recoveryEmail === address && account.recoveryEmailVerifiedAt)
      return { message: 'Email này đã được xác minh.' };
    if (
      !(await this.allowed('verify-minute', accountId, 60000, 1)) ||
      !(await this.allowed('verify-day', accountId, 86400000, 5)) ||
      !(await this.allowed('verify-address', address, 86400000, 8))
    )
      throw new BadRequestException(
        'Bạn đợi một phút rồi thử lại nhé. Mỗi ngày có tối đa 5 lượt gửi xác minh.',
      );
    const token = randomBytes(32).toString('base64url'),
      digest = digestResetToken(token),
      expiresAt = new Date(Date.now() + 15 * 60000);
    const version = account.authVersion || 0;
    const updated = await this.users.accountModel
      .findOneAndUpdate(
        { _id: accountId, is_active: true, password: account.password },
        {
          $set: {
            pendingRecoveryEmail: address,
            pendingRecoveryDigest: digest,
            pendingRecoveryExpiresAt: expiresAt,
            pendingRecoveryVersion: version,
          },
        },
      )
      .exec();
    if (!updated)
      throw new BadRequestException(
        'Tài khoản vừa thay đổi. Bạn đăng nhập lại nhé.',
      );
    try {
      await this.mail.enqueue(
        {
          accountId,
          to: address,
          kind: 'verify',
          url: emailLink('/verify-email', token),
          binding: digest,
          version,
        },
        expiresAt,
      );
    } catch {
      await this.users.accountModel
        .updateOne(
          { _id: accountId, pendingRecoveryDigest: digest },
          {
            $unset: {
              pendingRecoveryEmail: 1,
              pendingRecoveryDigest: 1,
              pendingRecoveryExpiresAt: 1,
              pendingRecoveryVersion: 1,
            },
          },
        )
        .exec();
      throw new ServiceUnavailableException(
        'Chưa gửi được yêu cầu. Bạn thử lại sau nhé.',
      );
    }
    return {
      message:
        'Đã xếp thư xác minh để gửi. Bạn kiểm tra email trong ít phút nhé.',
    };
  }
  async verify(token: unknown) {
    if (typeof token !== 'string' || !/^[\w-]{43}$/.test(token))
      throw new BadRequestException(
        'Link xác minh đã hết hạn hoặc không còn dùng được.',
      );
    const digest = digestResetToken(token);
    const account = await this.users.accountModel
      .findOne({
        pendingRecoveryDigest: digest,
        pendingRecoveryExpiresAt: { $gt: new Date() },
        is_active: true,
      })
      .select(
        '+pendingRecoveryEmail +pendingRecoveryVersion +pendingRecoveryDigest',
      )
      .exec();
    if (!account?.pendingRecoveryEmail)
      throw new BadRequestException(
        'Link xác minh đã hết hạn hoặc không còn dùng được.',
      );
    try {
      const changed = await this.users.accountModel
        .findOneAndUpdate(
          {
            _id: account._id,
            pendingRecoveryDigest: digest,
            pendingRecoveryExpiresAt: { $gt: new Date() },
            is_active: true,
            $expr: {
              $eq: [
                { $ifNull: ['$authVersion', 0] },
                account.pendingRecoveryVersion,
              ],
            },
          },
          {
            $set: {
              recoveryEmail: account.pendingRecoveryEmail,
              recoveryEmailVerifiedAt: new Date(),
            },
            $unset: {
              pendingRecoveryEmail: 1,
              pendingRecoveryDigest: 1,
              pendingRecoveryExpiresAt: 1,
              pendingRecoveryVersion: 1,
            },
          },
        )
        .exec();
      if (!changed)
        throw new BadRequestException(
          'Link xác minh đã hết hạn hoặc không còn dùng được.',
        );
    } catch (e: any) {
      if (e.code === 11000)
        throw new BadRequestException(
          'Không thể dùng địa chỉ này làm email khôi phục. Bạn chọn địa chỉ khác hoặc liên hệ quản trị viên nhé.',
        );
      throw e;
    }
    return {
      message:
        'Email khôi phục đã được xác minh. Bạn có thể dùng email này khi quên mật khẩu.',
    };
  }
  async forgot(identifier: unknown) {
    this.ready();
    if (
      typeof identifier !== 'string' ||
      !identifier.trim() ||
      identifier.length > 254
    )
      throw new BadRequestException('Bạn nhập tên tài khoản hoặc email nhé.');
    const start = Date.now();
    try {
      const id = identifier.trim();
      if (
        !(await this.allowed('forgot-identifier', id.toLowerCase(), 60000, 1))
      )
        return { message: FORGOT_REPLY };
      const account = await this.users.accountModel
        .findOne({
          is_active: true,
          recoveryEmailVerifiedAt: { $exists: true },
          recoveryEmail: { $type: 'string' },
          $or: [{ username: id }, { recoveryEmail: id.toLowerCase() }],
        })
        .select('+recoveryEmail +recoveryEmailVerifiedAt')
        .exec();
      if (
        account &&
        (await this.allowed(
          'forgot-account-minute',
          String(account._id),
          60000,
          1,
        )) &&
        (await this.allowed(
          'forgot-account-day',
          String(account._id),
          86400000,
          5,
        ))
      ) {
        const result = await this.passwords.issue(
          String(account._id),
          account.recoveryEmail,
        );
        await this.mail.enqueue(
          {
            accountId: String(account._id),
            to: account.recoveryEmail!,
            kind: 'reset',
            url: emailLink('/reset-password', result.token),
            binding: digestResetToken(result.token),
            version: account.authVersion || 0,
          },
          result.expiresAt,
        );
      }
    } catch {
      // Do not reveal account existence or a per-account delivery failure.
    } finally {
      await pause(Math.max(0, 900 + randomInt(100) - (Date.now() - start)));
    }
    return { message: FORGOT_REPLY };
  }
}
