import { Injectable } from '@nestjs/common';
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
  getAgents() {
    return agentRegistry.getAll().map((agent) => agent.snapshot());
  }

  /** One callback tree is the source of both tool results and client events. */
  async *streamAgent(
    prompt: string,
    history: ChatMessage[] = [],
    userContext?: UserContext,
    signal?: AbortSignal,
  ): AsyncGenerator<StreamChunk> {
    const trimmedHistory = history.slice(-(MAX_HISTORY_TURNS * 2));
    const userContextStr = userContext
      ? `[Thông tin người dùng đang gọi: Username="${userContext.username}", UserID="${userContext.userId}", AccountID="${userContext.accountId}", PermissionLevel=${userContext.permission_level ?? 0}${userContext.name ? `, Tên="${userContext.name}"` : ''}]`
      : '';
    const input = userContextStr ? `${prompt}\n\n${userContextStr}` : prompt;
    // Tool IDs finalize segments; inherited metadata attributes parallel child events.
    const delegations = new Map<string, string>();
    const countedModels = new Set<string>();

    try {
      for await (const event of administratorAgent.streamRun(
        input,
        trimmedHistory,
        {
          signal,
          userContext: userContextStr,
          principal: userContext
            ? principalFromRequest(userContext)
            : undefined,
        },
      )) {
        signal?.throwIfAborted();
        if (event.event === 'on_tool_start' && event.name === 'call_agent') {
          const args = parseOutput(
            event.data?.input?.input ?? event.data?.input,
          );
          if (args.agentName) delegations.set(event.run_id, args.agentName);
        }
        const childName = event.metadata?.skull_agent;
        const agentName = childName ?? 'administrator';

        if (event.event === 'on_chat_model_stream' && childName) {
          const token = textContent(event.data?.chunk?.content);
          if (token) yield { agentName, type: 'chunk', content: token };
        }
        // Count every completed model invocation exactly once, including routing.
        if (
          event.event === 'on_chat_model_end' &&
          !countedModels.has(event.run_id)
        ) {
          countedModels.add(event.run_id);
          const output = event.data?.output;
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
