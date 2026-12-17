import {
  HANDY_WELCOME,
  HANDY_HELP,
  handyConsent,
  handyConfirmationText,
} from './handy-language';
it.each([
  'đồng ý',
  'xác nhận',
  'ok',
  'xóa đi',
  'Ừ',
  'được rồi nhé',
  'Tôi đồng ý',
])('accepts a short clear approval: %s', (text) =>
  expect(handyConsent(text)).toBe('confirm'),
);
it.each(['hủy', 'không xóa', 'dừng lại', 'thôi không cần'])(
  'accepts cancellation: %s',
  (text) => expect(handyConsent(text)).toBe('cancel'),
);
it.each([
  'không đồng ý xóa đâu',
  'ok nhưng đổi giờ trước',
  'xóa đi là có mất không?',
  'tạo lịch mới',
])('does not mistake a different message for approval: %s', (text) =>
  expect(handyConsent(text)).toBeUndefined(),
);
it('keeps onboarding and confirmation free of developer details', () => {
  expect(HANDY_WELCOME + HANDY_HELP).not.toMatch(
    /calendar_prepare|MongoDB|backend|token|\/confirm|permission/,
  );
  const card = handyConfirmationText(
    '▣ HANDY · CHỜ XÁC NHẬN\nXóa · Họp\n21:00–22:00\nMức: Quan trọng\n/confirm ' +
      'x'.repeat(43),
  );
  expect(card).toContain('Xóa cuộc hẹn này nhé?');
  expect(card).not.toMatch(/\/confirm|Quan trọng|x{43}/);
});
