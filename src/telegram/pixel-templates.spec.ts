import { pixelCalendarCard, fillTemplate } from './pixel-templates';
it('renders a compact data-driven pixel card with a short validated link', () => {
  const card = pixelCalendarCard('calendar.create', {
    title: 'Họp',
    start: { dateTime: '2026-11-06T16:00:00+07:00' },
    end: { dateTime: '2026-11-06T17:00:00+07:00' },
    url: 'https://calendar.google.com/event?eid=example',
  });
  expect(card).toContain('`▣ HANDY · ĐÃ TẠO`');
  expect(card).toContain('16:00–17:00');
  expect(card.split('\n')).toHaveLength(4);
  expect(card).toContain('[↗ Mở lịch]');
  expect(card).not.toContain('khách mời');
});
it('uses operation-specific status and rejects unsafe links', () => {
  expect(
    pixelCalendarCard('calendar.delete', {
      title: 'Họp',
      url: 'javascript:bad',
    }),
  ).toBe('`▣ HANDY · ĐÃ XÓA`\nHọp');
  expect(
    fillTemplate('{bot} · {status}\n{title}', {
      bot: 'HANDY',
      status: 'OK',
      title: 'Họp',
    }),
  ).toBe('HANDY · OK\nHọp');
});
