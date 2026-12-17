/* Explicit publishing helper. No chat messages are sent. */
const fs=require('node:fs/promises');const path=require('node:path');
require('dotenv').config({path:path.join(__dirname,'../.env'),quiet:true});
async function main(){
 const token=process.env.TELEGRAM_HANDY_BOT_TOKEN, username=process.env.TELEGRAM_HANDY_BOT_USERNAME, owner=process.env.TELEGRAM_OWNER_ID;
 if(!token||!username||!/^\d+$/.test(owner||''))throw Error('Configure Handy bot and Telegram owner first.');
 const call=async(method,input)=>{
  const form=input instanceof FormData;
  let response;try{response=await fetch('https://api.telegram.org/bot'+token+'/'+method,{method:'POST',headers:form?undefined:{'Content-Type':'application/json'},body:form?input:JSON.stringify(input),signal:AbortSignal.timeout(60000)});}catch{throw Error('Telegram request uncertain; inspect the set before retrying.');}
  const result=await response.json();if(!result.ok)throw Error('Telegram rejected '+method+': '+String(result.description||response.status).replace(/\b\d+:[A-Za-z0-9_-]+\b/g,'[redacted]'));return result.result;
 };
 const me=await call('getMe',{});if(me.username.toLowerCase()!==username.toLowerCase())throw Error('Handy identity mismatch.');
 const directory=path.join(__dirname,'../assets/telegram/handy');const manifest=JSON.parse(await fs.readFile(path.join(directory,'manifest.json'),'utf8'));
 const name='HandyOfficeSkullMember_by_'+username;
 let current;try{current=await call('getStickerSet',{name});}catch(e){if(!String(e.message).includes('STICKERSET_INVALID'))throw e;}
 if(!current){
  const form=new FormData();form.set('user_id',owner);form.set('name',name);form.set('title','Handy · Skull Member');form.set('sticker_type','regular');
  const stickers=[];
  for(let i=0;i<manifest.stickers.length;i++){
   const s=manifest.stickers[i];const bytes=await fs.readFile(path.join(directory,s.file));
   if(bytes.readUInt32BE(16)!==512||bytes.readUInt32BE(20)!==512||bytes.length>512*1024)throw Error('Invalid Telegram sticker asset');
   form.set('s'+i,new Blob([bytes],{type:'image/png'}),s.name+'.png');stickers.push({sticker:'attach://s'+i,format:'static',emoji_list:[s.emoji]});
  }
  form.set('stickers',JSON.stringify(stickers));await call('createNewStickerSet',form);current=await call('getStickerSet',{name});
 }
 if(current.stickers.length!==manifest.stickers.length)throw Error('Existing set differs from this manifest; not overwriting it.');
 manifest.telegram={name,url:'https://t.me/addstickers/'+name,count:current.stickers.length};
 await fs.writeFile(path.join(directory,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');console.log(JSON.stringify(manifest.telegram));
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
