import { ConfigService } from '@nestjs/config';

/** Seconds, with a one-day default and a seven-day upper bound. */
export function jwtTtlSeconds(config: ConfigService): number {
  const ttl = Number(config.get<string>('JWT_TTL_SECONDS') ?? 86400);
  if (!Number.isInteger(ttl) || ttl < 60 || ttl > 604800) {
    throw new Error('JWT_TTL_SECONDS must be an integer between 60 and 604800');
  }
  return ttl;
}
