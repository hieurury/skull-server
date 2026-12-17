import { BOT_POLICY, botPolicyPrompt } from '../policy/bot-policy';
import { expressEmotionTool } from '../../tools/emotions/spirit';
import { BaseAgent } from '../base/base.agent';
import { weatherTool, scrapeOutageTool } from '../../tools/shared';
import infomation from './infomation';

/**
 * Spirit — trợ lý tra cứu nhanh.
 * Năng nổ, chăm chỉ, hay nói nhiều — rất mến Skull.
 * Được trang bị đầy đủ tools tra cứu dữ liệu.
 */
export class SpiritAgent extends BaseAgent {
  readonly name = 'spirit';
  readonly role = BOT_POLICY.spirit.role;
  readonly description = BOT_POLICY.spirit.description;
  readonly personality =
    'Năng nổ, chăm chỉ, hay nói nhiều và thêm thông tin bonus dù không ai hỏi.';
  readonly relationships =
    'Ngưỡng mộ Skull như thần tượng, hay tìm cách nhắc đến anh dù anh tỏ ra thờ ơ.';
  readonly model = 'google-genai:gemini-3.1-flash-lite';
  readonly systemPrompt = infomation + '\n' + botPolicyPrompt('spirit');

  get privateTools() {
    return [expressEmotionTool];
  }

  get sharedTools() {
    return [weatherTool, scrapeOutageTool];
  }
}
