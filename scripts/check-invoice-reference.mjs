import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Compare presentation-only clones; never replace React state or saved billing data.
export async function checkInvoiceReference({ evaluate, send, screenshot }) {
  const html = await readFile(new URL('../tests/fixtures/aniq-invoice-reference.html', import.meta.url), 'utf8');
  assert.ok(!/<script|onclick=|data:/i.test(html), 'Reference fixture contains no executable script or embedded assets');
  await send('Emulation.setDeviceMetricsOverride', { width:1280, height:1600, deviceScaleFactor:1, mobile:false });
  try {
    await evaluate(`new Promise(resolve=>{const frame=document.createElement('iframe');frame.id='invoice-reference-qa';frame.setAttribute('sandbox','allow-same-origin');frame.style.cssText='position:fixed;left:-2000px;top:0;width:1280px;height:1600px;border:0';frame.onload=()=>resolve();frame.srcdoc=${JSON.stringify(html)};document.body.append(frame);})`);
    await evaluate(`(async()=>{const frame=document.getElementById('invoice-reference-qa');await frame.contentDocument.fonts.ready;await Promise.all([...frame.contentDocument.images].map(image=>image.decode()));await document.fonts.ready;})()`);
    await evaluate(`(()=>{
      const source=document.getElementById('invoice-reference-qa').contentDocument,overlay=document.createElement('div');overlay.id='invoice-clone-qa';overlay.className='invoice-bill-overlay';overlay.style.zIndex='300';
      const wrapper=document.createElement('div');wrapper.className='invoice-bill-dialog';const card=document.querySelector('.invoice-bill-card').cloneNode(true);wrapper.append(card);overlay.append(wrapper);document.body.append(overlay);
      const customer=card.querySelector('.invoice-bill-details section:first-child');customer.querySelector('strong').textContent=source.querySelector('article strong').textContent;customer.querySelector('p').textContent=source.querySelector('article span').textContent;
      const meta=[...card.querySelectorAll('.invoice-bill-meta strong')];source.querySelectorAll('.details strong').forEach((node,index)=>{meta[index].textContent=node.textContent;meta[index].removeAttribute('style');});
      card.querySelector('tbody').innerHTML=source.querySelector('tbody').innerHTML;
      const values=source.querySelectorAll('.summary div');card.querySelectorAll('.invoice-bill-totals>div').forEach((node,index)=>{node.children[0].textContent=values[index].children[0].textContent;node.children[1].textContent=values[index].children[1].textContent;});
      card.querySelector('.invoice-bill-payment>div>strong').textContent=source.querySelector('.payment>div>strong').textContent;card.querySelector('.invoice-bill-payment p').textContent=source.querySelector('.payment>div>span').textContent;
      card.querySelectorAll('.invoice-bill-extra').forEach(node=>node.remove());
    })()`);
    const measurements = await evaluate(`(()=>{
      const source=document.getElementById('invoice-reference-qa').contentDocument,card=document.querySelector('#invoice-clone-qa .invoice-bill-card'),reference=source.querySelector('main');
      const pairs=[['card',card,reference],['header',card.querySelector('header'),source.querySelector('header')],['details',card.querySelector('.invoice-bill-details'),source.querySelector('section')],['table',card.querySelector('table'),source.querySelector('table')],['summary',card.querySelector('.invoice-bill-totals'),source.querySelector('.summary')],['payment',card.querySelector('.invoice-bill-payment'),source.querySelector('.payment')],['divider',card.querySelector('.invoice-bill-divider'),source.querySelector('.rule')],['thanks',card.querySelector('.invoice-bill-thanks'),source.querySelector('main>p')],['actions',card.querySelector('.invoice-bill-actions'),source.querySelector('footer')]];
      const box=(node,root)=>{const rect=node.getBoundingClientRect(),base=root.getBoundingClientRect();return [rect.left-base.left,rect.top-base.top,rect.width,rect.height];};
      return pairs.map(([name,actual,expected])=>({name,actual:box(actual,card),expected:box(expected,reference)}));
    })()`);
    await screenshot('invoice-react-reference-comparison');
    console.log('Invoice reference layout:', JSON.stringify(measurements));
    for (const row of measurements) assert.ok(row.actual.every((value,index)=>Math.abs(value-row.expected[index])<2), 'React layout matches supplied HTML within 2px: '+row.name);
    console.log('PASS invoice layout: supplied HTML and React geometry match for all nine main sections.');
  } finally {
    await evaluate(`document.getElementById('invoice-clone-qa')?.remove();document.getElementById('invoice-reference-qa')?.remove();`);
    await send('Emulation.setDeviceMetricsOverride', { width:1280, height:900, deviceScaleFactor:1, mobile:false });
  }
}
