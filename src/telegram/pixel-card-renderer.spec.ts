import {
  isPixelCard,
  pixelCardSvg,
  renderPixelCard,
} from './pixel-card-renderer';
it('only selects compact structured cards and never ordinary chat or confirmation secrets', () => {
  expect(isPixelCard('`▣ HANDY · ĐÃ TẠO`\nHọp')).toBe(true);
  expect(isPixelCard('Xin chào, tôi đây.')).toBe(false);
  expect(isPixelCard('▣ HANDY · CHỜ XÁC NHẬN\n/confirm private-code')).toBe(
    false,
  );
  expect(isPixelCard('▣ HANDY · THÔNG TIN\n' + 'x'.repeat(900))).toBe(false);
});
it('escapes data and does not put external resources or technical links inside SVG', () => {
  const svg = pixelCardSvg(
    '`▣ SPIRIT · THÔNG TIN`\n<script>alert(1)</script>\n[Mở](https://example.com/private)',
  );
  expect(svg).toContain('&lt;script&gt;');
  expect(svg).not.toContain('<script>');
  expect(svg).not.toContain('https://example.com');
});
it.each(['SKULL', 'SPIRIT', 'HANDY', 'KEEPER'])(
  'renders a real bounded PNG for %s with bundled Vietnamese fonts',
  async (bot) => {
    const data = await renderPixelCard(
      '`▣ ' +
        bot +
        ' · THÔNG TIN`\nTài khoản và lịch hẹn\n▪ Họp nhóm luận · 16:00–17:00',
    );
    expect(Buffer.from(data).subarray(0, 8).toString('hex')).toBe(
      '89504e470d0a1a0a',
    );
    expect(Buffer.from(data).readUInt32BE(16)).toBe(800);
    expect(Buffer.from(data).readUInt32BE(20)).toBeLessThan(1200);
  },
  15000,
);

it('uses Skull Member branding and the white-haired Handy office palette', () => {
  const svg = pixelCardSvg('`▣ HANDY · CHỨC NĂNG`\nTrợ lý lịch trình');
  expect(svg).toContain('SKULL MEMBER');
  expect(svg).not.toContain('SYSTEM WINDOW');
  expect(svg).not.toContain('SKULL PARTY');
  expect(svg).toContain('#f2f1f4');
});

it('embeds the selected Handy portrait in the ID card instead of drawing the tiny fallback sprite', () => {
  const svg = pixelCardSvg(
    '`▣ HANDY · CHỨC NĂNG`\nTrợ lý lịch trình',
    'test-base64',
  );
  expect(svg).toContain('data:image/png;base64,test-base64');
  expect(svg).not.toContain('transform="translate(58 65)"');
});
