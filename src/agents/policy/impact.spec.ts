import { actionImpact, inferImpact, needsConfirmation } from './impact';
it('uses normal by default and never asks the user to classify', () => {
  expect(inferImpact('xóa lịch họp chiều nay')).toBe('normal');
  expect(actionImpact('calendar.delete', 'xóa đi', {})).toBe('normal');
  expect(actionImpact('calendar.create', 'tạo lịch mức thấp', {})).toBe('low');
});
it('inherits important event impact and prevents lowering a high-consequence operation', () => {
  expect(
    actionImpact(
      'calendar.delete',
      'xóa đi, mức thấp',
      {},
      { impact: 'important' },
    ),
  ).toBe('important');
  expect(actionImpact('gmail.send', 'mức thấp', {})).toBe('important');
  expect(actionImpact('drive.replaceText', '', {})).toBe('critical');
  expect(
    actionImpact('calendar.create', 'cuộc họp cực kỳ quan trọng', {}),
  ).toBe('critical');
});
it.each(['low', 'normal', 'important', 'critical'] as const)(
  'only important/critical need confirmation: %s',
  (value) => {
    expect(needsConfirmation(value)).toBe(
      ['important', 'critical'].includes(value),
    );
  },
);
