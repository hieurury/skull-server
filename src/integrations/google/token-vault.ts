import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
@Injectable()
export class TokenVault {
  constructor(private readonly config: ConfigService) {}
  private key() {
    const text = this.config.get<string>('GOOGLE_TOKEN_ENCRYPTION_KEY') ?? '';
    const key = Buffer.from(text, 'base64');
    if (key.length !== 32 || key.toString('base64') !== text)
      throw new ServiceUnavailableException(
        'Google token encryption is not configured',
      );
    return key;
  }
  checkConfigured() {
    this.key();
  }
  encrypt(text: string, binding: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key(), iv);
    cipher.setAAD(Buffer.from(binding));
    const encrypted = Buffer.concat([
      cipher.update(text, 'utf8'),
      cipher.final(),
    ]);
    return [
      'v1',
      iv.toString('base64url'),
      cipher.getAuthTag().toString('base64url'),
      encrypted.toString('base64url'),
    ].join('.');
  }
  decrypt(value: string, binding: string): string {
    const [version, iv, tag, encrypted, ...extra] = value.split('.');
    if (version !== 'v1' || !iv || !tag || !encrypted || extra.length)
      throw new Error('Invalid encrypted credential');
    const decipher = createDecipheriv(
      'aes-256-gcm',
      this.key(),
      Buffer.from(iv, 'base64url'),
    );
    decipher.setAAD(Buffer.from(binding));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([
      decipher.update(Buffer.from(encrypted, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
  }
}
