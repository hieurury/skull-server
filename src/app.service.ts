import { Injectable } from '@nestjs/common';
import { agentRegistry } from './agents/registry/agent.registry';
import { administratorAgent } from './agents/administrator/administrator.agent';
import { AgentResponse, ChatMessage, MessageItem, StreamChunk } from './types/types';

// Maximum number of previous turns to keep in context.
// Each turn = 1 user message + 1 assistant message.
const MAX_HISTORY_TURNS = 6;

@Injectable()
export class AppService {
  /**
   * Trả về danh sách tất cả agents đã đăng ký — dùng cho client hiển thị danh sách agent.
   * Trả về dạng snapshot (không bao gồm systemPrompt để giữ gọn).
   */
  getAgents() {
    return agentRegistry.getAll().map((agent) => agent.snapshot());
  }

  /**
   * Stream toàn bộ luồng ADMINISTRATOR → Agent(s) → Client dưới dạng SSE.
   *
   * Flow:
   *   1. ADMINISTRATOR chạy streamEvents — quyết định agent phù hợp
   *   2. Khi ADMINISTRATOR gọi tool call_agent (on_tool_start):
   *      → Xác định agentName + task từ tool input
   *      → Stream trực tiếp từ sub-agent về client (token by token)
   *      → Collect full text + emotions để trả về cho ADMINISTRATOR (tool output)
   *   3. ADMINISTRATOR nhận kết quả, quyết định gọi thêm hay kết thúc
   *   4. Emit 'end' khi toàn bộ chain xong
   *
   * MAX_HOPS giới hạn số lần call_agent để tránh vòng lặp vô hạn.
   */
  async *streamAgent(
    prompt: string,
    history: ChatMessage[] = [],
    userContext?: {
      accountId?: string;
      userId?: string;
      username?: string;
      permission_level?: number;
      name?: string;
    },
  ): AsyncGenerator<StreamChunk> {
    const trimmedHistory = history.slice(-(MAX_HISTORY_TURNS * 2));

    try {
      yield* this.streamAdministrator(prompt, trimmedHistory, userContext);
    } catch (err: any) {
      yield { agentName: 'administrator', type: 'error', content: err?.message ?? 'Unknown error' };
    }

    yield { agentName: '', type: 'end', content: '' };
  }

  /**
   * Stream ADMINISTRATOR và intercept các lần gọi call_agent.
   * Khi call_agent được gọi → stream sub-agent trực tiếp về client.
   */
  private async *streamAdministrator(
    prompt: string,
    history: ChatMessage[],
    userContext?: {
      accountId?: string;
      userId?: string;
      username?: string;
      permission_level?: number;
      name?: string;
    },
  ): AsyncGenerator<StreamChunk> {
    let hopCount = 0;

    const userContextStr = userContext
      ? `[Thông tin người dùng đang gọi: Username="${userContext.username}", UserID="${userContext.userId}", AccountID="${userContext.accountId}", PermissionLevel=${userContext.permission_level ?? 0}${userContext.name ? `, Tên="${userContext.name}"` : ''}]`
      : '';

    const promptWithContext = userContextStr
      ? `${prompt}\n\n${userContextStr}`
      : prompt;

    for await (const event of administratorAgent.streamRun(promptWithContext, history)) {

      // ── ADMINISTRATOR gọi send_system_warning: gửi cảnh báo ─────────
      if (event.event === 'on_tool_start' && event.name === 'send_system_warning') {
        const rawInput = event.data?.input?.input ?? event.data?.input;
        const input = typeof rawInput === 'string'
          ? (() => { try { return JSON.parse(rawInput); } catch { return {}; } })()
          : (rawInput ?? {});

        const msg = input.message;
        if (msg) {
          yield { agentName: 'administrator', type: 'warning', content: msg };
          yield { agentName: 'administrator', type: 'done', content: '' };
        }
      }

      // ── ADMINISTRATOR gọi call_agent: stream sub-agent trực tiếp ─────────
      if (event.event === 'on_tool_start' && event.name === 'call_agent') {
        if (hopCount >= administratorAgent.getTools().length) {
          // Safety guard — không nên xảy ra nếu system prompt đúng
          continue;
        }

        const rawInput = event.data?.input?.input ?? event.data?.input;
        const input: { agentName?: string; task?: string; context?: string } =
          typeof rawInput === 'string'
            ? (() => { try { return JSON.parse(rawInput); } catch { return {}; } })()
            : (rawInput ?? {});

        const targetName = input.agentName ?? '';
        const task = input.task ?? prompt;
        const context = input.context;

        if (!targetName || !agentRegistry.has(targetName)) {
          yield {
            agentName: 'administrator',
            type: 'error',
            content: `Agent "${targetName}" không tồn tại.`,
          };
          continue;
        }

        hopCount++;
        console.log(`[ADMINISTRATOR] hop ${hopCount}: call_agent → ${targetName}`);

        // Stream sub-agent trực tiếp về client
        yield* this.streamSubAgent(targetName, task, context, userContextStr);
      }
    }

    // Sau khi ADMINISTRATOR kết thúc lượt, nếu có sinh ra text chunk,
    // cần gửi done để client finalize segment của administrator (vì luồng chat kết thúc hoặc agent đã stream text)
    yield { agentName: 'administrator', type: 'done', content: '' };
  }

  /**
   * Stream một sub-agent cụ thể về client theo từng token.
   * Emit 'done' khi agent kết thúc lượt.
   */
  private async *streamSubAgent(
    agentName: string,
    task: string,
    context?: string,
    userContextStr?: string,
  ): AsyncGenerator<StreamChunk> {
    const agent = agentRegistry.get(agentName);

    // Build full prompt (task + optional context từ ADMINISTRATOR + user context)
    const contextParts: string[] = [];
    if (context) contextParts.push(`Ngữ cảnh bổ sung: ${context}`);
    if (userContextStr) contextParts.push(userContextStr);

    const fullPrompt = contextParts.length > 0
      ? `${task}\n\n[${contextParts.join(' | ')}]`
      : task;

    for await (const event of agent.streamRun(fullPrompt, [])) {

      // ── Token text từ LLM ──────────────────────────────────────────────
      if (event.event === 'on_chat_model_stream') {
        const chunkContent = event.data?.chunk?.content;
        let token = '';
        if (typeof chunkContent === 'string') {
          token = chunkContent;
        } else if (Array.isArray(chunkContent)) {
          token = chunkContent
            .map((p: any) => (typeof p === 'string' ? p : (p?.text ?? '')))
            .join('');
        }
        if (token) {
          yield { agentName, type: 'chunk', content: token };
        }
      }

      // ── Token usage ────────────────────────────────────────────────────
      if (event.event === 'on_chat_model_end') {
        const output = event.data?.output;
        const meta = output?.response_metadata;
        const usageMetadata = output?.usage_metadata;

        const total =
          usageMetadata?.total_tokens ??
          meta?.usageMetadata?.totalTokenCount ??
          meta?.tokenUsage?.totalTokens ?? 0;

        if (total > 0) {
          yield { agentName, type: 'tokens', content: '', tokens: total };
        }
      }

      // ── Emotion tool kết thúc ──────────────────────────────────────────
      if (event.event === 'on_tool_end' && event.name === 'express_emotion') {
        try {
          const output = event.data?.output;
          let jsonString = '';
          if (typeof output === 'string') {
            jsonString = output;
          } else if (output?.content && typeof output.content === 'string') {
            jsonString = output.content;
          } else {
            jsonString = JSON.stringify(output);
          }
          const parsed = JSON.parse(jsonString);
          if (parsed?.type === 'emotion') {
            yield {
              agentName,
              type: 'emotion',
              content: '',
              emotion: parsed.emotion,
            };
          }
        } catch (e) {
          // Không phải emotion JSON, bỏ qua
        }
      }
    }

    // Agent lượt này kết thúc
    yield { agentName, type: 'done', content: '' };
  }
}
