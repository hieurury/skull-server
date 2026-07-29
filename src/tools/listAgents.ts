import * as z from 'zod';
import { tool } from 'langchain/tools';

/**
 * Tool cho phép bất kỳ agent nào xem danh sách toàn bộ agents trong hệ thống.
 * Dùng dynamic import để tránh circular dependency với agent.registry.
 *
 * Output bao gồm: tên agent, rank, và mô tả ngắn.
 */
export const listAgentsTool = tool(
  async () => {
    const { agentRegistry } = require('../agents/registry/agent.registry');
    const { AgentRank } = require('../types/types');

    const rankLabel: Record<number, string> = {
      [AgentRank.CEO]:     'CEO',
      [AgentRank.MANAGER]: 'Manager',
      [AgentRank.STAFF]:   'Staff',
      [AgentRank.INTERN]:  'Intern',
    };

    const agents = agentRegistry.getAll() as Array<{ name: string; rank: number }>;

    const lines = agents.map((a) =>
      `- ${a.name} (${rankLabel[a.rank] ?? a.rank})`
    );

    return `Danh sách agents trong hệ thống:\n${lines.join('\n')}`;
  },
  {
    name: 'list_agents',
    description: `List all agents currently available in the system.
Use this when you need to know who you can delegate tasks to, or when asked about team members.
Returns each agent's name and rank.`,
    schema: z.object({}),
  }
);
