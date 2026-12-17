import { HandyMindService } from './telegram/handy-mind.service';
import { clearHandyTask } from './telegram/handy-mind';
import { handyError } from './telegram/handy-language';
import { handyInternalResult } from './telegram/handy-results';
import { googleDataCard } from './telegram/agent-presentation';
import { googleResultMessage } from './telegram/telegram-format';
import { TELEGRAM_STYLE_PROMPT } from './telegram/telegram-format';
import { allowInternalTaskTools } from './agents/policy/bot-policy';
import {
  GoogleBotTools,
  googlePreviewText,
} from './integrations/google/google-bot-tools';
import { createAgent } from 'langchain';
import { providerOptions } from './agents/base/provider-model';
import {
  assertAgentEnabled,
  extraInstructions,
} from './agents/base/runtime-settings';
import { Injectable, Optional } from '@nestjs/common';
import { principalFromRequest } from './auth/execution-context';
import { agentRegistry } from './agents/registry/agent.registry';
import { administratorAgent } from './agents/administrator/administrator.agent';
import { ChatMessage, StreamChunk } from './types/types';

const MAX_HISTORY_TURNS = 6;

type UserContext = {
  accountId?: string;
  userId?: string;
  username?: string;
  permission_level?: number;
  name?: string;
};

function parseOutput(value: any): any {
  const content = value?.content ?? value;
  if (typeof content !== 'string') return content ?? {};
  try {
    return JSON.parse(content);
  } catch {
    return {};
  }
}

function textContent(content: any): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((part) => (typeof part === 'string' ? part : (part?.text ?? '')))
    .join('');
}

@Injectable()
export class AppService {
  constructor(
    @Optional() private readonly googleTools?: GoogleBotTools,
    @Optional() private readonly handyMind?: HandyMindService,
  ) {}
  resetHandySession(accountId: string, room = 'private') {
    return this.handyMind?.resetSession(accountId, room);
  }
  getAgents() {
    return agentRegistry.getAll().map((agent) => agent.snapshot());
  }

  private privateChatEvents(
    prompt: string,
    history: ChatMessage[],
    userContext: UserContext | undefined,
    signal: AbortSignal | undefined,
    context: {
      character: string;
      directory: Record<string, string>;
      memoryContext?: string;
    },
  ) {
    const character = agentRegistry.get(context.character);
    const agent = createAgent({
      ...providerOptions(context.character, character.model),
      tools: [
        ...character
          .getTools()
          .filter(
            (t) =>
              context.character !== 'handy' ||
              allowInternalTaskTools(prompt) ||
              ['get_current_time', 'express_emotion'].includes(t.name),
          ),
        ...(this.googleTools?.forCharacter(context.character, prompt) ?? []),
      ],
      systemPrompt:
        character.systemPrompt +
        extraInstructions(context.character) +
        (context.memoryContext || '') +
        '\n' +
        TELEGRAM_STYLE_PROMPT +
        `\nQUY TẮC CHAT RIÊNG TELEGRAM: Bạn chỉ là ${context.character[0].toUpperCase() + context.character.slice(1)}, danh tính gắn cố định với bot này. Không đóng vai, không chuyển vai, không trả lời thay các nhân vật khác kể cả lịch sử cũ có họ. Nếu người dùng muốn gặp bot khác hoặc yêu cầu chức năng ngoài công cụ của bạn, giữ đúng danh tính và dẫn sang đúng link bên dưới. Không bịa link hoặc khẳng định đã thao tác Google. Handy phụ trách lịch trình, công việc; các bot khác không thực hiện thay Handy. Chỉ dùng công cụ Google đúng nhiệm vụ được cung cấp. Không suy luận trạng thái từ tên tool prepare: đọc kết quả. success=true nghĩa thao tác đã hoàn tất; type=google_preview nghĩa mới chuẩn bị và hệ thống sẽ hiển thị bước xác nhận cho người dùng. Không nhắc lại mã xác nhận trong câu trả lời, chỉ nói đang chờ người dùng xác nhận. Khả năng hiện tại căn cứ vào công cụ ở lượt này; lời trả lời cũ rằng chưa có Google có thể đã lỗi thời. Nếu thiếu công cụ hoặc quyền thật thì báo đúng lỗi, không tự thay bằng dữ liệu nội bộ. Chỉ nói đã thực hiện khi công cụ thực sự trả thành công. Danh bạ bot do server cấu hình: ` +
        JSON.stringify(context.directory),
    });
    return (agent as any).streamEvents(
      {
        messages: [
          ...history.map((m) => ({ role: m.role, content: m.content })),
          { role: 'user', content: prompt },
        ],
      },
      {
        version: 'v2',
        signal,
        metadata: { skull_agent: context.character },
        configurable: {
          principal: userContext
            ? principalFromRequest(userContext)
            : undefined,
        },
      },
    );
  }

  /** One callback tree is the source of both tool results and client events. */
  async *streamAgent(
    prompt: string,
    history: ChatMessage[] = [],
    userContext?: UserContext,
    signal?: AbortSignal,
    privateChat?: { character: string; directory: Record<string, string> },
  ): AsyncGenerator<StreamChunk> {
    if (privateChat) assertAgentEnabled(privateChat.character);
    const trimmedHistory = history.slice(-(MAX_HISTORY_TURNS * 2));
    const userContextStr = userContext
      ? `[Thông tin người dùng đang gọi: Username="${userContext.username}", UserID="${userContext.userId}", AccountID="${userContext.accountId}", PermissionLevel=${userContext.permission_level ?? 0}${userContext.name ? `, Tên="${userContext.name}"` : ''}]`
      : '';
    const input = userContextStr ? `${prompt}\n\n${userContextStr}` : prompt;
    // Tool IDs finalize segments; inherited metadata attributes parallel child events.
    const delegations = new Map<string, string>();
    const countedModels = new Set<string>();
    const streamedModels = new Set<string>();

    try {
      if (
        privateChat?.character === 'handy' &&
        userContext?.accountId &&
        this.handyMind?.enabled()
      ) {
        const context = {
          accountId: userContext.accountId,
          room: 'private',
          directory: privateChat.directory,
        };
        if (!clearHandyTask(prompt)) {
          const mind = await this.handyMind.respond(
            prompt,
            trimmedHistory,
            context,
            signal,
          );
          if (mind.tokens)
            yield {
              agentName: 'handy',
              type: 'tokens',
              content: '',
              tokens: mind.tokens,
            };
          if (mind.packet.intent === 'chat') {
            yield {
              agentName: 'handy',
              type: 'emotion',
              content: '',
              emotion: mind.packet.emotion,
              expression: mind.packet,
            };
            if (mind.clearHistory)
              yield {
                agentName: 'handy',
                type: 'memory_state',
                content: '',
                clearHistory: true,
              };
            yield {
              agentName: 'handy',
              type: 'chunk',
              content: mind.packet.reply,
            };
            yield { agentName: 'handy', type: 'done', content: '' };
            yield { agentName: 'handy', type: 'end', content: '' };
            return;
          }
        }
        privateChat = {
          ...privateChat,
          memoryContext: await this.handyMind.taskContext(prompt, context),
        } as any;
      }
      const events = privateChat
        ? this.privateChatEvents(
            prompt,
            trimmedHistory,
            userContext,
            signal,
            privateChat,
          )
        : administratorAgent.streamRun(input, trimmedHistory, {
            signal,
            userContext: userContextStr,
            principal: userContext
              ? principalFromRequest(userContext)
              : undefined,
          });
      for await (const event of events) {
        signal?.throwIfAborted();
        if (event.event === 'on_tool_start' && event.name === 'call_agent') {
          const args = parseOutput(
            event.data?.input?.input ?? event.data?.input,
          );
          if (args.agentName) delegations.set(event.run_id, args.agentName);
        }
        if (privateChat && event.event === 'on_tool_end') {
          const prepared = parseOutput(event.data?.output);
          if (
            privateChat.character === 'handy' &&
            prepared.success === false &&
            /^calendar_/.test(event.name)
          ) {
            yield {
              agentName: 'handy',
              type: 'receipt',
              resultKind: 'write',
              content:
                '`▣ HANDY · CHƯA HOÀN TẤT`\n' +
                handyError(
                  String(
                    prepared.error ||
                      'Không hoàn tất thao tác Google Calendar.',
                  ),
                ),
            };
          }
          if (privateChat.character === 'handy') {
            const internal = handyInternalResult(event.name, prepared);
            if (internal)
              yield {
                agentName: 'handy',
                type: 'receipt',
                resultKind: /^(list_|get_)/.test(event.name) ? 'data' : 'write',
                content: internal,
              };
          }
          if (
            prepared.type === 'google_data' &&
            !/tóm tắt|tổng hợp|phân tích|so sánh/i.test(prompt)
          ) {
            const content = googleDataCard(
              privateChat.character,
              prepared.operation,
              prepared.result,
              prompt,
            );
            if (content)
              yield {
                agentName: privateChat.character,
                type: 'receipt',
                resultKind: 'data',
                content,
              };
          }
          if (prepared.type === 'google_receipt' && prepared.success)
            yield {
              agentName: privateChat.character,
              type: 'receipt',
              resultKind: 'write',
              content: googleResultMessage(prepared.operation, prepared.result),
            };
          if (
            prepared.type === 'google_preview' &&
            prepared.confirmation &&
            prepared.preview
          ) {
            yield {
              agentName: privateChat.character,
              type: 'info',
              content: googlePreviewText(prepared),
              confirmation: prepared.confirmation,
            };
          }
        }
        const childName = event.metadata?.skull_agent;
        const agentName = childName ?? 'administrator';

        if (privateChat && event.event === 'on_chat_model_start' && childName) {
          yield { agentName, type: 'answer_start', content: '' };
        }
        if (event.event === 'on_chat_model_stream' && childName) {
          const token = textContent(event.data?.chunk?.content);
          if (token) {
            streamedModels.add(event.run_id);
            yield { agentName, type: 'chunk', content: token };
          }
        }
        // Count every completed model invocation exactly once, including routing.
        if (
          event.event === 'on_chat_model_end' &&
          !countedModels.has(event.run_id)
        ) {
          countedModels.add(event.run_id);
          const output = event.data?.output;
          if (childName && !streamedModels.has(event.run_id)) {
            const text = textContent(output?.content);
            if (text) yield { agentName, type: 'chunk', content: text };
          }
          const meta = output?.response_metadata;
          const total =
            output?.usage_metadata?.total_tokens ??
            meta?.usageMetadata?.totalTokenCount ??
            meta?.tokenUsage?.totalTokens ??
            0;
          if (total > 0)
            yield { agentName, type: 'tokens', content: '', tokens: total };
        }
        if (
          event.event === 'on_tool_end' &&
          event.name === 'express_emotion' &&
          childName
        ) {
          const emotion = parseOutput(event.data?.output);
          if (emotion.type === 'emotion') {
            yield {
              agentName,
              type: 'emotion',
              content: '',
              emotion: emotion.emotion,
              ...(privateChat?.character === 'handy'
                ? { expression: emotion }
                : {}),
            };
          }
        }
        if (
          event.event === 'on_tool_start' &&
          event.name === 'send_system_warning' &&
          !childName
        ) {
          const args = parseOutput(
            event.data?.input?.input ?? event.data?.input,
          );
          if (args.message)
            yield { agentName, type: 'warning', content: args.message };
        }
        if (event.event === 'on_tool_end' && event.name === 'call_agent') {
          const result = parseOutput(event.data?.output);
          const name =
            delegations.get(event.run_id) ??
            result.agentName ??
            'administrator';
          if (result.success === false) {
            yield { agentName: name, type: 'error', content: result.error };
          }
          yield { agentName: name, type: 'done', content: '' };
        }
      }
      yield { agentName: 'administrator', type: 'done', content: '' };
    } catch (err: any) {
      if (!signal?.aborted) {
        yield {
          agentName: 'administrator',
          type: 'error',
          content: err?.message ?? 'Unknown error',
        };
      }
    }
    if (!signal?.aborted) yield { agentName: '', type: 'end', content: '' };
  }
}
