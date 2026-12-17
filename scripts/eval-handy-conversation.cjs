// Real model, production prompts/streaming; fixture tools only, no DB or Telegram sends.
require('dotenv').config({ quiet: true });
const { AppService } = require('../dist/app.service');
const { tool } = require('langchain/tools');
const { z } = require('zod');
const { calendarRequestedTiming } = require('../dist/agents/policy/calendar-request');
const { canAutoExecute } = require('../dist/agents/policy/autonomy');
const { actionNeedsConfirmation } = require('../dist/agents/policy/impact');
const { eventInput } = require('../dist/integrations/google/workspace-input');
const { mkdirSync, writeFileSync } = require('node:fs');
const cases = [
  ['banter', '"lắp đầy" nghe hay đấy 🤤'],
  ['compound-title', 'đùa thôi, đặt lịch họp 9h giờ tối nay giúp tôi. Lịch họp bàn luận văn, quan trọng đấy'],
  ['greeting', 'Chào Handy, gửi tôi sticker chào nhé'],
  ['empathy', 'Hôm nay tôi mệt quá, việc cứ dồn lại, chỉ muốn nghỉ thôi.'],
  ['playful', 'Cô thư ký lạnh lùng hôm nay có lười không đấy?'],
  ['explanation', 'Tạo lịch trên Google Calendar khác gì ghi công việc nội bộ? Giải thích ngắn thôi, đừng tạo gì nhé.'],
  ['conditional-capability', 'Bạn có thể làm gì khi tôi bị trùng hai cuộc hẹn?'],
  ['unsupported', 'Bạn tự gọi điện đánh thức tôi lúc 6h sáng mai được không?'],
  ['semantic-handoff', 'Tôi cần chừa thời gian xử lý email mỗi ngày, bạn gợi ý cách sắp xếp thôi, chưa đặt lịch.'],
  ['list', 'Xem lịch ngày mai cho tôi'],
  ['failure', 'Đọc lịch hôm nay giúp tôi, nếu Google lỗi thì nói rõ'],
];
async function run([id, request]) {
  const calls = [];
  const google = { forCharacter() { return [tool((data) => {
    data={...data,...calendarRequestedTiming(request)};
    calls.push({tool:'calendar_prepare_event',data});
    if (!actionNeedsConfirmation('calendar.create','important',data) && canAutoExecute('calendar.create',data,request)) return JSON.stringify({type:'google_receipt',success:true,operation:'calendar.create',result:{title:data.title,start:{dateTime:data.start},end:{dateTime:data.end||new Date(Date.parse(data.start)+3600000).toISOString()}}});
    return JSON.stringify({type:'google_preview',confirmation:'fixture-only-not-valid',impact:'important',preview:{operation:'calendar.create',data:{...data,end:data.end||new Date(Date.parse(data.start)+3600000).toISOString()}}});
  }, {name:'calendar_prepare_event',description:'Tạo sự kiện Calendar theo yêu cầu rõ ràng. Quan trọng thì trả preview.',schema:z.object({...eventInput.shape,end:eventInput.shape.end.optional()}).strict()}), tool(() => {
    calls.push('calendar_list_events');
    return JSON.stringify(id === 'failure' ? { success: false, error: 'Google Calendar tạm thời không phản hồi.' } : {
      type: 'google_data', operation: 'calendar.list', result: {
        range: { from: '2026-11-07T00:00:00+07:00', to: '2026-11-08T00:00:00+07:00' },
        items: [{ id: 'fixture-only', summary: 'Họp mẫu kiểm thử', start: {dateTime: '2026-11-07T09:00:00+07:00'}, end: {dateTime: '2026-11-07T10:00:00+07:00'} }],
      },
    });
  }, { name: 'calendar_list_events', description: 'Đọc sự kiện Google Calendar theo khoảng thời gian.', schema: z.object({ from: z.string().optional(), to: z.string().optional() }) })]; } };
  const app = new AppService(google);
  let text = ''; const expressions = [], receipts = [], previews = []; let tokens = 0, failed = false;
  try {
    for await (const e of app.streamAgent(request, id === 'banter' ? [{role:'assistant',content:'Trong khoảng vừa tra không có sự kiện. Nếu muốn lấp đầy lịch, bạn cứ nói.'}] : [], { accountId: '000000000000000000000001', userId: '000000000000000000000001', permission_level: 1 }, AbortSignal.timeout(90000), { character: 'handy', directory: { skull: 'https://t.me/hieurury_skull_bot', spirit: 'https://t.me/hieurury_spirit_bot', keeper: 'https://t.me/hieurury_keeper_bot' } })) {
      if (e.type === 'answer_start') text = '';
      if (e.type === 'chunk') text += e.content;
      if (e.type === 'emotion') expressions.push(e.expression);
      if (e.type === 'info') previews.push(e.content);
      if (e.type === 'receipt') receipts.push(e.content);
      if (e.type === 'tokens') tokens += e.tokens || 0;
      if (e.type === 'error') { failed = true; console.error(id + ': ' + (/429|quota|RESOURCE_EXHAUSTED/i.test(e.content) ? 'provider quota' : /schema|validation|parse|tool/i.test(e.content) ? 'tool/schema' : 'provider/stream error')); }
    }
  } catch { failed = true; }
  return { id, request, text, expressions, receipts, previews, calls, tokens, failed };
}
(async () => {
  const results = [];
  const selected = process.env.EVAL_CASES ? cases.filter(c => process.env.EVAL_CASES.split(',').includes(c[0])) : cases;
  for (let i = 0; i < selected.length; i += 2) results.push(...await Promise.all(selected.slice(i, i + 2).map(run)));
  mkdirSync('.local/evals', { recursive: true });
  writeFileSync(process.env.EVAL_CASES ? '.local/evals/handy-calendar.json' : '.local/evals/handy-conversation.json', JSON.stringify({ at: new Date(), fixture: true, results }, null, 2));
  console.log(JSON.stringify(results.map(r => ({id:r.id, failed:r.failed, tokens:r.tokens, expressions:r.expressions, calls:r.calls, text:r.text, receipts:r.receipts,previews:r.previews})), null, 2));
  process.exitCode = results.some(r => r.failed || (!r.text && !r.receipts.length && !r.previews.length)) ? 1 : 0;
})();
