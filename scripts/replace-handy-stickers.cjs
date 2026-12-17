/* Replaces the six existing Handy poses in place; never sends chat messages. */
const fs=require('node:fs/promises');const path=require('node:path');
require('dotenv').config({path:path.join(__dirname,'../.env'),quiet:true});
async function main(){
 const token=process.env.TELEGRAM_HANDY_BOT_TOKEN, username=process.env.TELEGRAM_HANDY_BOT_USERNAME, owner=process.env.TELEGRAM_OWNER_ID;
 if(!token||!username||!/^\d+$/.test(owner||''))throw Error('Missing Handy identity/owner.');
 const directory=path.join(__dirname,'../assets/telegram/handy');const file=path.join(directory,'manifest.json');const manifest=JSON.parse(await fs.readFile(file,'utf8'));
 if(manifest.revision!=='cool-v2')throw Error('Cool revision assets must be ready before publishing.');
 const call=async(method,input)=>{
  const multipart=input instanceof FormData;let response;
  try{response=await fetch('https://api.telegram.org/bot'+token+'/'+method,{method:'POST',headers:multipart?undefined:{'Content-Type':'application/json'},body:multipart?input:JSON.stringify(input),signal:AbortSignal.timeout(60000)});}catch{throw Error('Telegram result uncertain; inspect current set before retrying.');}
  const r=await response.json();if(!r.ok)throw Error('Telegram rejected '+method+': '+String(r.description||response.status).replace(/\b\d+:[A-Za-z0-9_-]+\b/g,'[redacted]'));return r.result;
 };
 const me=await call('getMe',{});if(me.username.toLowerCase()!==username.toLowerCase())throw Error('Handy bot mismatch.');
 const name=manifest.telegram?.name;if(!name||!name.toLowerCase().endsWith('_by_'+username.toLowerCase()))throw Error('Sticker set mismatch.');
 let current=await call('getStickerSet',{name});if(current.stickers.length!==manifest.stickers.length)throw Error('Unexpected sticker count; not changing it.');
 for(let i=0;i<manifest.stickers.length;i++){
  const s=manifest.stickers[i];
  // Persist the new unique ID after each confirmed replacement for resumability.
  if(s.publishedRevision==='cool-v2'&&current.stickers[i].file_unique_id===s.fileUniqueId)continue;
  const bytes=await fs.readFile(path.join(directory,s.file));
  if(bytes.readUInt32BE(16)!==512||bytes.readUInt32BE(20)!==512||bytes.length>512*1024)throw Error('Invalid sticker asset '+s.name);
  const form=new FormData();form.set('user_id',owner);form.set('name',name);form.set('old_sticker',current.stickers[i].file_id);
  form.set('art',new Blob([bytes],{type:'image/png'}),s.name+'.png');form.set('sticker',JSON.stringify({sticker:'attach://art',format:'static',emoji_list:[s.emoji]}));
  await call('replaceStickerInSet',form);current=await call('getStickerSet',{name});
  if(current.stickers.length!==manifest.stickers.length)throw Error('Sticker count changed unexpectedly.');
  s.fileUniqueId=current.stickers[i].file_unique_id;s.publishedRevision='cool-v2';await fs.writeFile(file,JSON.stringify(manifest,null,2)+'\n');
  console.log('Updated '+s.name);
 }
 console.log(JSON.stringify({url:manifest.telegram.url,count:current.stickers.length,revision:manifest.revision}));
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
