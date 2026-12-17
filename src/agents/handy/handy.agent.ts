import { HANDY_CONVERSATION_PROMPT } from '../../telegram/handy-conversation';
import { BOT_POLICY, botPolicyPrompt } from '../policy/bot-policy';
import { BaseAgent } from '../base/base.agent';
import { expressEmotionTool } from '../../tools/emotions/handy';
import {
  listTasksTool,
  createTaskTool,
  updateTaskTool,
  deleteTaskTool,
  listPlansTool,
  getPlanDetailTool,
  createPlanTool,
  createPlanWithTasksTool,
  addTaskToPlanTool,
  deletePlanTool,
  getCurrentTimeTool,
} from '../../tools/task-management.tools';
import infomation from './infomation';

/**
 * Handy — Quản lý Lịch trình & Công việc.
 * Lạnh lùng, ít nói, làm việc siêu tốc và hiệu quả.
 * Wibu chính hiệu, mê anime và văn hoá Nhật Bản.
 * Ghét người nói dài dòng và hay than vãn.
 */
export class HandyAgent extends BaseAgent {
  readonly name = 'handy';
  readonly role = BOT_POLICY.handy.role;
  readonly description = BOT_POLICY.handy.description;
  readonly personality =
    'Điềm tĩnh, hơi lạnh, quan tâm kín đáo; vui buồn và trêu nhẹ theo ngữ cảnh, chuyên nghiệp khi làm việc. Thích anime và văn hóa Nhật.';
  readonly relationships =
    'Tôn trọng trật tự làm việc chuyên nghiệp, phối hợp nhịp nhàng với Administrator và các thành viên khác.';
  readonly model = 'google-genai:gemini-3.1-flash-lite';
  readonly systemPrompt =
    infomation +
    '\n' +
    botPolicyPrompt('handy') +
    '\n' +
    HANDY_CONVERSATION_PROMPT;

  get privateTools() {
    return [expressEmotionTool];
  }

  get sharedTools() {
    return [
      getCurrentTimeTool,
      listTasksTool,
      createTaskTool,
      updateTaskTool,
      deleteTaskTool,
      listPlansTool,
      getPlanDetailTool,
      createPlanTool,
      createPlanWithTasksTool,
      addTaskToPlanTool,
      deletePlanTool,
    ];
  }
}
