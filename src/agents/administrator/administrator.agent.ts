import 'dotenv/config';
import { createAgent } from 'langchain';
import { ChatMessage } from '../../types/types';
import { administratorSystemPrompt } from './system-prompt';
import { adminListAgentsTool } from '../../tools/administrator/list-agents.tool';
import { adminGetAgentInfoTool } from '../../tools/administrator/get-agent-info.tool';
import { callAgentTool } from '../../tools/administrator/call-agent.tool';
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

  getTools() {
    return [adminListAgentsTool, adminGetAgentInfoTool, callAgentTool, adminSendSystemWarningTool];
  }

  /**
   * Stream ADMINISTRATOR chạy và yield raw LangChain events.
   * Service layer sẽ intercept on_tool_start của call_agent
   * để forward stream từ sub-agent trực tiếp về client.
   */
  async *streamRun(
    prompt: string,
    history: ChatMessage[] = [],
  ): AsyncGenerator<any> {
    const agentInstance = createAgent({
      model: this.model,
      tools: this.getTools(),
      systemPrompt: administratorSystemPrompt,
    });

    const input = {
      messages: [
        ...history.map((m) => ({ role: m.role, content: m.content })),
        { role: 'user', content: prompt },
      ],
    };

    for await (const event of (agentInstance as any).streamEvents(input, { version: 'v2' })) {
      yield event;
    }
  }
}

/** Singleton instance — dùng chung toàn app */
export const administratorAgent = new AdministratorAgent();
