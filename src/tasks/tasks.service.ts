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
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Task } from './schemas/task.schema';
import { Plan } from './schemas/plan.schema';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';

@Injectable()
export class TasksService {
  public static instance: TasksService | null = null;

  constructor(
    @InjectModel(Task.name) public readonly taskModel: Model<Task>,
    @InjectModel(Plan.name) public readonly planModel: Model<Plan>,
  ) {
    TasksService.instance = this;
  }

  /**
   * Tạo một Task hoặc Schedule mới
   */
  async createTask(actor: Principal, dto: CreateTaskDto): Promise<Task> {
    requireAccess(actor, 1);
    const userId = actor.userId;
    dto = validate(taskInput, dto);
    const userObjectId = new Types.ObjectId(userId);
    let planObjectId: Types.ObjectId | null = null;

    if (dto.planId && Types.ObjectId.isValid(dto.planId)) {
      planObjectId = new Types.ObjectId(dto.planId);
      // Kiểm tra plan có tồn tại và thuộc về user không
      const plan = await this.planModel
        .findOne({ _id: planObjectId, userId: userObjectId })
        .exec();
      if (!plan) {
        throw new NotFoundException(
          'Kế hoạch liên kết không tồn tại hoặc bạn không có quyền truy cập.',
        );
      }
    }

    const createdTask = new this.taskModel({
      ...dto,
      userId: userObjectId,
      planId: planObjectId,
      scheduledDate: dto.scheduledDate ? new Date(dto.scheduledDate) : null,
      completedDate: dto.completedDate ? new Date(dto.completedDate) : null,
    });

    const savedTask = await createdTask.save();

    // Nếu task có gắn planId, tự động bổ sung vào items của Plan
    if (planObjectId) {
      const plan = await this.planModel.findById(planObjectId).exec();
      if (plan) {
        const order = plan.items.length + 1;
        plan.items.push({
          taskId: savedTask._id as Types.ObjectId,
          order,
          status: savedTask.status,
          note: savedTask.description || '',
        });
        await plan.save();
      }
    }

    return savedTask;
  }

  /**
   * Lấy danh sách Task của User (hỗ trợ filter)
   */
  async findAll(
    actor: Principal,
    filter: {
      type?: string;
      status?: string;
      date?: string; // YYYY-MM-DD
      planId?: string;
      search?: string;
    } = {},
  ): Promise<Task[]> {
    requireAccess(actor, 0);
    const userId = actor.userId;
    const userObjectId = new Types.ObjectId(userId);
    const query: any = { userId: userObjectId };

    if (filter.type) {
      query.type = filter.type;
    }

    if (filter.status) {
      query.status = filter.status;
    }

    if (filter.planId) {
      if (Types.ObjectId.isValid(filter.planId)) {
        query.planId = new Types.ObjectId(filter.planId);
      }
    }

    if (filter.date) {
      const startOfDay = new Date(filter.date);
      startOfDay.setUTCHours(0, 0, 0, 0);

      const endOfDay = new Date(filter.date);
      endOfDay.setUTCHours(23, 59, 59, 999);

      query.scheduledDate = {
        $gte: startOfDay,
        $lte: endOfDay,
      };
    }

    if (filter.search) {
      const regex = new RegExp(filter.search.trim(), 'i');
      query.$or = [{ title: regex }, { description: regex }];
    }

    return this.taskModel
      .find(query)
      .sort({ scheduledDate: 1, startTime: 1, createdAt: -1 })
      .exec();
  }

  /**
   * Lấy chi tiết một Task
   */
  async findOne(actor: Principal, taskId: string): Promise<Task> {
    requireAccess(actor, 0);
    const userId = actor.userId;
    if (!Types.ObjectId.isValid(taskId)) {
      throw new NotFoundException('ID công việc không hợp lệ.');
    }

    const task = await this.taskModel.findById(taskId).exec();
    if (!task) {
      throw new NotFoundException('Không tìm thấy công việc.');
    }

    if (task.userId.toString() !== userId) {
      throw new ForbiddenException(
        'Bạn không có quyền truy cập công việc này.',
      );
    }

    return task;
  }

  /**
   * Cập nhật thông tin Task
   */
  async update(
    actor: Principal,
    taskId: string,
    dto: UpdateTaskDto,
  ): Promise<Task> {
    requireAccess(actor, 1);
    const userId = actor.userId;
    dto = validate(taskUpdate, dto);
    const task = await this.findOne(actor, taskId);

    const updatePayload: any = { ...dto };

    if (dto.scheduledDate !== undefined) {
      updatePayload.scheduledDate = dto.scheduledDate
        ? new Date(dto.scheduledDate)
        : null;
    }

    if (dto.completedDate !== undefined) {
      updatePayload.completedDate = dto.completedDate
        ? new Date(dto.completedDate)
        : null;
    } else if (dto.status === 'completed' && !task.completedDate) {
      updatePayload.completedDate = new Date();
    } else if (dto.status && dto.status !== 'completed') {
      updatePayload.completedDate = null;
    }

    if (dto.planId) {
      const ownedPlan = await this.planModel
        .findOne({ _id: dto.planId, userId: new Types.ObjectId(userId) })
        .exec();
      if (!ownedPlan)
        throw new ForbiddenException(
          'Plan does not exist or belongs to another user',
        );
    }
    if (dto.planId !== undefined) {
      updatePayload.planId =
        dto.planId && Types.ObjectId.isValid(dto.planId)
          ? new Types.ObjectId(dto.planId)
          : null;
    }

    const updatedTask = await this.taskModel
      .findOneAndUpdate(
        { _id: taskId, userId: new Types.ObjectId(userId) },
        { $set: updatePayload },
        { returnDocument: 'after', runValidators: true },
      )
      .exec();

    // Nếu task thuộc plan và status thay đổi, đồng bộ status trong plan.items
    if (updatedTask && updatedTask.planId && dto.status) {
      await this.planModel.updateOne(
        {
          _id: updatedTask.planId,
          userId: new Types.ObjectId(userId),
          'items.taskId': updatedTask._id,
        },
        { $set: { 'items.$.status': dto.status } },
      );
    }

    return updatedTask as Task;
  }

  /**
   * Xoá một Task
   */
  async remove(actor: Principal, taskId: string): Promise<{ message: string }> {
    requireAccess(actor, 1);
    const userId = actor.userId;
    const task = await this.findOne(actor, taskId);

    // Gỡ task khỏi plan.items nếu có
    if (task.planId) {
      await this.planModel.updateOne(
        { _id: task.planId, userId: new Types.ObjectId(userId) },
        { $pull: { items: { taskId: task._id } } },
      );
    }

    await this.taskModel
      .deleteOne({ _id: taskId, userId: new Types.ObjectId(userId) })
      .exec();
    return { message: 'Đã xoá công việc thành công.' };
  }
}
