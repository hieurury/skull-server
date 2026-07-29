import { Injectable } from '@nestjs/common';
import { agentRegistry } from './agents/registry/agent.registry';
import { AgentResponse, AgentRank, ChatMessage, MessageItem, StreamChunk } from './types/types';

// Maximum number of previous turns to keep in context.
// Each turn = 1 user message + 1 assistant message.
// Trim older messages to control token usage and latency.
const MAX_HISTORY_TURNS = 6;

@Injectable()
export class AppService {
  /**
   * Trả về danh sách tất cả agents đả đăng ký — dùng cho client để hiển thị danh sách agent.
   */
  getAgents() {
    const rankLabel: Record<number, string> = {
      [AgentRank.CEO]:     'CEO',
      [AgentRank.MANAGER]: 'Manager',
      [AgentRank.STAFF]:   'Staff',
      [AgentRank.INTERN]:  'Intern',
    };

    return agentRegistry.getAll().map((agent) => ({
      name: agent.name,
      rank: rankLabel[agent.rank] ?? String(agent.rank),
      model: agent.model,
      tools: agent.getTools().map((t: any) => t.name ?? 'unknown'),
      description: agent.description,
    }));
  }

  async runAgent(
    agentName: string,
    prompt: string,
    history: ChatMessage[] = [],
  ): Promise<AgentResponse> {
    const agent = agentRegistry.get(agentName);

    // Sliding window: keep only the last N turns (2 messages per turn)
    const trimmedHistory = history.slice(-(MAX_HISTORY_TURNS * 2));
    const rs = await agent.run(prompt, trimmedHistory);

    // Separate buckets: answer always first, emotions always last
    const emotionMessages: MessageItem[] = [];

    // Scan all messages to find express_emotion tool outputs
    for (const msg of rs.messages) {
      if (msg._getType?.() === 'tool' || msg.name === 'express_emotion') {
        try {
          const parsed = JSON.parse(
            typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content)
          );
          if (parsed?.type === 'emotion') {
            emotionMessages.push({
              type: 'emotion',
              content: parsed.reaction,
              mood: parsed.mood,
              agentName: agent.name,
            });
          }
        } catch {
          // Not an emotion JSON, skip
        }
      }
    }

    // Main answer is always the last AI message
    const lastMessage = rs.messages[rs.messages.length - 1];
    const answerContent =
      typeof lastMessage.content === 'string'
        ? lastMessage.content
        : JSON.stringify(lastMessage.content) || '';

    // Order: answer first, emotions appended at the end
    const messages: MessageItem[] = [
      { type: 'answer', content: answerContent, agentName: agent.name },
      ...emotionMessages,
    ];

    const meta = (lastMessage as any)?.response_metadata;
    const usageMetadata = (lastMessage as any)?.usage_metadata;
    const total =
      usageMetadata?.total_tokens ??
      meta?.usageMetadata?.totalTokenCount ??
      meta?.tokenUsage?.totalTokens ?? 0;

    return {
      agentName: agent.name,
      messages,
      time: Date.now(),
      tokens: total,
    };
  }

  /**
   * Stream multi-agent chain về client dưới dạng SSE.
   *
   * Flow:
   *   1. Stream agent gốc token by token
   *   2. Khi phát hiện on_tool_start với delegate_to_agent → emit done, break
   *   3. Nếu có delegation → stream sub-agent độc lập
   *   4. Emit end khi toàn bộ chain xong
   *
   * Recursive via streamSingleAgent() để hỗ trợ delegation chain nhiều tầng.
   */
  async *streamAgent(
    agentName: string,
    prompt: string,
    history: ChatMessage[] = [],
  ): AsyncGenerator<StreamChunk> {
    const trimmedHistory = history.slice(-(MAX_HISTORY_TURNS * 2));

    try {
      yield* this.streamSingleAgent(agentName, prompt, trimmedHistory);
    } catch (err: any) {
      yield { agentName, type: 'error', content: err?.message ?? 'Unknown error' };
    }

    yield { agentName: '', type: 'end', content: '' };
  }

  /**
   * Stream một agent duy nhất. Nếu agent delegate, tự động chain sang sub-agent.
   * Đệ quy để hỗ trợ delegation chain nhiều tầng (Skull → Spirit → Fish...).
   */
  private async *streamSingleAgent(
    agentName: string,
    prompt: string,
    history: ChatMessage[],
  ): AsyncGenerator<StreamChunk> {
    const agent = agentRegistry.get(agentName);

    let delegationTarget: string | null = null;
    let delegationTask: string | null = null;
    // Cờ: ngừng yield token sau khi phát hiện delegation
    let delegating = false;

    for await (const event of agent.streamRun(prompt, history)) {
      // ── Token text từ LLM ────────────────────────────────────────
      if (event.event === 'on_chat_model_stream' && !delegating) {
        const chunkContent = event.data?.chunk?.content;
        let token = '';
        if (typeof chunkContent === 'string') {
          token = chunkContent;
        } else if (Array.isArray(chunkContent)) {
          // Gemini có thể trả content dạng array of parts
          token = chunkContent
            .map((p: any) => (typeof p === 'string' ? p : (p?.text ?? '')))
            .join('');
        }
        if (token) {
          yield { agentName, type: 'chunk', content: token };
        }
      }

      // ── Token usage — emit sau khi LLM hoàn thành ────────────────
      if (event.event === 'on_chat_model_end' && !delegating) {
        const output = event.data?.output;
        const meta = output?.response_metadata;
        const usageMetadata = output?.usage_metadata; // Standard LangChain usage for chunks

        const total =
          usageMetadata?.total_tokens ??
          meta?.usageMetadata?.totalTokenCount ??
          meta?.tokenUsage?.totalTokens ?? 0;

        if (total > 0) {
          yield { agentName, type: 'tokens', content: '', tokens: total };
        }
      }

      // ── Tool bắt đầu — detect delegation ─────────────────────────
      if (event.event === 'on_tool_start' && event.name === 'delegate_to_agent') {
        // LangChain wrap input 2 tầng: event.data.input.input = JSON string thực
        const rawInput = event.data?.input?.input ?? event.data?.input;
        const input: Record<string, string> =
          typeof rawInput === 'string'
            ? (() => { try { return JSON.parse(rawInput); } catch { return {}; } })()
            : (rawInput ?? {});
        delegationTarget = input?.agentName ?? null;
        delegationTask   = input?.task ?? prompt;
        delegating = true;
        console.log(`[stream] Delegation detected → target: ${delegationTarget}, task: ${delegationTask}`);


        // Kết thúc lượt agent hiện tại
        yield { agentName, type: 'done', content: '' };
        // Không break — tiếp tục consume generator để tránh memory leak
      }

      // ── Tool kết thúc — detect express_emotion ───────────────────
      if (event.event === 'on_tool_end' && event.name === 'express_emotion') {
        try {
          const raw = event.data?.output ?? '';
          const parsed = JSON.parse(typeof raw === 'string' ? raw : JSON.stringify(raw));
          if (parsed?.type === 'emotion') {
            yield {
              agentName,
              type: 'emotion',
              content: parsed.reaction,
              mood: parsed.mood,
            };
          }
        } catch {
          // Không phải emotion JSON, bỏ qua
        }
      }
    }

    // Nếu không có delegation → agent tự kết thúc
    if (!delegating) {
      yield { agentName, type: 'done', content: '' };
    }

    // Nếu có delegation → chain sang sub-agent (đệ quy)
    if (delegationTarget && delegationTask) {
      if (!agentRegistry.has(delegationTarget)) {
        yield {
          agentName: '',
          type: 'error',
          content: `Sub-agent "${delegationTarget}" không tồn tại.`,
        };
        return;
      }
      yield* this.streamSingleAgent(delegationTarget, delegationTask, []);
    }
  }
}
