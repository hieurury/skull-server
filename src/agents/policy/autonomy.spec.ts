import { canAutoExecute } from './autonomy';
it('auto-executes requested private calendar events and new documents', () => {
  expect(
    canAutoExecute(
      'calendar.create',
      { attendees: [] },
      'đặt lịch họp lúc 9h tối nay',
    ),
  ).toBe(true);
  expect(canAutoExecute('docs.create', {}, 'Tạo Google Docs ghi chú')).toBe(
    true,
  );
  expect(canAutoExecute('drive.createText', {}, 'Lưu file txt mới')).toBe(true);
});
it.each([
  'đừng tạo lịch',
  'chưa tạo lịch',
  'nếu tạo lịch',
  'cho xem trước lịch họp',
  'tạo lịch được không?',
  'Ví dụ tạo lịch họp',
])(
  'does not auto-execute hypothetical/negative/preview requests: %s',
  (text) => {
    expect(canAutoExecute('calendar.create', {}, text)).toBe(false);
  },
);
it('requires review for external sends, guest invitations and existing-file edits', () => {
  expect(canAutoExecute('gmail.send', {}, 'gửi mail cho bạn tôi')).toBe(false);
  expect(
    canAutoExecute(
      'calendar.create',
      { attendees: ['a@example.com'] },
      'tạo lịch họp',
    ),
  ).toBe(false);
  expect(canAutoExecute('docs.append', {}, 'thêm đoạn vào tài liệu')).toBe(
    true,
  );
  expect(canAutoExecute('drive.replaceText', {}, 'ghi đè file này')).toBe(
    false,
  );
  expect(canAutoExecute('docs.create', {}, '')).toBe(false);
});
it('accepts a clear polite Calendar command with trailing punctuation but not a question about the feature', () => {
  expect(
    canAutoExecute(
      'calendar.create',
      { attendees: [] },
      'đặt lịch họp 9h tối nay giúp tôi nhé?',
    ),
  ).toBe(true);
  expect(
    canAutoExecute(
      'calendar.create',
      { attendees: [] },
      'tạo lịch thì nó sẽ gửi thông báo à?',
    ),
  ).toBe(false);
});
