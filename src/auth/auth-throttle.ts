import { HttpException, HttpStatus } from '@nestjs/common';
/** Bounded process-local limiter; resets on restart. No identity existence exposed. */
const attempts = new Map<string, { count: number; until: number }>();
export function throttleAuth(ip: string, action: string) {
  const now = Date.now();
  if (attempts.size > 5000)
    for (const [key, value] of attempts)
      if (value.until < now) attempts.delete(key);
  const key = action + ':' + ip;
  const value = attempts.get(key);
  if (!value || value.until < now) {
    if (attempts.size >= 10000)
      throw new HttpException(
        'Bạn thử lại sau ít phút nhé.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    attempts.set(key, { count: 1, until: now + 60000 });
  } else if (++value.count > 12)
    throw new HttpException(
      'Bạn thử lại sau một phút nhé.',
      HttpStatus.TOO_MANY_REQUESTS,
    );
}
export function clientAddress(req: any) {
  // Reverse-proxy headers are not trusted here; conservative shared limit behind a tunnel.
  return req.socket?.remoteAddress || req.ip || 'unknown';
}
