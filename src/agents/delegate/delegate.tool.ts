import * as z from 'zod';
import { tool } from 'langchain/tools';
import { AgentRank } from '../../types/types';

/**
 * Factory tạo delegate tool cho agent theo rank.
 * Agent cấp cao (rank nhỏ) dùng tool này để giao việc cho agent cấp dưới (rank lớn hơn).
 *
 * Dùng dynamic import để tránh circular dependency:
 *   base.agent → delegate.tool → agent.registry → base.agent
 */
export function createDelegateTool(callerRank: AgentRank) {
  return tool(
    async (input) => {
      // Dynamic import phá vòng tròn dependency ở runtime
      const { agentRegistry } = require('../registry/agent.registry');

      if (!agentRegistry.has(input.agentName)) {
        return `Agent "${input.agentName}" không tồn tại trong hệ thống.`;
      }

      const targetAgent = agentRegistry.get(input.agentName);

      // Kiểm tra phân cấp: target phải có rank cao hơn (số lớn hơn = ít quyền hơn)
      if (targetAgent.rank <= callerRank) {
        return `Không có quyền giao việc cho "${input.agentName}" — agent này cùng cấp hoặc cao hơn.`;
      }

      const result = await targetAgent.run(input.task, []);

      // Lấy câu trả lời cuối của agent được giao việc
      const lastMsg = result.messages[result.messages.length - 1];
      const content =
        typeof lastMsg.content === 'string'
          ? lastMsg.content
          : JSON.stringify(lastMsg.content);

      return `[${input.agentName}]: ${content}`;
    },
    {
      name: 'delegate_to_agent',
      description: `Delegate a task to a subordinate agent under your supervision.

Use this when:
- The task is better suited for a specific subordinate agent
- You want to distribute or assign work to your team

You will receive the subordinate's response as a string to incorporate into your final answer.
You can only delegate to agents with lower rank than yourself.`,
      schema: z.object({
        agentName: z
          .string()
          .describe('Name of the subordinate agent to delegate to (e.g. "spirit", "fish", "star")'),
        task: z
          .string()
          .describe('The specific task or question to pass to the agent, written clearly'),
      }),
    }
  );
}
