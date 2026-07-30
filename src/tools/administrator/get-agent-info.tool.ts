import * as z from 'zod';
import { tool } from 'langchain/tools';

/**
 * Tool cho ADMINISTRATOR lấy thông tin chi tiết về 1 agent cụ thể.
 * Trả về full systemPrompt để ADMINISTRATOR hiểu rõ tính cách, quy tắc
 * và cách agent đó hoạt động — hữu ích khi cần target đúng đối tượng.
 *
 * Dùng dynamic import để tránh circular dependency với agent.registry.
 */
export const adminGetAgentInfoTool = tool(
  async ({ agentName }) => {
    const { agentRegistry } = require('../../agents/registry/agent.registry');

    if (!agentRegistry.has(agentName)) {
      const all = agentRegistry.getAll().map((a: any) => a.name).join(', ');
      return `Agent "${agentName}" không tồn tại. Agents hiện có: ${all}`;
    }

    const agent = agentRegistry.get(agentName);
    const snap = agent.snapshot();

    return JSON.stringify({
      ...snap,
      systemPrompt: agent.systemPrompt,
    }, null, 2);
  },
  {
    name: 'get_agent_info',
    description: `Get detailed information about a specific agent, including their full system prompt.
Use this when you need to deeply understand an agent's personality and rules before calling them,
or when you want to craft a task that perfectly matches their character.`,
    schema: z.object({
      agentName: z
        .string()
        .describe('Name of the agent to inspect (e.g. "spirit", "skull")'),
    }),
  }
);
