import {
  capabilityCard,
  googleDataCard,
  presentReply,
  replyKind,
  systemCard,
} from './agent-presentation';
it.each(['skull', 'spirit', 'handy', 'keeper'])(
  'uses pixel cards for %s capabilities and plain text for conversation',
  (bot) => {
    expect(replyKind('bạn có thể làm gì?')).toBe('capabilities');
    expect(
      presentReply(bot, 'bạn có thể làm gì?', 'model invented features'),
    ).toBe(capabilityCard(bot));
    expect(capabilityCard(bot)).toContain('▣ ' + bot.toUpperCase());
    expect(presentReply(bot, 'chào bạn', 'Chào, tôi đây.')).toBe(
      'Chào, tôi đây.',
    );
  },
);
it('distinguishes lists, details and tasks without falsely claiming success', () => {
  expect(
    presentReply('keeper', 'xem hạn mức của tôi', 'Còn 10 lượt.'),
  ).toContain('KEEPER · THÔNG TIN');
  expect(presentReply('spirit', 'liệt kê file của tôi', 'Hai file.')).toContain(
    'SPIRIT · DANH SÁCH',
  );
  expect(presentReply('skull', 'soạn thư giúp tôi', 'Bản nháp')).toContain(
    'SKULL · TÁC VỤ',
  );
  expect(presentReply('skull', 'soạn thư giúp tôi', 'Bản nháp')).not.toContain(
    'ĐÃ GỬI',
  );
  expect(systemCard('handy', 'Chưa tạo được lịch.')).toContain('CHƯA HOÀN TẤT');
});
it('renders tool lists from real data with no technical object dump', () => {
  expect(
    googleDataCard('spirit', 'drive.list', {
      files: [{ name: 'Ghi chú', id: 'secret-id' }],
    }),
  ).toBe('`▣ SPIRIT · DANH SÁCH`\n▪ Ghi chú');
  expect(googleDataCard('handy', 'calendar.list', { items: [] })).toContain(
    'Chưa có sự kiện',
  );
  expect(googleDataCard('keeper', 'unknown', { password: 'secret' })).toBe('');
});
it('does not stack headers or force a pixel label onto social replies', () => {
  const card = '`▣ HANDY · ĐÃ TẠO`\nHọp';
  expect(systemCard('handy', card)).toBe(card);
  expect(
    presentReply('handy', 'cảm ơn nhé', '`▣ HANDY · CHAT`\nKhông có gì.'),
  ).toBe('Không có gì.');
});
