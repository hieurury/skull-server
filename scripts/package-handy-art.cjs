/* Format generated PNG sources for Telegram, without altering their subject/artwork. */
const fs = require('node:fs/promises');
const path = require('node:path');
const { initWasm, Resvg } = require('@resvg/resvg-wasm');
async function main() {
  const root = path.resolve(__dirname, '..');
  const directory = path.join(root, 'assets/telegram/handy');
  const manifest = JSON.parse(await fs.readFile(path.join(directory, 'manifest.json'), 'utf8'));
  await initWasm(await fs.readFile(require.resolve('@resvg/resvg-wasm/index_bg.wasm')));
  for (const sticker of manifest.stickers) {
    const source = await fs.readFile(path.join(directory, sticker.source));
    const w = source.readUInt32BE(16), h = source.readUInt32BE(20);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><image width="512" height="512" preserveAspectRatio="xMidYMid meet" href="data:image/png;base64,${source.toString('base64')}"/></svg>`;
    const renderer = new Resvg(svg);const result = renderer.render();
    const bytes = result.asPng();const pixels = result.pixels;
    let clear = 0;for(let i=3;i<pixels.length;i+=4)if(pixels[i]===0)clear++;
    if(!clear) throw Error('Sticker has no transparent background: '+sticker.name);
    if(bytes.length>512*1024) throw Error('Sticker exceeds Telegram limit: '+sticker.name);
    await fs.writeFile(path.join(directory, sticker.file), bytes);
    console.log(sticker.name+': 512x512, '+bytes.length+' bytes, transparent='+Math.round(clear/(512*512)*100)+'%');
    result.free();renderer.free();
  }
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
