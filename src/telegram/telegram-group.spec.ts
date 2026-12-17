import { ConfigService } from '@nestjs/config';
import { addressedText, TelegramGroupService } from './telegram-group.service';
import { createAgent } from 'langchain';
jest.mock('langchain', () => ({ createAgent: jest.fn() }));
const q = (value: any) => ({ exec: jest.fn().mockResolvedValue(value) });
const update = (text: string, extra = {}) => ({
  update_id: 1,
  message: {
    message_id: 1,
    chat: { id: -123, type: 'supergroup' },
    from: { id: 42 },
    text,
    ...extra,
  },
});
it('selects one explicit mention and rejects bots and unrelated messages', () => {
  expect(
    addressedText(update('@skull_bot hello @spirit_bot'), 'skull_bot'),
  ).toContain('hello');
  expect(
    addressedText(update('@skull_bot hello @spirit_bot'), 'spirit_bot'),
  ).toBeNull();
  expect(addressedText(update('hello'), 'skull_bot')).toBeNull();
  expect(
    addressedText(
      update('@skull_bot hi', { from: { id: 42, is_bot: true } }),
      'skull_bot',
    ),
  ).toBeNull();
});
it('routes replies but an explicit mention takes precedence', () => {
  const reply_to_message = { from: { id: 1, username: 'skull_bot' } };
  expect(addressedText(update('hi', { reply_to_message }), 'skull_bot')).toBe(
    'hi',
  );
  expect(
    addressedText(update('@spirit_bot hi', { reply_to_message }), 'skull_bot'),
  ).toBeNull();
});
function setup(allowed = '-123') {
  const links = {
    resolve: jest.fn().mockResolvedValue({ accountId: 'account' }),
  };
  const users = {
    accountModel: {
      findById: jest.fn(() => q({ _id: 'account', is_active: true })),
    },
    getUserAndCheckReset: jest
      .fn()
      .mockResolvedValue({ user: { _id: 'user', permission_level: 1 } }),
    usageModel: { findOneAndUpdate: jest.fn(() => q({})) },
    addUsage: jest.fn(),
  };
  const receipts = { create: jest.fn() };
  const conversations = {
    findOne: jest.fn(() => q(null)),
    findOneAndUpdate: jest.fn(() => q({})),
  };
  const api = {
    botId: () => 'bot',
    username: () => 'skull_bot',
    send: jest.fn(),
    typing: jest.fn().mockResolvedValue({}),
  };
  const service = new TelegramGroupService(
    new ConfigService({ TELEGRAM_GROUP_IDS: allowed }),
    links as any,
    users as any,
    receipts as any,
    conversations as any,
  );
  return {
    links,
    users,
    receipts,
    conversations,
    api,
    service,
    run: (u = update('@skull_bot hi')) =>
      service.handle(u, new AbortController().signal, api as any),
  };
}
beforeEach(() => jest.clearAllMocks());
it('ignores unapproved groups before looking up accounts', async () => {
  const t = setup('');
  await t.run();
  expect(t.links.resolve).not.toHaveBeenCalled();
});
it('requires linked and active accounts and quota', async () => {
  const t = setup();
  t.links.resolve.mockResolvedValueOnce(null as any);
  await t.run();
  expect(createAgent).not.toHaveBeenCalled();
  t.users.usageModel.findOneAndUpdate.mockReturnValueOnce(q(null));
  await t.run();
  expect(createAgent).not.toHaveBeenCalled();
});
it('does not replay duplicate updates', async () => {
  const t = setup();
  t.receipts.create.mockRejectedValueOnce({ code: 11000 });
  await t.run();
  expect(t.links.resolve).not.toHaveBeenCalled();
});
it('runs the selected personality without private tools and isolates group history', async () => {
  (createAgent as jest.Mock).mockReturnValue({
    invoke: jest.fn().mockResolvedValue({
      messages: [{ content: 'Hello 🙂', usage_metadata: { total_tokens: 8 } }],
    }),
  });
  const t = setup();
  await t.run();
  expect(createAgent).toHaveBeenCalledWith(
    expect.objectContaining({
      tools: [],
      systemPrompt: expect.stringContaining('skull'),
    }),
  );
  expect(t.conversations.findOne).toHaveBeenCalledWith({
    botId: 'bot',
    chatId: '-123',
    telegramUserId: '42',
  });
  expect(t.users.addUsage).toHaveBeenCalledWith('user', -8, 0);
  expect(t.api.send).toHaveBeenCalledWith(
    -123,
    'Hello 🙂',
    expect.anything(),
    1,
  );
});

it('supports explicitly addressed commands with Telegram privacy mode enabled', () => {
  expect(addressedText(update('/chat@skull_bot Xin chào'), 'skull_bot')).toBe(
    'Xin chào',
  );
  expect(addressedText(update('/chat@spirit_bot hi'), 'skull_bot')).toBeNull();
  expect(addressedText(update('/groupid@skull_bot'), 'skull_bot')).toBe(
    '/groupid',
  );
  expect(addressedText(update('/new@skull_bot'), 'skull_bot')).toBe('/new');
});

it.each([
  'skull đâu rồi nhỉ, tính ra cũng được việc phết đấy',
  'Có ai thấy thằng skull đâu không, kêu nó dậy xem',
  'Skull ơi',
])('accepts a plain character name without @: %s', (text) => {
  expect(addressedText(update(text), 'hieurury_skull_bot', 'skull')).toBe(text);
  expect(
    addressedText(update(text), 'hieurury_spirit_bot', 'spirit'),
  ).toBeNull();
});
it('selects only the first named character and lets explicit handles override names', () => {
  expect(
    addressedText(update('Spirit gọi Skull đi'), 'spirit_bot', 'spirit'),
  ).toBe('Spirit gọi Skull đi');
  expect(
    addressedText(update('Spirit gọi Skull đi'), 'skull_bot', 'skull'),
  ).toBeNull();
  expect(
    addressedText(update('@skull_bot hỏi Spirit'), 'skull_bot', 'skull'),
  ).toBe('hỏi Spirit');
  expect(
    addressedText(update('@skull_bot hỏi Spirit'), 'spirit_bot', 'spirit'),
  ).toBeNull();
  expect(addressedText(update('skullish'), 'skull_bot', 'skull')).toBeNull();
  expect(
    addressedText(update('hello mọi người'), 'skull_bot', 'skull'),
  ).toBeNull();
});
it('routes a named group message through the existing linked-user and quota checks', async () => {
  (createAgent as jest.Mock).mockReturnValue({
    invoke: jest
      .fn()
      .mockResolvedValue({
        messages: [
          { content: 'Tôi đây.', usage_metadata: { total_tokens: 3 } },
        ],
      }),
  });
  const t = setup();
  await t.run(update('skull đâu rồi nhỉ?'));
  expect(t.links.resolve).toHaveBeenCalledWith('42');
  expect(t.users.usageModel.findOneAndUpdate).toHaveBeenCalled();
  expect(t.api.send).toHaveBeenCalledWith(
    -123,
    'Tôi đây.',
    expect.any(AbortSignal),
    1,
  );
});
