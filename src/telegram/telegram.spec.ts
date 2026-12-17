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
    answerCallback: jest.fn().mockResolvedValue({}),
    clearButtons: jest.fn().mockResolvedValue({}),
    sendConfirmation: jest.fn().mockResolvedValue({}),
  };
  const link: any = {
    _id: id,
    active: true,
    accountId: id,
    history: [{ role: 'user', content: 'Earlier message' }],
  };
  const links = {
    resolve: jest.fn().mockResolvedValue(link),
    botDirectory: jest
      .fn()
      .mockReturnValue({ handy: 'https://t.me/hieurury_handy_bot' }),
    connectionPageUrl: jest
      .fn()
      .mockReturnValue(
        'https://example.test/integrations/google/connect?telegramUserId=123',
      ),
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
  const googleTools = {
    forCharacter: jest.fn(),
    cancel: jest.fn().mockResolvedValue(undefined),
    confirm: jest.fn().mockResolvedValue({
      success: true,
      operation: 'gmail.send',
      result: { id: 'mail-id' },
    }),
  };
  const conversations = {
    updateOne: jest.fn(() => query({})),
    findOne: jest.fn(() => query(null)),
    findOneAndUpdate: jest.fn(() => query({})),
    deleteOne: jest.fn(() => query({})),
    deleteMany: jest.fn(() => query({})),
  };
  const service = new TelegramChatService(
    receipts as any,
    links as any,
    api as any,
    users as any,
    agents as any,
    undefined,
    undefined,
    conversations as any,
    googleTools as any,
  );
  return {
    api,
    link,
    links,
    receipts,
    users,
    user,
    agents,
    conversations,
    googleTools,
    service,
  };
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
    {
      character: 'skull',
      directory: { handy: 'https://t.me/hieurury_handy_bot' },
    },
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
    updateOne: jest.fn(() => query({})),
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
    GOOGLE_REDIRECT_URI: 'https://example.test/integrations/google/callback',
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
    'MailJob',
    'RecoveryLimit',
    'PasswordRecovery',
    'Account',
    'User',
    'Usage',
    'Permission',
    'TelegramLink',
    'TelegramLinkCode',
    'TelegramReceipt',
    'TelegramCursor',
    'GoogleConnection',
    'GoogleOAuthState',
    'GoogleAction',
    'TelegramConversation',
    'TelegramInbox',
    'HandyMemory',
  ])
    builder.overrideProvider(getModelToken(name)).useValue({});
  builder.overrideProvider(require('../mail/mail.service').MailService).useValue({ configured: () => false });
  const module = await builder.compile();
  await module.init();
  await module.close();
});

it('offers a sender-bound login URL without invoking AI', async () => {
  const t = setup();
  await t.service.handle(update('/connect'), signal());
  expect(t.links.connectionPageUrl).toHaveBeenCalledWith('123');
  expect(t.api.send.mock.calls[0][1]).toContain('telegramUserId=123');
  expect(t.agents.streamAgent).not.toHaveBeenCalled();
});
it('consumes Telegram start links with the actual private sender ID', async () => {
  const t = setup();
  await t.service.handle(update('/start link_' + 'x'.repeat(32)), signal());
  expect(t.links.consume).toHaveBeenCalledWith('123', 'x'.repeat(32));
  expect(t.agents.streamAgent).not.toHaveBeenCalled();
});
it('builds login URLs from server configuration and validates Telegram IDs', () => {
  const t = linksSetup();
  expect(t.service.connectionPageUrl('123')).toBe(
    'https://example.test/integrations/google/connect?telegramUserId=123',
  );
  expect(() => t.service.connectionPageUrl('123&redirect=evil')).toThrow();
});
it('serves a syntactically valid login and Telegram linking script', () => {
  const { googleConnectPage } = require('../integrations/google/connect-page');
  const script = googleConnectPage('test').match(
    /<script nonce="test">([\s\S]*?)<\/script>/,
  )[1];
  expect(() => new Function(script)).not.toThrow();
});

it.each(['handy đâu nhỉ?', 'tìm Handy', 'link handy', 'đặt lịch họp sáng mai'])(
  'returns the configured Handy link without impersonating or invoking AI: %s',
  async (text) => {
    const t = setup();
    await t.service.handle(update(text), signal());
    expect(t.api.send.mock.calls[0][1]).toContain(
      'https://t.me/hieurury_handy_bot',
    );
    expect(t.agents.streamAgent).not.toHaveBeenCalled();
    expect(t.users.usageModel.findOneAndUpdate).not.toHaveBeenCalled();
  },
);
it('never invents a handoff URL if a character bot is not configured', async () => {
  const t = setup();
  t.links.botDirectory.mockReturnValue({});
  await t.service.handle(update('handy đâu nhỉ?'), signal());
  expect(t.api.send.mock.calls[0][1]).toContain('chưa được cấu hình');
  expect(t.api.send.mock.calls[0][1]).not.toContain('https://');
});

it.each(['handy', 'spirit', 'keeper'])(
  'replies to private /start using the actual %s bot',
  async (character) => {
    const t = setup();
    const api = { ...t.api, botId: () => '43', send: jest.fn() };
    await t.service.handle(update('/start'), signal(), {
      api: api as any,
      character,
    });
    expect(api.send.mock.calls[0][1]).toContain(
      character === 'handy'
        ? 'Tôi là Handy'
        : character[0].toUpperCase() + character.slice(1) + ' Assistant',
    );
    expect(t.receipts.create).toHaveBeenCalledWith(
      expect.objectContaining({ botId: '43' }),
    );
    expect(t.api.send).not.toHaveBeenCalled();
    expect(t.agents.streamAgent).not.toHaveBeenCalled();
  },
);
it('uses Handy identity and isolated owner-bound history in a private conversation', async () => {
  const t = setup();
  const api = { ...t.api, botId: () => '43', send: jest.fn() };
  t.conversations.findOne.mockReturnValue(
    query({
      accountId: 'old-owner',
      history: [{ role: 'user', content: 'private data' }],
    }),
  );
  await t.service.handle(update('hello'), signal(), {
    api: api as any,
    character: 'handy',
  });
  expect(t.agents.streamAgent).toHaveBeenCalledWith(
    'hello',
    [],
    expect.objectContaining({ accountId: id }),
    expect.any(AbortSignal),
    expect.objectContaining({ character: 'handy' }),
  );
  expect(api.send.mock.calls[0][1]).toBe('Hello from Gemini');
  expect(t.links.remember).not.toHaveBeenCalled();
  expect(t.conversations.findOneAndUpdate).toHaveBeenCalledWith(
    { botId: '43', chatId: '123', telegramUserId: '123' },
    expect.objectContaining({
      $set: expect.objectContaining({ accountId: id }),
    }),
    { upsert: true },
  );
});
it('resets only the selected character conversation', async () => {
  const t = setup();
  const api = { ...t.api, botId: () => '43', send: jest.fn() };
  await t.service.handle(update('/new'), signal(), {
    api: api as any,
    character: 'handy',
  });
  expect(t.conversations.deleteOne).toHaveBeenCalledWith({
    botId: '43',
    chatId: '123',
    telegramUserId: '123',
  });
  expect(t.links.reset).not.toHaveBeenCalled();
});
it('dispatches character polling updates to the private-aware chat handler', async () => {
  const { TelegramFleet } = require('./telegram-fleet');
  jest
    .spyOn(TelegramPoller.prototype, 'onModuleInit')
    .mockResolvedValue(undefined);
  jest
    .spyOn(TelegramPoller.prototype, 'onModuleDestroy')
    .mockResolvedValue(undefined);
  const values: Record<string, string> = {
    TELEGRAM_ENABLED: 'true',
    TELEGRAM_BOT_TOKEN: '42:' + 'm'.repeat(24),
    TELEGRAM_BOT_USERNAME: 'main_bot',
    TELEGRAM_HANDY_BOT_TOKEN: '43:' + 'h'.repeat(24),
    TELEGRAM_HANDY_BOT_USERNAME: 'handy_bot',
  };
  const config = { get: (key: string) => values[key] };
  const model = { init: jest.fn() };
  const chat = { handle: jest.fn() };
  const fleet = new TelegramFleet(config, chat, model, model, model);
  await fleet.onModuleInit();
  await (fleet as any).workers[0].chat.handle(update('/start'), signal());
  expect(chat.handle).toHaveBeenCalledWith(
    expect.objectContaining({
      message: expect.objectContaining({ text: '/start' }),
    }),
    expect.any(AbortSignal),
    expect.objectContaining({
      character: 'handy',
      api: expect.any(TelegramApi),
    }),
  );
  await fleet.onModuleDestroy();
});

it('confirms a Google action using trusted owner and receiving bot without invoking AI', async () => {
  const t = setup();
  await t.service.handle(update('/confirm ' + 'x'.repeat(43)), signal());
  expect(t.googleTools.confirm).toHaveBeenCalledWith(
    expect.objectContaining({ userId: id, accountId: id }),
    'skull',
    'x'.repeat(43),
  );
  expect(t.agents.streamAgent).not.toHaveBeenCalled();
  expect(t.api.send.mock.calls[0][1]).toContain('Đã gửi email');
});
it('routes email requests away from Handy to Skull and lists bot-specific tools', async () => {
  const t = setup();
  t.links.botDirectory.mockReturnValue({
    skull: 'https://t.me/skull_bot',
  } as any);
  const api = { ...t.api, botId: () => '43', send: jest.fn() };
  await t.service.handle(update('gửi mail giúp tôi'), signal(), {
    api: api as any,
    character: 'handy',
  });
  expect(api.send.mock.calls[0][1]).toContain('https://t.me/skull_bot');
  await t.service.handle(update('/tools'), signal(), {
    api: api as any,
    character: 'handy',
  });
  expect(api.send.mock.calls[1][1]).toContain('xem, đặt, đổi hoặc xóa lịch');
  expect(api.send.mock.calls[1][1]).not.toContain('calendar_prepare_event');
  expect(api.send.mock.calls[1][1]).not.toContain('gmail_prepare_send');
});
it('delivers backend previews separately from model text', async () => {
  const t = setup();
  t.agents.streamAgent.mockImplementation(async function* () {
    yield { type: 'info', content: 'EXACT PREVIEW /confirm code' } as any;
    yield { type: 'chunk', content: 'Đang chờ xác nhận.' };
  });
  await t.service.handle(update('hello'), signal());
  expect(t.api.send.mock.calls.map((c) => c[1])).toEqual([
    'EXACT PREVIEW /confirm code',
  ]);
});

it('handles the reported appointment directly without model clarification and uses the trusted owner', async () => {
  jest.useFakeTimers({ now: new Date('2026-11-06T05:30:00Z') });
  try {
    const t = setup();
    const invoke = jest.fn().mockResolvedValue(
      JSON.stringify({
        success: true,
        operation: 'calendar.create',
        result: {
          id: 'actual-event',
          url: 'https://calendar.google.com/event?eid=actual',
        },
      }),
    );
    t.googleTools.forCharacter.mockReturnValue([
      { name: 'calendar_prepare_event', invoke },
    ]);
    const api = { ...t.api, botId: () => '43', send: jest.fn() };
    await t.service.handle(update('tạo lịch họp vào 4h chiều nay'), signal(), {
      api: api as any,
      character: 'handy',
    });
    expect(invoke).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Họp',
        start: '2026-11-06T16:00:00+07:00',
        end: '2026-11-06T10:00:00.000Z',
        attendees: [],
        meet: false,
      }),
      expect.objectContaining({
        configurable: {
          principal: expect.objectContaining({ accountId: id, userId: id }),
        },
      }),
    );
    expect(t.agents.streamAgent).not.toHaveBeenCalled();
    expect(api.send.mock.calls[0][1]).toContain('HANDY · ĐÃ TẠO');
    expect(api.send.mock.calls[0][1]).toContain(
      'https://calendar.google.com/event?eid=actual',
    );
  } finally {
    jest.useRealTimers();
  }
});
it('reports a direct Calendar failure without silently creating internal tasks or claiming success', async () => {
  jest.useFakeTimers({ now: new Date('2026-11-06T05:30:00Z') });
  try {
    const t = setup();
    t.googleTools.forCharacter.mockReturnValue([
      {
        name: 'calendar_prepare_event',
        invoke: jest.fn().mockResolvedValue(
          JSON.stringify({
            success: false,
            error: 'Google capability not connected',
          }),
        ),
      },
    ]);
    const api = { ...t.api, botId: () => '43', send: jest.fn() };
    await t.service.handle(update('tạo lịch họp vào 4h chiều nay'), signal(), {
      api: api as any,
      character: 'handy',
    });
    expect(t.agents.streamAgent).not.toHaveBeenCalled();
    expect(api.send.mock.calls[0][1]).toContain('Nhấn /connect');
    expect(api.send.mock.calls[0][1]).not.toContain('Đã tạo');
  } finally {
    jest.useRealTimers();
  }
});

it('sends only the final operation result instead of intermediate lookup cards', async () => {
  const t = setup();
  t.agents.streamAgent.mockImplementation(async function* () {
    yield {
      type: 'receipt',
      resultKind: 'data',
      content: '`▣ HANDY · LỊCH NGÀY`\nIntermediate lookup',
    } as any;
    yield {
      type: 'receipt',
      resultKind: 'write',
      content: '`▣ HANDY · ĐÃ SỬA`\nFinal event',
    } as any;
    yield { type: 'chunk', content: 'Model duplicate prose' };
  });
  await t.service.handle(update('hello'), signal());
  expect(t.api.send.mock.calls.map((x) => x[1])).toEqual([
    '`▣ HANDY · ĐÃ SỬA`\nFinal event',
  ]);
});

it('delivers a Handy social sticker without duplicate text and remembers the cooldown', async () => {
  const t = setup();
  t.agents.streamAgent.mockImplementation(async function* () {
    yield {
      type: 'emotion',
      expression: {
        emotion: 'polite',
        delivery: 'sticker',
        sticker: 'hello',
        layout: 'chat',
      },
    } as any;
    yield { type: 'chunk', content: 'Ừ, tôi đây.' };
  });
  const api = {
    ...t.api,
    sendHandySticker: jest.fn().mockResolvedValue(undefined),
  };
  await t.service.handle(update('Chào Handy'), signal(), {
    api: api as any,
    character: 'handy',
  });
  expect(api.sendHandySticker).toHaveBeenCalledWith(
    123,
    'hello',
    expect.anything(),
  );
  expect(api.send).not.toHaveBeenCalled();
  expect(t.conversations.findOneAndUpdate).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({
      $set: expect.objectContaining({
        mood: 'polite',
        lastStickerAt: expect.any(Date),
      }),
    }),
    expect.anything(),
  );
});
it('falls back to the full answer if a social sticker cannot be sent', async () => {
  const t = setup();
  t.agents.streamAgent.mockImplementation(async function* () {
    yield {
      type: 'emotion',
      expression: {
        emotion: 'polite',
        delivery: 'sticker',
        sticker: 'hello',
        layout: 'chat',
      },
    } as any;
    yield { type: 'chunk', content: 'Ừ, tôi đây.' };
  });
  const api = {
    ...t.api,
    sendHandySticker: jest.fn().mockRejectedValue(new Error('unavailable')),
  };
  await t.service.handle(update('Chào Handy'), signal(), {
    api: api as any,
    character: 'handy',
  });
  expect(api.send).toHaveBeenCalledWith(123, 'Ừ, tôi đây.', expect.anything());
});
it('discards model drafts before tool calls and preserves real results if the provider later fails', async () => {
  const t = setup();
  t.agents.streamAgent.mockImplementation(async function* () {
    yield { type: 'chunk', content: 'Draft that should not be repeated' };
    yield { type: 'answer_start', content: '' } as any;
    yield { type: 'chunk', content: 'Final concise reply' };
  });
  await t.service.handle(update('Một câu hỏi bình thường'), signal(), {
    api: t.api as any,
    character: 'handy',
  });
  expect(t.api.send.mock.calls[0][1]).toBe('Final concise reply');
  t.api.send.mockClear();
  t.agents.streamAgent.mockImplementation(async function* () {
    yield {
      type: 'receipt',
      resultKind: 'write',
      content: '`▣ HANDY · ĐÃ TẠO`\nActual event',
    } as any;
    yield { type: 'error', content: 'Provider quota' } as any;
  });
  await t.service.handle(update('Tạo sự kiện khác'), signal(), {
    api: t.api as any,
    character: 'handy',
  });
  expect(t.api.send.mock.calls[0][1]).toContain('Actual event');
  expect(t.api.send).toHaveBeenCalledTimes(1);
});

const confirmationCode = 'x'.repeat(43);
function waiting(t: ReturnType<typeof setup>, expires = Date.now() + 600000) {
  t.conversations.findOne.mockImplementation(() =>
    query({
      accountId: id,
      pendingAction: {
        confirmation: confirmationCode,
        expiresAt: new Date(expires),
      },
      history: [],
    }),
  );
}
it('confirms naturally only the pending Handy action, with trusted owner and without AI', async () => {
  const t = setup();
  waiting(t);
  await t.service.handle(update('đồng ý'), signal(), {
    api: t.api as any,
    character: 'handy',
  });
  expect(t.googleTools.confirm).toHaveBeenCalledWith(
    expect.objectContaining({ accountId: id }),
    'handy',
    confirmationCode,
  );
  expect(t.agents.streamAgent).not.toHaveBeenCalled();
  expect(t.conversations.findOne).toHaveBeenCalledWith(
    expect.objectContaining({ accountId: id, telegramUserId: '123' }),
  );
});
it('cancels the action without confirming or calling the model', async () => {
  const t = setup();
  waiting(t);
  await t.service.handle(update('không xóa'), signal(), {
    api: t.api as any,
    character: 'handy',
  });
  expect(t.googleTools.cancel).toHaveBeenCalledWith(
    expect.anything(),
    'handy',
    confirmationCode,
  );
  expect(t.googleTools.confirm).not.toHaveBeenCalled();
  expect(t.agents.streamAgent).not.toHaveBeenCalled();
});
it('accepts a private confirmation button and removes its keyboard', async () => {
  const t = setup();
  waiting(t);
  await t.service.handle(
    {
      update_id: 10,
      callback_query: {
        id: 'callback',
        data: 'hc:' + confirmationCode,
        from: { id: 123 },
        message: { message_id: 99, chat: { id: 123, type: 'private' } },
      },
    },
    signal(),
    { api: t.api as any, character: 'handy' },
  );
  expect(t.googleTools.confirm).toHaveBeenCalledTimes(1);
  expect(t.api.clearButtons).toHaveBeenCalledWith(123, 99, expect.anything());
});
it('ignores a button pressed by a different sender or in a group', async () => {
  const t = setup();
  waiting(t);
  await t.service.handle(
    {
      update_id: 10,
      callback_query: {
        id: 'callback',
        data: 'hc:' + confirmationCode,
        from: { id: 456 },
        message: { message_id: 99, chat: { id: 123, type: 'private' } },
      },
    },
    signal(),
    { api: t.api as any, character: 'handy' },
  );
  expect(t.googleTools.confirm).not.toHaveBeenCalled();
});
it('does not execute an expired or superseded button', async () => {
  const t = setup();
  waiting(t, Date.now() - 1000);
  await t.service.handle(
    {
      update_id: 10,
      callback_query: {
        id: 'callback',
        data: 'hc:' + confirmationCode,
        from: { id: 123 },
        message: { message_id: 99, chat: { id: 123, type: 'private' } },
      },
    },
    signal(),
    { api: t.api as any, character: 'handy' },
  );
  expect(t.googleTools.confirm).not.toHaveBeenCalled();
  expect(t.api.send.mock.calls[0][1]).toContain('hết hạn');
});
it('does not treat an ordinary okay as permission when nothing is pending', async () => {
  const t = setup();
  await t.service.handle(update('ok'), signal(), {
    api: t.api as any,
    character: 'handy',
  });
  expect(t.googleTools.confirm).not.toHaveBeenCalled();
});
it('shows Handy confirmations with buttons, never a copyable secret code', async () => {
  const t = setup();
  t.agents.streamAgent.mockImplementation(async function* () {
    yield {
      type: 'info',
      content:
        '▣ HANDY · CHỜ XÁC NHẬN\nXóa · Họp\n21:00–22:00\n/confirm ' +
        confirmationCode,
      confirmation: confirmationCode,
    } as any;
  });
  await t.service.handle(update('xóa lịch họp tối nay'), signal(), {
    api: t.api as any,
    character: 'handy',
  });
  expect(t.api.sendConfirmation).toHaveBeenCalledWith(
    123,
    expect.stringContaining('Xóa cuộc hẹn này nhé?'),
    confirmationCode,
    expect.anything(),
  );
  expect(t.api.sendConfirmation.mock.calls[0][1]).not.toContain('/confirm');
});
it('removes the old buttons when an action is confirmed with words', async () => {
  const t = setup();
  t.conversations.findOne.mockImplementation(() =>
    query({
      accountId: id,
      pendingAction: {
        confirmation: confirmationCode,
        expiresAt: new Date(Date.now() + 600000),
        messageId: 88,
      },
      history: [],
    }),
  );
  await t.service.handle(update('đồng ý, xóa đi'), signal(), {
    api: t.api as any,
    character: 'handy',
  });
  expect(t.googleTools.confirm).toHaveBeenCalledTimes(1);
  expect(t.api.clearButtons).toHaveBeenCalledWith(123, 88, expect.anything());
});
it('does not reinsert the forgotten topic via the forget command in recent history', async () => {
  const t = setup();
  t.conversations.findOne.mockImplementation(() =>
    query({
      accountId: id,
      history: [{ role: 'user', content: 'Tôi thích cà phê đen' }],
    }),
  );
  t.agents.streamAgent.mockImplementation(async function* () {
    yield { type: 'memory_state', content: '', clearHistory: true } as any;
    yield { type: 'chunk', content: 'Ừ, tôi đã quên rồi.' };
  });
  await t.service.handle(update('Quên chuyện cà phê đen đi'), signal(), {
    api: t.api as any,
    character: 'handy',
  });
  const latest = t.conversations.findOneAndUpdate.mock.calls.at(-1)?.[1] as any;
  expect(JSON.stringify(latest.$set.history)).not.toContain('cà phê đen');
});
it('lets Handy react to an incoming sticker as a social gesture instead of rejecting non-text messages', async () => {
  const t = setup();
  await t.service.handle(
    update('', { sticker: { emoji: '😳', file_unique_id: 'fake' } }),
    signal(),
    { api: t.api as any, character: 'handy' },
  );
  expect(t.agents.streamAgent).toHaveBeenCalledWith(
    expect.stringContaining('sticker có emoji 😳'),
    expect.anything(),
    expect.anything(),
    expect.anything(),
    expect.anything(),
  );
});
