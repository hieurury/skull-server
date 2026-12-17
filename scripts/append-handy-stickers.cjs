// Append-only, resumable publishing of companion expressions; never sends a chat message.
const fs=require('fs'),path=require('path');require('dotenv').config({quiet:true});
const directory=path.resolve(__dirname,'../assets/telegram/handy'),file=path.join(directory,'manifest.json');
const manifest=JSON.parse(fs.readFileSync(file));const save=()=>fs.writeFileSync(file,JSON.stringify(manifest,null,2)+'\n');
const token=process.env.TELEGRAM_HANDY_BOT_TOKEN,owner=process.env.TELEGRAM_OWNER_ID;
async function call(method,body){try{const form=body instanceof FormData;const r=await fetch('https://api.telegram.org/bot'+token+'/'+method,{method:'POST',headers:form?undefined:{'Content-Type':'application/json'},body:form?body:JSON.stringify(body),signal:AbortSignal.timeout(45000)});const j=await r.json();if(!j.ok)throw new Error('Telegram rejected '+method+' ('+(j.error_code||r.status)+')');return j.result;}catch(e){throw new Error(e.message.startsWith('Telegram rejected')?e.message:'Telegram request uncertain; inspect the set before resuming.');}}
(async()=>{if(!token||!/^\d+$/.test(owner||''))throw new Error('Missing Handy publishing configuration');const me=await call('getMe',{});if(me.username!==process.env.TELEGRAM_HANDY_BOT_USERNAME)throw new Error('Bot identity mismatch');
let set=await call('getStickerSet',{name:manifest.telegram.name});
for(const s of manifest.stickers.filter(s=>!s.fileUniqueId)){
 if(manifest.appendPending){const p=manifest.appendPending;if(p.name!==s.name)throw new Error('Unresolved append');if(set.stickers.length===p.beforeCount+1&&set.stickers.at(-1).emoji===s.emoji){s.fileUniqueId=set.stickers.at(-1).file_unique_id;s.publishedRevision='companion-v3';delete manifest.appendPending;save();continue;}if(set.stickers.length!==p.beforeCount)throw new Error('Inspect sticker set before continuing');}
 const bytes=fs.readFileSync(path.join(directory,s.file));if(bytes.length>512*1024||bytes.readUInt32BE(16)!==512||bytes.readUInt32BE(20)!==512)throw new Error('Invalid sticker');
 const form=new FormData();form.set('user_id',owner);form.set('sticker_format','static');form.set('sticker',new Blob([bytes],{type:'image/png'}),s.name+'.png');const uploaded=await call('uploadStickerFile',form);
 manifest.appendPending={name:s.name,beforeCount:set.stickers.length};save();
 await call('addStickerToSet',{user_id:owner,name:manifest.telegram.name,sticker:{sticker:uploaded.file_id,format:'static',emoji_list:[s.emoji]}});
 set=await call('getStickerSet',{name:manifest.telegram.name});if(set.stickers.length!==manifest.appendPending.beforeCount+1)throw new Error('Unexpected sticker count');
 s.fileUniqueId=set.stickers.at(-1).file_unique_id;s.publishedRevision='companion-v3';delete manifest.appendPending;manifest.telegram.count=set.stickers.length;save();console.log('Published '+s.name);
}
manifest.telegram.count=set.stickers.length;save();console.log('Handy sticker count: '+set.stickers.length);
})().catch(e=>{console.error(String(e.message).replace(/\b\d+:[A-Za-z0-9_-]+\b/g,'[redacted]'));process.exitCode=1;});
