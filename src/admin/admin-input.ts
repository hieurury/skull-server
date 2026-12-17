import { z } from 'zod';
export const managedAgentInput = z
  .object({
    enabled: z.boolean(),
    provider: z.enum(['openai', 'gemini']),
    model: z.string().regex(/^[a-zA-Z0-9][\w.-]{2,100}$/),
    fallback: z.boolean(),
    instructions: z.string().max(8000),
  })
  .strict();
export const managedUserInput = z
  .object({
    name: z.string().trim().min(1).max(120),
    permission_level: z.number().int().min(0).max(3),
    is_active: z.boolean(),
    tokens_per_day: z.number().int().min(0).max(1000000000),
    request_per_day: z.number().int().min(0).max(1000000000),
    current_tokens: z.number().int().min(0).max(1000000000),
    current_request: z.number().int().min(0).max(1000000000),
  })
  .strict();
