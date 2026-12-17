import { z } from 'zod';
import { authorizedTool } from './authorized-tool';
import { managedAgentInput, managedUserInput } from '../admin/admin-input';
const service = () => {
  const { AdminService } = require('../admin/admin.service');
  if (!AdminService.instance) throw new Error('Bảng quản trị chưa sẵn sàng.');
  return AdminService.instance;
};
export const listAgentSettingsTool = authorizedTool(
  async () => JSON.stringify(service().listAgents()),
  {
    name: 'list_agent_settings',
    minimumLevel: 3,
    description:
      'Quản trị viên cấp 3 xem cấu hình model, trạng thái và hướng dẫn bổ sung của các trợ lý. Không trả API key.',
    schema: z.object({}),
  },
);
export const updateAgentSettingsTool = authorizedTool(
  async (input, actor) =>
    JSON.stringify(
      await service().updateAgent(actor, input.name, input.settings),
    ),
  {
    name: 'update_agent_settings',
    minimumLevel: 3,
    description:
      'Cấp 3 cập nhật nguồn ưu tiên OpenAI/Gemini, model, dự phòng, tạm dừng và cách trả lời của trợ lý theo yêu cầu rõ ràng. Không thay đổi quyền truy cập dữ liệu. Tra cấu hình hiện tại trước khi sửa.',
    schema: z.object({
      name: z.enum(['skull', 'spirit', 'handy', 'keeper']),
      settings: managedAgentInput,
    }),
  },
);
export const updateManagedUserTool = authorizedTool(
  async (input, actor) =>
    JSON.stringify(
      await service().updateUser(actor, input.accountId, input.settings),
    ),
  {
    name: 'update_managed_user',
    minimumLevel: 3,
    description:
      'Cấp 3 sửa tên, cấp quyền, trạng thái và hạn mức người dùng Skull. Tra tài khoản và giá trị hiện tại trước; chỉ đổi các giá trị được yêu cầu.',
    schema: z.object({ accountId: z.string(), settings: managedUserInput }),
  },
);
export const passwordRecoveryTool = authorizedTool(
  async (input, actor) =>
    JSON.stringify(await service().recovery(actor, input.accountId)),
  {
    name: 'create_password_reset_link',
    minimumLevel: 3,
    description:
      'Cấp 3 tạo link đặt lại mật khẩu Skull dùng một lần, hết hạn 15 phút. Chỉ gửi link riêng cho quản trị viên đang yêu cầu, không vào nhóm. Tra đúng accountId trước. Không đặt hoặc đọc mật khẩu người dùng.',
    schema: z.object({ accountId: z.string() }),
  },
);
