import { providerOptions } from './provider-model';
import { extraInstructions } from './runtime-settings';
import 'dotenv/config';
import { createAgent } from 'langchain';
import type { RunnableConfig } from '@langchain/core/runnables';
import { AgentSnapshot, ChatMessage } from '../../types/types';

/**
 * Abstract base class cho tất cả agents trong hệ thống.
 *
 * Mỗi agent con cần implement:
 * - `name`          — tên định danh (dùng trong registry)
 * - `description`   — mô tả công việc ngắn gọn (dùng cho ADMINISTRATOR chọn agent)
 * - `personality`   — tính cách 1 dòng (dùng cho ADMINISTRATOR snapshot)
 * - `relationships` — mối quan hệ với agents khác (tuỳ chọn)
 * - `systemPrompt`  — system prompt (thường import từ infomation.ts riêng)
 * - `model`         — model ID để chạy agent
 * - `privateTools`  — tools riêng của agent (vd: emotion tool)
 * - `sharedTools`   — shared tools mà agent này được trang bị
 *
 * Không còn phân cấp rank — tất cả agents bình đẳng.
 * ADMINISTRATOR là entity riêng, không thuộc cây kế thừa này.
 */
export abstract class BaseAgent {
  /** Tên định danh, dùng trong AgentRegistry. VD: "skull", "spirit" */
  abstract readonly name: string;

  /** Vai trò ngắn gọn hiển thị UI (VD: Quản lý công việc) */
  abstract readonly role: string;

  /** Mô tả công việc ngắn gọn — ADMINISTRATOR dùng để chọn agent phù hợp */
  abstract readonly description: string;

  /** Tính cách 1 dòng — ADMINISTRATOR dùng để điều phối tương tác giữa các agent */
  abstract readonly personality: string;

  /** Mối quan hệ với agents khác — tuỳ chọn, giúp ADMINISTRATOR tạo dynamic tự nhiên */
  abstract readonly relationships: string;

  /** System prompt — nhân cách và hành vi của agent */
  abstract readonly systemPrompt: string;

  /** Model ID mà agent này dùng. VD: "google-genai:gemini-2.5-flash-lite" */
  abstract readonly model: string;

  /**
   * Tools riêng của agent — không chia sẻ với agent khác.
   * VD: emotion tool của Skull, Spirit...
   */
  abstract get privateTools(): any[];

  /**
   * Shared tools mà agent này được trang bị.
   * Mỗi agent tự khai báo tool nào mình cần — không còn registry theo rank.
   * VD: Spirit cần weatherTool, scrapeOutageTool...
   */
  abstract get sharedTools(): any[];

  /** Tổng hợp toàn bộ tools của agent */
  getTools(): any[] {
    return [...this.sharedTools, ...this.privateTools];
  }

  /**
   * Trả về snapshot ngắn gọn về agent — dùng cho ADMINISTRATOR tools.
   * Cho phép ADMINISTRATOR quyết định giao task mà không cần đọc full systemPrompt.
   */
  snapshot(): AgentSnapshot {
    return {
      name: this.name,
      role: this.role,
      description: this.description,
      personality: this.personality,
      tools: this.getTools()
        .map((t: any) => t.name ?? 'unknown')
        .filter((n) => n !== 'unknown'),
      relationships: this.relationships || undefined,
    };
  }

  /**
   * Chạy agent với prompt và lịch sử hội thoại.
   * @param prompt  Tin nhắn hiện tại của user
   * @param history Lịch sử hội thoại (đã được trim trước khi truyền vào)
   */
  async run(
    prompt: string,
    history: ChatMessage[] = [],
    config?: RunnableConfig,
  ) {
    const agentInstance = createAgent({
      ...providerOptions(this.name, this.model),
      tools: this.getTools(),
      systemPrompt: this.systemPrompt + extraInstructions(this.name),
    });

    const result = await agentInstance.invoke(
      {
        messages: [
          ...history.map((m) => ({ role: m.role, content: m.content })),
          { role: 'user', content: prompt },
        ],
      },
      config,
    );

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
      ...providerOptions(this.name, this.model),
      tools: this.getTools(),
      systemPrompt: this.systemPrompt + extraInstructions(this.name),
    });

    const input = {
      messages: [
        ...history.map((m) => ({ role: m.role, content: m.content })),
        { role: 'user', content: prompt },
      ],
    };

    for await (const event of (agentInstance as any).streamEvents(input, {
      version: 'v2',
    })) {
      yield event;
    }
  }
}
