import * as z from 'zod';
import { tool } from 'langchain/tools';

/**
 * Tool cho ADMINISTRATOR gửi thông báo/cảnh báo trực tiếp cho user.
 * Message sẽ được hiển thị dưới dạng thông báo hệ thống (system notification).
 */
export const adminSendSystemWarningTool = tool(
  async (input) => {
    // Trả về JSON để app.service.ts có thể parse và hiển thị
    return JSON.stringify({ type: 'warning', message: input.message });
  },
  {
    name: 'send_system_warning',
    description: `Send a direct warning or notification to the user as the system.
Use this ONLY when the user tags too many agents or explicitly misuses the system.
Do not use this to answer normal user questions.`,
    schema: z.object({
      message: z.string().describe('The warning message to send to the user (e.g. "Đừng gọi nhiều người quá...")'),
    }),
  }
);
