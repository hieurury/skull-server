import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { z } from 'zod';
import { Principal, requireAccess } from '../auth/execution-context';
import { User } from '../users/schemas/user.schema';
import { objectId, validate } from '../tasks/input-validation';
import { Workspace } from './workspace.schema';

@Injectable()
export class WorkspacesService {
  constructor(
    @InjectModel(Workspace.name) private readonly workspaces: Model<Workspace>,
    @InjectModel(User.name) private readonly users: Model<User>,
  ) {}

  async create(actor: Principal, input: unknown) {
    requireAccess(actor, 1);
    const data = validate(
      z.object({
        type: z.enum(['personal', 'group']),
        name: z.string().trim().min(1).max(100),
      }),
      input,
    );
    const ownerId = new Types.ObjectId(actor.userId);
    if (data.type === 'group')
      return this.workspaces.create({ ...data, ownerId });
    try {
      return await this.workspaces
        .findOneAndUpdate(
          { personalOwnerId: ownerId },
          {
            $setOnInsert: {
              ...data,
              ownerId,
              personalOwnerId: ownerId,
              members: [],
            },
          },
          { upsert: true, returnDocument: 'after', runValidators: true },
        )
        .exec();
    } catch (error: any) {
      if (error.code !== 11000) throw error;
      return this.workspaces.findOne({ personalOwnerId: ownerId }).exec();
    }
  }
  async list(actor: Principal) {
    requireAccess(actor);
    const userId = new Types.ObjectId(actor.userId);
    return this.workspaces
      .find({
        $or: [{ ownerId: userId }, { type: 'group', 'members.userId': userId }],
      })
      .lean()
      .exec();
  }
  async requireMember(
    actor: Principal,
    workspaceId: string,
    management = false,
  ) {
    requireAccess(actor, management ? 1 : 0);
    validate(objectId, workspaceId);
    const workspace = await this.workspaces.findById(workspaceId).exec();
    if (!workspace) throw new NotFoundException('Workspace not found');
    if (workspace.ownerId.toString() === actor.userId) return workspace;
    const member =
      workspace.type === 'group'
        ? workspace.members.find((m) => m.userId.toString() === actor.userId)
        : undefined;
    if (!member || (management && member.role !== 'admin'))
      throw new ForbiddenException('Workspace access denied');
    return workspace;
  }
  private managementFilter(actor: Principal, workspaceId: string) {
    const userId = new Types.ObjectId(actor.userId);
    return {
      _id: workspaceId,
      type: 'group' as const,
      $or: [
        { ownerId: userId },
        { members: { $elemMatch: { userId, role: 'admin' as const } } },
      ],
    };
  }
  async setMember(actor: Principal, workspaceId: string, input: unknown) {
    const workspace = await this.requireMember(actor, workspaceId, true);
    if (workspace.type !== 'group')
      throw new BadRequestException('Personal workspaces cannot have members');
    const data = validate(
      z.object({ userId: objectId, role: z.enum(['admin', 'member']) }),
      input,
    );
    if (data.userId === workspace.ownerId.toString())
      throw new BadRequestException('Owner role cannot be changed');
    if (!(await this.users.exists({ _id: data.userId }).exec()))
      throw new NotFoundException('User not found');
    const userId = new Types.ObjectId(data.userId);
    const changed = await this.workspaces
      .findOneAndUpdate(
        {
          ...this.managementFilter(actor, workspaceId),
          'members.userId': userId,
        },
        {
          $set: { 'members.$[target].role': data.role },
        },
        {
          returnDocument: 'after',
          runValidators: true,
          arrayFilters: [{ 'target.userId': userId }],
        },
      )
      .exec();
    if (changed) return changed;
    const added = await this.workspaces
      .findOneAndUpdate(
        {
          ...this.managementFilter(actor, workspaceId),
          'members.userId': { $ne: userId },
          'members.49': { $exists: false },
        },
        {
          $push: { members: { userId, role: data.role } },
        },
        { returnDocument: 'after', runValidators: true },
      )
      .exec();
    if (!added)
      throw new ConflictException(
        'Membership changed or workspace member limit reached',
      );
    return added;
  }
  async removeMember(actor: Principal, workspaceId: string, userId: string) {
    const workspace = await this.requireMember(actor, workspaceId, true);
    if (workspace.type !== 'group')
      throw new BadRequestException('Personal workspaces cannot have members');
    validate(objectId, userId);
    if (userId === workspace.ownerId.toString())
      throw new BadRequestException('Owner cannot be removed');
    return this.workspaces
      .findOneAndUpdate(
        this.managementFilter(actor, workspaceId),
        { $pull: { members: { userId: new Types.ObjectId(userId) } } },
        { returnDocument: 'after' },
      )
      .exec();
  }
}
