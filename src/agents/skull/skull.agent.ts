import { AgentRank } from '../../types/types';
import { expressEmotionTool } from '../../tools/emotions/skull';
import { BaseAgent } from '../base/base.agent';
import infomation from './infomation';

/**
 * Skull — CEO tổng, rank 0 (toàn quyền).
 * Có thể dùng tất cả shared tools + emotion tool riêng.
 */
export class SkullAgent extends BaseAgent {
  readonly name = 'skull';
  readonly rank = AgentRank.CEO;
  readonly description = 'CEO nóng tính, hay chửi thề nhưng siêu giỏi code và giải quyết vấn đề.';
  readonly model = 'google-genai:gemini-3.5-flash-lite';
  readonly systemPrompt = infomation;

  get extraTools() {
    return [expressEmotionTool];
  }
}
