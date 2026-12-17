const fs=require('node:fs/promises');const path=require('node:path');const {initWasm,Resvg}=require('@resvg/resvg-wasm');
(async()=>{
 const root=path.resolve(__dirname,'../assets/telegram/handy');const manifest=JSON.parse(await fs.readFile(root+'/manifest.json','utf8'));
 const onlyNew=process.argv.includes('--new');const stickers=onlyNew?manifest.stickers.filter(s=>s.publishedRevision==='pending-v3'):manifest.stickers;const cols=onlyNew?4:3,width=cols*400,height=Math.ceil(stickers.length/cols)*400;
 await initWasm(await fs.readFile(require.resolve('@resvg/resvg-wasm/index_bg.wasm')));let body='';
 for(let i=0;i<stickers.length;i++){
  const s=stickers[i],x=(i%cols)*400,y=Math.floor(i/cols)*400;const bytes=await fs.readFile(path.join(root,s.file));
  body+=`<rect x="${x+10}" y="${y+10}" width="380" height="380" rx="12" fill="#252b43"/><image x="${x+35}" y="${y+15}" width="330" height="330" href="data:image/png;base64,${bytes.toString('base64')}"/><text x="${x+200}" y="${y+375}" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="19" fill="#ffe4ae">${s.name.toUpperCase()}</text>`;
 }
 const renderer=new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="#111627"/>${body}</svg>`,{font:{fontBuffers:[await fs.readFile(path.resolve(__dirname,'../assets/fonts/DejaVuSansMono.ttf'))]}});
 const image=renderer.render();await fs.writeFile(root+(onlyNew?'/companion-preview.png':'/sticker-preview.png'),image.asPng());image.free();renderer.free();console.log('Preview created.');
})().catch(e=>{console.error(e.message);process.exitCode=1;});
