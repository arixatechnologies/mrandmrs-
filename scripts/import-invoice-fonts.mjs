// Extract only licensed font assets from the user's reference HTML. Never execute its scripts.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
const source=process.argv[2];assert.ok(source,'Provide the supplied invoice HTML path.');
const html=await readFile(source,'utf8');
const faces=[...html.matchAll(/@font-face\{font-family:Roboto;font-weight:(400|700);font-style:(normal|italic);src:url\(data:font\/woff;base64,([A-Za-z0-9+/=]+)\)\}/g)];
assert.equal(faces.length,3,'Expected the reference regular, bold and bold-italic Roboto fonts.');
const directory=path.resolve('public/fonts');await mkdir(directory,{recursive:true});
for(const [,weight,style,data] of faces){
  const name=weight==='400'?'Regular':style==='italic'?'BoldItalic':'Bold',font=Buffer.from(data,'base64');
  assert.equal(font.subarray(0,4).toString(),'wOFF');
  await writeFile(path.join(directory,`Roboto-Invoice-${name}.woff`),font);
}
const license=html.match(/<!-- (Copyright 2011 The Roboto Project Authors[\s\S]*?) -->/);
assert.ok(license,'Reference font license must be included.');
await writeFile(path.join(directory,'Roboto-Invoice-OFL.txt'),license[1].trim()+'\n');
console.log('Imported three original Roboto WOFF assets and their OFL license; reference HTML was not modified.');
