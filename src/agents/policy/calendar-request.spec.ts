import { personalCalendarRequest } from './calendar-request';
const now = new Date('2026-11-06T05:30:00Z');
it('executes the reported Vietnamese request with defaults without a model question', () => {
  expect(personalCalendarRequest('tạo lịch họp vào 4h chiều nay', now)).toEqual(
    {
      title: 'Họp',
      start: '2026-11-06T16:00:00+07:00',
      end: '2026-11-06T10:00:00.000Z',
      timeZone: 'Asia/Ho_Chi_Minh',
      attendees: [],
      meet: false,
    },
  );
});
it('preserves subjects and accepts tomorrow and explicit duration', () => {
  const result = personalCalendarRequest(
    'đặt lịch họp nhóm luận vào 9h tối mai trong 2 giờ',
    now,
  )!;
  expect(result.title).toBe('Họp nhóm luận');
  expect(result.start).toBe('2026-11-07T21:00:00+07:00');
  expect(result.end).toBe('2026-11-07T16:00:00.000Z');
});
it.each([
  'không tạo lịch họp vào 4h chiều nay',
  'tạo lịch họp 4h chiều nay với Nam',
  'tạo lịch họp 4h chiều nay kèm Meet',
  'tạo lịch họp 4h chiều nay và 6h chiều nay',
  'tạo lịch họp 4h',
  'tạo lịch họp 9h sáng nay',
  'tạo lịch họp từ 4h đến 6h chiều nay',
  'tạo lịch họp ngày 7/11 lúc 4h chiều nay',
])('does not guess complex or past requests: %s', (text) => {
  expect(personalCalendarRequest(text, now)).toBeNull();
});
it('uses the Vietnam date even across a UTC date boundary', () => {
  expect(
    personalCalendarRequest(
      'tạo lịch họp vào 4h chiều nay',
      new Date('2026-11-06T19:00:00Z'),
    )?.start,
  ).toBe('2026-11-07T16:00:00+07:00');
});
it('leaves the reported compound request to semantic parsing instead of using the conversational preface as title', () => {
  expect(
    personalCalendarRequest(
      'đùa thôi, đặt lịch họp 9h giờ tối nay giúp tôi. Lịch họp bàn luận văn, quan trọng đấy',
      now,
    ),
  ).toBeNull();
  expect(
    personalCalendarRequest(
      'đặt lịch họp 9h tối nay. Tên là bàn luận văn',
      now,
    ),
  ).toBeNull();
});
