import { Injectable } from '@nestjs/common';
import { agent } from './agents/peter'

type agentRespone = {
  message: string,
  time: number,
  tokens: number,
}

@Injectable()
export class AppService {
  async runAgent(model: string, prompt: string): Promise<agentRespone> {
    const rs = await agent(model, prompt)
    const lastMessage = rs.messages[rs.messages.length - 1];

    const result: agentRespone = {
      message: typeof lastMessage.content === 'string' ? lastMessage.content : JSON.stringify(lastMessage.content) || '',
      time: Date.now(),
      tokens: (lastMessage.response_metadata as any)?.tokenUsage?.totalTokens || 0
    }
    return result;
  }
}
