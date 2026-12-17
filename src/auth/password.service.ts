import { MailService } from '../mail/mail.service';
import {
  Injectable,
  Optional,
  BadRequestException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { randomBytes, createHash } from 'crypto';
import * as bcrypt from 'bcryptjs';
import { UsersService } from '../users/users.service';
import { PasswordRecovery } from './password-recovery.schema';
import { checkPassword } from './password-policy';
export const digestResetToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');
@Injectable()
export class PasswordService {
  constructor(
    private readonly users: UsersService,
    @InjectModel(PasswordRecovery.name)
    private readonly resets: Model<PasswordRecovery>,
    @Optional() private readonly mail?: MailService,
  ) {}
  async issue(accountId: string, recoveryEmail?: string) {
    if (!Types.ObjectId.isValid(accountId))
      throw new BadRequestException('Tài khoản không hợp lệ.');
    const account = await this.users.accountModel.findById(accountId).exec();
    if (!account || !account.is_active)
      throw new BadRequestException(
        'Tài khoản chưa hoạt động hoặc không tồn tại.',
      );
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + 15 * 60000);
    // Each token is single-use. A completed change invalidates all older links via version.
    await this.resets.create({
      digest: digestResetToken(token),
      accountId,
      version: account.authVersion || 0,
      ...(recoveryEmail ? { recoveryEmail } : {}),
      expiresAt,
    });
    return { token, expiresAt };
  }
  async reset(token: unknown, password: unknown) {
    checkPassword(password);
    if (typeof token !== 'string' || !/^[\w-]{43}$/.test(token))
      throw new BadRequestException(
        'Link đã hết hạn hoặc không còn dùng được.',
      );
    const passwordHash = await bcrypt.hash(password, 12);
    const reset = await this.resets
      .findOneAndDelete({
        digest: digestResetToken(token),
        expiresAt: { $gt: new Date() },
      })
      .select('+recoveryEmail')
      .exec();
    if (!reset)
      throw new BadRequestException(
        'Link đã hết hạn hoặc không còn dùng được.',
      );
    const changed = await this.users.accountModel
      .findOneAndUpdate(
        {
          _id: reset.accountId,
          is_active: true,
          ...(reset.recoveryEmail
            ? {
                recoveryEmail: reset.recoveryEmail,
                recoveryEmailVerifiedAt: { $exists: true },
              }
            : {}),
          $expr: { $eq: [{ $ifNull: ['$authVersion', 0] }, reset.version] },
        },
        { $set: { password: passwordHash }, $inc: { authVersion: 1 } },
      )
      .exec();
    if (!changed)
      throw new BadRequestException(
        'Link đã hết hạn hoặc không còn dùng được.',
      );
    await this.resets.deleteMany({ accountId: reset.accountId }).exec();
    await this.mail?.passwordChanged(reset.accountId);
    return { message: 'Đã đặt mật khẩu mới. Bạn đăng nhập lại nhé.' };
  }
  async change(accountId: string, current: unknown, password: unknown) {
    checkPassword(password);
    const account = await this.users.accountModel.findById(accountId).exec();
    if (
      typeof current !== 'string' ||
      current.length > 1000 ||
      !account?.password ||
      !(await bcrypt.compare(current, account.password))
    )
      throw new UnauthorizedException('Mật khẩu hiện tại chưa đúng.');
    const changed = await this.users.accountModel
      .findOneAndUpdate(
        { _id: accountId, password: account.password, is_active: true },
        {
          $set: { password: await bcrypt.hash(password, 12) },
          $inc: { authVersion: 1 },
        },
      )
      .exec();
    if (!changed)
      throw new BadRequestException(
        'Mật khẩu vừa thay đổi. Bạn đăng nhập lại nhé.',
      );
    await this.resets.deleteMany({ accountId }).exec();
    await this.mail?.passwordChanged(accountId);
    return { message: 'Đã đổi mật khẩu. Bạn đăng nhập lại nhé.' };
  }
}
