import { Principal, requireAccess } from '../auth/execution-context';
import {
  validate,
  taskInput,
  taskUpdate,
  planInput,
  planUpdate,
  planWithTasks,
} from './input-validation';
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Plan, PlanItem } from './schemas/plan.schema';
import { Task } from './schemas/task.schema';
import { CreatePlanDto } from './dto/create-plan.dto';
import { UpdatePlanDto } from './dto/update-plan.dto';

@Injectable()
export class PlansService {
  public static instance: PlansService | null = null;

  constructor(
    @InjectModel(Plan.name) public readonly planModel: Model<Plan>,
    @InjectModel(Task.name) public readonly taskModel: Model<Task>,
  ) {
    PlansService.instance = this;
  }

  private async assertOwnedTasks(
    userId: string,
    items: { taskId: string }[] = [],
  ) {
    const ids = items.map((item) => item.taskId);
    if (new Set(ids).size !== ids.length)
      throw new BadRequestException('Duplicate task IDs');
    if (!ids.length) return;
    const count = await this.taskModel
      .countDocuments({ _id: { $in: ids }, userId: new Types.ObjectId(userId) })
      .exec();
    if (count !== ids.length)
      throw new ForbiddenException(
        'Task does not exist or belongs to another user',
      );
  }

  /**
   * Tạo một Kế hoạch (Plan) mới
   */
  async createPlan(actor: Principal, dto: CreatePlanDto): Promise<Plan> {
    requireAccess(actor, 1);
    const userId = actor.userId;
    dto = validate(planInput, dto);
    await this.assertOwnedTasks(userId, dto.items);
    const userObjectId = new Types.ObjectId(userId);

    const formattedItems: PlanItem[] = [];
    if (dto.items && dto.items.length > 0) {
      for (let i = 0; i < dto.items.length; i++) {
        const item = dto.items[i];
        if (Types.ObjectId.isValid(item.taskId)) {
          formattedItems.push({
            taskId: new Types.ObjectId(item.taskId),
            order: item.order !== undefined ? item.order : i + 1,
            status: item.status || 'pending',
            note: item.note || '',
          });
        }
      }
    }

    const plan = new this.planModel({
      ...dto,
      userId: userObjectId,
      items: formattedItems,
      startDate: dto.startDate ? new Date(dto.startDate) : null,
      targetDate: dto.targetDate ? new Date(dto.targetDate) : null,
    });

    const savedPlan = await plan.save();

    // Cập nhật planId cho các task liên kết
    if (formattedItems.length > 0) {
      const taskIds = formattedItems.map((it) => it.taskId);
      await this.taskModel.updateMany(
        { _id: { $in: taskIds }, userId: userObjectId },
        { $set: { planId: savedPlan._id } },
      );
    }

    return savedPlan;
  }

  /**
   * Tạo Kế hoạch cùng toàn bộ danh sách Task con cùng lúc
   */
  async createPlanWithTasks(
    actor: Principal,
    dto: {
      title: string;
      description?: string;
      startDate?: string | Date;
      targetDate?: string | Date;
      status?: 'active' | 'completed' | 'archived';
      tasks: Array<{
        title: string;
        description?: string;
        type?: 'work' | 'schedule';
        scheduledDate?: string | Date;
        startTime?: string;
        endTime?: string;
        priority?: 'low' | 'medium' | 'high' | 'urgent';
        location?: {
          name?: string;
          address?: string;
          latitude?: number;
          longitude?: number;
        };
        note?: string;
      }>;
    },
  ) {
    requireAccess(actor, 1);
    const userId = actor.userId;
    dto = validate(planWithTasks, dto);
    const userObjectId = new Types.ObjectId(userId);

    // 1. Tạo Plan trước
    const plan = new this.planModel({
      userId: userObjectId,
      title: dto.title.trim(),
      description: dto.description?.trim() || '',
      status: dto.status || 'active',
      startDate: dto.startDate ? new Date(dto.startDate) : null,
      targetDate: dto.targetDate ? new Date(dto.targetDate) : null,
      items: [],
    });

    const savedPlan = await plan.save();

    // 2. Tạo từng Task con và gán planId
    const planItems: Array<{
      taskId: Types.ObjectId;
      order: number;
      status: string;
      note: string;
    }> = [];
    const createdTasks: any[] = [];

    if (dto.tasks && dto.tasks.length > 0) {
      for (let i = 0; i < dto.tasks.length; i++) {
        const t = dto.tasks[i];
        const taskDoc = new this.taskModel({
          userId: userObjectId,
          planId: savedPlan._id,
          title: t.title.trim(),
          description: t.description?.trim() || '',
          type: t.type || 'work',
          status: 'pending',
          priority: t.priority || 'medium',
          scheduledDate: t.scheduledDate ? new Date(t.scheduledDate) : null,
          startTime: t.startTime || null,
          endTime: t.endTime || null,
          location: t.location || null,
        });

        const savedTask = await taskDoc.save();
        createdTasks.push(savedTask);

        planItems.push({
          taskId: savedTask._id as Types.ObjectId,
          order: i + 1,
          status: 'pending',
          note: t.note || '',
        });
      }

      savedPlan.items = planItems;
      await savedPlan.save();
    }

    return {
      plan: savedPlan,
      tasks: createdTasks,
      stats: {
        totalTasks: planItems.length,
        completedTasks: 0,
        progressPercentage: 0,
      },
    };
  }

  /**
   * Lấy danh sách Kế hoạch kèm theo tính toán tiến độ (% hoàn thành)
   */
  async findAll(
    actor: Principal,
    filter: { status?: string; search?: string } = {},
  ) {
    requireAccess(actor, 0);
    const userId = actor.userId;
    const userObjectId = new Types.ObjectId(userId);
    const query: any = { userId: userObjectId };

    if (filter.status) {
      query.status = filter.status;
    }

    if (filter.search) {
      const regex = new RegExp(filter.search.trim(), 'i');
      query.$or = [{ title: regex }, { description: regex }];
    }

    const plans = await this.planModel
      .find(query)
      .sort({ createdAt: -1 })
      .lean()
      .exec();

    // Tính toán thống kê cho từng plan
    return plans.map((plan: any) => {
      const totalTasks = plan.items?.length || 0;
      const completedTasks =
        plan.items?.filter((it: any) => it.status === 'completed').length || 0;
      const progressPercentage =
        totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

      return {
        ...plan,
        stats: {
          totalTasks,
          completedTasks,
          progressPercentage,
        },
      };
    });
  }

  /**
   * Lấy chi tiết Kế hoạch kèm populate Task chi tiết
   */
  async findOne(actor: Principal, planId: string) {
    requireAccess(actor, 0);
    const userId = actor.userId;
    if (!Types.ObjectId.isValid(planId)) {
      throw new NotFoundException('ID kế hoạch không hợp lệ.');
    }

    const plan = await this.planModel.findById(planId).lean().exec();
    if (!plan) {
      throw new NotFoundException('Không tìm thấy kế hoạch.');
    }

    if (plan.userId.toString() !== userId) {
      throw new ForbiddenException('Bạn không có quyền truy cập kế hoạch này.');
    }

    // Lấy thông tin chi tiết các task trong plan
    const taskIds = (plan.items || []).map((it) => it.taskId);
    const tasks = await this.taskModel
      .find({ _id: { $in: taskIds }, userId: new Types.ObjectId(userId) })
      .lean()
      .exec();
    const taskMap = new Map(tasks.map((t) => [t._id.toString(), t]));

    // Gắn thông tin task vào từng item theo thứ tự order
    const enrichedItems = (plan.items || [])
      .sort((a, b) => (a.order || 0) - (b.order || 0))
      .map((item) => {
        const taskDetail = taskMap.get(item.taskId.toString());
        return {
          ...item,
          task: taskDetail || null,
        };
      });

    const totalTasks = enrichedItems.length;
    const completedTasks = enrichedItems.filter(
      (it) => it.status === 'completed',
    ).length;
    const progressPercentage =
      totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

    return {
      ...plan,
      items: enrichedItems,
      stats: {
        totalTasks,
        completedTasks,
        progressPercentage,
      },
    };
  }

  /**
   * Cập nhật Kế hoạch
   */
  async update(
    actor: Principal,
    planId: string,
    dto: UpdatePlanDto,
  ): Promise<Plan> {
    requireAccess(actor, 1);
    const userId = actor.userId;
    dto = validate(planUpdate, dto);
    if (dto.items) await this.assertOwnedTasks(userId, dto.items);
    const existing = await this.planModel.findById(planId).exec();
    if (!existing) {
      throw new NotFoundException('Không tìm thấy kế hoạch.');
    }

    if (existing.userId.toString() !== userId) {
      throw new ForbiddenException(
        'Bạn không có quyền chỉnh sửa kế hoạch này.',
      );
    }

    const updatePayload: any = { ...dto };

    if (dto.startDate !== undefined) {
      updatePayload.startDate = dto.startDate ? new Date(dto.startDate) : null;
    }

    if (dto.targetDate !== undefined) {
      updatePayload.targetDate = dto.targetDate
        ? new Date(dto.targetDate)
        : null;
    }

    if (dto.items) {
      updatePayload.items = dto.items.map((item, idx) => ({
        taskId: new Types.ObjectId(item.taskId),
        order: item.order !== undefined ? item.order : idx + 1,
        status: item.status || 'pending',
        note: item.note || '',
      }));
    }

    const updated = await this.planModel
      .findOneAndUpdate(
        { _id: planId, userId: new Types.ObjectId(userId) },
        { $set: updatePayload },
        { returnDocument: 'after', runValidators: true },
      )
      .exec();

    return updated as Plan;
  }

  /**
   * Thêm một Task vào Kế hoạch
   */
  async addTaskToPlan(
    actor: Principal,
    planId: string,
    taskId: string,
    note?: string,
  ) {
    requireAccess(actor, 1);
    const userId = actor.userId;
    if (!Types.ObjectId.isValid(planId) || !Types.ObjectId.isValid(taskId)) {
      throw new BadRequestException('ID kế hoạch hoặc công việc không hợp lệ.');
    }

    const userObjectId = new Types.ObjectId(userId);
    const plan = await this.planModel
      .findOne({ _id: new Types.ObjectId(planId), userId: userObjectId })
      .exec();
    if (!plan) {
      throw new NotFoundException('Kế hoạch không tồn tại.');
    }

    const task = await this.taskModel
      .findOne({ _id: new Types.ObjectId(taskId), userId: userObjectId })
      .exec();
    if (!task) {
      throw new NotFoundException('Công việc không tồn tại.');
    }

    // Kiểm tra task đã có trong plan chưa
    const alreadyExists = plan.items.some(
      (it) => it.taskId.toString() === taskId,
    );
    if (!alreadyExists) {
      const order = plan.items.length + 1;
      plan.items.push({
        taskId: task._id as Types.ObjectId,
        order,
        status: task.status,
        note: note || task.description || '',
      });
      await plan.save();
    }

    // Gắn planId vào task
    task.planId = plan._id as Types.ObjectId;
    await task.save();

    return this.findOne(actor, planId);
  }

  /**
   * Gỡ một Task ra khỏi Kế hoạch
   */
  async removeTaskFromPlan(actor: Principal, planId: string, taskId: string) {
    requireAccess(actor, 1);
    const userId = actor.userId;
    const userObjectId = new Types.ObjectId(userId);
    const plan = await this.planModel
      .findOne({ _id: new Types.ObjectId(planId), userId: userObjectId })
      .exec();
    if (!plan) {
      throw new NotFoundException('Kế hoạch không tồn tại.');
    }

    plan.items = plan.items.filter((it) => it.taskId.toString() !== taskId);
    await plan.save();

    // Bỏ gán planId của task
    await this.taskModel.updateOne(
      {
        _id: new Types.ObjectId(taskId),
        userId: userObjectId,
        planId: plan._id,
      },
      { $set: { planId: null } },
    );

    return { message: 'Đã gỡ công việc khỏi kế hoạch thành công.' };
  }

  /**
   * Sắp xếp lại thứ tự các task trong Kế hoạch
   */
  async reorderTasks(
    actor: Principal,
    planId: string,
    newOrders: { taskId: string; order: number }[],
  ) {
    requireAccess(actor, 1);
    const userId = actor.userId;
    const userObjectId = new Types.ObjectId(userId);
    const plan = await this.planModel
      .findOne({ _id: new Types.ObjectId(planId), userId: userObjectId })
      .exec();
    if (!plan) {
      throw new NotFoundException('Kế hoạch không tồn tại.');
    }

    const orderMap = new Map(newOrders.map((o) => [o.taskId, o.order]));

    for (const item of plan.items) {
      const newOrder = orderMap.get(item.taskId.toString());
      if (newOrder !== undefined) {
        item.order = newOrder;
      }
    }

    await plan.save();
    return this.findOne(actor, planId);
  }

  /**
   * Xoá Kế hoạch (có thể chọn giữ lại hoặc xoá luôn các task con)
   */
  async remove(actor: Principal, planId: string, deleteTasks = false) {
    requireAccess(actor, 1);
    const userId = actor.userId;
    const userObjectId = new Types.ObjectId(userId);
    const plan = await this.planModel
      .findOne({ _id: new Types.ObjectId(planId), userId: userObjectId })
      .exec();
    if (!plan) {
      throw new NotFoundException('Kế hoạch không tồn tại.');
    }

    if (deleteTasks) {
      await this.taskModel
        .deleteMany({ planId: plan._id, userId: userObjectId })
        .exec();
    } else {
      await this.taskModel
        .updateMany(
          { planId: plan._id, userId: userObjectId },
          { $set: { planId: null } },
        )
        .exec();
    }

    await this.planModel.findByIdAndDelete(planId).exec();
    return { message: 'Đã xoá kế hoạch thành công.' };
  }
}
