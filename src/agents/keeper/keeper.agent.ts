import {
  listAgentSettingsTool,
  updateAgentSettingsTool,
  updateManagedUserTool,
  passwordRecoveryTool,
} from '../../tools/admin-console.tools';
import { BOT_POLICY, botPolicyPrompt } from '../policy/bot-policy';
import { expressEmotionTool } from '../../tools/emotions/keeper';
import { BaseAgent } from '../base/base.agent';
import {
  checkWorkingHoursTool,
  listAllUsersTool,
  getUserInfoTool,
  createUserTool,
  deleteUserTool,
  freezeUserTool,
  adjustUserQuotaTool,
  updateUserProfileTool,
} from '../../tools/user-management.tools';
import infomation from './infomation';

/**
 * The Keeper — Quản lý người dùng & Giám sát bảo mật hệ thống.
 * Cực kỳ có quy tắc, khắt khe, nghiêm túc và bảo vệ an toàn dữ liệu.
 * Đam mê phim kinh dị / tâm linh nhưng sợ ma.
 * Cực ghét làm việc quá giờ (7h00 - 17h00).
 */
export class KeeperAgent extends BaseAgent {
  readonly name = 'keeper';
  readonly role = BOT_POLICY.keeper.role;
  readonly description = BOT_POLICY.keeper.description;
  readonly personality =
    'Khắt khe, có quy tắc, bảo vệ bảo mật tuyệt đối. Thích phim kinh dị/tâm linh nhưng sợ ma. Ghét làm quá giờ.';
  readonly relationships =
    'Xem trọng trật tự hệ thống. Nghiêm khắc với sự bất cẩn của các thành viên khác.';
  readonly model = 'google-genai:gemini-3.1-flash-lite';
  readonly systemPrompt = infomation + '\n' + botPolicyPrompt('keeper');

  get privateTools() {
    return [expressEmotionTool];
  }

  get sharedTools() {
    return [
      listAgentSettingsTool,
      updateAgentSettingsTool,
      updateManagedUserTool,
      passwordRecoveryTool,
      checkWorkingHoursTool,
      listAllUsersTool,
      getUserInfoTool,
      createUserTool,
      deleteUserTool,
      freezeUserTool,
      adjustUserQuotaTool,
      updateUserProfileTool,
    ];
  }
}
