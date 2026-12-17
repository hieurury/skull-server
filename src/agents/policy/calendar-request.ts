import { canAutoExecute } from './autonomy';
/** Fast path for unambiguous personal appointments; complex requests stay with the agent. */
export function personalCalendarRequest(
  text: string,
  now = new Date(),
  timingOnly = false,
) {
  const s = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
  if (!canAutoExecute('calendar.create', { attendees: [] }, text)) return null;
  // Only a single command belongs on this shortcut. Compound/social clauses need semantic parsing.
  if (
    !timingOnly &&
    (!/^(?:(?:hay|giup toi)\s+)?(?:tao|dat|them|len|xep)\s/.test(s) ||
      /[.!?;\n]/.test(s))
  )
    return null;
  if (
    /\b(noi bo|khach|moi|voi|cung|meet|hang|moi ngay|lap lai|tuan|thang|den|toi luc)\b|@|\d\s*\/\s*\d/.test(
      s,
    )
  )
    return null;
  const tomorrow =
    /\b(ngay mai|sang mai|trua mai|chieu mai|toi mai|dem mai)\b/.test(s);
  const today =
    /\b(hom nay|sang nay|trua nay|chieu nay|toi nay|dem nay)\b/.test(s);
  if (today === tomorrow) return null;
  const clocks = [
    ...s.matchAll(
      /\b(\d{1,2})\s*(?:h|gio|:)(?:\s*(\d{1,2})(?:\s*phut)?)?(?![a-z0-9])/g,
    ),
  ];
  // A duration can contain another clock-looking phrase; exclude it before counting.
  const duration = s.match(
    /\b(?:trong|keo dai|thoi luong)\s+(\d{1,3})\s*(phut|gio)\b/,
  );
  const startClocks = clocks.filter(
    (c) =>
      !duration ||
      c.index! < duration.index! ||
      c.index! >= duration.index! + duration[0].length,
  );
  if (startClocks.length !== 1) return null;
  const clock = startClocks[0];
  let hour = Number(clock[1]);
  const minute = Number(clock[2] || 0);
  if (minute > 59 || hour > 23) return null;
  const afternoon = /\b(chieu|toi|dem)\b/.test(s);
  const morning = /\bsang\b/.test(s);
  if (hour >= 1 && hour <= 11 && afternoon) hour += 12;
  if (hour === 12 && morning) hour = 0;
  if (hour < 12 && !morning && !afternoon && !/\btrua\b/.test(s)) return null;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const value = (type: string) => parts.find((p) => p.type === type)!.value;
  const localDay = new Date(
    `${value('year')}-${value('month')}-${value('day')}T00:00:00.000Z`,
  );
  if (tomorrow) localDay.setUTCDate(localDay.getUTCDate() + 1);
  const day = localDay.toISOString().slice(0, 10);
  const start = `${day}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+07:00`;
  if (Date.parse(start) <= now.getTime()) return null; // Do not silently shift past appointments.
  const durationMinutes = duration
    ? Number(duration[1]) * (duration[2] === 'gio' ? 60 : 1)
    : 60;
  if (durationMinutes < 1 || durationMinutes > 1440) return null;
  // Keep the user's subject before the time, rather than inventing a new subject.
  const timeStart =
    s.slice(0, clock.index).match(/(?:\bvao|\bluc|\btu)\s*$/)?.index ??
    clock.index!;
  let title = text
    .slice(0, timeStart)
    .replace(
      /^(?:hãy\s+|giúp tôi\s+)?(?:tạo|đặt|thêm|lên|xếp)\s+(?:sự kiện\s+)?(?:lịch\s+)?/iu,
      '',
    )
    .trim();
  if (!title) title = /\bhop\b/.test(s) ? 'Họp' : 'Lịch hẹn';
  title = title[0].toUpperCase() + title.slice(1);
  return {
    title: title.slice(0, 200),
    start,
    end: new Date(Date.parse(start) + durationMinutes * 60000).toISOString(),
    timeZone: 'Asia/Ho_Chi_Minh',
    attendees: [],
    meet: false,
  };
}

/** Enforce explicit single-time relative appointments without taking the model's subject away. */
export function calendarRequestedTiming(text: string, now = new Date()) {
  const parsed = personalCalendarRequest(text, now, true);
  return parsed
    ? { start: parsed.start, end: parsed.end, timeZone: parsed.timeZone }
    : undefined;
}
