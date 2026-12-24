// Optional visual QA helper. Dependencies live outside the app, not in its bundle.
// Usage: node scripts/inspect-invoice-pdf.mjs <QA artifacts dir> <PDF.js tools dir>
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const [directory,tools]=process.argv.slice(2);
assert.ok(directory&&tools,'Provide the synthetic PDF artifacts and temporary PDF.js tools directories.');
const pdfjs=await import(pathToFileURL(path.join(tools,'node_modules/pdfjs-dist/legacy/build/pdf.mjs')).href);
const {createCanvas}=await import(pathToFileURL(path.join(tools,'node_modules/@napi-rs/canvas/index.js')).href);
for(const name of ['paid','historical']){
  const loading=pdfjs.getDocument({data:new Uint8Array(await readFile(path.join(directory,name+'.pdf'))),standardFontDataUrl:path.join(tools,'node_modules/pdfjs-dist/standard_fonts').replaceAll('\\','/')+'/'}),pdf=await loading.promise;
  const text=(await (await pdf.getPage(1)).getTextContent()).items.map(item=>item.str).join(' ');
  assert.ok(text.includes('+91 9876543210'),name+' PDF contains the full phone');
  assert.ok(!text.includes('••••'),name+' PDF does not mask the phone');
  console.log(JSON.stringify({name,fullCustomerPhone:true}));await loading.destroy();
}
for(const name of ['reference','long','legacy']){
  const loading=pdfjs.getDocument({data:new Uint8Array(await readFile(path.join(directory,name+'.pdf'))),useSystemFonts:false,standardFontDataUrl:path.join(tools,'node_modules/pdfjs-dist/standard_fonts').replaceAll('\\','/')+'/'});
  const pdf=await loading.promise;
  const texts=[];
  for(let n=1;n<=pdf.numPages;n++){
    const page=await pdf.getPage(n),content=await page.getTextContent();texts.push(content.items.map(item=>item.str).join(' '));
    assert.ok(content.items.every(item=>item.transform[5]>=0&&item.transform[5]<=page.view[3]),'Text remains within page bounds');
    if(n===1||n===pdf.numPages){const viewport=page.getViewport({scale:1.4}),canvas=createCanvas(Math.ceil(viewport.width),Math.ceil(viewport.height));await page.render({canvasContext:canvas.getContext('2d'),viewport,canvas}).promise;await writeFile(path.join(directory,`${name}-${n}.png`),canvas.toBuffer('image/png'));}
  }
  const text=texts.join(' ');
  for(const required of ['Sample Customer','VINV11395/2026','₹298.00','Paid','Thank you! Visit again.'])assert.ok(text.includes(required),name+' includes '+required);
  assert.ok(text.includes('+91 9876543210'),name+' includes the full saved customer phone without masking');
  if(name==='reference'){assert.equal(pdf.numPages,1);assert.ok(text.includes('Kasib'));}
  if(name==='long'){assert.ok(pdf.numPages>1);assert.ok(text.includes('Service 65:'));}
  if(name==='legacy')assert.ok(!text.includes('undefined'));
  console.log(JSON.stringify({name,pages:pdf.numPages,rupeeGlyph:true,textWithinBounds:true}));await loading.destroy();
}
