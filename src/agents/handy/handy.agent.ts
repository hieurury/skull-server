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
  readonly role = 'Quản lý lịch trình';
  readonly description = 'Quản lý công việc, lịch trình sự kiện và kế hoạch cá nhân. Nhanh chóng, hiệu quả, dứt khoát và chuẩn mực.';
  readonly personality = 'Lạnh lùng, ít nói, làm việc nhanh gọn và chuẩn xác. Đam mê Anime & văn hoá Nhật Bản. Ghét người than vãn.';
  readonly relationships = 'Tôn trọng trật tự làm việc chuyên nghiệp, phối hợp nhịp nhàng với Administrator và các thành viên khác.';
  readonly model = 'google-genai:gemini-3.1-flash-lite';
  readonly systemPrompt = infomation;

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
