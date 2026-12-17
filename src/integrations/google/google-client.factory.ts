import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OAuth2Client } from 'google-auth-library';
export const GOOGLE_CAPABILITIES = {
  drive: 'https://www.googleapis.com/auth/drive.file',
  gmail_read: 'https://www.googleapis.com/auth/gmail.readonly',
  gmail_send: 'https://www.googleapis.com/auth/gmail.send',
  calendar: 'https://www.googleapis.com/auth/calendar.events',
  calendar_readonly: 'https://www.googleapis.com/auth/calendar.events.readonly',
} as const;
export type GoogleCapability = keyof typeof GOOGLE_CAPABILITIES;
@Injectable()
export class GoogleClientFactory {
  constructor(private readonly config: ConfigService) {}
  enabled() {
    return this.config.get<string>('GOOGLE_OAUTH_ENABLED') === 'true';
  }
  settings() {
    const clientId = this.config.get<string>('GOOGLE_CLIENT_ID');
    const clientSecret = this.config.get<string>('GOOGLE_CLIENT_SECRET');
    const redirectUri = this.config.get<string>('GOOGLE_REDIRECT_URI');
    if (!this.enabled() || !clientId || !clientSecret || !redirectUri)
      throw new ServiceUnavailableException('Google OAuth is not configured');
    let url: URL;
    try {
      url = new URL(redirectUri);
    } catch {
      throw new ServiceUnavailableException('Invalid Google redirect URI');
    }
    if (
      url.protocol !== 'https:' &&
      !(
        url.protocol === 'http:' &&
        ['localhost', '127.0.0.1'].includes(url.hostname)
      )
    )
      throw new ServiceUnavailableException(
        'Google redirect URI requires HTTPS',
      );
    if (
      url.username ||
      url.password ||
      url.hash ||
      url.search ||
      url.pathname !== '/integrations/google/callback'
    )
      throw new ServiceUnavailableException('Invalid Google redirect URI');
    return {
      clientId,
      clientSecret,
      redirectUri,
      secureCookie: url.protocol === 'https:',
    };
  }
  create() {
    const settings = this.settings();
    return new OAuth2Client({
      clientId: settings.clientId,
      clientSecret: settings.clientSecret,
      redirectUri: settings.redirectUri,
      transporterOptions: { timeout: 15000, retry: false },
    });
  }
}
