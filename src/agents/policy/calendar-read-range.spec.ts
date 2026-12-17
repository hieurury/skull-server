import { calendarReadRange } from './calendar-read-range';
const now = new Date('2026-11-06T08:07:00Z');
it('does not add the Vietnam offset twice on the reported vague query', () => {
  expect(calendarReadRange('lịch trình thế nào rồi', now)).toEqual({
    from: '2026-11-06T08:07:00.000Z',
    to: '2026-11-13T08:07:00.000Z',
  });
});
it('anchors today and tomorrow to complete Vietnam days', () => {
  expect(calendarReadRange('xem lịch hôm nay', now)).toEqual({
    from: '2026-11-05T17:00:00.000Z',
    to: '2026-11-06T17:00:00.000Z',
  });
  expect(calendarReadRange('xem lịch ngày mai', now)?.from).toBe(
    '2026-11-06T17:00:00.000Z',
  );
});
it.each([
  'xem lịch ngày 7/11',
  'xem lịch tháng sau',
  'xem lịch từ 9h đến 11h hôm nay',
  'xem lịch hôm nay và ngày mai',
])('leaves complex ranges to the agent: %s', (q) => {
  expect(calendarReadRange(q, now)).toBeUndefined();
});
