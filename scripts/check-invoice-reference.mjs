import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

// The downloaded PDF retains the supplied reference design. The screen preview
// intentionally has smaller spacing and a fixed action footer, not print geometry.
export async function checkInvoiceReference({evaluate,send,screenshot}) {
  const html=await readFile(new URL('../tests/fixtures/aniq-invoice-reference.html',import.meta.url),'utf8');
  assert.ok(!/<script|onclick=|data:/i.test(html),'Reference has no executable scripts or embedded assets');
  const values=await evaluate(`JSON.stringify([...document.querySelectorAll('.invoice-bill-details strong,.invoice-bill-details p,.invoice-bill-table td,.invoice-bill-totals dd')].map(el=>el.textContent))`);
  try {
    await evaluate(`new Promise(resolve=>{const frame=document.createElement('iframe');frame.id='invoice-reference-qa';frame.setAttribute('sandbox','allow-same-origin');frame.style.cssText='position:fixed;left:-2000px;top:0;width:1280px;height:1600px;border:0';frame.onload=()=>resolve();frame.srcdoc=${JSON.stringify(html)};document.body.append(frame);})`);
    assert.ok(await evaluate(`(()=>{const source=document.getElementById('invoice-reference-qa').contentDocument;return source.querySelector('header img').getAttribute('src')===document.querySelector('.invoice-bill-brand img').getAttribute('src')&&JSON.stringify([...source.querySelectorAll('th')].map(el=>el.textContent))===JSON.stringify([...document.querySelectorAll('.invoice-bill-table th')].map(el=>el.textContent));})()`),'Preview keeps the reference artwork and bill columns');
    for(const [width,height] of [[1280,720],[768,900],[390,844],[320,568]]) {
      await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
      const state=await evaluate(`(()=>{const dialog=document.querySelector('.invoice-bill-dialog'),body=dialog.querySelector('.invoice-bill-body'),r=dialog.getBoundingClientRect();return {fits:r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight,compact:r.width<=540,noOverflow:body.scrollWidth<=body.clientWidth,readable:parseFloat(getComputedStyle(dialog.querySelector('td')).fontSize)>=12,fixedActions:[...dialog.querySelectorAll('.invoice-bill-close,.invoice-bill-actions a,.invoice-bill-actions button')].every(el=>{const b=el.getBoundingClientRect();return b.top>=0&&b.bottom<=innerHeight;})};})()`);
      assert.ok(Object.values(state).every(Boolean),'Responsive screen preview at '+width+'x'+height);
      assert.equal(await evaluate(`JSON.stringify([...document.querySelectorAll('.invoice-bill-details strong,.invoice-bill-details p,.invoice-bill-table td,.invoice-bill-totals dd')].map(el=>el.textContent))`),values,'Responsive layout never changes customer details or amounts');
      await screenshot('invoice-responsive-reference-'+width);
    }
    console.log('PASS compact responsive invoice: original artwork, unchanged bill details, readable text and visible controls.');
  }finally{
    await evaluate(`document.getElementById('invoice-reference-qa')?.remove()`);
    await send('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});
  }
}
