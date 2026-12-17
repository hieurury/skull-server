import { PasswordService, digestResetToken } from './password.service';
import { checkPassword } from './password-policy';
import { AuthGuard } from './auth.guard';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcryptjs';
const query = (value: any) => ({ exec: jest.fn().mockResolvedValue(value), select() { return this; } });
it('password policy enforces bcrypt byte limit and minimum length', () => {
  for (const v of [null, '', 'short', '😀'.repeat(20)])
    expect(() => checkPassword(v)).toThrow();
  expect(() => checkPassword('a-good-password-2026')).not.toThrow();
});
it('stores only reset token hash and binds password version', async () => {
  const creates = jest.fn();
  const service = new PasswordService(
    {
      accountModel: {
        findById: () => query({ is_active: true, authVersion: 4 }),
      },
    } as any,
    { create: creates } as any,
  );
  const r = await service.issue('507f1f77bcf86cd799439011');
  expect(r.token).toHaveLength(43);
  expect(creates).toHaveBeenCalledWith(
    expect.objectContaining({ digest: digestResetToken(r.token), version: 4 }),
  );
  expect(JSON.stringify(creates.mock.calls)).not.toContain(r.token);
});
it('consumes a reset once atomically, increments version and rejects replay', async () => {
  const changed = jest.fn(() => query({}));
  let used = false;
  const resets = {
    findOneAndDelete: jest.fn(() =>
      query(
        used ? null : ((used = true), { accountId: 'account', version: 2 }),
      ),
    ),
    deleteMany: () => query({}),
  };
  const service = new PasswordService(
    { accountModel: { findOneAndUpdate: changed } } as any,
    resets as any,
  );
  const r = await service.reset('a'.repeat(43), 'new-password-2026');
  expect(r.message).toContain('Đã đặt');
  const [filter, update] = changed.mock.calls[0] as any;
  expect(filter.is_active).toBe(true);
  expect(update.$inc.authVersion).toBe(1);
  expect(await bcrypt.compare('new-password-2026', update.$set.password)).toBe(
    true,
  );
  await expect(
    service.reset('a'.repeat(43), 'new-password-2026'),
  ).rejects.toThrow('Link đã hết hạn');
  expect(changed).toHaveBeenCalledTimes(1);
});
it('refuses reset when another password change invalidated the link', async () => {
  const service = new PasswordService(
    { accountModel: { findOneAndUpdate: () => query(null) } } as any,
    {
      findOneAndDelete: () => query({ accountId: 'account', version: 1 }),
    } as any,
  );
  await expect(
    service.reset('a'.repeat(43), 'new-password-2026'),
  ).rejects.toThrow('Link đã hết hạn');
});
it('requires current password before changing a password', async () => {
  const update = jest.fn();
  const service = new PasswordService(
    {
      accountModel: {
        findById: () =>
          query({ password: bcrypt.hashSync('old-password-2026', 4) }),
        findOneAndUpdate: update,
      },
    } as any,
    {} as any,
  );
  await expect(
    service.change('account', 'wrong', 'new-password-2026'),
  ).rejects.toThrow('hiện tại');
  expect(update).not.toHaveBeenCalled();
});
it('rejects stale JWT version and uses current role rather than signed claim', async () => {
  const jwt = new JwtService({ secret: 'qa-secret' });
  const users = {
    accountModel: {
      findById: () =>
        query({ _id: 'account', is_active: true, authVersion: 2 }),
    },
    getUserAndCheckReset: jest
      .fn()
      .mockResolvedValue({ user: { _id: 'user', permission_level: 1 } }),
  };
  const guard = new AuthGuard(
    jwt,
    new ConfigService({ JWT_SECRET: 'qa-secret' }),
    users as any,
  );
  const req: any = {
    headers: {
      authorization:
        'Bearer ' +
        (await jwt.signAsync({ sub: 'account', ver: 1, permission_level: 3 })),
    },
    method: 'GET',
  };
  const context: any = { switchToHttp: () => ({ getRequest: () => req }) };
  await expect(guard.canActivate(context)).rejects.toThrow(
    'Mật khẩu đã thay đổi',
  );
  req.headers.authorization =
    'Bearer ' +
    (await jwt.signAsync({ sub: 'account', ver: 2, permission_level: 3 }));
  await guard.canActivate(context);
  expect(req.user.permission_level).toBe(1);
});
it('requires same-origin on cookie-based mutations', async () => {
  const guard = new AuthGuard({} as any, {} as any, {} as any);
  const context: any = {
    switchToHttp: () => ({
      getRequest: () => ({
        method: 'PATCH',
        headers: {
          host: 'skull.example.com',
          cookie: 'skull_session=anything',
          origin: 'https://attacker.example',
        },
      }),
    }),
  };
  await expect(guard.canActivate(context)).rejects.toThrow('Yêu cầu');
});
