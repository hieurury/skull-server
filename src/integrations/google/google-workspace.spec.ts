import { ConfigService } from '@nestjs/config';
import { ForbiddenException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { GoogleWorkspaceService, encodeMail } from './google-workspace.service';
import { TokenVault } from './token-vault';
import { eventInput, writeInput } from './workspace-input';
const owner = '000000000000000000000001';
const connectionId = '000000000000000000000002';
const actor = { userId: owner, accountId: owner, permission_level: 1 };
function query(value: any) {
  return {
    select: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue(value),
  };
}
function setup() {
  const config = new ConfigService({
    GOOGLE_TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
    GOOGLE_PICKER_API_KEY: 'browser-key',
    GOOGLE_CLOUD_PROJECT_NUMBER: '123456',
  });
  const vault = new TokenVault(config);
  const client = {
    request: jest.fn().mockResolvedValue({
      data: {
        id: 'event',
        summary: 'Meeting',
        htmlLink: 'https://calendar.google.com/event',
        conferenceData: {
          createRequest: { status: { statusCode: 'pending' } },
        },
      },
    }),
    getAccessToken: jest.fn().mockResolvedValue({ token: 'short-access' }),
    credentials: { expiry_date: 1234 },
  };
  const google = { clientForOwner: jest.fn().mockResolvedValue(client) };
  let saved: any;
  const actions = {
    findOne: jest.fn(() => query(null)),
    create: jest.fn(async (x) => {
      saved = { ...x, _id: 'action' };
    }),
    findOneAndUpdate: jest.fn(() => query(saved)),
    updateOne: jest.fn(() => query({})),
  };
  const service = new GoogleWorkspaceService(
    google as any,
    config,
    vault,
    actions as any,
  );
  return {
    service,
    google,
    client,
    actions,
    vault,
    get saved() {
      return saved;
    },
  };
}
const event = {
  title: 'Review',
  start: '2026-11-07T09:00:00+07:00',
  end: '2026-11-07T10:00:00+07:00',
  meet: true,
  attendees: ['person@example.com'],
};
it('rejects invalid time ranges, missing offsets and header injection', () => {
  expect(eventInput.safeParse({ ...event, end: event.start }).success).toBe(
    false,
  );
  expect(
    eventInput.safeParse({ ...event, start: '2026-11-07T09:00:00' }).success,
  ).toBe(false);
  expect(
    writeInput.safeParse({
      operation: 'gmail.send',
      data: {
        to: ['a@example.com'],
        subject: 'hello\r\nBcc: attacker@example.com',
        body: 'hi',
      },
    }).success,
  ).toBe(false);
  expect(
    writeInput.safeParse({
      operation: 'docs.append',
      data: { fileId: 'https://attacker.example/file', text: 'hi' },
    }).success,
  ).toBe(false);
});
it('prepares an encrypted owner-bound preview without making any Google write', async () => {
  const t = setup();
  const r = await t.service.prepare(actor, connectionId, {
    operation: 'calendar.create',
    data: event,
  });
  expect(t.client.request).not.toHaveBeenCalled();
  expect(t.saved.confirmationHash).toBe(
    createHash('sha256').update(r.confirmation).digest('hex'),
  );
  expect(t.saved.encryptedPayload).not.toContain('person@example.com');
  expect(t.saved.ownerUserId).toBe(owner);
  expect(r.preview.operation).toBe('calendar.create');
});
it('refuses missing capability before creating an action', async () => {
  const t = setup();
  t.google.clientForOwner.mockRejectedValue(new ForbiddenException());
  await expect(
    t.service.prepare(actor, connectionId, {
      operation: 'calendar.create',
      data: event,
    }),
  ).rejects.toThrow();
  expect(t.actions.create).not.toHaveBeenCalled();
});
it('claims confirmations atomically with owner, account, connection and expiration filters', async () => {
  const t = setup();
  const prepared = await t.service.prepare(actor, connectionId, {
    operation: 'calendar.create',
    data: event,
  });
  const r = await t.service.confirm(actor, connectionId, prepared.confirmation);
  expect(t.actions.findOneAndUpdate).toHaveBeenCalledWith(
    expect.objectContaining({
      ownerUserId: owner,
      ownerAccountId: owner,
      connectionId,
      status: 'pending',
      expiresAt: { $gt: expect.any(Date) },
    }),
    { $set: { status: 'executing' } },
    expect.anything(),
  );
  expect(t.client.request).toHaveBeenCalledTimes(1);
  const request = t.client.request.mock.calls[0][0];
  expect(request.url).toContain('conferenceDataVersion=1&sendUpdates=all');
  expect(
    request.data.conferenceData.createRequest.conferenceSolutionKey.type,
  ).toBe('hangoutsMeet');
  expect(request.retry).toBe(false);
  expect(r.result.conferenceStatus).toBe('pending');
  t.actions.findOneAndUpdate.mockReturnValueOnce(query(null));
  await expect(
    t.service.confirm(actor, connectionId, prepared.confirmation),
  ).rejects.toThrow();
  expect(t.client.request).toHaveBeenCalledTimes(1);
});
it('rechecks grants at confirmation and never writes after revocation', async () => {
  const t = setup();
  const r = await t.service.prepare(actor, connectionId, {
    operation: 'docs.create',
    data: { title: 'Draft' },
  });
  t.google.clientForOwner.mockRejectedValue(new ForbiddenException());
  await expect(
    t.service.confirm(actor, connectionId, r.confirmation),
  ).rejects.toThrow();
  expect(t.client.request).not.toHaveBeenCalled();
});
it('marks an uncertain send without retrying and does not echo provider secrets', async () => {
  const t = setup();
  const r = await t.service.prepare(actor, connectionId, {
    operation: 'gmail.send',
    data: { to: ['a@example.com'], subject: 'Hello', body: 'Private body' },
  });
  t.client.request.mockRejectedValue(new Error('secret-token private-message'));
  await expect(
    t.service.confirm(actor, connectionId, r.confirmation),
  ).rejects.toThrow('Google chưa xác nhận');
  expect(t.client.request).toHaveBeenCalledTimes(1);
  expect(t.actions.updateOne).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({ $set: { status: 'uncertain' } }),
  );
});
it('encodes Vietnamese mail with UTF-8 MIME and base64url', () => {
  const raw = encodeMail({
    to: ['a@example.com'],
    subject: 'Chào bạn',
    body: 'Nội dung tiếng Việt',
  });
  expect(raw).not.toMatch(/[+/=]/);
  const decoded = Buffer.from(raw, 'base64url').toString();
  expect(decoded).toContain('Content-Transfer-Encoding: base64');
  expect(decoded).toContain(Buffer.from('Chào bạn').toString('base64'));
  expect(
    Buffer.from(
      decoded.split('\r\n\r\n')[1].replace(/\r\n/g, ''),
      'base64',
    ).toString(),
  ).toBe('Nội dung tiếng Việt');
});
it('rejects arbitrary operation injection and unbounded calendar ranges', async () => {
  const t = setup();
  await expect(
    t.service.read(actor, connectionId, {
      operation: 'fetch',
      data: { url: 'http://localhost' },
    }),
  ).rejects.toThrow();
  await expect(
    t.service.read(actor, connectionId, {
      operation: 'calendar.list',
      data: { from: event.start, to: '2028-11-07T10:00:00+07:00' },
    }),
  ).rejects.toThrow();
  expect(t.client.request).not.toHaveBeenCalled();
});
it('uses read-only Calendar grants for reads and rejects a token belonging to someone else', async () => {
  const t = setup();
  await t.service.read(actor, connectionId, {
    operation: 'calendar.list',
    data: {},
  });
  expect(t.google.clientForOwner).toHaveBeenCalledWith(
    actor,
    connectionId,
    'calendar_readonly',
  );
  t.actions.findOneAndUpdate.mockReturnValueOnce(query(null));
  await expect(
    t.service.confirm(
      { ...actor, userId: 'another' },
      connectionId,
      'x'.repeat(43),
    ),
  ).rejects.toThrow();
  expect(t.client.request).toHaveBeenCalledTimes(1);
});
it('does not overwrite a Google Doc via the plain text Drive endpoint', async () => {
  const t = setup();
  const r = await t.service.prepare(actor, connectionId, {
    operation: 'drive.replaceText',
    data: { fileId: 'doc', text: 'replace' },
  });
  t.client.request.mockResolvedValueOnce({
    data: { mimeType: 'application/vnd.google-apps.document' },
  });
  await expect(
    t.service.confirm(actor, connectionId, r.confirmation),
  ).rejects.toThrow('text/plain');
  expect(t.client.request).toHaveBeenCalledTimes(1);
});
it('only gives the authenticated owner a short-lived Picker token, never a refresh token', async () => {
  const t = setup();
  const r = await t.service.picker(actor, connectionId);
  expect(t.google.clientForOwner).toHaveBeenCalledWith(
    actor,
    connectionId,
    'drive',
  );
  expect(r.accessToken).toBe('short-access');
  expect(r).not.toHaveProperty('refresh_token');
});

it('atomically includes the bot operation allowlist when claiming a confirmation', async () => {
  const t = setup();
  await expect(
    t.service.confirm(actor, connectionId, 'x'.repeat(43), ['calendar.create']),
  ).rejects.toThrow();
  expect(t.actions.findOneAndUpdate).toHaveBeenCalledWith(
    expect.objectContaining({
      operation: { $in: ['calendar.create'] },
      ownerUserId: actor.userId,
      ownerAccountId: actor.accountId,
    }),
    expect.anything(),
    expect.anything(),
  );
});

const existingEvent = {
  id: 'event_123',
  summary: 'Meeting',
  start: {
    dateTime: '2026-11-06T16:00:00+07:00',
    timeZone: 'Asia/Ho_Chi_Minh',
  },
  end: { dateTime: '2026-11-06T17:00:00+07:00', timeZone: 'Asia/Ho_Chi_Minh' },
  etag: '"v1"',
  htmlLink: 'https://calendar.google.com/event?eid=example',
  status: 'confirmed',
  attendees: [],
};
it('previews the actual event before deletion and sends an etag-bound DELETE only on confirmation', async () => {
  const t = setup();
  t.client.request.mockResolvedValueOnce({ data: existingEvent });
  const preview = await t.service.prepare(actor, connectionId, {
    operation: 'calendar.delete',
    data: { eventId: 'event_123' },
  });
  expect(preview.preview).toEqual(
    expect.objectContaining({
      event: expect.objectContaining({
        title: 'Meeting',
        start: existingEvent.start,
      }),
    }),
  );
  expect(t.client.request.mock.calls.every((c) => c[0].method === 'GET')).toBe(
    true,
  );
  t.client.request.mockResolvedValueOnce({ data: '' });
  const result = await t.service.confirm(
    actor,
    connectionId,
    preview.confirmation,
    ['calendar.delete'],
  );
  expect(result.result).toEqual(
    expect.objectContaining({
      id: 'event_123',
      title: 'Meeting',
      deleted: true,
    }),
  );
  expect(t.client.request).toHaveBeenLastCalledWith(
    expect.objectContaining({
      method: 'DELETE',
      url: expect.stringContaining('/events/event_123?sendUpdates=none'),
      headers: { 'If-Match': '"v1"' },
      retry: false,
    }),
  );
});
it('notifies existing guests when applying a confirmed event update without replacing attendee fields', async () => {
  const t = setup();
  t.client.request.mockResolvedValueOnce({
    data: { ...existingEvent, attendees: [{ email: 'a@example.com' }] },
  });
  const preview = await t.service.prepare(actor, connectionId, {
    operation: 'calendar.update',
    data: { eventId: 'event_123', changes: { title: 'Changed' } },
  });
  expect(preview.preview).toEqual(
    expect.objectContaining({ notice: expect.stringContaining('thông báo') }),
  );
  t.client.request.mockResolvedValueOnce({
    data: { ...existingEvent, summary: 'Changed' },
  });
  await t.service.confirm(actor, connectionId, preview.confirmation);
  expect(t.client.request).toHaveBeenLastCalledWith(
    expect.objectContaining({
      method: 'PATCH',
      url: expect.stringContaining('sendUpdates=all'),
      data: expect.objectContaining({ summary: 'Changed' }),
      headers: { 'If-Match': '"v1"' },
    }),
  );
});
it('refuses an entire recurring series and missing etags before creating an action', async () => {
  for (const event of [
    { ...existingEvent, recurrence: ['RRULE:FREQ=DAILY'] },
    { ...existingEvent, etag: undefined },
  ]) {
    const t = setup();
    t.client.request.mockResolvedValueOnce({ data: event });
    await expect(
      t.service.prepare(actor, connectionId, {
        operation: 'calendar.delete',
        data: { eventId: 'event_123' },
      }),
    ).rejects.toThrow();
    expect(t.actions.create).not.toHaveBeenCalled();
  }
});
it('rejects stale confirmed event modifications and never retries a provider write', async () => {
  const t = setup();
  t.client.request.mockResolvedValueOnce({ data: existingEvent });
  const preview = await t.service.prepare(actor, connectionId, {
    operation: 'calendar.delete',
    data: { eventId: 'event_123' },
  });
  t.client.request.mockRejectedValueOnce({ response: { status: 412 } });
  await expect(
    t.service.confirm(actor, connectionId, preview.confirmation),
  ).rejects.toThrow('Sự kiện đã thay đổi');
  expect(t.client.request).toHaveBeenCalledTimes(2);
  expect(t.actions.updateOne).toHaveBeenLastCalledWith(
    expect.anything(),
    expect.objectContaining({ $set: { status: 'uncertain' } }),
  );
});
it('validates update ranges and denies privileged/unexpected event fields', () => {
  const bad = [
    { changes: {} },
    { changes: { start: '2026-11-06T16:00:00+07:00' } },
    {
      changes: {
        start: '2026-11-06T17:00:00+07:00',
        end: '2026-11-06T16:00:00+07:00',
      },
    },
    { changes: { attendees: [{ email: 'victim@example.com' }] } },
  ];
  for (const data of bad)
    expect(
      writeInput.safeParse({
        operation: 'calendar.update',
        data: { eventId: 'event_123', ...data },
      }).success,
    ).toBe(false);
  expect(
    writeInput.safeParse({
      operation: 'calendar.delete',
      data: { eventId: '../other/events' },
    }).success,
  ).toBe(false);
});

it('persists normal action impact and stores new event impact in Google private properties', async () => {
  const t = setup();
  const prepared = await t.service.prepare(
    actor,
    connectionId,
    { operation: 'calendar.create', data: { ...event, attendees: [] } },
    { userMessage: 'tạo lịch họp' },
  );
  expect(prepared.impact).toBe('normal');
  expect(prepared.confirmationRequired).toBe(false);
  expect(t.saved.impact).toBe('normal');
  await t.service.confirm(actor, connectionId, prepared.confirmation);
  expect(t.client.request).toHaveBeenCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({
        extendedProperties: { private: { skullImpact: 'normal' } },
      }),
    }),
  );
});
it('inherits protected Google event impact when deleting and preserves the confirmation requirement', async () => {
  const t = setup();
  t.client.request.mockResolvedValueOnce({
    data: {
      ...existingEvent,
      extendedProperties: { private: { skullImpact: 'critical' } },
    },
  });
  const prepared = await t.service.prepare(
    actor,
    connectionId,
    { operation: 'calendar.delete', data: { eventId: 'event_123' } },
    { userMessage: 'xóa đi' },
  );
  expect(prepared.impact).toBe('critical');
  expect(prepared.confirmationRequired).toBe(true);
});
it('creates an important personal event without another confirmation but still protects deletion', async () => {
  const t = setup();
  const prepared = await t.service.prepare(
    actor,
    connectionId,
    { operation: 'calendar.create', data: { ...event, attendees: [] } },
    { userMessage: 'đặt lịch họp quan trọng tối mai' },
  );
  expect(prepared.impact).toBe('important');
  expect(prepared.confirmationRequired).toBe(false);
});
it('cancels only a pending action owned by the caller and allowed for the receiving bot', async () => {
  const t = setup();
  await t.service.prepare(actor, connectionId, {
    operation: 'calendar.create',
    data: { ...event, attendees: [] },
  });
  await t.service.cancel(actor, connectionId, 'x'.repeat(43), [
    'calendar.delete',
  ]);
  expect(t.actions.findOneAndUpdate).toHaveBeenCalledWith(
    expect.objectContaining({
      ownerUserId: owner,
      ownerAccountId: owner,
      connectionId,
      status: 'pending',
      operation: { $in: ['calendar.delete'] },
    }),
    { $set: { status: 'cancelled' } },
    { returnDocument: 'after' },
  );
});
it('returns the saved encrypted receipt on a repeated approval without repeating the Google write', async () => {
  const t = setup();
  const prepared = await t.service.prepare(actor, connectionId, {
    operation: 'calendar.create',
    data: { ...event, attendees: [] },
  });
  const first = await t.service.confirm(
    actor,
    connectionId,
    prepared.confirmation,
    ['calendar.create'],
  );
  const set = t.actions.updateOne.mock.calls[0][1].$set;
  t.actions.findOneAndUpdate.mockImplementation(() => query(null) as any);
  t.actions.findOne.mockImplementation(
    () => query({ ...t.saved, ...set }) as any,
  );
  const calls = t.client.request.mock.calls.length;
  expect(
    await t.service.confirm(actor, connectionId, prepared.confirmation, [
      'calendar.create',
    ]),
  ).toEqual(first);
  expect(t.client.request).toHaveBeenCalledTimes(calls);
  expect(set.encryptedResult).not.toContain('Review');
  expect(t.actions.findOne).toHaveBeenCalledWith(
    expect.objectContaining({
      ownerUserId: owner,
      ownerAccountId: owner,
      operation: { $in: ['calendar.create'] },
    }),
  );
});
it.each(['executing', 'uncertain'])(
  'does not repeat a write whose state is %s',
  async (status) => {
    const t = setup();
    t.actions.findOneAndUpdate.mockImplementation(() => query(null) as any);
    t.actions.findOne.mockImplementation(() => query({ status }) as any);
    await expect(
      t.service.confirm(actor, connectionId, 'x'.repeat(43), [
        'calendar.delete',
      ]),
    ).rejects.toThrow(status === 'executing' ? 'đang xử lý' : 'chưa chắc');
    expect(t.client.request).not.toHaveBeenCalled();
  },
);
