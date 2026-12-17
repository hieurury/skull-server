/** Resolve simple relative Calendar ranges on the server, not via model timezone arithmetic. */
export function calendarReadRange(request: string, now = new Date()) {
  const s = request
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
  if (
    /\b\d{1,2}[/-]\d{1,2}\b|\b20\d{2}\b|\b(thang|tuan truoc|hom qua|tu luc|den luc|tu \d|den \d)\b/.test(
      s,
    )
  )
    return undefined;
  if (/\b\d{1,2}\s*(?:h|gio|:)|\b(sang|trua|chieu|toi|dem) (nay|mai)\b/.test(s))
    return undefined;
  const tomorrow = /\b(ngay mai|sang mai|trua mai|chieu mai|toi mai)\b/.test(s);
  const today = /\b(hom nay|sang nay|chieu nay|toi nay)\b/.test(s);
  if (tomorrow && today) return undefined;
  if (tomorrow || today) {
    const day = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
    const start =
      new Date(day + 'T00:00:00+07:00').getTime() + (tomorrow ? 86400000 : 0);
    return {
      from: new Date(start).toISOString(),
      to: new Date(start + 86400000).toISOString(),
    };
  }
  if (
    /\b(lich|lich trinh)\b/.test(s) &&
    !/\d|\b(tuan|thu|sang|chieu|toi|dem|qua|truoc)\b/.test(s)
  )
    return {
      from: now.toISOString(),
      to: new Date(now.getTime() + 7 * 86400000).toISOString(),
    };
  return undefined;
}
