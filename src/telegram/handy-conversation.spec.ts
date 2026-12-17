import { handyDelivery, handyExpressionSchema } from './handy-conversation';
import { replyKind } from './agent-presentation';
const expression = {
  emotion: 'polite',
  delivery: 'sticker',
  sticker: 'hello',
  layout: 'chat',
};
const base = {
  expression,
  request: 'Chào Handy',
  answer: 'Chào. Tôi đây.',
  hasResult: false,
  now: 1000000,
};
it('allows a short social sticker with a complete text fallback', () => {
  expect(handyDelivery(base)).toMatchObject({ sticker: 'hello', text: false });
  expect(handyDelivery({ ...base, lastStickerAt: 999000 })).toMatchObject({
    sticker: undefined,
    text: true,
  });
});
it.each([
  { hasResult: true },
  { request: 'Xem lịch hôm nay' },
  {
    request: 'Tôi buồn quá, gửi sticker nhé',
    expression: { ...expression, emotion: 'sad' },
  },
  { answer: 'a'.repeat(221) },
  { expression: { ...expression, sticker: 'untrusted-file-id' } },
])(
  'keeps substantive results, difficult feelings and invalid proposals as text: %j',
  (override) => {
    expect(handyDelivery({ ...base, ...override })).toMatchObject({
      sticker: undefined,
      text: true,
    });
  },
);
it('honors explicit sticker requests across cooldown without dropping necessary text', () => {
  expect(
    handyDelivery({
      ...base,
      request: 'Gửi sticker chào đi',
      lastStickerAt: 999000,
    }),
  ).toMatchObject({ sticker: 'hello', text: true });
});
it('does not confuse a conditional question with an identity request', () => {
  expect(replyKind('Bạn có thể làm gì khi tôi trùng lịch?')).not.toBe(
    'capabilities',
  );
  expect(replyKind('Bạn là ai?')).toBe('capabilities');
});
it('only accepts known expression vocabulary', () => {
  expect(
    handyExpressionSchema.safeParse({ ...expression, delivery: 'execute' })
      .success,
  ).toBe(false);
});
it('formats structured answers without an identity card', () => {
  const { handyNarrative } = require('./handy-conversation');
  expect(handyNarrative('1. Tra lịch\n2. So sánh ưu tiên')).toContain(
    'HƯỚNG DẪN',
  );
  expect(
    handyNarrative('Một chút. Nhưng việc cần sắp xếp thì cứ đưa tôi.'),
  ).not.toContain('▣');
});
it('uses the new matching emotional assets in ordinary conversation without replacing substantive text', () => {
  expect(
    handyDelivery({
      ...base,
      request: 'Bạn ngại rồi à',
      expression: {
        emotion: 'shy',
        delivery: 'both',
        sticker: 'shy',
        layout: 'chat',
      },
    }),
  ).toMatchObject({ sticker: 'shy', text: true });
  expect(
    handyDelivery({
      ...base,
      request: 'Tôi buồn một chút',
      expression: {
        emotion: 'sad',
        delivery: 'both',
        sticker: 'sad',
        layout: 'chat',
      },
    }),
  ).toMatchObject({ sticker: 'sad', text: true });
  expect(
    handyDelivery({
      ...base,
      request: 'Tôi buồn một chút',
      expression: {
        emotion: 'sad',
        delivery: 'both',
        sticker: 'amused',
        layout: 'chat',
      },
    }),
  ).toMatchObject({ sticker: undefined, text: true });
});
