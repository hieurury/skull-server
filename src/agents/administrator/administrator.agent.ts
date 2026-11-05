import { geminiModel } from '../base/gemini-model';
import 'dotenv/config';
import { createAgent } from 'langchain';
import type { Principal } from '../../auth/execution-context';
import { ChatMessage } from '../../types/types';
import { administratorSystemPrompt, MAX_HOPS } from './system-prompt';
import { adminListAgentsTool } from '../../tools/administrator/list-agents.tool';
import { adminGetAgentInfoTool } from '../../tools/administrator/get-agent-info.tool';
import { createCallAgentTool } from '../../tools/administrator/call-agent.tool';
import { adminSendSystemWarningTool } from '../../tools/administrator/send-system-warning.tool';

/**
 * ADMINISTRATOR — điều phối trung gian trong hệ thống group chat AI.
 *
 * KHÔNG phải BaseAgent — không có rank, không có shared/private tools,
 * không được đăng ký trong AgentRegistry thông thường.
 *
 * Chỉ có 4 tools riêng:
 *   - list_agents            : xem danh sách + snapshot của tất cả agents
 *   - get_agent_info         : xem chi tiết 1 agent (bao gồm systemPrompt)
 *   - call_agent             : giao task cho 1 agent và nhận kết quả
 *   - send_system_warning    : gửi cảnh báo về cho user
 *
 * Singleton — dùng chung toàn app qua `administratorAgent` export.
 */
export class AdministratorAgent {
  readonly name = 'administrator';
  readonly model = 'google-genai:gemini-3.5-flash-lite';

  getTools(userContext?: string) {
    return [
      adminListAgentsTool,
      adminGetAgentInfoTool,
      createCallAgentTool({ maxHops: MAX_HOPS, userContext }),
      adminSendSystemWarningTool,
    ];
  }

  /**
   * Stream ADMINISTRATOR chạy và yield raw LangChain events.
   * Nested agent events are forwarded through the same callback tree.
   */
  async *streamRun(
    prompt: string,
    history: ChatMessage[] = [],
    options: {
      signal?: AbortSignal;
      userContext?: string;
      principal?: Principal;
    } = {},
  ): AsyncGenerator<any> {
    const agentInstance = createAgent({
      model: geminiModel(this.model, true),
      tools: this.getTools(options.userContext),
      systemPrompt: administratorSystemPrompt,
    });

    const input = {
      messages: [
        ...history.map((m) => ({ role: m.role, content: m.content })),
        { role: 'user', content: prompt },
      ],
    };

    for await (const event of (agentInstance as any).streamEvents(input, {
      version: 'v2',
      signal: options.signal,
      configurable: {
        principal: options.principal,
        conversationHistory: history,
      },
      recursionLimit: 32,
    })) {
      yield event;
    }
  }
}

/** Singleton instance — dùng chung toàn app */
export const administratorAgent = new AdministratorAgent();
