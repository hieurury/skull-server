import { tool } from 'langchain/tools';
import { z } from 'zod';
import {
  Principal,
  principalFromConfig,
  requireAccess,
} from '../auth/execution-context';

/** Tool input contains business arguments only; identity comes from server config. */
export function authorizedTool<S extends z.ZodRawShape>(
  handler: (
    input: z.infer<z.ZodObject<S>>,
    actor: Principal,
  ) => Promise<string>,
  options: {
    name: string;
    description: string;
    schema: z.ZodObject<S>;
    minimumLevel?: number;
  },
) {
  const { minimumLevel = 0, ...definition } = options;
  return tool(async (input, config) => {
    try {
      const actor = principalFromConfig(config);
      requireAccess(actor, minimumLevel);
      return await handler(input as z.infer<z.ZodObject<S>>, actor);
    } catch (error: any) {
      return JSON.stringify({ success: false, error: error.message });
    }
  }, definition);
}
