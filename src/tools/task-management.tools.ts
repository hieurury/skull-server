import * as z from 'zod';
import { tool } from 'langchain/tools';
import { authorizedTool } from './authorized-tool';
import { TasksService } from '../tasks/tasks.service';
import { PlansService } from '../tasks/plans.service';

/**
 * Helpers lấy instance của TasksService và PlansService
 */
function getTasksService(): TasksService {
  if (!TasksService.instance) {
    throw new Error('Hệ thống dịch vụ Công việc chưa sẵn sàng.');
  }
  return TasksService.instance;
}

function getPlansService(): PlansService {
  if (!PlansService.instance) {
    throw new Error('Hệ thống dịch vụ Kế hoạch chưa sẵn sàng.');
  }
  return PlansService.instance;
}

/**
 * 1. Tool lấy danh sách công việc & lịch trình của người dùng
 */
export const listTasksTool = authorizedTool(
  async (input, actor) => {
    if (!actor.userId) {
      return JSON.stringify({
        success: false,
        error: 'Không xác định được danh tính người dùng.',
      });
    }

    try {
      const tasks = await getTasksService().findAll(actor, {
        type: input.type,
        status: input.status,
        date: input.date,
        planId: input.plan_id,
        search: input.search,
      });

      return JSON.stringify({
        success: true,
        total: tasks.length,
        tasks: tasks.map((t) => ({
          id: t._id,
          title: t.title,
          description: t.description,
          type: t.type,
          status: t.status,
          priority: t.priority,
          scheduledDate: t.scheduledDate,
          startTime: t.startTime,
          endTime: t.endTime,
          completedDate: t.completedDate,
          location: t.location,
          planId: t.planId,
          reminders: t.reminders,
        })),
      });
    } catch (err: any) {
      return JSON.stringify({ success: false, error: err.message });
    }
  },
  {
    name: 'list_tasks',
    description: `Lấy danh sách công việc (work) hoặc lịch trình (schedule) của người dùng hiện tại. Hỗ trợ lọc theo loại (type), trạng thái (status), ngày thực hiện (date YYYY-MM-DD), kế hoạch (plan_id), hoặc từ khoá tìm kiếm (search).`,
    schema: z.object({
      type: z
        .enum(['work', 'schedule'])
        .optional()
        .describe('Lọc theo loại: work (công việc) hoặc schedule (lịch trình)'),
      status: z
        .enum(['pending', 'in_progress', 'completed', 'skipped'])
        .optional()
        .describe('Lọc theo trạng thái'),
      date: z
        .string()
        .optional()
        .describe('Lọc theo ngày thực hiện (định dạng YYYY-MM-DD)'),
      plan_id: z.string().optional().describe('Lọc theo ID của Kế hoạch'),
      search: z
        .string()
        .optional()
        .describe('Từ khoá tìm kiếm theo tên hoặc mô tả'),
    }),
  },
);

/**
 * 2. Tool tạo mới một công việc hoặc lịch trình
 */
export const createTaskTool = authorizedTool(
  async (input, actor) => {
    if (!actor.userId) {
      return JSON.stringify({
        success: false,
        error: 'Không xác định được danh tính người dùng.',
      });
    }

    const callerLevel =
      actor.permission_level !== undefined
        ? Number(actor.permission_level)
        : undefined;
    if (callerLevel === 0) {
      return JSON.stringify({
        success: false,
        error:
          'TỪ CHỐI TRUY CẬP: Tài khoản Cấp 0 không có quyền tạo công việc/lịch trình trong hệ thống. Bạn cần được nâng cấp quyền hạn tối thiểu lên Cấp 1.',
      });
    }

    try {
      const task = await getTasksService().createTask(actor, {
        title: input.title,
        description: input.description,
        type: input.type || 'work',
        status: input.status || 'pending',
        priority: input.priority || 'medium',
        scheduledDate: input.scheduled_date,
        startTime: input.start_time,
        endTime: input.end_time,
        location: input.location,
        planId: input.plan_id,
        reminders: input.reminders,
      });

      return JSON.stringify({
        success: true,
        message: `Đã tạo ${input.type === 'schedule' ? 'lịch trình' : 'công việc'} "${task.title}" thành công.`,
        task: {
          id: task._id,
          title: task.title,
          type: task.type,
          status: task.status,
          priority: task.priority,
          scheduledDate: task.scheduledDate,
          startTime: task.startTime,
          endTime: task.endTime,
          location: task.location,
        },
      });
    } catch (err: any) {
      return JSON.stringify({ success: false, error: err.message });
    }
  },
  {
    name: 'create_task',
    minimumLevel: 1,
    description: `Tạo mới một công việc (work) hoặc lịch trình (schedule) cho người dùng. Có thể kèm giờ giấc, ngày tháng, mức độ ưu tiên, địa điểm toạ độ bản đồ, nhắc nhở. Yêu cầu permission_level >= 1.`,
    schema: z.object({
      title: z
        .string()
        .describe('Tên công việc hoặc lịch trình (ngắn gọn, rõ ràng)'),
      description: z
        .string()
        .optional()
        .describe('Mô tả chi tiết nội dung công việc'),
      type: z
        .enum(['work', 'schedule'])
        .optional()
        .describe(
          'Loại: work (công việc cần làm) hoặc schedule (lịch trình/sự kiện hẹn giờ)',
        ),
      status: z
        .enum(['pending', 'in_progress', 'completed', 'skipped'])
        .optional()
        .describe('Trạng thái khởi tạo (mặc định: pending)'),
      priority: z
        .enum(['low', 'medium', 'high', 'urgent'])
        .optional()
        .describe('Mức độ ưu tiên'),
      scheduled_date: z
        .string()
        .optional()
        .describe('Ngày thực hiện (YYYY-MM-DD)'),
      start_time: z
        .string()
        .optional()
        .describe('Giờ bắt đầu (ví dụ: "09:00", "14:30")'),
      end_time: z
        .string()
        .optional()
        .describe('Giờ kết thúc (ví dụ: "10:30", "17:00")'),
      location: z
        .object({
          name: z
            .string()
            .optional()
            .describe('Tên địa điểm (ví dụ: Landmark 81, Quán cafe ABC)'),
          address: z.string().optional().describe('Địa chỉ chi tiết'),
          latitude: z
            .number()
            .optional()
            .describe('Vĩ độ (Latitude) cho bản đồ'),
          longitude: z
            .number()
            .optional()
            .describe('Kinh độ (Longitude) cho bản đồ'),
        })
        .optional()
        .describe('Thông tin địa điểm và toạ độ bản đồ'),
      plan_id: z
        .string()
        .optional()
        .describe('ID kế hoạch cần gắn vào (nếu có)'),
      reminders: z
        .array(z.number())
        .optional()
        .describe('Số phút nhắc nhở trước, ví dụ: [15, 60]'),
    }),
  },
);

/**
 * 3. Tool cập nhật công việc hoặc lịch trình
 */
export const updateTaskTool = authorizedTool(
  async (input, actor) => {
    if (!actor.userId) {
      return JSON.stringify({
        success: false,
        error: 'Không xác định được danh tính người dùng.',
      });
    }

    const callerLevel =
      actor.permission_level !== undefined
        ? Number(actor.permission_level)
        : undefined;
    if (callerLevel === 0) {
      return JSON.stringify({
        success: false,
        error:
          'TỪ CHỐI TRUY CẬP: Tài khoản Cấp 0 không có quyền chỉnh sửa công việc/lịch trình trong hệ thống.',
      });
    }

    try {
      const updateData: any = {};
      if (input.title !== undefined) updateData.title = input.title;
      if (input.description !== undefined)
        updateData.description = input.description;
      if (input.type !== undefined) updateData.type = input.type;
      if (input.status !== undefined) updateData.status = input.status;
      if (input.priority !== undefined) updateData.priority = input.priority;
      if (input.scheduled_date !== undefined)
        updateData.scheduledDate = input.scheduled_date;
      if (input.start_time !== undefined)
        updateData.startTime = input.start_time;
      if (input.end_time !== undefined) updateData.endTime = input.end_time;
      if (input.location !== undefined) updateData.location = input.location;
      if (input.plan_id !== undefined) updateData.planId = input.plan_id;

      const updated = await getTasksService().update(
        actor,
        input.task_id,
        updateData,
      );

      return JSON.stringify({
        success: true,
        message: `Đã cập nhật công việc "${updated.title}" thành công.`,
        task: {
          id: updated._id,
          title: updated.title,
          status: updated.status,
          scheduledDate: updated.scheduledDate,
          startTime: updated.startTime,
          endTime: updated.endTime,
        },
      });
    } catch (err: any) {
      return JSON.stringify({ success: false, error: err.message });
    }
  },
  {
    name: 'update_task',
    minimumLevel: 1,
    description: `Cập nhật thông tin công việc hoặc lịch trình (đổi trạng thái sang completed/in_progress/skipped, đổi giờ, dời ngày, đổi tên, sửa địa điểm). Yêu cầu permission_level >= 1.`,
    schema: z.object({
      task_id: z.string().describe('ID của công việc/lịch trình cần cập nhật'),
      title: z.string().optional().describe('Tên mới'),
      description: z.string().optional().describe('Mô tả mới'),
      type: z
        .enum(['work', 'schedule'])
        .optional()
        .describe('Loại công việc/lịch trình'),
      status: z
        .enum(['pending', 'in_progress', 'completed', 'skipped'])
        .optional()
        .describe('Trạng thái mới'),
      priority: z
        .enum(['low', 'medium', 'high', 'urgent'])
        .optional()
        .describe('Độ ưu tiên mới'),
      scheduled_date: z
        .string()
        .optional()
        .describe('Ngày thực hiện mới (YYYY-MM-DD)'),
      start_time: z.string().optional().describe('Giờ bắt đầu mới'),
      end_time: z.string().optional().describe('Giờ kết thúc mới'),
      location: z
        .object({
          name: z.string().optional(),
          address: z.string().optional(),
          latitude: z.number().optional(),
          longitude: z.number().optional(),
        })
        .optional()
        .describe('Địa điểm mới'),
      plan_id: z
        .string()
        .optional()
        .describe('ID kế hoạch mới (hoặc null nếu gỡ khỏi kế hoạch)'),
    }),
  },
);

/**
 * 4. Tool xoá công việc hoặc lịch trình
 */
export const deleteTaskTool = authorizedTool(
  async (input, actor) => {
    if (!actor.userId) {
      return JSON.stringify({
        success: false,
        error: 'Không xác định được danh tính người dùng.',
      });
    }

    const callerLevel =
      actor.permission_level !== undefined
        ? Number(actor.permission_level)
        : undefined;
    if (callerLevel === 0) {
      return JSON.stringify({
        success: false,
        error:
          'TỪ CHỐI TRUY CẬP: Tài khoản Cấp 0 không có quyền xoá công việc/lịch trình trong hệ thống.',
      });
    }

    try {
      const res = await getTasksService().remove(actor, input.task_id);
      return JSON.stringify({ success: true, message: res.message });
    } catch (err: any) {
      return JSON.stringify({ success: false, error: err.message });
    }
  },
  {
    name: 'delete_task',
    minimumLevel: 1,
    description: `Xoá một công việc hoặc lịch trình của người dùng. Yêu cầu permission_level >= 1.`,
    schema: z.object({
      task_id: z.string().describe('ID của công việc/lịch trình cần xoá'),
    }),
  },
);

/**
 * 5. Tool xem danh sách Kế hoạch (Plans)
 */
export const listPlansTool = authorizedTool(
  async (input, actor) => {
    if (!actor.userId) {
      return JSON.stringify({
        success: false,
        error: 'Không xác định được danh tính người dùng.',
      });
    }

    try {
      const plans = await getPlansService().findAll(actor, {
        status: input.status,
        search: input.search,
      });

      return JSON.stringify({
        success: true,
        total: plans.length,
        plans: plans.map((p) => ({
          id: p._id,
          title: p.title,
          description: p.description,
          status: p.status,
          startDate: p.startDate,
          targetDate: p.targetDate,
          stats: p.stats,
        })),
      });
    } catch (err: any) {
      return JSON.stringify({ success: false, error: err.message });
    }
  },
  {
    name: 'list_plans',
    description: `Lấy danh sách các Kế hoạch (Plans) của người dùng kèm thống kê tiến độ (% hoàn thành).`,
    schema: z.object({
      status: z
        .enum(['active', 'completed', 'archived'])
        .optional()
        .describe('Lọc theo trạng thái kế hoạch'),
      search: z
        .string()
        .optional()
        .describe('Từ khoá tìm kiếm theo tên hoặc mô tả kế hoạch'),
    }),
  },
);

/**
 * 6. Tool xem chi tiết một Kế hoạch (kèm các task bên trong)
 */
export const getPlanDetailTool = authorizedTool(
  async (input, actor) => {
    if (!actor.userId) {
      return JSON.stringify({
        success: false,
        error: 'Không xác định được danh tính người dùng.',
      });
    }

    try {
      const plan = await getPlansService().findOne(actor, input.plan_id);
      return JSON.stringify({ success: true, plan });
    } catch (err: any) {
      return JSON.stringify({ success: false, error: err.message });
    }
  },
  {
    name: 'get_plan_detail',
    description: `Xem chi tiết một Kế hoạch (Plan) kèm theo danh sách toàn bộ công việc và tiến độ từng bước.`,
    schema: z.object({
      plan_id: z.string().describe('ID của Kế hoạch cần xem chi tiết'),
    }),
  },
);

/**
 * 7. Tool tạo Kế hoạch mới
 */
export const createPlanTool = authorizedTool(
  async (input, actor) => {
    if (!actor.userId) {
      return JSON.stringify({
        success: false,
        error: 'Không xác định được danh tính người dùng.',
      });
    }

    const callerLevel =
      actor.permission_level !== undefined
        ? Number(actor.permission_level)
        : undefined;
    if (callerLevel === 0) {
      return JSON.stringify({
        success: false,
        error:
          'TỪ CHỐI TRUY CẬP: Tài khoản Cấp 0 không có quyền tạo Kế hoạch trong hệ thống.',
      });
    }

    try {
      const plan = await getPlansService().createPlan(actor, {
        title: input.title,
        description: input.description,
        status: input.status || 'active',
        startDate: input.start_date,
        targetDate: input.target_date,
        items: input.items,
      });

      return JSON.stringify({
        success: true,
        message: `Đã tạo kế hoạch "${plan.title}" thành công.`,
        planId: plan._id,
      });
    } catch (err: any) {
      return JSON.stringify({ success: false, error: err.message });
    }
  },
  {
    name: 'create_plan',
    minimumLevel: 1,
    description: `Tạo một Kế hoạch (Plan) mới để quản lý chuỗi công việc và mục tiêu dài hạn. Yêu cầu permission_level >= 1.`,
    schema: z.object({
      title: z.string().describe('Tên kế hoạch'),
      description: z
        .string()
        .optional()
        .describe('Mô tả mục tiêu của kế hoạch'),
      status: z
        .enum(['active', 'completed', 'archived'])
        .optional()
        .describe('Trạng thái kế hoạch'),
      start_date: z.string().optional().describe('Ngày bắt đầu (YYYY-MM-DD)'),
      target_date: z
        .string()
        .optional()
        .describe('Ngày mục tiêu hoàn thành (YYYY-MM-DD)'),
      items: z
        .array(
          z.object({
            taskId: z
              .string()
              .describe('ID của công việc cần đưa vào kế hoạch'),
            order: z
              .number()
              .optional()
              .describe('Thứ tự thực hiện (1, 2, 3...)'),
            note: z.string().optional().describe('Ghi chú cho bước này'),
          }),
        )
        .optional()
        .describe('Danh sách các công việc ban đầu trong kế hoạch'),
    }),
  },
);

/**
 * 8. Tool thêm công việc vào Kế hoạch
 */
export const addTaskToPlanTool = authorizedTool(
  async (input, actor) => {
    if (!actor.userId) {
      return JSON.stringify({
        success: false,
        error: 'Không xác định được danh tính người dùng.',
      });
    }

    const callerLevel =
      actor.permission_level !== undefined
        ? Number(actor.permission_level)
        : undefined;
    if (callerLevel === 0) {
      return JSON.stringify({
        success: false,
        error:
          'TỪ CHỐI TRUY CẬP: Tài khoản Cấp 0 không có quyền chỉnh sửa Kế hoạch.',
      });
    }

    try {
      const plan = await getPlansService().addTaskToPlan(
        actor,
        input.plan_id,
        input.task_id,
        input.note,
      );

      return JSON.stringify({
        success: true,
        message: `Đã thêm công việc vào kế hoạch "${plan.title}" thành công.`,
        planStats: plan.stats,
      });
    } catch (err: any) {
      return JSON.stringify({ success: false, error: err.message });
    }
  },
  {
    name: 'add_task_to_plan',
    minimumLevel: 1,
    description: `Thêm một công việc hiện có vào Kế hoạch. Yêu cầu permission_level >= 1.`,
    schema: z.object({
      plan_id: z.string().describe('ID Kế hoạch'),
      task_id: z.string().describe('ID Công việc cần thêm'),
      note: z
        .string()
        .optional()
        .describe('Ghi chú vai trò công việc trong kế hoạch'),
    }),
  },
);

/**
 * 9. Tool xoá Kế hoạch
 */
export const deletePlanTool = authorizedTool(
  async (input, actor) => {
    if (!actor.userId) {
      return JSON.stringify({
        success: false,
        error: 'Không xác định được danh tính người dùng.',
      });
    }

    const callerLevel =
      actor.permission_level !== undefined
        ? Number(actor.permission_level)
        : undefined;
    if (callerLevel === 0) {
      return JSON.stringify({
        success: false,
        error: 'TỪ CHỐI TRUY CẬP: Tài khoản Cấp 0 không có quyền xoá Kế hoạch.',
      });
    }

    try {
      const res = await getPlansService().remove(
        actor,
        input.plan_id,
        input.delete_tasks === true,
      );
      return JSON.stringify({ success: true, message: res.message });
    } catch (err: any) {
      return JSON.stringify({ success: false, error: err.message });
    }
  },
  {
    name: 'delete_plan',
    minimumLevel: 1,
    description: `Xoá một Kế hoạch (Plan). Có thể chọn xoá luôn các công việc thuộc kế hoạch hoặc giữ lại chúng dưới dạng công việc độc lập. Yêu cầu permission_level >= 1.`,
    schema: z.object({
      plan_id: z.string().describe('ID Kế hoạch cần xoá'),
      delete_tasks: z
        .boolean()
        .optional()
        .describe(
          'true để xoá luôn các task con, false (mặc định) để giữ lại task',
        ),
    }),
  },
);

/**
 * 10. Tool tạo Kế hoạch cùng toàn bộ danh sách Task con cùng lúc
 */
export const createPlanWithTasksTool = authorizedTool(
  async (input, actor) => {
    if (!actor.userId) {
      return JSON.stringify({
        success: false,
        error: 'Không xác định được danh tính người dùng.',
      });
    }

    const callerLevel =
      actor.permission_level !== undefined
        ? Number(actor.permission_level)
        : undefined;
    if (callerLevel === 0) {
      return JSON.stringify({
        success: false,
        error:
          'TỪ CHỐI TRUY CẬP: Tài khoản Cấp 0 không có quyền tạo Kế hoạch hay Công việc trong hệ thống.',
      });
    }

    try {
      const result = await getPlansService().createPlanWithTasks(actor, {
        title: input.title,
        description: input.description,
        startDate: input.start_date,
        targetDate: input.target_date,
        status: input.status,
        tasks: input.tasks,
      });

      return JSON.stringify({
        success: true,
        message: `Đã tạo kế hoạch "${result.plan.title}" cùng ${result.tasks.length} công việc/mục con thành công.`,
        planId: result.plan._id,
        tasksCount: result.tasks.length,
        tasks: result.tasks.map((t) => ({
          id: t._id,
          title: t.title,
          status: t.status,
        })),
      });
    } catch (err: any) {
      return JSON.stringify({ success: false, error: err.message });
    }
  },
  {
    name: 'create_plan_with_tasks',
    minimumLevel: 1,
    description: `Tạo một Kế hoạch (Plan) kèm theo danh sách nhiều Công việc (Tasks) hoặc Lịch trình con cùng một lúc. Yêu cầu permission_level >= 1.`,
    schema: z.object({
      title: z
        .string()
        .describe(
          'Tên kế hoạch tổng thể (ví dụ: "Kế hoạch Mua sắm nhu yếu phẩm", "Lịch trình công tác Hà Nội")',
        ),
      description: z
        .string()
        .optional()
        .describe('Mô tả mục tiêu tổng quan của kế hoạch'),
      start_date: z.string().optional().describe('Ngày bắt đầu (YYYY-MM-DD)'),
      target_date: z
        .string()
        .optional()
        .describe('Ngày mục tiêu hoàn thành (YYYY-MM-DD)'),
      status: z
        .enum(['active', 'completed', 'archived'])
        .optional()
        .describe('Trạng thái kế hoạch (mặc định: active)'),
      tasks: z
        .array(
          z.object({
            title: z
              .string()
              .describe(
                'Tên công việc hoặc mục cần làm (ví dụ: "Mua khăn giấy", "Mua gạo 5kg", "Họp triển khai dự án")',
              ),
            description: z
              .string()
              .optional()
              .describe('Chi tiết nội dung cho mục này'),
            type: z
              .enum(['work', 'schedule'])
              .optional()
              .describe(
                'Loại: work (việc cần làm) hoặc schedule (lịch trình có giờ)',
              ),
            scheduled_date: z
              .string()
              .optional()
              .describe('Ngày thực hiện (YYYY-MM-DD)'),
            start_time: z
              .string()
              .optional()
              .describe('Giờ bắt đầu (nếu có, ví dụ: "09:00")'),
            end_time: z
              .string()
              .optional()
              .describe('Giờ kết thúc (nếu có, ví dụ: "10:30")'),
            priority: z
              .enum(['low', 'medium', 'high', 'urgent'])
              .optional()
              .describe('Độ ưu tiên'),
            location: z
              .object({
                name: z.string().optional(),
                address: z.string().optional(),
                latitude: z.number().optional(),
                longitude: z.number().optional(),
              })
              .optional()
              .describe('Địa điểm (nếu có)'),
            note: z
              .string()
              .optional()
              .describe('Ghi chú vai trò trong kế hoạch'),
          }),
        )
        .describe(
          'Danh sách toàn bộ các công việc/mục con cần tạo trong kế hoạch này',
        ),
    }),
  },
);

/**
 * 11. Tool lấy thời gian thực hiện tại
 */
export const getCurrentTimeTool = tool(
  async (input) => {
    try {
      const timeZone = input?.timezone || 'Asia/Ho_Chi_Minh';
      const now = new Date();

      const options: Intl.DateTimeFormatOptions = {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        weekday: 'long',
        hour12: false,
      };

      const formatter = new Intl.DateTimeFormat('vi-VN', options);
      const parts = formatter.formatToParts(now);
      const partMap: Record<string, string> = {};
      for (const p of parts) {
        partMap[p.type] = p.value;
      }

      const dayOfWeek = partMap['weekday'] || '';
      const day = partMap['day'] || '';
      const month = partMap['month'] || '';
      const year = partMap['year'] || '';
      const hour = partMap['hour'] || '';
      const minute = partMap['minute'] || '';
      const second = partMap['second'] || '';

      const dateStr = `${year}-${month}-${day}`;
      const timeStr = `${hour}:${minute}:${second}`;
      const shortTimeStr = `${hour}:${minute}`;
      const formatted = `${dayOfWeek}, ngày ${day}/${month}/${year}, ${timeStr} (${timeZone})`;

      return JSON.stringify({
        success: true,
        timestamp: now.getTime(),
        iso: now.toISOString(),
        date: dateStr, // YYYY-MM-DD
        time: shortTimeStr, // HH:mm
        fullTime: timeStr, // HH:mm:ss
        dayOfWeek, // Ví dụ: "Chủ Nhật"
        timezone: timeZone,
        formatted,
        note: 'Dùng date (YYYY-MM-DD) và time (HH:mm) này làm mốc chuẩn chính xác để tính toán "hôm nay", "ngày mai", "tuần tới", "sáng nay", "chiều nay" khi tạo lịch trình hoặc đối chiếu thời gian.',
      });
    } catch (err: any) {
      return JSON.stringify({ success: false, error: err.message });
    }
  },
  {
    name: 'get_current_time',
    description: `Lấy ngày giờ hiện tại chính xác theo thời gian thực (mặc định múi giờ Việt Nam Asia/Ho_Chi_Minh GMT+7). Dùng tool này mỗi khi cần biết "bây giờ là mấy giờ", "hôm nay là ngày mấy, thứ mấy", hoặc cần mốc thời gian chuẩn để tính ngày mai, tuần sau, giờ giấc sự kiện.`,
    schema: z.object({
      timezone: z
        .string()
        .optional()
        .describe('Múi giờ cần lấy (mặc định: "Asia/Ho_Chi_Minh")'),
    }),
  },
);
