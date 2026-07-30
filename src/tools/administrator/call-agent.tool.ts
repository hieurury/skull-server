import * as z from 'zod';
import { tool } from 'langchain/tools';

/**
 * Tool quan trọng nhất của ADMINISTRATOR — gọi 1 agent cụ thể để xử lý task.
 *
 * Trong non-streaming mode: agent chạy run() và trả về kết quả dạng string.
 * Trong streaming mode: app.service.ts sẽ intercept on_tool_start của tool này
 * để stream trực tiếp từ agent về client, thay vì buffer toàn bộ.
 *
 * QUAN TRỌNG: task phải giữ đúng ý user — không được chế lại nội dung.
 *
 * Dùng dynamic import để tránh circular dependency với agent.registry.
 */
export const callAgentTool = tool(
  async ({ agentName, task, context }) => {
    const { agentRegistry } = require('../../agents/registry/agent.registry');

    if (!agentRegistry.has(agentName)) {
      const all = agentRegistry.getAll().map((a: any) => a.name).join(', ');
      return `Agent "${agentName}" không tồn tại. Agents hiện có: ${all}`;
    }

    const agent = agentRegistry.get(agentName);

    // Build prompt cho agent: task chính + context tuỳ chọn từ ADMINISTRATOR
    const fullPrompt = context
      ? `${task}\n\n[Ngữ cảnh bổ sung từ hệ thống: ${context}]`
      : task;

    const result = await agent.run(fullPrompt, []);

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
            typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content)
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
        .describe("The task to assign — must reflect the user's original intent exactly"),
      context: z
        .string()
        .optional()
        .describe('Optional extra context for the agent (e.g. previous results, tone instructions)'),
    }),
  }
);
