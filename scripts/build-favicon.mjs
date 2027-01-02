import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

// Deterministic format/size exports of the approved favicon master.
// The website/header logo is intentionally not modified.
const source=new URL('../public/aniq-favicon-source.png',import.meta.url);
const sizes=[16,32,48,64,256];
const images=await Promise.all(sizes.map(size=>sharp(fileURLToPath(source)).resize(size,size).ensureAlpha().png().toBuffer()));
const header=Buffer.alloc(6+16*sizes.length);
header.writeUInt16LE(1,2);header.writeUInt16LE(sizes.length,4);
let offset=header.length;
images.forEach((image,index)=>{
  const entry=6+index*16,size=sizes[index];
  header[entry]=size===256?0:size;header[entry+1]=size===256?0:size;
  header.writeUInt16LE(1,entry+4);header.writeUInt16LE(32,entry+6);
  header.writeUInt32LE(image.length,entry+8);header.writeUInt32LE(offset,entry+12);
  offset+=image.length;
});
await writeFile(new URL('../app/favicon.ico',import.meta.url),Buffer.concat([header,...images]));
await writeFile(new URL('../app/icon.svg',import.meta.url),`<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256"><title>AniQ Studio</title><image width="256" height="256" href="data:image/png;base64,${images.at(-1).toString('base64')}"/></svg>\n`);
await sharp(await readFile(source)).resize(180,180).png().toFile(fileURLToPath(new URL('../app/apple-icon.png',import.meta.url)));
console.log('Built AniQ favicon.ico (16/32/48/64/256), icon.svg and 180px Apple touch icon.');
