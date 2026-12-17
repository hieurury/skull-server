import { TelegramApi } from './telegram-api';
import { ConfigService } from '@nestjs/config';
import * as renderer from './pixel-card-renderer';
function api() {
  return new TelegramApi({
    get: (key: string) =>
      ({
        TELEGRAM_BOT_TOKEN: '42:' + 'a'.repeat(24),
        TELEGRAM_BOT_USERNAME: 'test_bot',
      })[key],
  } as unknown as ConfigService);
}
const text =
  '`▣ HANDY · ĐÃ TẠO`\nHọp\n[↗ Mở lịch](https://calendar.google.com/event?eid=actual)';
afterEach(() => jest.restoreAllMocks());
it('uploads locally rendered PNG without duplicate caption, preserving action link and reply context', async () => {
  jest
    .spyOn(renderer, 'renderPixelCard')
    .mockResolvedValue(new Uint8Array([1, 2, 3]));
  const fetcher = jest.spyOn(global, 'fetch').mockResolvedValue({
    ok: true,
    json: async () => ({ ok: true, result: {} }),
  } as Response);
  await api().send(123, text, undefined, 5);
  const form = fetcher.mock.calls[0][1]?.body as FormData;
  expect(String(fetcher.mock.calls[0][0]).endsWith('/sendPhoto')).toBe(true);
  expect(form.get('photo')).toBeInstanceOf(Blob);
  expect(form.get('caption')).toBeNull();
  expect(
    JSON.parse(String(form.get('reply_markup'))).inline_keyboard[0][0].url,
  ).toContain('calendar.google.com');
  expect(JSON.parse(String(form.get('reply_parameters'))).message_id).toBe(5);
});
it('falls back to text if rendering or Telegram photo validation fails', async () => {
  jest
    .spyOn(renderer, 'renderPixelCard')
    .mockRejectedValue(new Error('no renderer'));
  const fetcher = jest.spyOn(global, 'fetch').mockResolvedValue({
    ok: true,
    json: async () => ({ ok: true, result: {} }),
  } as Response);
  await api().send(123, text);
  expect(String(fetcher.mock.calls[0][0]).endsWith('/sendMessage')).toBe(true);
});
it('does not duplicate a photo after an uncertain network error', async () => {
  jest
    .spyOn(renderer, 'renderPixelCard')
    .mockResolvedValue(new Uint8Array([1]));
  const fetcher = jest
    .spyOn(global, 'fetch')
    .mockRejectedValue(new Error('network'));
  await expect(api().send(123, text)).rejects.toThrow(
    'Telegram API request failed',
  );
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it('keeps Telegram handoff links as buttons even when the card has no caption', async () => {
  jest
    .spyOn(renderer, 'renderPixelCard')
    .mockResolvedValue(new Uint8Array([1]));
  const fetcher = jest.spyOn(global, 'fetch').mockResolvedValue({
    ok: true,
    json: async () => ({ ok: true, result: {} }),
  } as Response);
  await api().send(
    123,
    '`▣ HANDY · TRẠNG THÁI`\nTìm Keeper ở đây:\nhttps://t.me/hieurury_keeper_bot',
  );
  const form = fetcher.mock.calls[0][1]?.body as FormData;
  expect(form.get('caption')).toBeNull();
  expect(
    JSON.parse(String(form.get('reply_markup'))).inline_keyboard[0][0].url,
  ).toBe('https://t.me/hieurury_keeper_bot');
});
it('keeps long data or unsupported links as text rather than hiding truncated data in an image', async () => {
  const render = jest
    .spyOn(renderer, 'renderPixelCard')
    .mockResolvedValue(new Uint8Array([1]));
  const fetcher = jest.spyOn(global, 'fetch').mockResolvedValue({
    ok: true,
    json: async () => ({ ok: true, result: {} }),
  } as Response);
  await api().send(
    123,
    '`▣ SPIRIT · THÔNG TIN`\n' +
      Array.from({ length: 17 }, (_, i) => 'Dòng ' + i).join('\n'),
  );
  await api().send(
    123,
    '`▣ SPIRIT · THÔNG TIN`\nNguồn https://example.com/article',
  );
  expect(render).not.toHaveBeenCalled();
  expect(
    fetcher.mock.calls.every((x) => String(x[0]).endsWith('/sendMessage')),
  ).toBe(true);
});

it('resolves sticker file IDs for the receiving bot, caches them, and sends silently', async () => {
  const fetcher = jest.spyOn(global, 'fetch').mockImplementation(
    async (url) =>
      ({
        ok: true,
        json: async () => ({
          ok: true,
          result: String(url).endsWith('/getStickerSet')
            ? {
                stickers: [
                  {
                    file_unique_id: 'AgADuiMAArwtcVc',
                    file_id: 'bot-scoped-hello',
                  },
                ],
              }
            : {},
        }),
      }) as Response,
  );
  const client = api();
  await client.sendHandySticker(123, 'hello');
  await client.sendHandySticker(123, 'hello');
  expect(
    fetcher.mock.calls.filter((c) => String(c[0]).endsWith('/getStickerSet')),
  ).toHaveLength(1);
  const sent = JSON.parse(String(fetcher.mock.calls[1][1]?.body));
  expect(sent).toEqual({
    chat_id: 123,
    sticker: 'bot-scoped-hello',
    disable_notification: true,
  });
});
it('does not choose another expression when the requested sticker is missing', async () => {
  jest.spyOn(global, 'fetch').mockResolvedValue({
    ok: true,
    json: async () => ({ ok: true, result: { stickers: [] } }),
  } as Response);
  await expect(api().sendHandySticker(123, 'hello')).rejects.toThrow(
    'unavailable',
  );
  expect(fetch).toHaveBeenCalledTimes(1);
});
it('sends short confirmation buttons instead of putting the action code in the text', async () => {
  const fetcher = jest
    .spyOn(global, 'fetch')
    .mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, result: { message_id: 1 } }),
    } as Response);
  await api().sendConfirmation(123, 'Xóa cuộc hẹn này nhé?', 'x'.repeat(43));
  const body = JSON.parse(String(fetcher.mock.calls[0][1]?.body));
  expect(body.text).not.toContain('x'.repeat(43));
  expect(body.reply_markup.inline_keyboard[0]).toEqual([
    { text: 'Đồng ý', callback_data: 'hc:' + 'x'.repeat(43) },
    { text: 'Hủy', callback_data: 'hx:' + 'x'.repeat(43) },
  ]);
});
