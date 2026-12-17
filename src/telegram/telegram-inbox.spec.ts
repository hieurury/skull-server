import { TelegramPoller } from './telegram-poller';
import { TelegramApiError } from './telegram-api';
const q = (value: any) => ({
  select: jest.fn().mockReturnThis(),
  exec: jest.fn(async () => value),
});
const cb = {
  update_id: 10,
  callback_query: {
    id: 'tap',
    data: 'hc:' + 'x'.repeat(43),
    from: { id: 123 },
    message: { message_id: 7, chat: { id: 123, type: 'private' } },
  },
};
function setup(rows: any[] = []) {
  const events: string[] = [];
  const api: any = {
    botId: () => '42',
    username: () => 'test_bot',
    enabled: () => true,
    verify: jest.fn(),
    answerCallback: jest.fn(async () => {
      events.push('ack');
    }),
    processingButtons: jest.fn(async () => {
      events.push('loading');
    }),
    clearButtons: jest.fn(async () => {}),
    send: jest.fn(async () => {}),
  };
  const inbox: any = {
    init: jest.fn(),
    updateOne: jest.fn((f: any, u: any) => {
      events.push('persist');
      const r = rows.find((r) => r._id === f._id);
      if (r) Object.assign(r, u.$set);
      return q({});
    }),
    findOneAndUpdate: jest.fn((f: any, u: any) => {
      let row = rows.find(
        (r) =>
          r.status === f.status &&
          (f.status !== 'pending' || !f.chatKey.$nin.includes(r.chatKey)) &&
          (f.status !== 'processing' || r.leaseUntil < new Date()),
      );
      if (row) Object.assign(row, u.$set);
      return q(row);
    }),
  };
  const cursors: any = {
    findOneAndUpdate: () => q({ offset: 0 }),
    updateOne: jest.fn(() => {
      events.push('cursor');
      return q({});
    }),
  };
  const chat: any = { handle: jest.fn(async () => {}) };
  const poller = new TelegramPoller(api, chat, cursors, inbox);
  return { api, inbox, cursors, chat, poller, events, rows };
}
async function until(check: () => boolean) {
  for (let i = 0; i < 30 && !check(); i++)
    await new Promise((r) => setTimeout(r, 5));
  expect(check()).toBe(true);
}
it('acknowledges and persists a button without waiting for an active slow task', async () => {
  const t = setup();
  let release!: () => void;
  t.chat.handle.mockImplementation(
    () =>
      new Promise<void>((r) => {
        release = r;
      }),
  );
  const running = (t.poller as any).runJob({
    _id: 'active',
    chatKey: '123',
    payload: { update_id: 1 },
  });
  await (t.poller as any).enqueue(cb);
  expect(t.events.slice(0, 3)).toEqual(['ack', 'loading', 'persist']);
  expect(t.inbox.updateOne).toHaveBeenCalledWith(
    { botId: '42', updateId: 10 },
    expect.objectContaining({
      $setOnInsert: expect.objectContaining({
        status: 'pending',
        payload: expect.objectContaining({ callbackAcknowledged: true }),
      }),
    }),
    { upsert: true },
  );
  release();
  await running;
  await t.poller.onModuleDestroy();
});
it('advances the transport cursor only after durable persistence', async () => {
  const t = setup();
  (t.poller as any).work = async () => {};
  t.api.updates = jest
    .fn()
    .mockResolvedValueOnce([cb])
    .mockRejectedValue(new TelegramApiError(409));
  await t.poller.onModuleInit();
  await (t.poller as any).running;
  expect(t.events.indexOf('persist')).toBeLessThan(t.events.indexOf('cursor'));
  expect(t.chat.handle).not.toHaveBeenCalled();
  await t.poller.onModuleDestroy();
});
it('resumes pending rows after restart and serializes each chat while another chat can progress', async () => {
  const t = setup([
    { _id: '1', chatKey: 'a', status: 'pending', payload: { update_id: 1 } },
    { _id: '2', chatKey: 'a', status: 'pending', payload: { update_id: 2 } },
    { _id: '3', chatKey: 'b', status: 'pending', payload: { update_id: 3 } },
  ]);
  let release!: () => void;
  t.chat.handle.mockImplementation((u: any) =>
    u.update_id === 1
      ? new Promise<void>((r) => {
          release = r;
        })
      : Promise.resolve(),
  );
  (t.poller as any).worker = (t.poller as any).work();
  await until(() => t.chat.handle.mock.calls.length >= 2);
  expect(t.chat.handle.mock.calls.map((c) => c[0].update_id)).toEqual([1, 3]);
  release();
  await until(() => t.chat.handle.mock.calls.length === 3);
  expect(t.chat.handle.mock.calls[2][0].update_id).toBe(2);
  await t.poller.onModuleDestroy();
});
it('does not replay an interrupted mutation and instead informs the user', async () => {
  const t = setup([
    {
      _id: 'stale',
      chatKey: '123',
      status: 'processing',
      leaseUntil: new Date(0),
      payload: cb,
    },
  ]);
  (t.poller as any).worker = (t.poller as any).work();
  await until(() => t.api.send.mock.calls.length === 1);
  expect(t.chat.handle).not.toHaveBeenCalled();
  expect(t.rows[0].status).toBe('uncertain');
  expect(t.api.clearButtons).toHaveBeenCalledWith(123, 7, expect.anything());
  await t.poller.onModuleDestroy();
});
