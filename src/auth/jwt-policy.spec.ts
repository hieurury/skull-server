import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { AuthGuard } from './auth.guard';
import { jwtTtlSeconds } from './jwt-policy';

it('defaults to one day and rejects invalid TTL configuration', () => {
  expect(jwtTtlSeconds(new ConfigService())).toBe(86400);
  for (const value of ['NaN', '0', '-1', '604801', '3.5']) {
    expect(() =>
      jwtTtlSeconds(new ConfigService({ JWT_TTL_SECONDS: value })),
    ).toThrow();
  }
});
it('rejects old long-lived tokens before accessing account data', async () => {
  const secret = 'test-only-secret';
  const jwt = new JwtService({ secret });
  const token = await jwt.signAsync(
    { sub: 'user', iat: Math.floor(Date.now() / 1000) - 90000 },
    { expiresIn: '100y' },
  );
  const accountModel = { findById: jest.fn() };
  const guard = new AuthGuard(jwt, new ConfigService({ JWT_SECRET: secret }), {
    accountModel,
  } as any);
  const context = {
    switchToHttp: () => ({
      getRequest: () => ({ headers: { authorization: `Bearer ${token}` } }),
    }),
  };
  await expect(guard.canActivate(context as any)).rejects.toThrow();
  expect(accountModel.findById).not.toHaveBeenCalled();
});
