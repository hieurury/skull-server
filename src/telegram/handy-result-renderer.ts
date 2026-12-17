/** Functional views: no portrait, biography or decorative identity panel. */
const escape = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
const clean = (s: string) =>
  s
    .replace(/\[([^\]]+)\]\(https?:\/\/[^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/`/g, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .trim();
function text(
  x: number,
  y: number,
  value: string,
  size = 22,
  color = '#e8e5d8',
) {
  return `<text x="${x}" y="${y}" font-family="DejaVu Sans" font-size="${size}" fill="${color}">${escape(value)}</text>`;
}
function wrap(s: string, max = 48) {
  const out: string[] = [];
  let line = '';
  for (const word of s.split(/\s+/))
    for (const part of word.match(new RegExp(`.{1,${max}}`, 'gu')) || []) {
      if ((line + ' ' + part).length > max) {
        if (line) out.push(line);
        line = part;
      } else line += (line ? ' ' : '') + part;
    }
  if (line) out.push(line);
  return out;
}
export function handyResultSvg(message: string) {
  const lines = message.trim().split('\n');
  const status = clean(lines.shift()!).split('·').slice(1).join('·').trim();
  const body = lines
    .map(clean)
    .filter(Boolean)
    .filter((x) => !/^↗|^Mở lịch$|^Mở trên Google$/.test(x));
  const title = body.shift() || '';
  const foot = body.filter((x) => x.startsWith('▫')).join(' ');
  const rows = body.filter((x) => !x.startsWith('▫'));
  const timeline = status === 'LỊCH NGÀY',
    taskTable = status === 'CÔNG VIỆC' || status === 'KẾ HOẠCH',
    table = status === 'LỊCH NHIỀU NGÀY' || taskTable,
    chart = status === 'PHÂN BỔ LỊCH',
    empty = status === 'KHÔNG CÓ LỊCH';
  const titleRows = wrap(title, 47);
  const extraTitleHeight = Math.max(0, titleRows.length - 1) * 30;
  const height =
    extraTitleHeight +
    (empty
      ? 320
      : Math.max(
          300,
          190 +
            rows.reduce(
              (sum, row) =>
                sum +
                (timeline
                  ? Math.max(
                      64,
                      wrap(row.split(' | ').slice(1).join(' '), 35).length *
                        27 +
                        24,
                    )
                  : table
                    ? Math.max(
                        60,
                        wrap(row.split(' | ').slice(2).join(' '), 27).length *
                          25 +
                          22,
                      )
                    : chart
                      ? 52
                      : wrap(row).length * 30 + 16),
              0,
            ) +
            80,
        ));
  const width = 800;
  let content = titleRows
    .map((row, i) => text(42, 142 + i * 30, row, 24))
    .join('');
  let y = 180 + extraTitleHeight;
  if (table) {
    content +=
      `<rect x="32" y="${164 + extraTitleHeight}" width="736" height="38" fill="#29344b"/>` +
      text(
        44,
        190 + extraTitleHeight,
        taskTable ? 'TRẠNG THÁI' : 'NGÀY',
        13,
        '#e4b773',
      ) +
      text(
        206,
        190 + extraTitleHeight,
        taskTable ? (status === 'KẾ HOẠCH' ? 'TIẾN ĐỘ' : 'ƯU TIÊN') : 'GIỜ',
        13,
        '#e4b773',
      ) +
      text(
        405,
        190 + extraTitleHeight,
        taskTable ? 'NỘI DUNG' : 'SỰ KIỆN',
        13,
        '#e4b773',
      );
    y = 208 + extraTitleHeight;
  }
  const max = chart
    ? Math.max(1, ...rows.map((x) => Number(x.split(' | ')[1]) || 0))
    : 1;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const cells = row.split(' | ');
    if (timeline) {
      const values = wrap(cells.slice(1).join(' ') || row, 35),
        h = Math.max(64, values.length * 27 + 24);
      content += `<path d="M177 ${y + 6}V${y + h}" stroke="#414e69" stroke-width="2"/><rect x="173" y="${y + 18}" width="8" height="8" fill="#e4b773"/><rect x="196" y="${y + 3}" width="558" height="${h - 8}" fill="#202b40"/>`;
      content += text(42, y + 28, cells[0], 16, '#e4b773');
      values.forEach((v, j) => (content += text(214, y + 30 + j * 27, v, 21)));
      y += h;
    } else if (table) {
      const values = wrap(cells.slice(2).join(' ') || row, 27),
        h = Math.max(60, values.length * 25 + 22);
      content += `<rect x="32" y="${y}" width="736" height="${h}" fill="${i % 2 ? '#172235' : '#1e2b3f'}"/>`;
      content +=
        text(44, y + 30, cells[0], 17, '#c4cede') +
        text(206, y + 30, cells[1] || '', 16, '#e4b773');
      values.forEach((v, j) => (content += text(405, y + 28 + j * 25, v, 20)));
      y += h;
    } else if (chart) {
      const count = Number(cells[1]) || 0;
      content +=
        text(42, y + 26, cells[0], 18, '#c4cede') +
        `<rect x="204" y="${y + 8}" width="480" height="22" fill="#27344a"/><rect x="204" y="${y + 8}" width="${Math.round((count / max) * 480)}" height="22" fill="#e4b773"/>` +
        text(710, y + 27, String(count), 20);
      y += 52;
    } else {
      for (const line of wrap(row)) {
        content += text(42, y + 25, line, 22, '#becadc');
        y += 30;
      }
      y += 16;
    }
  }
  if (empty)
    content += `<g transform="translate(686 156)" fill="none" stroke="#6e8298" stroke-width="5"><path d="M0 10H60V70H0ZM0 30H60M15 0V20M45 0V20"/><path d="M18 48H42"/></g>`;
  const footer = foot || 'HANDY / GOOGLE CALENDAR';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="800" height="${height}" fill="#10192a"/><path d="M20 8H780V20H792V${height - 20}H780V${height - 8}H20V${height - 20}H8V20H20Z" fill="#172235" stroke="#40526c" stroke-width="3"/><rect x="28" y="26" width="744" height="64" fill="#26354b"/><rect x="44" y="44" width="8" height="8" fill="#e4b773"/>${text(68, 62, 'HANDY / ' + status, 21, '#f0c88a')}${content}<path d="M40 ${height - 56}H760" stroke="#344861"/>${text(42, height - 27, footer, 13, '#8fa4bc')}</svg>`;
}
