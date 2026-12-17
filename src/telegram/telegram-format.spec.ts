import { formatTelegramMessages } from './telegram-format';
import { TelegramApi } from './telegram-api';
import { ConfigService } from '@nestjs/config';
it('formats common model Markdown as safe Telegram HTML', () => {
  const text =
    '# Kết quả\n**Đã tạo lịch**\n- **Tên:** Họp\n- `16:00–17:00`\n[Mở lịch](https://calendar.google.com/event?a=1&b=2)';
  const result = formatTelegramMessages(text);
  expect(result).toHaveLength(1);
  expect(result[0].html).toContain('<b>Kết quả</b>');
  expect(result[0].html).toContain('• <b>Tên:</b> Họp');
  expect(result[0].html).toContain('<code>16:00–17:00</code>');
  expect(result[0].html).toContain(
    '<a href="https://calendar.google.com/event?a=1&amp;b=2">Mở lịch</a>',
  );
  expect(result[0].plain).not.toContain('**');
});
it('escapes raw HTML, preserves code verbatim and refuses unsafe link formats', () => {
  const result = formatTelegramMessages(
    "<script>alert(1)</script> & 'quote'\n```txt\n**literal** <b>raw</b>\n```\n[bad](javascript:alert)",
  );
  expect(result[0].html).toContain('&lt;script&gt;');
  expect(result[0].html).toContain(
    '<pre><code>**literal** &lt;b&gt;raw&lt;/b&gt;</code></pre>',
  );
  expect(result[0].html).not.toContain('<a href="javascript:');
});
it('splits long formatted Unicode without breaking tags or surrogate pairs', () => {
  const result = formatTelegramMessages(
    '**' + '😀'.repeat(4500) + '**\n```\n' + '<&'.repeat(4000) + '\n```',
  );
  expect(result.every((x) => x.plain.length <= 3500)).toBe(true);
  expect(result.map((x) => x.plain).join('')).toBe(
    '😀'.repeat(4500) + '\n' + '<&'.repeat(4000),
  );
  for (const item of result) {
    expect((item.html.match(/<b>/g) || []).length).toBe(
      (item.html.match(/<\/b>/g) || []).length,
    );
    expect((item.html.match(/<pre>/g) || []).length).toBe(
      (item.html.match(/<\/pre>/g) || []).length,
    );
  }
});
function setup() {
  const config = {
    get: (key: string) =>
      ({
        TELEGRAM_BOT_TOKEN: '42:' + 'a'.repeat(25),
        TELEGRAM_BOT_USERNAME: 'test_bot',
      })[key],
  };
  return new TelegramApi(config as unknown as ConfigService);
}
afterEach(() => jest.restoreAllMocks());
it('sends HTML with compact link display and reply threading', async () => {
  const fetcher = jest
    .spyOn(global, 'fetch')
    .mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, result: {} }),
    } as Response);
  await setup().send(123, '**Đã tạo**', undefined, 4);
  const body = JSON.parse(String(fetcher.mock.calls[0][1]?.body));
  expect(body).toEqual(
    expect.objectContaining({
      text: '<b>Đã tạo</b>',
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
      reply_parameters: { message_id: 4, allow_sending_without_reply: true },
    }),
  );
});
it('keeps exact preview payloads plain and does not reinterpret their Markdown', async () => {
  const fetcher = jest
    .spyOn(global, 'fetch')
    .mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, result: {} }),
    } as Response);
  await setup().send(123, '**exact original**', undefined, undefined, {
    plain: true,
  });
  const body = JSON.parse(String(fetcher.mock.calls[0][1]?.body));
  expect(body.text).toBe('**exact original**');
  expect(body.parse_mode).toBeUndefined();
});
it('falls back once to readable plain text if Telegram rejects formatting', async () => {
  const fetcher = jest
    .spyOn(global, 'fetch')
    .mockResolvedValueOnce({
      ok: false,
      status: 400,
      json: async () => ({ ok: false, error_code: 400 }),
    } as Response)
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: true, result: {} }),
    } as Response);
  await setup().send(123, '**Hello**');
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body))).toEqual(
    expect.objectContaining({ text: 'Hello' }),
  );
});
it('does not resend after an uncertain network failure', async () => {
  const fetcher = jest
    .spyOn(global, 'fetch')
    .mockRejectedValue(new Error('connection lost'));
  await expect(setup().send(123, '**Hello**')).rejects.toThrow(
    'Telegram API request failed',
  );
  expect(fetcher).toHaveBeenCalledTimes(1);
});
