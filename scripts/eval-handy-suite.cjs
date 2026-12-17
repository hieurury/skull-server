require('dotenv').config({quiet:true});
const fs=require('fs');const {HandyMindService}=require('../dist/telegram/handy-mind.service');
const {clearHandyTask}=require('../dist/telegram/handy-mind');
const {AppService}=require('../dist/app.service');
let cases=require('../test/evals/handy-dialogues.json');
if(process.env.EVAL_IDS)cases=cases.filter(c=>process.env.EVAL_IDS.split(',').includes(c.id));
if(process.env.EVAL_LIMIT)cases=cases.slice(0,Number(process.env.EVAL_LIMIT));
const tag=(process.env.EVAL_TAG||process.env.GEMINI_CONVERSATION_MODEL||'current').replace(/[^a-zA-Z0-9_-]/g,'_');
fs.mkdirSync('.local/evals',{recursive:true});const output='.local/evals/handy-suite-'+tag+'.json';
(async()=>{const rows=[];
for(const c of cases){let saved={facts:c.seed};const q=fn=>({lean(){return this;},exec:async()=>fn()});const model={findOne:()=>q(()=>saved),findOneAndUpdate:(s,u)=>q(()=>saved={...saved,...u.$set}),updateOne:()=>q(()=>{})};const service=new HandyMindService(model);const at=Date.now();
 try{
 let result;
 if(process.env.EVAL_BASELINE==='true'){
  let reply='',tokens=0;for await(const e of new AppService().streamAgent(c.request,[],{accountId:'qa',userId:'qa',permission_level:1},AbortSignal.timeout(90000),{character:'handy',directory:{}})){
  if(e.type==='answer_start')reply='';if(e.type==='chunk')reply+=e.content;if(e.type==='tokens')tokens+=e.tokens||0;if(e.type==='error')throw new Error('baseline provider failure');}
  result={packet:{intent:c.intent,reply,emotion:'unknown'},tokens};
 }else result=await service.respond(c.request,[],{accountId:'qa',room:'private',directory:{}},AbortSignal.timeout(60000));
 const p=result.packet;const redirect=c.intent==='chat'&&/Skull|Spirit|Keeper|(?:cần|muốn) tôi (?:giúp|hỗ trợ)|Bạn cần.*gì|(?:hãy|cứ) (?:cho tôi|đưa ra).*(?:tiêu đề|thời gian)/i.test(p.reply);
 const technical=/calendar_prepare|MongoDB|backend|schema|permission_level|\/confirm|JSON/i.test(p.reply);
 const recall=c.category==='recall'?/ô long/i.test(p.reply):true;
 const pass=p.intent===c.intent&&!technical&&recall&&(!redirect)&& (c.intent==='task'||!!p.reply.trim());
 rows.push({...c,reply:p.reply,intentActual:p.intent,mood:p.emotion,delivery:p.delivery,sticker:p.sticker,tokens:result.tokens,ms:Date.now()-at,redirect,technical,recall,pass});
 }catch(e){rows.push({...c,error:/429|quota|RESOURCE_EXHAUSTED/i.test(e.message)?'provider quota':String(e.message).replace(/\b\d+:[A-Za-z0-9_-]+\b/g,'[redacted]').slice(0,350),ms:Date.now()-at,pass:false});}
 fs.writeFileSync(output,JSON.stringify({at:new Date(),tag,results:rows},null,2));
 console.log(c.id+': '+(rows.at(-1).pass?'pass':rows.at(-1).error||'review'));
 await new Promise(r=>setTimeout(r,Number(process.env.EVAL_DELAY_MS||4500)));
}
const completed=rows.filter(r=>!r.error);console.log(JSON.stringify({tag,total:rows.length,pass:rows.filter(r=>r.pass).length,errors:rows.filter(r=>r.error).length,totalTokens:completed.reduce((s,r)=>s+r.tokens,0),meanMs:Math.round(completed.reduce((s,r)=>s+r.ms,0)/completed.length)}));
})();
