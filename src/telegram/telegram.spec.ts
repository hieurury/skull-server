import { ConfigService } from '@nestjs/config';
import {
  TelegramApi,
  TelegramApiError,
  splitTelegramText,
} from './telegram-api';
import { TelegramChatService } from './telegram-chat.service';
import { TelegramLinksService } from './telegram-links.service';
import { TelegramPoller } from './telegram-poller';
const query = (value: any) => ({ exec: jest.fn().mockResolvedValue(value) });
const id = '000000000000000000000001';
const signal = () => new AbortController().signal;
const update = (text: string, extra = {}) => ({
  update_id: 5,
  message: {
    message_id: 1,
    chat: { id: 123, type: 'private' },
    from: { id: 123 },
    text,
    ...extra,
  },
});
function setup() {
  const api = {
    botId: () => '42',
    username: () => 'hieurury_skull_bot',
    send: jest.fn(),
    typing: jest.fn().mockResolvedValue({}),
  };
  const link: any = {
    _id: id,
    active: true,
    accountId: id,
    history: [{ role: 'user', content: 'Earlier message' }],
  };
  const links = {
    resolve: jest.fn().mockResolvedValue(link),
    consume: jest.fn(),
    unlink: jest.fn(),
    reset: jest.fn(),
    remember: jest.fn(),
  };
  const receipts = { create: jest.fn().mockResolvedValue({}) };
  const user = { _id: id, permission_level: 1, name: 'Owner' };
  const users = {
    accountModel: {
      findById: jest.fn(() =>
        query({ _id: id, username: 'owner', is_active: true }),
      ),
    },
    getUserAndCheckReset: jest.fn().mockResolvedValue({ user }),
    usageModel: { findOneAndUpdate: jest.fn(() => query({})) },
    addUsage: jest.fn(),
  };
  const agents = {
    streamAgent: jest.fn(async function* () {
      yield { type: 'tokens', tokens: 7 };
      yield { type: 'chunk', content: 'Hello from Gemini' };
      yield { type: 'end' };
    }),
  };
  const service = new TelegramChatService(
    receipts as any,
    links as any,
    api as any,
    users as any,
    agents as any,
  );
  return { api, link, links, receipts, users, user, agents, service };
}
afterEach(() => jest.restoreAllMocks());
it('ignores groups and forged private sender identity without accessing user data', async () => {
  const t = setup();
  await t.service.handle(
    update('secret', { chat: { id: -1, type: 'group' } }),
    signal(),
  );
  await t.service.handle(
    update('secret', { chat: { id: 456, type: 'private' } }),
    signal(),
  );
  expect(t.receipts.create).not.toHaveBeenCalled();
  expect(t.api.send).not.toHaveBeenCalled();
});
it('provides help and numeric ID without calling a model', async () => {
  const t = setup();
  await t.service.handle(update('/id'), signal());
  await t.service.handle(update('/help'), signal());
  expect(t.api.send.mock.calls[0][1]).toContain('123');
  expect(t.agents.streamAgent).not.toHaveBeenCalled();
});
it('does not let unlinked users call a model or database tools', async () => {
  const t = setup();
  t.links.resolve.mockResolvedValue(null);
  await t.service.handle(update('hello'), signal());
  expect(t.agents.streamAgent).not.toHaveBeenCalled();
  expect(t.api.send.mock.calls[0][1]).toContain('Chưa liên kết');
});
it('never executes a duplicate update twice', async () => {
  const t = setup();
  t.receipts.create.mockRejectedValue({ code: 11000 });
  await t.service.handle(update('hello'), signal());
  expect(t.agents.streamAgent).not.toHaveBeenCalled();
});
it('uses fresh database identity, prior history and quota for a real chat', async () => {
  const t = setup();
  await t.service.handle(update('hello'), signal());
  expect(t.agents.streamAgent).toHaveBeenCalledWith(
    'hello',
    t.link.history,
    expect.objectContaining({ accountId: id, userId: id, permission_level: 1 }),
    expect.any(AbortSignal),
  );
  expect(t.users.usageModel.findOneAndUpdate).toHaveBeenCalled();
  expect(t.users.addUsage).toHaveBeenCalledWith(id, -7, 0);
  expect(t.links.remember).toHaveBeenCalledWith(
    t.link,
    'hello',
    'Hello from Gemini',
  );
  expect(t.api.send).toHaveBeenCalledWith(
    123,
    'Hello from Gemini',
    expect.any(AbortSignal),
  );
});
it('blocks frozen accounts and exhausted quotas before calling Gemini', async () => {
  const t = setup();
  t.users.accountModel.findById.mockReturnValue(query(null));
  await t.service.handle(update('hello'), signal());
  expect(t.agents.streamAgent).not.toHaveBeenCalled();
  const u = setup();
  u.users.usageModel.findOneAndUpdate.mockReturnValue(query(null));
  await u.service.handle(update('hello'), signal());
  expect(u.agents.streamAgent).not.toHaveBeenCalled();
});
it('can clear history and unlink without spending a Gemini request', async () => {
  const t = setup();
  await t.service.handle(update('/new'), signal());
  await t.service.handle(update('/unlink'), signal());
  expect(t.links.reset).toHaveBeenCalledWith(t.link);
  expect(t.links.unlink).toHaveBeenCalledWith('123');
  expect(t.agents.streamAgent).not.toHaveBeenCalled();
});
it('keeps provider errors out of Telegram replies and history', async () => {
  const t = setup();
  t.agents.streamAgent.mockImplementation(async function* () {
    yield { type: 'error', content: 'api_key=secret' } as any;
  });
  await t.service.handle(update('hello'), signal());
  expect(JSON.stringify(t.api.send.mock.calls)).not.toContain('api_key');
  expect(t.links.remember).not.toHaveBeenCalled();
});
it('splits long Unicode messages without exceeding Telegram limits', () => {
  const text = '😀'.repeat(5000);
  const parts = splitTelegramText(text);
  expect(parts.join('')).toBe(text);
  expect(parts.every((p) => p.length <= 4096)).toBe(true);
});
it('does not start polling when Telegram is disabled', async () => {
  const api = { enabled: () => false, verify: jest.fn() };
  const poller = new TelegramPoller(api as any, {} as any, {} as any);
  await poller.onModuleInit();
  await poller.onModuleDestroy();
  expect(api.verify).not.toHaveBeenCalled();
});
it('refuses a configured webhook instead of deleting it', async () => {
  const api = new TelegramApi(
    new ConfigService({
      TELEGRAM_BOT_TOKEN: '42:' + 'x'.repeat(30),
      TELEGRAM_BOT_USERNAME: 'hieurury_skull_bot',
    }),
  );
  jest
    .spyOn(global, 'fetch')
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        ok: true,
        result: { id: 42, username: 'hieurury_skull_bot' },
      }),
    } as any)
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        ok: true,
        result: { url: 'https://already-configured.test' },
      }),
    } as any);
  await expect(api.verify(signal())).rejects.toThrow('webhook');
  expect(fetch).toHaveBeenCalledTimes(2);
});
it('sanitizes token-bearing fetch failures', async () => {
  const api = new TelegramApi(
    new ConfigService({ TELEGRAM_BOT_TOKEN: '42:' + 'x'.repeat(30) }),
  );
  jest
    .spyOn(global, 'fetch')
    .mockRejectedValue(new Error('https://api.telegram.org/botSECRET'));
  await expect(api.updates(0, signal())).rejects.toEqual(
    new TelegramApiError(0),
  );
});

function linksSetup() {
  const links = {
    findOne: jest.fn(() => query(null)),
    findOneAndUpdate: jest.fn(() => query({ active: true, accountId: id })),
    updateOne: jest.fn(() => query({})),
  };
  const codes = {
    create: jest.fn(),
    deleteMany: jest.fn(() => query({})),
    findOneAndDelete: jest.fn(() => query({ accountId: id })),
  };
  const users = {
    accountModel: {
      exists: jest.fn(() => query(true)),
      findOne: jest.fn(() => query({ _id: id })),
    },
  };
  const api = { botId: () => '42', username: () => 'hieurury_skull_bot' };
  const config = new ConfigService({
    TELEGRAM_OWNER_ID: '123',
    TELEGRAM_OWNER_USERNAME: 'owner',
  });
  return {
    links,
    codes,
    users,
    service: new TelegramLinksService(
      links as any,
      codes as any,
      users as any,
      api as any,
      config,
    ),
  };
}
it('issues a short-lived hashed code bound to both Telegram ID and account', async () => {
  const t = linksSetup();
  const result = await t.service.issue(
    { accountId: id, userId: id, permission_level: 1 },
    { telegramUserId: '123' },
  );
  const saved = t.codes.create.mock.calls[0][0];
  expect(saved.accountId).toBe(id);
  expect(saved.telegramUserId).toBe('123');
  expect(result.command).not.toContain(saved.codeHash);
});
it('atomically consumes codes for the actual Telegram sender and refuses replay', async () => {
  const t = linksSetup();
  await t.service.consume('123', 'c'.repeat(32));
  expect(
    (t.codes.findOneAndDelete.mock.calls[0] as any)[0].telegramUserId,
  ).toBe('123');
  t.codes.findOneAndDelete.mockReturnValue(query(null));
  await expect(t.service.consume('123', 'c'.repeat(32))).rejects.toThrow(
    'expired',
  );
});
it('does not overwrite an existing link to another account', async () => {
  const t = linksSetup();
  t.links.findOne.mockReturnValue(query({ accountId: 'other-account' }));
  await expect(t.service.consume('123', 'c'.repeat(32))).rejects.toThrow(
    'already linked',
  );
  expect(t.links.findOneAndUpdate).not.toHaveBeenCalled();
});
it('does not automatically relink an owner who explicitly unlinked', async () => {
  const t = linksSetup();
  t.links.findOne.mockReturnValue(query({ active: false, accountId: id }));
  expect(await t.service.resolve('123')).toBeNull();
  expect(t.links.findOneAndUpdate).not.toHaveBeenCalled();
});

it('persists the polling cursor and stops on a conflicting second poller', async () => {
  const { Logger } = require('@nestjs/common');
  jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  const api = {
    enabled: () => true,
    verify: jest.fn(),
    botId: () => '42',
    username: () => 'hieurury_skull_bot',
    updates: jest
      .fn()
      .mockResolvedValueOnce([update('/id')])
      .mockRejectedValue(new TelegramApiError(409)),
  };
  const cursors = {
    findOneAndUpdate: jest.fn(() => query({ offset: 5 })),
    updateOne: jest.fn(() => query({})),
  };
  const chat = { handle: jest.fn() };
  const poller = new TelegramPoller(api as any, chat as any, cursors as any);
  await poller.onModuleInit();
  await (poller as any).running;
  expect(api.updates.mock.calls[0][0]).toBe(5);
  expect(api.updates.mock.calls[1][0]).toBe(6);
  expect(chat.handle).toHaveBeenCalledTimes(1);
  expect(cursors.updateOne).toHaveBeenCalledWith(
    { botId: '42' },
    { $max: { offset: 6 } },
  );
  await poller.onModuleDestroy();
});
it('wires Telegram services with polling disabled and no bot token', async () => {
  const { Test } = require('@nestjs/testing');
  const { ConfigModule } = require('@nestjs/config');
  const { getModelToken } = require('@nestjs/mongoose');
  const { TelegramModule } = require('./telegram.module');
  const builder = Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        isGlobal: true,
        ignoreEnvFile: true,
        load: [() => ({ TELEGRAM_ENABLED: 'false', JWT_SECRET: 'test-only' })],
      }),
      TelegramModule,
    ],
  });
  for (const name of [
    'Account',
    'User',
    'Usage',
    'Permission',
    'TelegramLink',
    'TelegramLinkCode',
    'TelegramReceipt',
    'TelegramCursor',
  ])
    builder.overrideProvider(getModelToken(name)).useValue({});
  const module = await builder.compile();
  await module.init();
  await module.close();
});
