import { handyCalendarData } from './handy-results';
import { pixelCardSvg } from './pixel-card-renderer';
import { presentReply } from './agent-presentation';
const event = (day: string, title: string) => ({
  id: title,
  summary: title,
  start: { dateTime: day + 'T09:00:00+07:00' },
  end: { dateTime: day + 'T10:00:00+07:00' },
});
it('uses a day timeline for one local day and a table for multiple days', () => {
  const single = handyCalendarData('calendar.list', {
    items: [event('2026-11-06', 'Họp A'), event('2026-11-06', 'Họp B')],
  });
  expect(single).toContain('LỊCH NGÀY');
  expect(single).toContain('09:00–10:00 | Họp A');
  const multi = handyCalendarData('calendar.list', {
    items: [event('2026-11-06', 'Họp A'), event('2026-11-07', 'Họp B')],
  });
  expect(multi).toContain('LỊCH NHIỀU NGÀY');
  expect(pixelCardSvg(multi)).toContain('SỰ KIỆN');
});
it('reports an actual empty query range without falsely claiming the whole day is free', () => {
  const message = handyCalendarData('calendar.list', {
    items: [],
    range: {
      from: '2026-11-06T14:00:00+07:00',
      to: '2026-11-13T14:00:00+07:00',
    },
  });
  expect(message).toContain('KHÔNG CÓ LỊCH');
  expect(message).toContain('06/11/2026');
  expect(message).not.toContain('rảnh cả ngày');
  const svg = pixelCardSvg(message);
  expect(svg).not.toContain('SKULL MEMBER');
  expect(svg).not.toContain('YOUR TEAM');
  expect(svg).not.toContain('data:image');
});
it('only draws event-count charts on request and reports incomplete pages', () => {
  const data = {
    items: [
      event('2026-11-06', 'A'),
      event('2026-11-06', 'B'),
      event('2026-11-07', 'C'),
    ],
    nextPageToken: 'more',
  };
  const message = handyCalendarData(
    'calendar.list',
    data,
    'cho tôi biểu đồ phân bổ lịch',
  );
  expect(message).toContain('PHÂN BỔ LỊCH');
  expect(message).toContain('06/11/2026 | 2');
  expect(message).toContain('Còn lịch chưa hiển thị');
  expect(handyCalendarData('calendar.list', data, 'xem lịch')).not.toContain(
    'PHÂN BỔ LỊCH',
  );
});
it.each(['ĐÃ TẠO', 'ĐÃ SỬA', 'ĐÃ XÓA', 'TRẠNG THÁI', 'THÔNG TIN', 'TÁC VỤ'])(
  'never uses the ID card for a %s result',
  (state) => {
    const svg = pixelCardSvg(
      '`▣ HANDY · ' + state + '`\nHọp\n06/11 · 16:00–17:00',
    );
    expect(svg).not.toContain('SKULL MEMBER');
    expect(svg).not.toContain('YOUR TEAM');
    expect(svg).not.toContain('data:image');
  },
);
it('does not allow model-generated identity headers to override a task result view', () => {
  const text = presentReply(
    'handy',
    'xem lịch của tôi',
    '`▣ HANDY · CHỨC NĂNG`\nKhông có lịch.',
  );
  expect(text).toContain('DANH SÁCH');
  expect(text).not.toContain('CHỨC NĂNG');
});

it('recognizes a plain Vietnamese chart request, not only a longer statistics phrase', () => {
  const message = handyCalendarData(
    'calendar.list',
    { items: [event('2026-11-06', 'A')] },
    'biểu đồ lịch',
  );
  expect(message).toContain('PHÂN BỔ LỊCH');
  expect(pixelCardSvg(message)).toContain('width="480"');
});

it('uses task and plan tables with actual stored status/progress, distinct from Calendar', () => {
  const { handyInternalResult } = require('./handy-results');
  const task = handyInternalResult('list_tasks', {
    success: true,
    tasks: [{ title: 'Viết báo cáo', status: 'pending', priority: 'high' }],
  });
  expect(task).toContain('Chờ | Cao | Viết báo cáo');
  expect(task).toContain('Nội bộ Skull');
  const svg = pixelCardSvg(task);
  expect(svg).toContain('TRẠNG THÁI');
  expect(svg).toContain('ƯU TIÊN');
  expect(svg).not.toContain('data:image');
  const plan = handyInternalResult('list_plans', {
    success: true,
    plans: [
      {
        title: 'Luận văn',
        status: 'active',
        stats: { progressPercentage: 50 },
      },
    ],
  });
  expect(plan).toContain('50%');
  expect(pixelCardSvg(plan)).toContain('TIẾN ĐỘ');
  expect(
    handyInternalResult('list_tasks', { success: false, error: 'denied' }),
  ).toBe('');
  expect(
    handyInternalResult('list_tasks', { success: true, tasks: [] }),
  ).toContain('KHÔNG CÓ CÔNG VIỆC');
});
