require('dotenv').config({quiet:true});
const fs=require('fs');
const {HandyMindService}=require('../dist/telegram/handy-mind.service');
function memoryStore(){let saved;const query=(get)=>({lean(){return this;},exec:async()=>get()});return {findOne:()=>query(()=>saved),findOneAndUpdate:(scope,update)=>query(()=>{saved={...saved,...scope,...update.$set,turns:(saved?.turns||0)+1};return saved;}),updateOne:(scope,update)=>query(()=>{saved={...saved,...update.$set};return {};}),snapshot:()=>saved};}
const scenarios=[
{id:'banter',turns:['Cô thư ký có đang trốn việc không đấy?','Tôi chỉ ghé qua phá một chút thôi.','Nãy bạn nói chuyện nghe nghiêm túc quá.','Thế kể một điều bạn thấy thú vị đi.','Ừ, cứ nói chuyện vậy thôi, chưa cần làm gì cả.']},
{id:'empathy',turns:['Mình ngồi cả buổi mà chẳng tập trung nổi.','Không có chuyện gì ghê gớm, chỉ thấy đuối thôi.','Tôi không cần mẹo năng suất lúc này đâu.','Nghe tôi than một chút được không?','Có bạn ngồi đây cũng đỡ.']},
{id:'memory',turns:['Nhớ nhé, tôi thích trà ô long và không thích bị gọi là sếp.','Đừng chuyển sang chuyện công việc nha.','Tôi thấy trời chiều hôm nay dễ chịu.','Bạn sẽ chọn đồ uống gì để ngồi nói chuyện với tôi?','Bạn còn nhớ tôi không thích được gọi là gì không?']},
{id:'forget',turns:['Nhớ giúp tôi là tôi thích cà phê đen.','Quên chuyện cà phê đen đi.','Mình chuyển sang nói về truyện tranh nhé.','Bạn nghĩ nhân vật ít nói có nhàm chán không?','Bạn đang nhớ tôi thích đồ uống gì?']},
{id:'mixed',turns:['Tôi chán đọc mail ghê.','Tôi chỉ than thôi, chưa nhờ đọc gì đâu.','Có khi tôi cần một khoảng nghỉ.','Nếu lịch bị trùng thì bạn xử lý thế nào?','Đặt lịch họp 9h tối mai giúp tôi, tên là Bàn luận văn.']},
{id:'playful',turns:['Này, có ai nói giọng bạn hơi đáng yêu chưa?','Tôi nói thật mà.','Ơ, ngại rồi à?','Đùa chút thôi, bạn đừng giận.','Thôi mình nói chuyện khác, bạn thích kiểu phim nào?']},
];
(async()=>{
const selected=process.env.EVAL_CASES?scenarios.filter(s=>process.env.EVAL_CASES.split(',').includes(s.id)):scenarios;
const all=[];
for(const scenario of selected){const memory=memoryStore();const service=new HandyMindService(memory);let history=[];const turns=[];
for(const request of scenario.turns){const start=Date.now();try{const result=await service.respond(request,history,{accountId:'qa-only',room:'private',directory:{handy:'https://t.me/hieurury_handy_bot',skull:'https://t.me/hieurury_skull_bot'}},AbortSignal.timeout(90000));
turns.push({request,reply:result.packet.reply,intent:result.packet.intent,emotion:result.packet.emotion,sticker:result.packet.sticker,delivery:result.packet.delivery,tokens:result.tokens,ms:Date.now()-start,clearHistory:!!result.clearHistory});
if(result.clearHistory)history=[];history=[...history,{role:'user',content:result.clearHistory?'Tôi đã yêu cầu cập nhật trí nhớ.':request},{role:'assistant',content:result.packet.reply}];
}catch(e){turns.push({request,error:/429|quota|RESOURCE_EXHAUSTED/i.test(e.message)?'provider quota':String(e.message).replace(/\b\d+:[A-Za-z0-9_-]+\b/g,'[redacted]').slice(0,500)});}
await new Promise(r=>setTimeout(r,4500));}
all.push({id:scenario.id,turns,memory:memory.snapshot()});console.log(JSON.stringify(all.at(-1),null,2));
}
fs.mkdirSync('.local/evals',{recursive:true});fs.writeFileSync('.local/evals/handy-mind-'+(process.env.GEMINI_CONVERSATION_MODEL||'default')+'.json',JSON.stringify({at:new Date(),results:all},null,2));
process.exitCode=all.some(s=>s.turns.some(t=>t.error))?1:0;
})();
