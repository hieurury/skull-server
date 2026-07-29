import * as z from 'zod';
import { tool } from 'langchain/tools';

/**
 * Tool lấy thông tin chi tiết về một agent cụ thể.
 * Dùng để cấp trên verify agent đó có tools phù hợp với task không
 * trước khi quyết định delegate.
 *
 * Output: tên, rank, danh sách tool names.
 */
export const getAgentInfoTool = tool(
  async ({ agentName }) => {
    const { agentRegistry } = require('../agents/registry/agent.registry');
    const { AgentRank } = require('../types/types');

    if (!agentRegistry.has(agentName)) {
      const all = agentRegistry.getAll().map((a: any) => a.name).join(', ');
      return `Agent "${agentName}" không tồn tại. Agents hiện có: ${all}`;
    }

    const agent = agentRegistry.get(agentName);

    const rankLabel: Record<number, string> = {
      [AgentRank.CEO]:     'CEO',
      [AgentRank.MANAGER]: 'Manager',
      [AgentRank.STAFF]:   'Staff',
      [AgentRank.INTERN]:  'Intern',
    };

    const toolNames: string[] = agent
      .getTools()
      .map((t: any) => t.name ?? t.getName?.() ?? 'unknown')
      .filter((n: string) => n !== 'unknown');

    return [
      `Agent: ${agent.name}`,
      `Rank: ${rankLabel[agent.rank] ?? agent.rank}`,
      `Tools: ${toolNames.length > 0 ? toolNames.join(', ') : '(không có tool)'}`,
    ].join('\n');
  },
  {
    name: 'get_agent_info',
    description: `Get detailed information about a specific agent: their rank and the list of tools they have access to.
Use this BEFORE delegating to verify the agent can actually handle the task.
If the agent lacks the required tools, pick a different agent or handle it yourself.`,
    schema: z.object({
      agentName: z
        .string()
        .describe('Name of the agent to inspect (e.g. "spirit", "fish")'),
    }),
  }
);
