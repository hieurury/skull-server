import {
  GoogleBotTools,
  googleToolNames,
  googlePreviewText,
} from './google-bot-tools';
import { BOT_POLICY } from '../../agents/policy/bot-policy';
const actor = { userId: 'owner', accountId: 'account', permission_level: 1 };
function setup() {
  const google = {
    list: jest.fn().mockResolvedValue({
      connections: [{ _id: 'connection', status: 'connected' }],
    }),
  };
  const workspace = {
    read: jest.fn().mockResolvedValue({ messages: [] }),
    prepare: jest.fn().mockResolvedValue({
      confirmation: 'x'.repeat(43),
      preview: {
        operation: 'gmail.send',
        data: { to: ['a@example.com'], subject: 'Test', body: 'Hello' },
      },
    }),
    confirm: jest.fn().mockResolvedValue({ success: true }),
  };
  return {
    google,
    workspace,
    service: new GoogleBotTools(google as any, workspace as any),
  };
}
it('assigns each Google operation to exactly one character and gives Keeper none', () => {
  const operations = Object.values(BOT_POLICY).flatMap((p) => [
    ...p.read,
    ...p.write,
  ]);
  expect(new Set(operations).size).toBe(operations.length);
  expect(googleToolNames('skull')).toEqual([
    'gmail_search',
    'gmail_read',
    'gmail_prepare_send',
  ]);
  expect(googleToolNames('spirit').every((n) => /^(drive|docs)_/.test(n))).toBe(
    true,
  );
  expect(googleToolNames('handy')).toEqual([
    'calendar_list_events',
    'calendar_get_event',
    'calendar_prepare_event',
    'calendar_prepare_update',
    'calendar_prepare_delete',
  ]);
  expect(setup().service.forCharacter('keeper')).toEqual([]);
});
it('takes identity only from trusted config and uses the caller connection', async () => {
  const t = setup();
  const read = t.service
    .forCharacter('skull')
    .find((x) => x.name === 'gmail_read')!;
  const result = await read.invoke(
    { messageId: 'message' },
    { configurable: { principal: actor } },
  );
  expect(t.google.list).toHaveBeenCalledWith(actor);
  expect(t.workspace.read).toHaveBeenCalledWith(actor, 'connection', {
    operation: 'gmail.read',
    data: { messageId: 'message' },
  });
  expect(JSON.parse(String(result))).toEqual({
    type: 'google_data',
    operation: 'gmail.read',
    result: { messages: [] },
  });
});
it('blocks missing identity and level zero before fetching connections', async () => {
  const t = setup();
  const read = t.service.forCharacter('skull')[0];
  await read.invoke({}, {});
  await read.invoke(
    {},
    { configurable: { principal: { ...actor, permission_level: 0 } } },
  );
  expect(t.google.list).not.toHaveBeenCalled();
  expect(t.workspace.read).not.toHaveBeenCalled();
});
it('prepares email without sending and exposes a one-time confirmation preview', async () => {
  const t = setup();
  const send = t.service
    .forCharacter('skull')
    .find((x) => x.name === 'gmail_prepare_send')!;
  const result = JSON.parse(
    String(
      await send.invoke(
        { to: ['a@example.com'], subject: 'Test', body: 'Hello' },
        { configurable: { principal: actor } },
      ),
    ),
  );
  expect(result.type).toBe('google_preview');
  expect(t.workspace.confirm).not.toHaveBeenCalled();
  expect(googlePreviewText(result)).toContain('/confirm ' + 'x'.repeat(43));
  expect(googlePreviewText(result)).toContain('a@example.com');
});
it('restricts confirmation to the receiving bot operation allowlist', async () => {
  const t = setup();
  await t.service.confirm(actor, 'handy', 'x'.repeat(43));
  expect(t.workspace.confirm).toHaveBeenCalledWith(
    actor,
    'connection',
    'x'.repeat(43),
    ['calendar.create', 'calendar.update', 'calendar.delete'],
  );
  await expect(
    t.service.confirm(actor, 'keeper', 'x'.repeat(43)),
  ).rejects.toThrow();
});

it('creates an explicitly requested personal Calendar event with a 60-minute default and no extra confirmation', async () => {
  jest.useFakeTimers({ now: new Date('2026-11-06T10:00:00+07:00') });
  try {
    const t = setup();
    const event = t.service
      .forCharacter('handy', 'đặt lịch họp lúc 9h tối nay')
      .find((t) => t.name === 'calendar_prepare_event')!;
    const data = { title: 'Meeting', start: '2026-11-06T21:00:00+07:00' };
    const config = { configurable: { principal: actor } };
    const first = await event.invoke(data, config);
    await event.invoke(data, config);
    expect(JSON.parse(String(first))).toEqual({
      success: true,
      type: 'google_receipt',
    });
    expect(t.workspace.prepare).toHaveBeenCalledWith(
      actor,
      'connection',
      expect.objectContaining({
        operation: 'calendar.create',
        data: expect.objectContaining({
          end: '2026-11-06T15:00:00.000Z',
          attendees: [],
          timeZone: 'Asia/Ho_Chi_Minh',
        }),
      }),
      { userMessage: 'đặt lịch họp lúc 9h tối nay' },
    );
    expect(t.workspace.confirm).toHaveBeenCalledTimes(1);
  } finally {
    jest.useRealTimers();
  }
});
it('keeps invitations pending even if the user asked to create the meeting', async () => {
  const t = setup();
  const event = t.service
    .forCharacter('handy', 'tạo lịch họp')
    .find((t) => t.name === 'calendar_prepare_event')!;
  const value = await event.invoke(
    {
      title: 'Meeting',
      start: '2026-11-06T21:00:00+07:00',
      attendees: ['a@example.com'],
    },
    { configurable: { principal: actor } },
  );
  expect(JSON.parse(String(value)).type).toBe('google_preview');
  expect(t.workspace.confirm).not.toHaveBeenCalled();
});
it('does not automatically retry an uncertain write within the turn', async () => {
  const t = setup();
  t.workspace.confirm.mockRejectedValue(new Error('timeout'));
  const event = t.service
    .forCharacter('handy', 'đặt lịch họp')
    .find((t) => t.name === 'calendar_prepare_event')!;
  const data = { title: 'Meeting', start: '2026-11-06T21:00:00+07:00' };
  const config = { configurable: { principal: actor } };
  await event.invoke(data, config);
  await event.invoke(data, config);
  expect(t.workspace.confirm).toHaveBeenCalledTimes(1);
  expect(t.workspace.prepare).toHaveBeenCalledTimes(1);
});

it('auto-executes normal event deletion but does not bypass an important action', async () => {
  for (const important of [false, true]) {
    const t = setup();
    t.workspace.prepare.mockResolvedValue({
      confirmation: 'x'.repeat(43),
      confirmationRequired: important,
      impact: important ? 'important' : 'normal',
      preview: { operation: 'calendar.delete', data: { eventId: 'event_123' } },
    } as any);
    const remove = t.service
      .forCharacter('handy', 'xóa đi, tôi bận rồi')
      .find((x) => x.name === 'calendar_prepare_delete')!;
    const result = JSON.parse(
      String(
        await remove.invoke(
          { eventId: 'event_123' },
          { configurable: { principal: actor } },
        ),
      ),
    );
    expect(t.workspace.confirm).toHaveBeenCalledTimes(0);
    expect(result.type).toBe('google_preview');
  }
});
it('corrects double-offset model ranges for a vague relative calendar question', async () => {
  jest.useFakeTimers({ now: new Date('2026-11-06T08:07:00Z') });
  try {
    const t = setup();
    const tool = t.service
      .forCharacter('handy', 'lịch trình thế nào rồi')
      .find((t) => t.name === 'calendar_list_events')!;
    await tool.invoke(
      { from: '2026-11-06T15:07:00Z', to: '2026-11-13T15:07:00Z' },
      { configurable: { principal: actor } },
    );
    expect(t.workspace.read).toHaveBeenCalledWith(actor, 'connection', {
      operation: 'calendar.list',
      data: {
        from: '2026-11-06T08:07:00.000Z',
        to: '2026-11-13T08:07:00.000Z',
      },
    });
  } finally {
    jest.useRealTimers();
  }
});
it('keeps the semantic subject but corrects an incorrect model UTC offset before creating the event', async () => {
  jest.useFakeTimers({ now: new Date('2026-11-06T08:00:00Z') });
  try {
    const t = setup();
    t.workspace.prepare.mockResolvedValue({
      confirmation: 'x'.repeat(43),
      confirmationRequired: false,
    } as any);
    const create = t.service
      .forCharacter(
        'handy',
        'đùa thôi, đặt lịch họp 9h giờ tối nay giúp tôi. Lịch họp bàn luận văn, quan trọng đấy',
      )
      .find((t) => t.name === 'calendar_prepare_event')!;
    await create.invoke(
      {
        title: 'Họp bàn luận văn',
        start: '2026-11-06T21:00:00Z',
        end: '2026-11-06T22:00:00Z',
      },
      { configurable: { principal: actor } },
    );
    expect(t.workspace.prepare).toHaveBeenCalledWith(
      actor,
      'connection',
      expect.objectContaining({
        data: expect.objectContaining({
          title: 'Họp bàn luận văn',
          start: '2026-11-06T21:00:00+07:00',
          end: '2026-11-06T15:00:00.000Z',
        }),
      }),
      expect.anything(),
    );
  } finally {
    jest.useRealTimers();
  }
});
