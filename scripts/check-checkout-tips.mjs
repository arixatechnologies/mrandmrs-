import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';

// Called inside the read-only browser audit: no saved bills or provider sends.
export async function checkCheckoutTips({ route, send, evaluate, until, artifacts }) {
  await until("!!document.querySelector('.service-card,.catalogue-item')&&!!document.querySelector('.workspace-connection-status.server')");
  await evaluate("document.querySelector('.service-card,.catalogue-item').click()");
  const open = async () => { await evaluate("[...document.querySelectorAll('.service-cart-tools button')].find(b=>b.textContent.includes('Tips')).click()"); await until("!!document.querySelector('.checkout-tips-dialog')"); };
  const amount = async (selector, value) => { await evaluate(`(()=>{const input=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(value)});input.dispatchEvent(new Event('input',{bubbles:true}));})()`); };
  const click = async text => evaluate(`[...document.querySelectorAll('.checkout-tips-dialog button')].find(b=>b.textContent.trim()===${JSON.stringify(text)}).click()`);
  await open();
  assert.ok(await evaluate("document.querySelectorAll('.staff-tip-row input').length>=2"), 'Two staff recipients are available');
  assert.equal(await evaluate("document.activeElement.getAttribute('aria-label')"), 'Overall tip');
  await amount('[aria-label="Overall tip"]', '5');
  await amount('.staff-tip-row:nth-child(1) input', '10.10');
  await amount('.staff-tip-row:nth-child(2) input', '20.20');
  await until("document.querySelector('.staff-tip-total strong').textContent.includes('35.30')");
  await click('Save tips');
  await until("!document.querySelector('.checkout-tips-dialog')");
  assert.ok(await evaluate("[...document.querySelectorAll('.service-summary span')].some(row=>row.textContent.includes('Tips and charges')&&/35(?:\\.30|\\.3)?/.test(row.textContent))"), 'Cart includes the combined tip once');
  await open();
  assert.equal(await evaluate("Number(document.querySelector('[aria-label=\"Overall tip\"]').value)"), 5);
  assert.equal(await evaluate("Number(document.querySelector('.staff-tip-row:nth-child(1) input').value)"), 10.1);
  assert.equal(await evaluate("Number(document.querySelector('.staff-tip-row:nth-child(2) input').value)"), 20.2);
  const image = await send('Page.captureScreenshot', { format:'png' });
  await writeFile(path.join(artifacts, route.replaceAll('/','-').slice(1)+'-tips.png'), Buffer.from(image.data,'base64'));
  await amount('[aria-label="Overall tip"]', '99');
  await click('Cancel');
  await open();
  assert.equal(await evaluate("Number(document.querySelector('[aria-label=\"Overall tip\"]').value)"), 5, 'Cancel does not change saved tips');
  await send('Emulation.setDeviceMetricsOverride', { width:390,height:844,deviceScaleFactor:1,mobile:false });
  assert.ok(await evaluate("(()=>{const r=document.querySelector('.checkout-tips-dialog').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&r.height<=innerHeight;})()"), 'Tips dialog fits mobile');
  await click('Clear tips');
  await until("document.querySelector('.staff-tip-total strong').textContent.includes('0.00')");
  await click('Save tips');
  await open();
  assert.equal(await evaluate("[...document.querySelectorAll('.checkout-tips-dialog input')].reduce((sum,input)=>sum+Number(input.value),0)"), 0);
  await click('Cancel');
  await evaluate("[...document.querySelectorAll('.service-cart-pane>footer button')].find(b=>b.textContent.trim()==='Cancel').click()");
  await send('Emulation.setDeviceMetricsOverride', { width:1440,height:1000,deviceScaleFactor:1,mobile:false });
  console.log(JSON.stringify({ staffTipsChecked:route, multipleRecipients:true, cancelAndClear:true, mobileFits:true }));
}
