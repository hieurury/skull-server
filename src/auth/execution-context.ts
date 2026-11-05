import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { RunnableConfig } from '@langchain/core/runnables';
import { z } from 'zod';

const principalSchema = z.object({
  accountId: z.string().min(1),
  userId: z.string().min(1),
  permission_level: z.number().int().min(0).max(3),
  username: z.string().optional(),
  name: z.string().optional(),
});
export type Principal = Readonly<z.infer<typeof principalSchema>>;

/** Only construct this from authenticated server state, never request bodies. */
export function principalFromRequest(user: any): Principal {
  const parsed = principalSchema.safeParse({
    ...user,
    accountId: user?.accountId ?? user?.sub,
  });
  if (!parsed.success)
    throw new UnauthorizedException('Missing authenticated execution context');
  return Object.freeze(parsed.data);
}
export function principalFromConfig(config: RunnableConfig): Principal {
  return principalFromRequest(config.configurable?.principal);
}
export function requireAccess(actor: Principal, minimumLevel = 0): void {
  principalFromRequest(actor);
  if (actor.permission_level < minimumLevel)
    throw new ForbiddenException('Insufficient permission');
}
