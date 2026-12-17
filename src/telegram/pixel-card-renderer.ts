import { handyResultSvg } from './handy-result-renderer';
import { readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { Resvg, initWasm } from '@resvg/resvg-wasm';

type Theme = { accent: string; light: string; role: string; sprite: string[] };
const themes: Record<string, Theme> = {
  skull: {
    accent: '#b4a0ef',
    light: '#e0d5ff',
    role: 'MAIL / GMAIL',
    sprite: [
      '.....vvvvvv.....',
      '...vvvvvvvvvv...',
      '..vvwwwwwwwwvv..',
      '.vvwwwwwwwwwwvv.',
      '.vwwwwwwwwwwwwv.',
      '.vwwkkkwwkkkwwv.',
      '.vwwkkkwwkkkwwv.',
      '.vwwkkkwwkkkwwv.',
      '.vwwwwwkkwwwwwv.',
      '..vwwwwkkwwwwv..',
      '...vwwwwwwwwv...',
      '...vwkwkwkwkv...',
      '...vwwwwwwwwv...',
      '....vvvvvvvv....',
      '.....v....v.....',
      '....vv....vv....',
    ],
  },
  spirit: {
    accent: '#7acfd8',
    light: '#c5f5ee',
    role: 'FILES / KNOWLEDGE',
    sprite: [
      '......cccc......',
      '....cccccccc....',
      '...ccwwwwwwcc...',
      '..ccwwwwwwwwcc..',
      '..cwwwwwwwwwwc..',
      '..cwwkkwwkkwwc..',
      '..cwwkkwwkkwwc..',
      '..cwwwwwwwwwwc..',
      '..cwwppwwppwwc..',
      '..cwwwwkkwwwwc..',
      '.ccwwwwwwwwwwcc.',
      '.cwwwwwwwwwwwwc.',
      'ccwwwwwwwwwwwwcc',
      'ccwwccwwccwwccwc',
      '.cccc.ccc.ccc.cc',
      '................',
    ],
  },
  handy: {
    accent: '#e4b773',
    light: '#ffe4ae',
    role: 'CALENDAR / TASKS',
    sprite: [
      '.....ssssss.....',
      '...ssssssssss...',
      '..ssddssssddss..',
      '..ssshhhhsssss..',
      '..sshhhhhhssds..',
      '..sshwkhwkhsss..',
      '..sshhhhhhhsss..',
      '..sdhhpphhhds...',
      '...sdhhphhds....',
      '....sdhhdds.....',
      '.....dhhd.......',
      '...wwwddwww.....',
      '..wwwwdwwwww....',
      '..wwwwkwwwww....',
      '...wwwkwwww.....',
      '....kkkkkk......',
    ],
  },
  keeper: {
    accent: '#93c5a7',
    light: '#d0ecd1',
    role: 'SECURITY / ACCESS',
    sprite: [
      '.....gggggg.....',
      '...gggggggggg...',
      '..gggggggggggg..',
      '..ggkkkkkkkkgg..',
      '..gkkwwwwwwkkg..',
      '..gkkwkkkkwkkg..',
      '..gkkwkkkkwkkg..',
      '..ggkkkkkkkkgg..',
      '...gggggggggg...',
      '....gggggggg....',
      '...ggwwggwwgg...',
      '..ggwwwwwwwwgg..',
      '..ggwwgwwgwwgg..',
      '...ggwwwwwwgg...',
      '....ggwwwwgg....',
      '......gggg......',
    ],
  },
};
const colors: Record<string, string> = {
  v: '#b4a0ef',
  w: '#f6eed8',
  k: '#1a2033',
  c: '#7acfd8',
  p: '#da969e',
  a: '#493c53',
  h: '#f2caa2',
  s: '#f2f1f4',
  d: '#b8b5c9',
  g: '#93c5a7',
};
const esc = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
function clean(s: string) {
  return s
    .replace(/\[([^\]]+)\]\(https?:\/\/[^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^[▪▫•]\s*/, '')
    .trim();
}
export function isPixelCard(text: string) {
  return (
    /^`?▣\s+(SKULL|SPIRIT|HANDY|KEEPER)\b/i.test(text.trim()) &&
    !text.includes('/confirm ') &&
    text.length <= 850
  );
}
function wrap(text: string, limit = 46) {
  const rows: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    for (const piece of word.match(new RegExp(`.{1,${limit}}`, 'gu')) || []) {
      if (Array.from(line + ' ' + piece).length > limit) {
        if (line) rows.push(line);
        line = piece;
      } else line += (line ? ' ' : '') + piece;
    }
  }
  if (line) rows.push(line);
  return rows;
}
export function pixelCardContentFits(message: string) {
  const body = message
    .trim()
    .split('\n')
    .slice(1)
    .map(clean)
    .filter(Boolean)
    .filter((x) => !/^↗/.test(x));
  const title = body.shift() || '';
  return (
    wrap(title, 40).length <= 2 && body.flatMap((x) => wrap(x)).length <= 12
  );
}
export function pixelCardLinks(
  message: string,
): Array<{ text: string; url: string }> | null {
  const raw = [...new Set(message.match(/https?:\/\/[^\s)]+/g) || [])];
  if (raw.length > 4) return null;
  const links: Array<{ text: string; url: string }> = [];
  for (const value of raw) {
    try {
      const url = new URL(value);
      if (
        url.protocol !== 'https:' ||
        url.username ||
        url.password ||
        !(url.hostname === 't.me' || /(^|\.)google\.com$/.test(url.hostname))
      )
        return null;
      links.push({
        text:
          url.hostname === 't.me'
            ? '↗ Mở Telegram'
            : url.hostname === 'meet.google.com'
              ? '↗ Vào Google Meet'
              : url.hostname === 'calendar.google.com' ||
                  url.pathname.startsWith('/calendar/')
                ? '↗ Mở lịch'
                : url.hostname === 'docs.google.com'
                  ? '↗ Mở tài liệu'
                  : '↗ Mở trên Google',
        url: url.href,
      });
    } catch {
      return null;
    }
  }
  return links;
}
export function pixelCardSvg(message: string, handyPortrait?: string) {
  if (
    /^`?▣\s+HANDY\s*·/i.test(message.trim()) &&
    !/^`?▣\s+HANDY\s*·\s*CHỨC NĂNG/i.test(message.trim())
  )
    return handyResultSvg(message);
  const raw = message.trim().split('\n');
  const header = raw.shift()!.replace(/`/g, '');
  const bot = header.match(/▣\s+(\w+)/)![1].toLowerCase();
  const theme = themes[bot] || themes.skull;
  const status = header.split('·').slice(1).join('·').trim() || 'THÔNG TIN';
  const body = raw
    .map(clean)
    .filter(Boolean)
    .filter((x) => !/^↗/.test(x));
  const title = body.shift() || theme.role;
  const rows = body.flatMap((x) => wrap(x)).slice(0, 12);
  const titleRows = wrap(title, 40).slice(0, 2);
  const height = Math.max(
    440,
    300 + titleRows.length * 35 + rows.length * 35 + 80,
  );
  let sprite = '';
  theme.sprite.forEach((row, y) =>
    Array.from(row).forEach((p, x) => {
      if (colors[p])
        sprite += `<rect x="${x * 7}" y="${y * 7}" width="7" height="7" fill="${p === 'v' || p === 'c' || p === 'g' ? theme.accent : colors[p]}"/>`;
    }),
  );
  let stars = '';
  for (let i = 0; i < 22; i++) {
    const x = 34 + ((i * 137) % 730),
      y = 24 + ((i * 31) % 175);
    stars += `<rect x="${x}" y="${y}" width="${i % 4 === 0 ? 4 : 2}" height="${i % 4 === 0 ? 4 : 2}" fill="${i % 4 === 0 ? theme.light : '#4a4e68'}"/>`;
  }
  const ty = 292;
  const by = ty + titleRows.length * 35 + 18;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="${height}" viewBox="0 0 800 ${height}">
  <rect width="800" height="${height}" fill="#111627"/>
  <g shape-rendering="crispEdges"><path d="M24 8H776V16H792V${height - 16}H776V${height - 8}H24V${height - 16}H8V16H24Z" fill="#252b43"/><path d="M28 16H772V24H784V${height - 24}H772V${height - 16}H28V${height - 24}H16V24H28Z" fill="#171e31" stroke="#515a73" stroke-width="4"/>
  <path d="M24 24H776V224H24Z" fill="#232a46"/>${stars}
  <path d="M24 198H80V185H130V198H210V175H250V198H320V190H365V202H455V182H500V198H570V177H620V198H690V184H735V198H776V224H24Z" fill="#343958"/>
  <path d="M24 217H776V225H24Z" fill="${theme.accent}"/>
  <path d="M42 55H186V187H42Z" fill="#131a2c" stroke="${theme.accent}" stroke-width="4"/>
  ${bot === 'handy' && handyPortrait ? `<svg x="46" y="59" width="136" height="124" viewBox="12 4 76 76" preserveAspectRatio="xMidYMid slice"><image width="100" height="100" href="data:image/png;base64,${handyPortrait}"/></svg>` : `<g transform="translate(58 65)">${sprite}</g>`}
  <rect x="214" y="64" width="8" height="8" fill="${theme.accent}"/><rect x="751" y="40" width="8" height="8" fill="${theme.accent}"/>
  <rect x="48" y="${height - 64}" width="704" height="2" fill="#3d465f"/>
  <rect x="48" y="${height - 43}" width="7" height="7" fill="${theme.accent}"/>
  </g>
  <g font-family="DejaVu Sans Mono" fill="${theme.light}">
  <text x="44" y="46" font-size="12" letter-spacing="3">SKULL MEMBER</text>
  <text x="238" y="82" font-size="36" letter-spacing="4">${esc(bot.toUpperCase())}</text>
  <text x="214" y="118" font-size="14" fill="#c1c4d6" letter-spacing="2">${esc(theme.role)}</text>
  <text x="214" y="165" font-size="23" fill="${theme.accent}">[ ${esc(status.slice(0, 28))} ]</text>
  <text x="66" y="${height - 36}" font-size="12" fill="#9da7bf" letter-spacing="2">YOUR TEAM. YOUR WORLD.</text>
  <text x="752" y="${height - 36}" text-anchor="end" font-size="12" fill="${theme.accent}">SKULL / v1</text>
  </g>
  <g font-family="DejaVu Sans" fill="#f4efdf">
  ${titleRows.map((row, i) => `<text x="48" y="${ty + i * 35}" font-size="29">${esc(row)}</text>`).join('')}
  ${rows.map((row, i) => `<text x="48" y="${by + i * 35}" font-size="25" fill="${i % 2 === 0 ? '#cbd2e4' : '#aebbd3'}">${esc(row)}</text>`).join('')}
  </g></svg>`;
}
let ready: Promise<void> | undefined;
let fonts: Promise<Uint8Array[]> | undefined;
let handyAvatar: Promise<string> | undefined;
export async function renderPixelCard(message: string): Promise<Uint8Array> {
  if (!isPixelCard(message)) throw new Error('Not a supported pixel card');
  ready ||= readFile(
    join(dirname(require.resolve('@resvg/resvg-wasm')), 'index_bg.wasm'),
  ).then((bytes) => initWasm(bytes));
  fonts ||= Promise.all(
    ['DejaVuSans.ttf', 'DejaVuSansMono.ttf'].map((name) =>
      readFile(join(process.cwd(), 'assets', 'fonts', name)),
    ),
  );
  await ready;
  let portrait: string | undefined;
  if (/^`?▣\s+HANDY\s*·\s*CHỨC NĂNG/i.test(message.trim())) {
    handyAvatar ||= readFile(
      join(
        process.cwd(),
        'assets',
        'telegram',
        'handy',
        'handy-avatar-cool.png',
      ),
    ).then((bytes) => bytes.toString('base64'));
    portrait = await handyAvatar;
  }
  const renderer = new Resvg(pixelCardSvg(message, portrait), {
    font: { fontBuffers: await fonts, defaultFontFamily: 'DejaVu Sans' },
    fitTo: { mode: 'original' },
  });
  const result = renderer.render();
  try {
    return new Uint8Array(result.asPng());
  } finally {
    result.free();
    renderer.free();
  }
}
