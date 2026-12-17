/** Handy views are selected from real Calendar data, never from the assistant's identity card. */
const zone = 'Asia/Ho_Chi_Minh';
function day(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat('vi-VN', {
        timeZone: zone,
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }).format(date);
}
function clock(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ''
    : new Intl.DateTimeFormat('vi-VN', {
        timeZone: zone,
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(date);
}
const plain = (v: any) =>
  String(v || '')
    .replace(/[\r\n|`]/g, ' ')
    .trim();
function interval(event: any) {
  if (event.start?.date) return 'Cả ngày';
  return (
    clock(event.start?.dateTime || '') +
    (event.end?.dateTime ? '–' + clock(event.end.dateTime) : '')
  );
}
export function handyCalendarData(operation: string, data: any, request = '') {
  if (operation === 'calendar.get') {
    const start = data.start?.dateTime || data.start?.date;
    return [
      '`▣ HANDY · CHI TIẾT LỊCH`',
      plain(data.summary) || 'Lịch hẹn',
      start ? day(start) + ' · ' + interval(data) : '',
      data.hangoutLink ? '[Vào Meet](' + data.hangoutLink + ')' : '',
      data.htmlLink ? '[Mở lịch](' + data.htmlLink + ')' : '',
    ]
      .filter(Boolean)
      .join('\n');
  }
  if (operation !== 'calendar.list' || !Array.isArray(data.items)) return '';
  const events = data.items
    .filter((e: any) => e.status !== 'cancelled')
    .sort((a: any, b: any) =>
      String(a.start?.dateTime || a.start?.date).localeCompare(
        String(b.start?.dateTime || b.start?.date),
      ),
    );
  const from = data.range?.from,
    to = data.range?.to;
  const range =
    from && to ? day(from) + ' → ' + day(to) : 'Khoảng thời gian đã tra cứu';
  const suffix = data.nextPageToken
    ? '▫ Còn lịch chưa hiển thị; thu hẹp khoảng tra cứu.'
    : '▫ Google Calendar · giờ Việt Nam';
  if (!events.length)
    return [
      '`▣ HANDY · KHÔNG CÓ LỊCH`',
      'Chưa có sự kiện trong khoảng này',
      from && to
        ? day(from) + ' ' + clock(from) + ' → ' + day(to) + ' ' + clock(to)
        : range,
      '▫ Google Calendar · không bao gồm công việc nội bộ',
    ].join('\n');
  const normalized = request
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .toLowerCase();
  if (/bieu do|thong ke|phan bo/.test(normalized)) {
    const groups = new Map<string, number>();
    for (const e of events) {
      const key = day(e.start?.dateTime || e.start?.date);
      groups.set(key, (groups.get(key) || 0) + 1);
    }
    return [
      '`▣ HANDY · PHÂN BỔ LỊCH`',
      events.length + ' sự kiện trong kết quả đã tải',
      ...Array.from(groups, ([d, n]) => d + ' | ' + n),
      suffix,
    ].join('\n');
  }
  const days = new Set(
    events.map((e: any) => day(e.start?.dateTime || e.start?.date)),
  );
  if (days.size === 1)
    return [
      '`▣ HANDY · LỊCH NGÀY`',
      Array.from(days)[0] + ' · ' + events.length + ' sự kiện',
      ...events.map(
        (e: any) =>
          interval(e) + ' | ' + plain(e.summary || '(Không có tiêu đề)'),
      ),
      suffix,
    ].join('\n');
  return [
    '`▣ HANDY · LỊCH NHIỀU NGÀY`',
    range + ' · ' + events.length + ' sự kiện',
    ...events.map(
      (e: any) =>
        day(e.start?.dateTime || e.start?.date) +
        ' | ' +
        interval(e) +
        ' | ' +
        plain(e.summary || '(Không có tiêu đề)'),
    ),
    suffix,
  ].join('\n');
}

export function handyInternalResult(tool: string, data: any) {
  if (data?.success !== true) return '';
  const status: Record<string, string> = {
    pending: 'Chờ',
    in_progress: 'Đang làm',
    completed: 'Hoàn tất',
    skipped: 'Bỏ qua',
    active: 'Đang làm',
    archived: 'Lưu trữ',
  };
  const priority: Record<string, string> = {
    low: 'Thấp',
    medium: 'Vừa',
    high: 'Cao',
    urgent: 'Khẩn',
  };
  if (tool === 'list_tasks' && Array.isArray(data.tasks) && !data.tasks.length)
    return '`▣ HANDY · KHÔNG CÓ CÔNG VIỆC`\nChưa có công việc phù hợp\n▫ Nội bộ Skull · không phải Google Calendar';
  if (tool === 'list_plans' && Array.isArray(data.plans) && !data.plans.length)
    return '`▣ HANDY · KHÔNG CÓ KẾ HOẠCH`\nChưa có kế hoạch phù hợp\n▫ Nội bộ Skull';
  if (tool === 'list_tasks' && Array.isArray(data.tasks))
    return [
      '`▣ HANDY · CÔNG VIỆC`',
      data.tasks.length + ' công việc nội bộ',
      ...data.tasks.map(
        (t: any) =>
          (status[t.status] || '—') +
          ' | ' +
          (priority[t.priority] || '—') +
          ' | ' +
          plain(t.title),
      ),
      ...(!data.tasks.length ? ['Chưa có công việc phù hợp.'] : []),
      '▫ Nội bộ Skull · không phải Google Calendar',
    ].join('\n');
  if (tool === 'list_plans' && Array.isArray(data.plans))
    return [
      '`▣ HANDY · KẾ HOẠCH`',
      data.plans.length + ' kế hoạch nội bộ',
      ...data.plans.map(
        (p: any) =>
          (status[p.status] || '—') +
          ' | ' +
          (Number.isFinite(p.stats?.progressPercentage)
            ? p.stats.progressPercentage + '%'
            : '—') +
          ' | ' +
          plain(p.title),
      ),
      ...(!data.plans.length ? ['Chưa có kế hoạch phù hợp.'] : []),
      '▫ Nội bộ Skull · tiến độ từ công việc đã lưu',
    ].join('\n');
  if (
    /^(create_task|update_task|delete_task|create_plan|create_plan_with_tasks|add_task_to_plan|delete_plan)$/.test(
      tool,
    )
  )
    return [
      '`▣ HANDY · CÔNG VIỆC ĐÃ LƯU`',
      plain(data.task?.title || data.message || 'Đã cập nhật công việc nội bộ'),
      '▫ Nội bộ Skull · không thay đổi Google Calendar',
    ].join('\n');
  return '';
}
