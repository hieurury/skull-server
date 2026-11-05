import * as z from 'zod';
import { tool } from 'langchain/tools';

/** A fresh tool instance owns the delegation budget for one administrator run. */
export function createCallAgentTool(options: {
  maxHops: number;
  userContext?: string;
}) {
  let hops = 0;
  return tool(
    async ({ agentName, task, context }, config) => {
      config.signal?.throwIfAborted();
      const { agentRegistry } = require('../../agents/registry/agent.registry');
      if (!agentRegistry.has(agentName)) {
        return JSON.stringify({
          success: false,
          agentName,
          error: `Agent "${agentName}" không tồn tại.`,
        });
      }
      // Reserve synchronously before awaiting: parallel tool calls share this budget.
      if (hops >= options.maxHops) {
        return JSON.stringify({
          success: false,
          agentName,
          error: 'Đã đạt giới hạn số lần gọi agent.',
        });
      }
      hops++;
      const agent = agentRegistry.get(agentName);
      const extra = [context, options.userContext].filter(Boolean).join('\n');
      const fullPrompt = extra
        ? `${task}\n\n[Ngữ cảnh bổ sung: ${extra}]`
        : task;
      // Propagate callbacks and signal so the parent's event stream observes this
      // exact invocation. The service must never launch a second agent for display.
      const result = await agent.run(
        fullPrompt,
        config.configurable?.conversationHistory ?? [],
        {
          ...config,
          metadata: { ...config.metadata, skull_agent: agentName },
        },
      );

      // Lấy text response cuối cùng
      const lastMsg = result.messages[result.messages.length - 1];
      const textContent =
        typeof lastMsg.content === 'string'
          ? lastMsg.content
          : JSON.stringify(lastMsg.content);

      // Tìm emotion nếu có
      const emotions: Array<{ emotion: string }> = [];
      for (const msg of result.messages) {
        if (msg._getType?.() === 'tool' || msg.name === 'express_emotion') {
          try {
            const parsed = JSON.parse(
              typeof msg.content === 'string'
                ? msg.content
                : JSON.stringify(msg.content),
            );
            if (parsed?.type === 'emotion') {
              emotions.push({ emotion: parsed.emotion });
            }
          } catch {
            // Not an emotion JSON, skip
          }
        }
      }

      return JSON.stringify({
        success: true,
        agentName,
        textContent,
        emotions,
      });
    },
    {
      name: 'call_agent',
      description: `Call a specific agent to handle a task and get their response.

RULES:
- task must be passed exactly as the user intended — do NOT rephrase or alter the user's request.
- context is optional — use it to provide extra info the agent needs (e.g. previous agent's response, special instructions like "keep it short" or "add a sarcastic comment").
- You will receive the agent's full response as JSON: { agentName, textContent, emotions[] }.

Use this after list_agents to dispatch work to the right agent.`,
      schema: z.object({
        agentName: z
          .string()
          .describe('Name of the agent to call (e.g. "spirit", "skull")'),
        task: z
          .string()
          .describe(
            "The task to assign — must reflect the user's original intent exactly",
          ),
        context: z
          .string()
          .optional()
          .describe(
            'Optional extra context for the agent (e.g. previous results, tone instructions)',
          ),
      }),
    },
  );
}
