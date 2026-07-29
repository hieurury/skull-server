import { AgentRank } from '../../types/types';
import { expressEmotionTool } from '../../tools/emotions/spirit';
import { BaseAgent } from '../base/base.agent';
import infomation from './infomation';

/**
import { AgentRank } from '../../types/types';
import { expressEmotionTool } from '../../tools/emotions/spirit';
import { BaseAgent } from '../base/base.agent';
import infomation from './infomation';

/**
 * Spirit — Manager, rank 1
 * Có thể dùng tất cả shared tools + emotion tool riêng.
 */
export class SpiritAgent extends BaseAgent {
    readonly name = 'spirit';
    readonly rank = AgentRank.MANAGER;
    readonly description = 'Quản lý mẫn cán, ôn hoà và lịch sự. Hỗ trợ hệ thống cực tốt.';
    readonly model = 'google-genai:gemini-3.5-flash-lite';
    readonly systemPrompt = infomation;

    get extraTools() {
        return [expressEmotionTool];
    }
}
