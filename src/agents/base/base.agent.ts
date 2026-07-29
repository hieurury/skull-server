import 'dotenv/config';
import { createAgent } from 'langchain';
import { AgentRank, ChatMessage } from '../../types/types';
import { getToolsForRank } from '../../tools/tool.registry';
import { createDelegateTool } from '../delegate/delegate.tool';

/**
 * Abstract base class cho tất cả agents trong hệ thống.
 *
 * Mỗi agent con cần implement:
 * - `name`        — tên định danh (dùng trong registry)
 * - `rank`        — cấp bậc (AgentRank.CEO / MANAGER / STAFF / INTERN)
 * - `systemPrompt`— system prompt (thường import từ infomation.ts riêng)
 * - `extraTools`  — tools riêng của agent (ví dụ: emotion tool)
 *
 * Logic chung (dùng tool registry, invoke LangChain) được xử lý ở đây.
 */
export abstract class BaseAgent {
  /** Tên định danh, dùng trong AgentRegistry. VD: "skull", "spirit" */
  abstract readonly name: string;

  /** Cấp bậc của agent — quyết định tools nào được phép dùng */
  abstract readonly rank: AgentRank;

  /** Mô tả ngắn gọn về agent (dùng cho UI pick agent) */
  abstract readonly description: string;

  /** System prompt — nhân cách và hành vi của agent */
  abstract readonly systemPrompt: string;

  /** Model ID mà agent này dùng. VD: "google-genai:gemini-2.5-flash" */
  abstract readonly model: string;

  /**
   * Tools riêng của agent, KHÔNG qua tool registry.
   * Ví dụ: emotion tool của Skull, command tool của Spirit...
   * Trả về [] nếu không có tool riêng.
   */
  abstract get extraTools(): any[];

  /**
   * Tổng hợp tools:
   * 1. Shared tools từ registry (lọc theo rank)
   * 2. Delegate tool — tự động thêm nếu rank là CEO hoặc MANAGER
   * 3. Extra tools riêng của agent (emotion, v.v.)
   */
  getTools(): any[] {
    const shared = getToolsForRank(this.rank);
    const delegate = this.rank <= AgentRank.MANAGER
      ? [createDelegateTool(this.rank)]
      : [];
    return [...shared, ...delegate, ...this.extraTools];
  }

  /**
   * Chạy agent với prompt và lịch sử hội thoại.
   * Model được lấy từ `this.model` — mỗi agent tự quản lý model của mình.
   * @param prompt  Tin nhắn hiện tại của user
   * @param history Lịch sử hội thoại (đã được trim trước khi truyền vào)
   */
  async run(
    prompt: string,
    history: ChatMessage[] = [],
  ) {
    const agentInstance = createAgent({
      model: this.model,
      tools: this.getTools(),
      systemPrompt: this.systemPrompt,
    });

    const result = await agentInstance.invoke({
      messages: [
        ...history.map((m) => ({ role: m.role, content: m.content })),
        { role: 'user', content: prompt },
      ],
    });

    return result;
  }

  /**
   * Stream agent theo từng token (dùng LangChain streamEvents).
   * Yield các raw LangChain events — service layer sẽ filter và transform.
   *
   * Events quan trọng:
   * - 'on_chat_model_stream' : chunk token từ LLM
   * - 'on_tool_start'        : tool bắt đầu chạy (kèm input)
   * - 'on_tool_end'          : tool hoàn thành (kèm output)
   */
  async *streamRun(
    prompt: string,
    history: ChatMessage[] = [],
  ): AsyncGenerator<any> {
    const agentInstance = createAgent({
      model: this.model,
      tools: this.getTools(),
      systemPrompt: this.systemPrompt,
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
