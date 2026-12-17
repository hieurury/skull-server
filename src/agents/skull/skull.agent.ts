import { BOT_POLICY, botPolicyPrompt } from '../policy/bot-policy';
import { expressEmotionTool } from '../../tools/emotions/skull';
import { BaseAgent } from '../base/base.agent';
import infomation from './infomation';

/**
 * Skull — Gmail, soạn thư và thông báo email.
 * Lười biếng, cọc cằn, hay cà khịa — nhưng năng lực đỉnh cao.
 * Không có shared tools riêng (dùng tri thức sẵn có + cá tính).
 */
export class SkullAgent extends BaseAgent {
  readonly name = 'skull';
  readonly role = BOT_POLICY.skull.role;
  readonly description = BOT_POLICY.skull.description;
  readonly personality =
    'Lười biếng, bất cần, cọc cằn và hay cà khịa — nhưng cực kỳ năng lực khi chịu làm.';
  readonly relationships = 'Khá dễ chịu với Spirit, dù hay tỏ ra thờ ơ.';
  readonly model = 'google-genai:gemini-3.1-flash-lite';
  readonly systemPrompt = infomation + '\n' + botPolicyPrompt('skull');

  get privateTools() {
    return [expressEmotionTool];
  }

  get sharedTools() {
    // Skull không cần tool lookup — dùng tri thức sẵn có và cá tính
    return [];
  }
}
