import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';
export function mailKey(): Buffer {
  const key = Buffer.from(process.env.MAIL_ENCRYPTION_KEY || '', 'base64');
  if (key.length !== 32) throw new Error('Mail encryption is not configured');
  return key;
}
export function sealMail(payload: unknown, binding: string) {
  const iv = randomBytes(12),
    cipher = createCipheriv('aes-256-gcm', mailKey(), iv);
  cipher.setAAD(Buffer.from(binding));
  const data = Buffer.concat([
    cipher.update(JSON.stringify(payload)),
    cipher.final(),
  ]);
  return [
    iv.toString('base64url'),
    cipher.getAuthTag().toString('base64url'),
    data.toString('base64url'),
  ].join('.');
}
export function openMail(value: string, binding: string): any {
  const [iv, tag, data, ...extra] = value.split('.');
  if (!iv || !tag || !data || extra.length)
    throw new Error('Invalid mail payload');
  const cipher = createDecipheriv(
    'aes-256-gcm',
    mailKey(),
    Buffer.from(iv, 'base64url'),
  );
  cipher.setAAD(Buffer.from(binding));
  cipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return JSON.parse(
    Buffer.concat([
      cipher.update(Buffer.from(data, 'base64url')),
      cipher.final(),
    ]).toString(),
  );
}
