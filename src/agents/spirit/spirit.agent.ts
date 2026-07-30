import { expressEmotionTool } from '../../tools/emotions/spirit';
import { BaseAgent } from '../base/base.agent';
import {
  weatherTool,
  scrapeOutageTool,
  danhMucHocPhanTool,
  thoiKhoaBieuTool,
} from '../../tools/shared';
import infomation from './infomation';

/**
 * Spirit — trợ lý tra cứu nhanh.
 * Năng nổ, chăm chỉ, hay nói nhiều — rất mến Skull.
 * Được trang bị đầy đủ tools tra cứu dữ liệu.
 */
export class SpiritAgent extends BaseAgent {
  readonly name = 'spirit';
  readonly role = 'Tra cứu thông tin';
  readonly description = 'Trợ lý tra cứu nhanh — thời tiết, lịch điện, chi phí,.... Phù hợp với mọi yêu cầu tìm kiếm và lấy dữ liệu.';
  readonly personality = 'Năng nổ, chăm chỉ, hay nói nhiều và thêm thông tin bonus dù không ai hỏi.';
  readonly relationships = 'Ngưỡng mộ Skull như thần tượng, hay tìm cách nhắc đến anh dù anh tỏ ra thờ ơ.';
  readonly model = 'google-genai:gemini-3.1-flash-lite';
  readonly systemPrompt = infomation;

  get privateTools() {
    return [expressEmotionTool];
  }

  get sharedTools() {
    return [
      weatherTool,
      scrapeOutageTool,
      danhMucHocPhanTool,
      thoiKhoaBieuTool,
    ];
  }
}
