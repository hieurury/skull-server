export const IMPACTS = ['low', 'normal', 'important', 'critical'] as const;
export type Impact = (typeof IMPACTS)[number];
export const impactLabel: Record<Impact, string> = {
  low: 'Thấp',
  normal: 'Bình thường',
  important: 'Quan trọng',
  critical: 'Cực kỳ quan trọng',
};
function normalize(text: string) {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}
export function inferImpact(text = ''): Impact {
  const s = normalize(text);
  if (
    /\b(cuc ky quan trong|toi quan trong|toi mat|khong the khoi phuc)\b/.test(s)
  )
    return 'critical';
  if (/\b(muc thap|tac dong thap|khong quan trong)\b/.test(s)) return 'low';
  if (
    /\b(quan trong|bao ve luan van|ky hop dong|phap ly|chuyen tien|thanh toan|mat khau|token|bi mat)\b/.test(
      s,
    )
  )
    return 'important';
  return 'normal';
}
export function maxImpact(...values: unknown[]): Impact {
  return IMPACTS[
    Math.max(
      0,
      ...values
        .filter((v) => IMPACTS.includes(v as Impact))
        .map((v) => IMPACTS.indexOf(v as Impact)),
    )
  ];
}
export function actionImpact(
  operation: string,
  request: string,
  data: any,
  snapshot?: any,
): Impact {
  const base: Impact =
    operation === 'drive.replaceText'
      ? 'critical'
      : operation === 'gmail.send' ||
          data.attendees?.length ||
          snapshot?.guestCount
        ? 'important'
        : 'low';
  return maxImpact(base, inferImpact(request), snapshot?.impact);
}
export function needsConfirmation(impact: Impact) {
  return impact === 'important' || impact === 'critical';
}

/** Calendar importance describes the event, not a need to re-approve its creation. */
export function actionNeedsConfirmation(
  operation: string,
  impact: Impact,
  data: any,
  snapshot?: any,
) {
  if (operation === 'calendar.delete') return true;
  if (operation === 'calendar.create' || operation === 'calendar.update')
    return Boolean(data.attendees?.length || snapshot?.guestCount);
  return needsConfirmation(impact);
}
