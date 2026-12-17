import { allowInternalTaskTools, inferTaskOwner } from './bot-policy';
it.each([
  'đặt lịch hẹn họp nhóm luận vào 9h tối nay nhé',
  'có đưa lịch vào calendar?',
  'Xem lịch 7 ngày tới',
  'tạo sự kiện cho công việc lúc 9h',
  'hello',
])(
  'does not expose internal task writes for Calendar/default requests: %s',
  (text) => {
    expect(allowInternalTaskTools(text)).toBe(false);
  },
);
it.each([
  'liệt kê công việc của tôi',
  'tạo checklist mua sắm',
  'tạo kế hoạch nội bộ',
  'xem task đang làm',
])('allows explicitly internal task/plan work: %s', (text) => {
  expect(allowInternalTaskTools(text)).toBe(true);
});
it('preserves business ownership', () => {
  expect(inferTaskOwner('đặt lịch họp')).toBe('handy');
  expect(inferTaskOwner('gửi mail')).toBe('skull');
  expect(inferTaskOwner('tạo Google Docs')).toBe('spirit');
  expect(inferTaskOwner('xem hạn mức')).toBe('keeper');
});
