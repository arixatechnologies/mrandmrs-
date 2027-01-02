import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const origin=process.env.NEXTAUTH_URL||'http://localhost:3000';
assert.ok(['localhost','127.0.0.1'].includes(new URL(origin).hostname),'Favicon checks must target the local app.');
const ico=await readFile(new URL('../app/favicon.ico',import.meta.url));
assert.equal(ico.readUInt16LE(2),1);
assert.equal(ico.readUInt16LE(4),5);
const html=await fetch(new URL('/login',origin)).then(response=>response.text());
const links=html.match(/<link[^>]*rel="(?:icon|apple-touch-icon)"[^>]*>/g)||[];
console.log(links);
assert.ok(links.some(tag=>tag.includes('/icon.svg')));
assert.ok(links.some(tag=>tag.includes('/apple-icon.png')));
for(const path of ['/favicon.ico','/icon.svg','/apple-icon.png']){
  const response=await fetch(new URL(path+'?v=aniq',origin));
  assert.equal(response.status,200);
  const data=Buffer.from(await response.arrayBuffer());
  if(path==='/favicon.ico')assert.ok(data.equals(ico),'The app serves the updated favicon.');
  console.log(path,response.status,response.headers.get('content-type'),data.length+' bytes');
}
console.log('AniQ favicon asset and page-link checks passed.');
