import * as z from 'zod';
import { tool } from 'langchain/tools';

/**
 * Tool cho ADMINISTRATOR lấy danh sách tất cả agents trong hệ thống.
 * Trả về JSON array của AgentSnapshot — đủ để ADMINISTRATOR quyết định
 * giao task cho ai mà không cần đọc full systemPrompt.
 *
 * Dùng dynamic import để tránh circular dependency với agent.registry.
 */
export const adminListAgentsTool = tool(
  async () => {
    const { agentRegistry } = require('../../agents/registry/agent.registry');

    const agents = agentRegistry.getAll() as Array<{ snapshot: () => any }>;
    const snapshots = agents.map((a) => a.snapshot());

    return JSON.stringify(snapshots, null, 2);
  },
  {
    name: 'list_agents',
    description: `Get a JSON list of all agents in the system.
Each entry includes: name, description (what they do), personality (one-line), tools (what they can use), and relationships.
Use this FIRST to understand who is available before deciding who to call.`,
    schema: z.object({}),
  }
);
