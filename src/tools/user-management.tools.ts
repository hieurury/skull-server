import * as z from 'zod';
import { tool } from 'langchain/tools';
import { UsersService } from '../users/users.service';

/**
 * Helper lấy UsersService instance an toàn
 */
function getService(): UsersService {
  if (!UsersService.instance) {
    throw new Error('Hệ thống cơ sở dữ liệu người dùng chưa sẵn sàng.');
  }
  return UsersService.instance;
}

/**
 * 1. Tool kiểm tra thời gian làm việc & tăng ca (Working Hours: 07:00 - 17:00 GMT+7)
 */
export const checkWorkingHoursTool = tool(
  async () => {
    // Tính giờ hiện tại theo GMT+7 (Việt Nam)
    const now = new Date();
    const utcTime = now.getTime() + now.getTimezoneOffset() * 60000;
    const vnTime = new Date(utcTime + 7 * 3600000);

    const hours = vnTime.getHours();
    const minutes = vnTime.getMinutes();
    const formattedTime = `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;

    // Giờ làm việc tiêu chuẩn: 7h00 - 17h00
    const isWorkingHours = hours >= 7 && hours < 17;
    const isOvertime = !isWorkingHours;

    let message = `Thời gian hiện tại: ${formattedTime} (GMT+7). `;
    if (isWorkingHours) {
      message += `Đang trong khung giờ làm việc chính thức (07:00 - 17:00). Keeper đang trong ca làm việc chuẩn chỉnh.`;
    } else {
      message += `ĐÃ NGOÀI GIỜ LÀM VIỆC (07:00 - 17:00). Hiện tại Keeper ĐANG PHẢI TĂNG CA (OT) ngoài giờ! Hắn rất ghét điều này và sẽ càu nhàu than phiền.`;
    }

    return JSON.stringify({
      currentTime: formattedTime,
      isWorkingHours,
      isOvertime,
      workingHoursRange: "07:00 - 17:00",
      message,
    });
  },
  {
    name: 'check_working_hours',
    description: `Kiểm tra thời gian hiện tại của hệ thống và xác định xem The Keeper có đang phải làm việc ngoài giờ (tăng ca / OT) hay không.
Giờ làm việc chuẩn: 07:00 đến 17:00. Sau 17:00 hoặc trước 07:00 là thời gian tăng ca.`,
    schema: z.object({}),
  }
);

/**
 * 2. Tool lấy danh sách toàn bộ người dùng (Chỉ Cấp 3 mới được phép)
 */
export const listAllUsersTool = tool(
  async (input) => {
    const callerLevel = input.caller_permission_level ?? 0;
    if (callerLevel < 3) {
      return JSON.stringify({
        success: false,
        error: `TỪ CHỐI TRUY CẬP: Người dùng Cấp ${callerLevel} KHÔNG CÓ QUYỀN xem danh sách tài khoản hệ thống. Hành động này chỉ dành riêng cho Quản trị viên Cấp 3!`,
      });
    }

    try {
      const users = await getService().getAllUsers();
      return JSON.stringify({
        success: true,
        total: users.length,
        users,
      });
    } catch (err: any) {
      return JSON.stringify({ success: false, error: err.message });
    }
  },
  {
    name: 'list_all_users',
    description: `Lấy danh sách tất cả tài khoản và người dùng trong hệ thống (username, permission_level, status, quota). BẮT BUỘC caller_permission_level = 3.`,
    schema: z.object({
      caller_permission_level: z.number().describe('Cấp độ quyền hạn của người gọi (0, 1, 2, hoặc 3)'),
    }),
  }
);

/**
 * 3. Tool xem thông tin chi tiết một người dùng cụ thể
 */
export const getUserInfoTool = tool(
  async (input) => {
    const callerLevel = input.caller_permission_level ?? 0;
    const query = input.query?.trim();

    // Nếu không truyền query hoặc query chính là bản thân
    if (!query) {
      if (!input.caller_account_id) {
        return JSON.stringify({ success: false, error: 'Không xác định được danh tính người gọi.' });
      }
      const self = await getService().getUserAndCheckReset(input.caller_account_id);
      return JSON.stringify({ success: true, is_self: true, data: self });
    }

    // Nếu muốn xem người khác, bắt buộc phải là cấp 3
    if (callerLevel < 3) {
      return JSON.stringify({
        success: false,
        error: `TỪ CHỐI TRUY CẬP: Bạn (Cấp ${callerLevel}) không được phép tra cứu thông tin cá nhân của người khác! Vi phạm nghiêm trọng quy tắc bảo mật.`,
      });
    }

    try {
      const detail = await getService().getUserByIdOrUsername(query);
      if (!detail) {
        return JSON.stringify({ success: false, error: `Không tìm thấy người dùng nào khớp với "${query}".` });
      }
      return JSON.stringify({ success: true, data: detail });
    } catch (err: any) {
      return JSON.stringify({ success: false, error: err.message });
    }
  },
  {
    name: 'get_user_info',
    description: `Tra cứu thông tin chi tiết người dùng theo ID hoặc Username.
Người dùng cấp 0, 1, 2 chỉ xem được thông tin của chính mình. Quản trị viên cấp 3 xem được bất kỳ ai.`,
    schema: z.object({
      query: z.string().optional().describe('Username, Account ID, hoặc User ID cần tra cứu. Để trống nếu muốn xem chính mình.'),
      caller_permission_level: z.number().describe('Cấp độ quyền hạn của người gọi (0, 1, 2, hoặc 3)'),
      caller_account_id: z.string().optional().describe('Account ID của người gọi'),
    }),
  }
);

/**
 * 4. Tool tạo người dùng mới (Chỉ Cấp 3)
 */
export const createUserTool = tool(
  async (input) => {
    const callerLevel = input.caller_permission_level ?? 0;
    if (callerLevel < 3) {
      return JSON.stringify({
        success: false,
        error: `VI PHẠM QUY TẮC: Bạn chỉ là tài khoản Cấp ${callerLevel}, hoàn toàn KHÔNG CÓ QUYỀN tạo thêm tài khoản mới vào hệ thống!`,
      });
    }

    try {
      const res = await getService().createUser({
        username: input.username,
        password: input.password,
        name: input.name,
        gender: input.gender,
        description: input.description,
        permission_level: input.permission_level ?? 0,
        custom_tokens: input.custom_tokens,
        custom_requests: input.custom_requests,
      });

      return JSON.stringify({
        success: true,
        message: `Đã tạo thành công tài khoản "${input.username}" với Cấp độ ${input.permission_level ?? 0}.`,
        userId: res.user._id,
        accountId: res.account._id,
      });
    } catch (err: any) {
      return JSON.stringify({ success: false, error: err.message });
    }
  },
  {
    name: 'create_user',
    description: `Tạo một tài khoản người dùng mới vào hệ thống. BẮT BUỘC caller_permission_level = 3.`,
    schema: z.object({
      caller_permission_level: z.number().describe('Cấp độ quyền hạn của người gọi (0, 1, 2, hoặc 3)'),
      username: z.string().describe('Tên đăng nhập mới'),
      password: z.string().describe('Mật khẩu'),
      name: z.string().describe('Tên hiển thị'),
      gender: z.string().optional().describe('Giới tính (male, female, other)'),
      description: z.string().optional().describe('Mô tả người dùng'),
      permission_level: z.number().optional().describe('Cấp độ quyền hạn (0: User thường, 1, 2: VIP, 3: Admin)'),
      custom_tokens: z.number().optional().describe('Hạn mức tokens tuỳ chỉnh mỗi ngày'),
      custom_requests: z.number().optional().describe('Hạn mức requests tuỳ chỉnh mỗi ngày'),
    }),
  }
);

/**
 * 5. Tool xoá tài khoản (Chỉ Cấp 3)
 */
export const deleteUserTool = tool(
  async (input) => {
    const callerLevel = input.caller_permission_level ?? 0;
    if (callerLevel < 3) {
      return JSON.stringify({
        success: false,
        error: `CẢNH BÁO BẢO MẬT: Tài khoản Cấp ${callerLevel} KHÔNG CÓ QUYỀN xoá bất kỳ ai! Đừng cố gắng thực hiện hành vi trái quy tắc!`,
      });
    }

    try {
      // Tìm tài khoản theo accountId hoặc username
      let accountId = input.account_id_or_username.trim();
      const userDetail = await getService().getUserByIdOrUsername(accountId);
      if (!userDetail || !userDetail.account) {
        return JSON.stringify({ success: false, error: `Không tìm thấy tài khoản để xoá: "${accountId}".` });
      }

      await getService().deleteAccount(userDetail.account.id);
      return JSON.stringify({
        success: true,
        message: `Đã xoá hoàn toàn tài khoản "${userDetail.account.username}" (ID: ${userDetail.account.id}) khỏi hệ thống.`,
      });
    } catch (err: any) {
      return JSON.stringify({ success: false, error: err.message });
    }
  },
  {
    name: 'delete_user',
    description: `Xoá vĩnh viễn một tài khoản và dữ liệu liên quan khỏi hệ thống. BẮT BUỘC caller_permission_level = 3.`,
    schema: z.object({
      caller_permission_level: z.number().describe('Cấp độ quyền hạn của người gọi (0, 1, 2, hoặc 3)'),
      account_id_or_username: z.string().describe('Username hoặc Account ID của tài khoản cần xoá'),
    }),
  }
);

/**
 * 6. Tool đóng băng hoặc mở khoá tài khoản (Chỉ Cấp 3)
 */
export const freezeUserTool = tool(
  async (input) => {
    const callerLevel = input.caller_permission_level ?? 0;
    if (callerLevel < 3) {
      return JSON.stringify({
        success: false,
        error: `TỪ CHỐI TRUY CẬP: Cấp ${callerLevel} không có quyền đóng băng hoặc mở khoá tài khoản khác.`,
      });
    }

    try {
      const userDetail = await getService().getUserByIdOrUsername(input.account_id_or_username);
      if (!userDetail || !userDetail.account) {
        return JSON.stringify({ success: false, error: `Không tìm thấy tài khoản: "${input.account_id_or_username}".` });
      }

      await getService().freezeAccount(userDetail.account.id, input.is_active);
      const actionText = input.is_active ? 'MỞ KHOÁ / KÍCH HOẠT LẠI' : 'ĐÓNG BĂNG / KHOÁ';
      return JSON.stringify({
        success: true,
        message: `Đã ${actionText} tài khoản "${userDetail.account.username}". Trạng thái is_active = ${input.is_active}.`,
      });
    } catch (err: any) {
      return JSON.stringify({ success: false, error: err.message });
    }
  },
  {
    name: 'freeze_user',
    description: `Đóng băng (is_active = false) hoặc mở khoá (is_active = true) một tài khoản. BẮT BUỘC caller_permission_level = 3.`,
    schema: z.object({
      caller_permission_level: z.number().describe('Cấp độ quyền hạn của người gọi (0, 1, 2, hoặc 3)'),
      account_id_or_username: z.string().describe('Username hoặc Account ID của tài khoản'),
      is_active: z.boolean().describe('true để mở khoá, false để đóng băng tài khoản'),
    }),
  }
);

/**
 * 7. Tool điều chỉnh hạn mức tokens và requests (Chỉ Cấp 3)
 */
export const adjustUserQuotaTool = tool(
  async (input) => {
    const callerLevel = input.caller_permission_level ?? 0;
    if (callerLevel < 3) {
      return JSON.stringify({
        success: false,
        error: `TỪ CHỐI TRUY CẬP: Cấp ${callerLevel} không có quyền điều chỉnh hạn ngạch tài khoản.`,
      });
    }

    try {
      const userDetail = await getService().getUserByIdOrUsername(input.user_id_or_username);
      if (!userDetail || !userDetail.user) {
        return JSON.stringify({ success: false, error: `Không tìm thấy user: "${input.user_id_or_username}".` });
      }

      const updated = await getService().addUsage(userDetail.user.id, input.tokens_delta || 0, input.requests_delta || 0);
      return JSON.stringify({
        success: true,
        message: `Đã cập nhật hạn mức cho user "${userDetail.user.name ?? userDetail.account?.username}".`,
        current_tokens: updated?.current_tokens,
        current_request: updated?.current_request,
      });
    } catch (err: any) {
      return JSON.stringify({ success: false, error: err.message });
    }
  },
  {
    name: 'adjust_user_quota',
    description: `Cộng hoặc trừ thêm tokens / requests cho một user. BẮT BUỘC caller_permission_level = 3.`,
    schema: z.object({
      caller_permission_level: z.number().describe('Cấp độ quyền hạn của người gọi (0, 1, 2, hoặc 3)'),
      user_id_or_username: z.string().describe('Username hoặc User ID của tài khoản cần điều chỉnh'),
      tokens_delta: z.number().describe('Số lượng tokens cần cộng thêm (hoặc số âm nếu muốn trừ bớt)'),
      requests_delta: z.number().describe('Số lượng requests cần cộng thêm (hoặc số âm nếu muốn trừ bớt)'),
    }),
  }
);

/**
 * 8. Tool cập nhật thông tin hồ sơ
 */
export const updateUserProfileTool = tool(
  async (input) => {
    const callerLevel = input.caller_permission_level ?? 0;

    // Cấp 0 tuyệt đối không được sửa bất kỳ thông tin nào
    if (callerLevel === 0) {
      return JSON.stringify({
        success: false,
        error: `TỪ CHỐI TUYỆT ĐỐI: Tài khoản Cấp 0 bị khoá hoàn toàn quyền thay đổi thông tin hệ thống và hồ sơ cá nhân. Mọi yêu cầu thay đổi từ Cấp 0 đều bị bác bỏ!`,
      });
    }

    let targetUserId = input.caller_user_id;

    // Nếu sửa người khác, bắt buộc cấp 3
    if (input.target_user_id_or_username && input.target_user_id_or_username !== targetUserId) {
      if (callerLevel < 3) {
        return JSON.stringify({
          success: false,
          error: `TỪ CHỐI: Bạn chỉ có thể sửa hồ sơ của chính mình, không được phép sửa hồ sơ người khác!`,
        });
      }
      const targetDetail = await getService().getUserByIdOrUsername(input.target_user_id_or_username);
      if (!targetDetail || !targetDetail.user) {
        return JSON.stringify({ success: false, error: `Không tìm thấy user mục tiêu.` });
      }
      targetUserId = targetDetail.user.id;
    }

    if (!targetUserId) {
      return JSON.stringify({ success: false, error: `Không xác định được User ID để cập nhật.` });
    }

    try {
      const updateData: any = {};
      if (input.name !== undefined) updateData.name = input.name;
      if (input.gender !== undefined) updateData.gender = input.gender;
      if (input.description !== undefined) updateData.description = input.description;

      const updated = await getService().updateProfile(targetUserId, updateData);
      return JSON.stringify({
        success: true,
        message: `Đã cập nhật thông tin hồ sơ thành công.`,
        data: updated,
      });
    } catch (err: any) {
      return JSON.stringify({ success: false, error: err.message });
    }
  },
  {
    name: 'update_user_profile',
    description: `Cập nhật thông tin hồ sơ (name, gender, description). CẤP 0 TUYỆT ĐỐI BỊ CẤM SỬ DỤNG. Cấp 1, 2 có thể sửa thông tin của mình. Chỉ Cấp 3 mới sửa được thông tin người khác.`,
    schema: z.object({
      caller_permission_level: z.number().describe('Cấp độ quyền hạn của người gọi (0, 1, 2, hoặc 3). Cấp 0 tuyệt đối bị từ chối.'),
      caller_user_id: z.string().optional().describe('User ID của người gọi'),
      target_user_id_or_username: z.string().optional().describe('User ID hoặc username mục tiêu (để trống nếu sửa chính mình)'),
      name: z.string().optional().describe('Tên mới'),
      gender: z.string().optional().describe('Giới tính mới (male, female, other)'),
      description: z.string().optional().describe('Mô tả mới'),
    }),
  }
);
