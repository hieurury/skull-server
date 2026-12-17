import { AdminGuard } from './admin.guard';
import { AdminService } from './admin.service';
import {
  agentSettings,
  cacheAgentSettings,
  defaultSettings,
} from '../agents/base/runtime-settings';
import { managedAgentInput } from './admin-input';
import {
  passwordRecoveryTool,
  updateAgentSettingsTool,
} from '../tools/admin-console.tools';
const actor = {
  accountId: '507f1f77bcf86cd799439011',
  userId: 'qa',
  permission_level: 3,
};
it('allows exactly level 3, denies missing identity and every lower level', () => {
  const guard = new AdminGuard();
  for (const level of [undefined, 0, 1, 2, 4, '3'])
    expect(() =>
      guard.canActivate({
        switchToHttp: () => ({
          getRequest: () => ({ user: { permission_level: level } }),
        }),
      } as any),
    ).toThrow();
  expect(
    guard.canActivate({
      switchToHttp: () => ({ getRequest: () => ({ user: actor }) }),
    } as any),
  ).toBe(true);
});
it('rejects arbitrary operators and never permits API keys in agent settings', () => {
  expect(
    managedAgentInput.safeParse({
      enabled: true,
      provider: 'openai',
      model: 'gpt-6.1-terra',
      fallback: true,
      instructions: '',
      apiKey: 'secret',
    }).success,
  ).toBe(false);
  expect(managedAgentInput.safeParse({ $set: {} }).success).toBe(false);
});
it('persists changes and applies them to subsequent agent turns', async () => {
  const update = jest.fn(() => ({ exec: async () => ({}) }));
  const service = new AdminService(
    {} as any,
    {} as any,
    { findOneAndUpdate: update } as any,
    { create: jest.fn() } as any,
  );
  await service.updateAgent(actor, 'spirit', {
    enabled: false,
    provider: 'openai',
    model: 'gpt-6.1-terra',
    fallback: true,
    instructions: 'Trả lời ngắn.',
  });
  expect(agentSettings('spirit').enabled).toBe(false);
  expect(update).toHaveBeenCalled();
  cacheAgentSettings(defaultSettings('spirit'));
});
it('refuses self lockout and direct lower-level service calls', async () => {
  const service = new AdminService({} as any, {} as any, {} as any, {} as any);
  const body = {
    name: 'Admin',
    permission_level: 1,
    is_active: true,
    tokens_per_day: 10,
    request_per_day: 1,
    current_tokens: 10,
    current_request: 1,
  };
  await expect(
    service.updateUser(actor, actor.accountId, body),
  ).rejects.toThrow('tự khóa');
  await expect(
    service.updateAgent({ ...actor, permission_level: 2 }, 'handy', {}),
  ).rejects.toThrow('cấp 3');
});
it('Keeper cannot expose reset links or change agents to lower level users', async () => {
  const before = jest.spyOn(AdminService.instance!, 'recovery');
  const result = await passwordRecoveryTool.invoke(
    { accountId: actor.accountId },
    { configurable: { principal: { ...actor, permission_level: 2 } } },
  );
  expect(JSON.parse(String(result)).success).toBe(false);
  expect(before).not.toHaveBeenCalled();
  const { name: ignored, ...settings } = defaultSettings('handy');
  const changed = await updateAgentSettingsTool.invoke(
    { name: 'handy', settings },
    { configurable: { principal: { ...actor, permission_level: 1 } } },
  );
  expect(JSON.parse(String(changed)).success).toBe(false);
});
