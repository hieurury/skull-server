import { Types } from 'mongoose';
import { WorkspacesService } from './workspaces.service';
const ids = [1, 2, 3, 4].map((i) => i.toString().padStart(24, '0'));
const actor = { userId: ids[0], accountId: ids[0], permission_level: 1 };
const query = (value: any) => ({
  exec: jest.fn().mockResolvedValue(value),
  lean() {
    return this;
  },
});
function setup(
  type: 'group' | 'personal' = 'group',
  role: 'owner' | 'admin' | 'member' | 'outsider' = 'owner',
) {
  const workspace = {
    _id: ids[3],
    type,
    ownerId: new Types.ObjectId(role === 'owner' ? ids[0] : ids[1]),
    members:
      role === 'admin' || role === 'member'
        ? [{ userId: new Types.ObjectId(ids[0]), role }]
        : [],
  };
  const model = {
    findById: jest.fn(() => query(workspace)),
    findOne: jest.fn(() => query(workspace)),
    findOneAndUpdate: jest.fn(() => query(workspace)),
    create: jest.fn().mockResolvedValue(workspace),
    find: jest.fn(() => query([])),
  };
  const users = { exists: jest.fn(() => query(true)) };
  return {
    model,
    users,
    workspace,
    service: new WorkspacesService(model as any, users as any),
  };
}
it('creates a group with authenticated ownership and strips forged membership', async () => {
  const t = setup();
  await t.service.create(actor, {
    name: 'Team',
    type: 'group',
    ownerId: ids[2],
    members: [{ userId: ids[2], role: 'admin' }],
  });
  expect(t.model.create.mock.calls[0][0].ownerId.toString()).toBe(actor.userId);
  expect(t.model.create.mock.calls[0][0].members).toBeUndefined();
});
it('creates personal workspace idempotently under a unique per-owner key', async () => {
  const t = setup('personal');
  await t.service.create(actor, { name: 'Mine', type: 'personal' });
  expect(
    (
      t.model.findOneAndUpdate.mock.calls[0] as any
    )[0].personalOwnerId.toString(),
  ).toBe(actor.userId);
  expect((t.model.findOneAndUpdate.mock.calls[0] as any)[2].upsert).toBe(true);
});
it('only lists workspaces owned by or containing the caller', async () => {
  const t = setup();
  await t.service.list(actor);
  const filter = (t.model.find.mock.calls[0] as any)[0];
  expect(filter.$or[0].ownerId.toString()).toBe(actor.userId);
  expect(filter.$or[1]['members.userId'].toString()).toBe(actor.userId);
});
it('allows members to read but not manage the group', async () => {
  const t = setup('group', 'member');
  await expect(t.service.requireMember(actor, ids[3])).resolves.toBe(
    t.workspace,
  );
  await expect(
    t.service.setMember(actor, ids[3], { userId: ids[2], role: 'admin' }),
  ).rejects.toThrow('denied');
  expect(t.model.findOneAndUpdate).not.toHaveBeenCalled();
});
it('blocks outsiders including system administrators', async () => {
  const t = setup('group', 'outsider');
  await expect(
    t.service.requireMember({ ...actor, permission_level: 3 }, ids[3]),
  ).rejects.toThrow('denied');
});
it('never grants access to a personal workspace through a membership entry', async () => {
  const t = setup('personal', 'admin');
  await expect(t.service.requireMember(actor, ids[3])).rejects.toThrow(
    'denied',
  );
});
it('allows an admin to manage members with authority retained in the write filter', async () => {
  const t = setup('group', 'admin');
  await t.service.setMember(actor, ids[3], { userId: ids[2], role: 'member' });
  const filter = (t.model.findOneAndUpdate.mock.calls[0] as any)[0];
  expect(filter.$or[1].members.$elemMatch.role).toBe('admin');
});
it('protects the owner from removal or demotion and forbids role escalation to owner', async () => {
  const t = setup();
  await expect(
    t.service.removeMember(actor, ids[3], actor.userId),
  ).rejects.toThrow('Owner');
  await expect(
    t.service.setMember(actor, ids[3], {
      userId: actor.userId,
      role: 'member',
    }),
  ).rejects.toThrow('Owner');
  await expect(
    t.service.setMember(actor, ids[3], { userId: ids[2], role: 'owner' }),
  ).rejects.toThrow();
});
it('cannot add members to personal workspace or create as a read-only user', async () => {
  const t = setup('personal');
  await expect(
    t.service.setMember(actor, ids[3], { userId: ids[2], role: 'member' }),
  ).rejects.toThrow('Personal');
  await expect(
    t.service.create(
      { ...actor, permission_level: 0 },
      { type: 'group', name: 'No' },
    ),
  ).rejects.toThrow();
});
it('validates target existence before adding a member', async () => {
  const t = setup();
  t.users.exists.mockReturnValue(query(null));
  await expect(
    t.service.setMember(actor, ids[3], { userId: ids[2], role: 'member' }),
  ).rejects.toThrow('User not found');
  expect(t.model.findOneAndUpdate).not.toHaveBeenCalled();
});

it('targets only the intended membership when an admin updates another member', async () => {
  const t = setup('group', 'admin');
  await t.service.setMember(actor, ids[3], { userId: ids[2], role: 'admin' });
  const [, update, options] = t.model.findOneAndUpdate.mock.calls[0] as any;
  expect(update.$set).toEqual({ 'members.$[target].role': 'admin' });
  expect(options.arrayFilters[0]['target.userId'].toString()).toBe(ids[2]);
});
