import { securityMailContent } from './mail-content';
import { sealMail, openMail } from './mail-vault';
import { MailService, emailLink } from './mail.service';
import { randomBytes } from 'crypto';
const originalFetch = global.fetch;
const q = (v: any) => ({
  select() {
    return this;
  },
  exec: async () => v,
});
beforeEach(() => {
  process.env.MAIL_ENCRYPTION_KEY = randomBytes(32).toString('base64');
  process.env.RESEND_API_KEY = 'qa-never-send';
  process.env.MAIL_FROM = 'Skull <account@notify.example.com>';
  process.env.APP_PUBLIC_URL = 'https://skull.example.com';
});
afterEach(() => {
  process.env.RESEND_API_KEY = '';
  global.fetch = originalFetch;
});
it('encrypts the reset URL and rejects another job binding or tampering', () => {
  const raw = {
    url: 'https://skull.example.com/reset-password#token=secret',
    to: 'qa@example.com',
  };
  const sealed = sealMail(raw, 'one');
  expect(sealed).not.toContain('secret');
  expect(sealed).not.toContain('qa@example.com');
  expect(openMail(sealed, 'one')).toEqual(raw);
  expect(() => openMail(sealed, 'two')).toThrow();
  expect(() => openMail(sealed.slice(0, -3) + 'xxx', 'one')).toThrow();
});
it('builds links from trusted server origin and includes text fallback', () => {
  const url = emailLink('/reset-password', 'abc');
  expect(url).toBe('https://skull.example.com/reset-password#token=abc');
  const c = securityMailContent({
    accountId: 'qa',
    to: 'qa@example.com',
    kind: 'reset',
    url: url + '&<bad>',
  });
  expect(c.text).toContain('Link chỉ dùng một lần');
  expect(c.html).toContain('&amp;&lt;bad&gt;');
  process.env.APP_PUBLIC_URL = 'https://attacker.example/path';
  expect(() => emailLink('/reset-password', 'x')).toThrow();
});
it('sends through Resend using the SAME idempotency key and preserved message on retries', async () => {
  const fetchMock = jest
    .fn()
    .mockResolvedValue({ ok: true, json: async () => ({ id: 'provider-qa' }) });
  global.fetch = fetchMock as any;
  const mail = new MailService({} as any, {} as any);
  const payload = {
    accountId: 'qa',
    to: 'qa@example.com',
    kind: 'reset' as const,
    url: 'https://skull.example.com/reset-password#token=x',
    from: 'Skull <old@example.com>',
    content: { subject: 'Fixed', html: 'Fixed html', text: 'Fixed text' },
  };
  await mail.deliver(payload, 'job');
  await mail.deliver(payload, 'job');
  expect(fetchMock.mock.calls[0][1].headers['Idempotency-Key']).toBe(
    'skull-security-job',
  );
  expect(fetchMock.mock.calls[0][1].body).toBe(fetchMock.mock.calls[1][1].body);
  expect(JSON.parse(fetchMock.mock.calls[0][1].body).from).toBe(payload.from);
});
it('resumes an expired worker lease but never sends a stale verification link', async () => {
  const id = '507f1f77bcf86cd799439011',
    updates = jest.fn(() => q({}));
  let count = 0;
  const payload = {
    accountId: id,
    to: 'qa@example.com',
    kind: 'verify',
    binding: 'old-digest',
    version: 0,
  };
  const row = {
    _id: id,
    encryptedPayload: sealMail(payload, id),
    expiresAt: new Date(Date.now() + 60000),
    attempts: 1,
  };
  const jobs = {
    findOneAndUpdate: jest.fn(() => q(count++ === 0 ? row : null)),
    updateOne: updates,
  };
  const mail = new MailService(
    jobs as any,
    {
      collection: () => ({
        findOne: async () => ({
          pendingRecoveryDigest: 'new-digest',
          is_active: true,
        }),
      }),
    } as any,
  );
  const send = jest.spyOn(mail, 'deliver');
  await mail.drain();
  expect(send).not.toHaveBeenCalled();
  expect(updates).toHaveBeenCalledWith(
    expect.objectContaining({ leaseId: expect.any(String) }),
    expect.objectContaining({ $set: { status: 'cancelled' } }),
  );
  expect(jobs.findOneAndUpdate.mock.calls[0][0].$or[1].status).toBe('sending');
});
it('permanent provider error is not retried and token payload is erased', async () => {
  const id = '507f1f77bcf86cd799439011';
  let count = 0;
  const payload = { accountId: id, to: 'qa@example.com', kind: 'changed' };
  const jobs = {
    findOneAndUpdate: () =>
      q(
        count++ === 0
          ? {
              _id: id,
              encryptedPayload: sealMail(payload, id),
              expiresAt: new Date(Date.now() + 60000),
              attempts: 1,
            }
          : null,
      ),
    updateOne: jest.fn(() => q({})),
  };
  const mail = new MailService(
    jobs as any,
    {
      collection: () => ({
        findOne: async () => ({
          recoveryEmail: 'qa@example.com',
          recoveryEmailVerifiedAt: new Date(),
        }),
      }),
    } as any,
  );
  jest.spyOn(mail, 'deliver').mockRejectedValue({ status: 403 });
  await mail.drain();
  const update = jobs.updateOne.mock.calls[0][1] as any;
  expect(update.$set.status).toBe('failed');
  expect(update.$unset.encryptedPayload).toBe(1);
});
