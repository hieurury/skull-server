/** Editable message templates. Placeholders contain data from verified tool results. */
export const PIXEL_TEMPLATES = {
  calendarCreated: '▣ HANDY · ĐÃ TẠO',
  calendarUpdated: '▣ HANDY · ĐÃ SỬA',
  calendarDeleted: '▣ HANDY · ĐÃ XÓA',
  calendarConfirm: '▣ HANDY · CHỜ XÁC NHẬN',
  receipt: '▣ {bot} · {status}\n{title}\n{when}\n{link}',
};
export function fillTemplate(template: string, data: Record<string, string>) {
  return template
    .replace(/\{([a-z]+)\}/g, (_, key) => data[key] || '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
export function pixelCalendarCard(operation: string, event: any): string {
  const label =
    operation === 'calendar.delete'
      ? PIXEL_TEMPLATES.calendarDeleted
      : operation === 'calendar.update'
        ? PIXEL_TEMPLATES.calendarUpdated
        : PIXEL_TEMPLATES.calendarCreated;
  const title = String(event.title || event.summary || 'Lịch hẹn')
    .replace(/[\r\n`]/g, ' ')
    .slice(0, 140);
  const start = event.start?.dateTime || event.start?.date;
  const end = event.end?.dateTime || event.end?.date;
  let when = '';
  if (start) {
    const d = new Date(start);
    const e = end ? new Date(end) : null;
    if (!Number.isNaN(d.getTime())) {
      const day = new Intl.DateTimeFormat('vi-VN', {
        timeZone: 'Asia/Ho_Chi_Minh',
        day: '2-digit',
        month: '2-digit',
      }).format(d);
      const clock = (v: Date) =>
        new Intl.DateTimeFormat('vi-VN', {
          timeZone: 'Asia/Ho_Chi_Minh',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).format(v);
      when =
        start.length === 10
          ? `▪ ${day} · Cả ngày`
          : `▪ ${day} · ${clock(d)}${e && !Number.isNaN(e.getTime()) ? '–' + clock(e) : ''} · VN`;
    }
  }
  let link = '';
  try {
    const url = new URL(event.url || event.htmlLink || '');
    if (url.protocol === 'https:' && /(^|\.)google\.com$/.test(url.hostname))
      link = `[↗ Mở lịch](${url.href})`;
  } catch {}
  return ['`' + label + '`', title, when, link].filter(Boolean).join('\n');
}
