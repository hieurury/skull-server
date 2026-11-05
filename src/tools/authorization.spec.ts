import { Types } from 'mongoose';
import {
  listAllUsersTool,
  getUserInfoTool,
  updateUserProfileTool,
} from './user-management.tools';
import { createTaskTool, listTasksTool } from './task-management.tools';
import { UsersService } from '../users/users.service';
import { TasksService } from '../tasks/tasks.service';
import { PlansService } from '../tasks/plans.service';
import { TasksController } from '../tasks/tasks.controller';
import { PlansController } from '../tasks/plans.controller';

const userId = '000000000000000000000001';
const otherId = '000000000000000000000002';
const taskId = '000000000000000000000003';
const planId = '000000000000000000000004';
const actor = { userId, accountId: 'account-a', permission_level: 1 };
const config = (level = 1) => ({
  configurable: { principal: { ...actor, permission_level: level } },
});
const query = (value: any) => ({ exec: jest.fn().mockResolvedValue(value) });
const parsed = async (result: Promise<any>) => JSON.parse(await result);
afterEach(() => {
  UsersService.instance = null;
  TasksService.instance = null;
  PlansService.instance = null;
  jest.restoreAllMocks();
});

it('ignores forged admin permission and fails closed without server context', async () => {
  const getAllUsers = jest.fn();
  UsersService.instance = { getAllUsers } as any;
  for (const cfg of [undefined, config(0), config(1)]) {
    const result = await parsed(
      listAllUsersTool.invoke({ caller_permission_level: 3 } as any, cfg),
    );
    expect(result.success).toBe(false);
  }
  expect(getAllUsers).not.toHaveBeenCalled();
});
it('allows a real administrator without asking the model for identity', async () => {
  const getAllUsers = jest.fn().mockResolvedValue([]);
  UsersService.instance = { getAllUsers } as any;
  expect((await parsed(listAllUsersTool.invoke({}, config(3)))).success).toBe(
    true,
  );
  expect(getAllUsers).toHaveBeenCalledTimes(1);
});
it('uses trusted identity for task reads even when the model supplies another user', async () => {
  const findAll = jest.fn().mockResolvedValue([]);
  TasksService.instance = { findAll } as any;
  await listTasksTool.invoke({ caller_user_id: otherId } as any, config());
  expect(findAll.mock.calls[0][0]).toEqual(actor);
});
it('blocks level-zero task writes even if permission is omitted or forged', async () => {
  const createTask = jest.fn();
  TasksService.instance = { createTask } as any;
  const result = await parsed(
    createTaskTool.invoke(
      { title: 'test', caller_permission_level: 3 } as any,
      config(0),
    ),
  );
  expect(result.success).toBe(false);
  expect(createTask).not.toHaveBeenCalled();
});
it('gets the authenticated profile instead of a forged account ID', async () => {
  const getUserAndCheckReset = jest.fn().mockResolvedValue({});
  UsersService.instance = { getUserAndCheckReset } as any;
  await getUserInfoTool.invoke(
    { caller_account_id: 'victim' } as any,
    config(),
  );
  expect(getUserAndCheckReset).toHaveBeenCalledWith(actor.accountId);
});
it('blocks non-admin profile edits targeting another user', async () => {
  const updateProfile = jest.fn();
  UsersService.instance = { updateProfile } as any;
  const result = await parsed(
    updateUserProfileTool.invoke(
      { target_user_id_or_username: otherId, name: 'forged' },
      config(),
    ),
  );
  expect(result.success).toBe(false);
  expect(updateProfile).not.toHaveBeenCalled();
});
it('does not expose caller identity or permission as tool arguments', () => {
  for (const tool of [
    listAllUsersTool,
    getUserInfoTool,
    createTaskTool,
    listTasksTool,
  ]) {
    expect(
      Object.keys((tool.schema as any).shape).some((k) =>
        k.startsWith('caller_'),
      ),
    ).toBe(false);
  }
});

it('enforces level-zero write restrictions through REST as well as tools', async () => {
  const tasks = new TasksService({} as any, {} as any);
  const plans = new PlansService({} as any, {} as any);
  const request = {
    user: { ...actor, sub: actor.accountId, permission_level: 0 },
  };
  await expect(
    new TasksController(tasks).create(request, { title: 'no' }),
  ).rejects.toThrow('Insufficient permission');
  await expect(
    new PlansController(plans).create(request, { title: 'no' }),
  ).rejects.toThrow('Insufficient permission');
});
it('rejects cross-user task reads, edits and deletes', async () => {
  const model = {
    findById: jest.fn(() => query({ userId: new Types.ObjectId(otherId) })),
    deleteOne: jest.fn(),
    findOneAndUpdate: jest.fn(),
  };
  const tasks = new TasksService(model as any, {} as any);
  await expect(tasks.findOne(actor, taskId)).rejects.toThrow('quyền');
  await expect(
    tasks.update(actor, taskId, { title: 'forged' }),
  ).rejects.toThrow('quyền');
  await expect(tasks.remove(actor, taskId)).rejects.toThrow('quyền');
  expect(model.deleteOne).not.toHaveBeenCalled();
  expect(model.findOneAndUpdate).not.toHaveBeenCalled();
});
it('rejects linking a task to another users plan before writing', async () => {
  const model = {
    findById: jest.fn(() => query({ userId: new Types.ObjectId(userId) })),
    findOneAndUpdate: jest.fn(),
  };
  const plans = { findOne: jest.fn(() => query(null)) };
  const tasks = new TasksService(model as any, plans as any);
  await expect(tasks.update(actor, taskId, { planId })).rejects.toThrow(
    'another user',
  );
  expect(model.findOneAndUpdate).not.toHaveBeenCalled();
});
it('strips ownership and operator injection from update payloads', async () => {
  const original = {
    _id: new Types.ObjectId(taskId),
    userId: new Types.ObjectId(userId),
  };
  const model = {
    findById: jest.fn(() => query(original)),
    findOneAndUpdate: jest.fn(() => query(original)),
  };
  const tasks = new TasksService(model as any, {} as any);
  await tasks.update(actor, taskId, {
    title: 'valid',
    userId: otherId,
    $unset: { userId: 1 },
  } as any);
  const [filter, update] = model.findOneAndUpdate.mock.calls[0] as any;
  expect(filter.userId.toString()).toBe(userId);
  expect(update.$set).toEqual({ title: 'valid' });
});
it('rejects cross-user tasks in plan creation and update before saving', async () => {
  const planModel = jest.fn();
  const taskModel = { countDocuments: jest.fn(() => query(0)) };
  const plans = new PlansService(planModel as any, taskModel as any);
  await expect(
    plans.createPlan(actor, { title: 'test', items: [{ taskId }] }),
  ).rejects.toThrow('another user');
  await expect(
    plans.update(actor, planId, { items: [{ taskId }] }),
  ).rejects.toThrow('another user');
  expect(planModel).not.toHaveBeenCalled();
});
it('filters legacy cross-user references when reading plan details', async () => {
  const plan = {
    userId: new Types.ObjectId(userId),
    items: [{ taskId: new Types.ObjectId(taskId), status: 'pending' }],
  };
  const planModel = { findById: () => ({ lean: () => query(plan) }) };
  const taskModel = {
    find: jest.fn((filter: any) => ({
      lean: () =>
        query(
          filter.userId?.toString() === userId
            ? []
            : [{ _id: new Types.ObjectId(taskId), title: 'private' }],
        ),
    })),
  };
  const plans = new PlansService(planModel as any, taskModel as any);
  const result = await plans.findOne(actor, planId);
  expect(result.items[0].task).toBeNull();
});
it('rejects malformed IDs, empty titles and duplicate plan task references', async () => {
  const plans = new PlansService({} as any, {} as any);
  await expect(plans.createPlan(actor, { title: ' ' })).rejects.toThrow(
    'title',
  );
  await expect(
    plans.createPlan(actor, { title: 'test', items: [{ taskId: 'bad' }] }),
  ).rejects.toThrow('taskId');
  await expect(
    plans.createPlan(actor, { title: 'test', items: [{ taskId }, { taskId }] }),
  ).rejects.toThrow('Duplicate');
});
