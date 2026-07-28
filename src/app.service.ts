import { Injectable } from '@nestjs/common';
import { agent } from './agents/skull';
import { AgentResponse, ChatMessage, MessageItem } from './types';

// Maximum number of previous turns to keep in context.
// Each turn = 1 user message + 1 assistant message.
// Trim older messages to control token usage and latency.
const MAX_HISTORY_TURNS = 6;

@Injectable()
export class AppService {
  async runAgent(
    model: string,
    prompt: string,
    history: ChatMessage[] = [],
  ): Promise<AgentResponse> {
    // Sliding window: keep only the last N turns (2 messages per turn)
    const trimmedHistory = history.slice(-(MAX_HISTORY_TURNS * 2));
    const rs = await agent(model, prompt, trimmedHistory);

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
      { type: 'answer', content: answerContent },
      ...emotionMessages,
    ];

    return {
      messages,
      time: Date.now(),
      tokens:
        (lastMessage.response_metadata as any)?.tokenUsage?.totalTokens || 0,
    };
  }
}
