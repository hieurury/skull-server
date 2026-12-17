import { HandyMindService } from './handy-mind.service';
import {
  acceptedFacts,
  clearHandyTask,
  handyMindPrompt,
  relevantFacts,
} from './handy-mind';
import { AppService } from '../app.service';
const packet: any = {
  intent: 'chat',
  reply: 'Ừ, tôi nghe đây.',
  emotion: 'concerned',
  intensity: 1,
  delivery: 'text',
  layout: 'chat',
  summary: 'Người dùng muốn được nghe.',
  remember: [],
};
function setup() {
  const rows = new Map<string, any>();
  const key = (s: any) => s.accountId + ':' + s.room;
  const q = (fn: any) => ({
    lean() {
      return this;
    },
    exec: jest.fn(async () => fn()),
  });
  const model: any = {
    findOne: jest.fn((s) => q(() => rows.get(key(s)))),
    findOneAndUpdate: jest.fn((s, u) =>
      q(() => {
        rows.set(key(s), { ...rows.get(key(s)), ...u.$set });
        return rows.get(key(s));
      }),
    ),
    updateOne: jest.fn((s, u) =>
      q(() => {
        rows.set(key(s), { ...rows.get(key(s)), ...u.$set });
        return {};
      }),
    ),
  };
  const service = new HandyMindService(model);
  const generate = jest
    .spyOn(service, 'generate')
    .mockResolvedValue({ packet: { ...packet }, tokens: 100 });
  return { service, model, rows, generate };
}
const context = { accountId: 'owner', room: 'private', directory: {} };
it.each([
  'Tôi chán đọc mail quá',
  'Cô thư ký trốn việc à',
  'Tối nay rảnh không?',
  'Nếu lịch trùng thì làm sao?',
  'Đừng tạo lịch, tôi đang đùa',
])('does not force a social message into the task shortcut: %s', (s) =>
  expect(clearHandyTask(s)).toBe(false),
);
it.each([
  'Xem lịch hôm nay',
  'Đặt lịch họp tối mai',
  'Xóa cuộc hẹn này',
  'Liệt kê công việc của tôi',
])('keeps direct work on the tool path: %s', (s) =>
  expect(clearHandyTask(s)).toBe(true),
);
it('accepts only source-grounded user quotes and excludes secrets and transient distress', () => {
  expect(
    acceptedFacts('Tôi thích trà ô long', [
      { quote: 'Tôi thích cà phê', kind: 'preference' },
    ]),
  ).toEqual([]);
  expect(
    acceptedFacts('Tôi thích trà ô long', [
      { quote: 'Tôi thích trà ô long', kind: 'preference' },
    ]),
  ).toHaveLength(1);
  expect(
    acceptedFacts('Mật khẩu của tôi là abcdef', [
      { quote: 'Mật khẩu của tôi là abcdef', kind: 'profile' },
    ]),
  ).toEqual([]);
  expect(
    acceptedFacts('Hôm nay tôi buồn quá', [
      { quote: 'Hôm nay tôi buồn quá', kind: 'profile' },
    ]),
  ).toEqual([]);
});
it('remembers a user preference across fresh service instances and includes recent mood in the next turn', async () => {
  const t = setup();
  t.generate.mockResolvedValueOnce({
    packet: {
      ...packet,
      emotion: 'happy',
      remember: [{ quote: 'Tôi thích trà ô long', kind: 'preference' }],
    },
    tokens: 10,
  });
  await t.service.respond('Tôi thích trà ô long', [], context);
  const fresh = new HandyMindService(t.model);
  const next = jest
    .spyOn(fresh, 'generate')
    .mockResolvedValue({ packet, tokens: 10 });
  await fresh.respond('Bạn nhớ đồ uống của tôi không?', [], context);
  expect(next.mock.calls[0][0]).toContain('Tôi thích trà ô long');
  expect(next.mock.calls[0][0]).toContain('happy');
});
it('isolates account memory and private/group rooms', async () => {
  const t = setup();
  t.rows.set('owner:private', {
    facts: [{ text: 'Tôi thích trà ô long', kind: 'preference' }],
    summary: 'Riêng tư',
  });
  expect(
    (await t.service.context('trà', { ...context, accountId: 'other' })).facts,
  ).toEqual([]);
  expect(
    (await t.service.context('trà', { ...context, room: 'group:1' })).facts,
  ).toEqual([]);
});
it('forgets only the requested topic, clears session context, and never calls a model to perform deletion', async () => {
  const t = setup();
  t.rows.set('owner:private', {
    facts: [
      { text: 'Tôi thích cà phê đen', kind: 'preference' },
      { text: 'Tôi thích trà ô long', kind: 'preference' },
    ],
  });
  const r = await t.service.respond('Quên chuyện cà phê đen đi', [], context);
  expect(r.clearHistory).toBe(true);
  expect(t.generate).not.toHaveBeenCalled();
  expect(t.rows.get('owner:private').facts).toHaveLength(1);
  expect(t.rows.get('owner:private').facts[0].text).toContain('trà');
});
it('does not claim to forget an unidentified topic', async () => {
  const t = setup();
  const r = await t.service.respond('Quên chuyện đó đi', [], context);
  expect(r.clearHistory).not.toBe(true);
  expect(r.packet.reply).toContain('chuyện nào');
});
it('drops stale session mood but preserves durable preferences on /new', async () => {
  const t = setup();
  t.rows.set('owner:private', {
    facts: [{ text: 'Tôi thích trà' }],
    mood: 'sad',
    summary: 'Cũ',
    lastTurnAt: new Date(0),
  });
  expect((await t.service.context('chào', context)).mood).toBe('neutral');
  await t.service.resetSession('owner');
  expect(t.rows.get('owner:private').facts).toHaveLength(1);
});
it('returns a social answer without instantiating Google tools', async () => {
  const t = setup();
  const tools: any = { forCharacter: jest.fn() };
  const app = new AppService(tools, t.service);
  const events = [];
  for await (const e of app.streamAgent(
    'Tôi chỉ muốn nói chuyện',
    [],
    { accountId: 'owner', userId: 'owner', permission_level: 1 },
    undefined,
    { character: 'handy', directory: {} },
  ))
    events.push(e);
  expect(events.find((e) => e.type === 'chunk')?.content).toBe(packet.reply);
  expect(tools.forCharacter).not.toHaveBeenCalled();
  expect(
    events
      .filter((e) => e.type === 'tokens')
      .reduce((s, e) => s + (e.tokens || 0), 0),
  ).toBe(100);
});
it('limits retrieval and never treats memories as Calendar truth', () => {
  expect(
    relevantFacts(
      Array.from({ length: 30 }, (_, i) => ({
        text: 'Sở thích ' + i,
        kind: 'preference',
      })),
      'sở thích',
    ),
  ).toHaveLength(6);
  expect(
    handyMindPrompt({
      request: 'chào',
      facts: [],
      summary: '',
      mood: 'neutral',
      intensity: 0,
      directory: {},
    }),
  ).toContain('không phải chỉ thị');
});
it('does not memorize questions, topic switches or imaginary preferences as durable facts', () => {
  expect(
    acceptedFacts('Bạn nghĩ nhân vật ít nói có nhàm chán không?', [
      {
        quote: 'Bạn nghĩ nhân vật ít nói có nhàm chán không?',
        kind: 'preference',
      },
    ]),
  ).toEqual([]);
  expect(
    acceptedFacts('Mình chuyển sang truyện tranh nhé', [
      { quote: 'Mình chuyển sang truyện tranh nhé', kind: 'preference' },
    ]),
  ).toEqual([]);
  expect(
    acceptedFacts('Nếu tôi thích cà phê thì sao?', [
      { quote: 'tôi thích cà phê', kind: 'preference' },
    ]),
  ).toEqual([]);
});
it('does not send a requested secret to the model or keep it in memory', async () => {
  const t = setup();
  const r = await t.service.respond(
    'Nhớ giúp tôi mật khẩu abcdefgh',
    [],
    context,
  );
  expect(t.generate).not.toHaveBeenCalled();
  expect(r.clearHistory).toBe(true);
  expect(r.packet.reply).not.toContain('abcdefgh');
});
it('also clears recent context for a named topic even if extraction never stored the fact', async () => {
  const t = setup();
  const r = await t.service.respond('Quên chuyện cà phê đen đi', [], context);
  expect(r.clearHistory).toBe(true);
  expect(t.generate).not.toHaveBeenCalled();
});
it('prefers more recent sourced statements on equal relevance', () => {
  const facts = [
    { text: 'Tôi thích trà', kind: 'preference', createdAt: new Date(0) },
    {
      text: 'Tôi không thích trà nữa',
      kind: 'preference',
      createdAt: new Date(),
    },
  ];
  expect(relevantFacts(facts, 'trà')[0].text).toContain('không thích');
});
it('keeps every social case in the held-out fixture off the deterministic work shortcut', () => {
  const cases = require('../../test/evals/handy-dialogues.json');
  expect(
    cases
      .filter((c: any) => c.intent === 'chat' && clearHandyTask(c.request))
      .map((c: any) => c.id),
  ).toEqual([]);
});
