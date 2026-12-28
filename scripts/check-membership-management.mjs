import assert from 'node:assert/strict';
import path from 'node:path';
import {writeFile} from 'node:fs/promises';

// The parent audit runs in a temporary browser profile and intercepts every API
// mutation. This exercises local form state without saving test plans to the DB.
export async function checkMembershipManagement({send,evaluate,until,artifacts,inspectTheme,results}) {
  const route='/catalogue/memberships/manage';
  const capture=async name=>{const shot=await send('Page.captureScreenshot',{format:'png'});await writeFile(path.join(artifacts,name+'.png'),Buffer.from(shot.data,'base64'));};
  await until("!!document.querySelector('.membership-catalogue-list')");
  assert.deepEqual(await evaluate("[...document.querySelectorAll('.membership-catalogue-list>header>span')].map(el=>el.textContent)"),['MEMBERSHIP NAME','TYPE','RETAIL PRICE','VALIDITY','STATUS','ACTIONS']);
  const originalCount=await evaluate("document.querySelectorAll('.membership-catalogue-list>article').length");
  for(const width of [1440,1280,768,390,320]){
    await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
    const sizing=await evaluate("(()=>{const table=document.querySelector('.membership-catalogue-list'),head=table.querySelector('header'),row=table.querySelector('article');return {pageFits:document.documentElement.scrollWidth<=innerWidth+1,cells:row?.children.length,columns:row?getComputedStyle(row).gridTemplateColumns===getComputedStyle(head).gridTemplateColumns:true};})()");
    assert.ok(sizing.pageFits&&sizing.columns,'Membership columns align at '+width);if(originalCount)assert.equal(sizing.cells,6);
    results.push({route,viewport:width,...await evaluate('('+inspectTheme.toString()+')()')});await capture('membership-management-'+width);
  }
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  await evaluate("document.querySelector('.management-heading .ops-primary').click()");await until("!!document.querySelector('.membership-editor')");
  const name='Membership UI check '+Date.now();
  const fill=async(selector,value)=>evaluate(`(()=>{const input=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(value)});input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await fill('[name=membership-name]',name);await fill('[name=membership-price]','100');
  const hasItem=await evaluate("!!document.querySelector('.membership-benefit-table tbody input[type=checkbox]')");
  assert.ok(hasItem,'A service is available for the isolated test membership');
  await evaluate("document.querySelector('.membership-benefit-table tbody input[type=checkbox]').click()");
  await evaluate("document.querySelector('.membership-editor button[type=submit]').click()");await until("!document.querySelector('.membership-editor')");
  const editSelector=`[aria-label=${JSON.stringify('Edit '+name)}]`,deleteSelector=`[aria-label=${JSON.stringify('Delete '+name)}]`;
  await until(`!!document.querySelector(${JSON.stringify(editSelector)})`);
  await evaluate(`document.querySelector(${JSON.stringify(editSelector)}).click()`);await until("!!document.querySelector('.membership-editor')");
  await fill('[name=membership-price]','125');await evaluate("document.querySelector('.membership-editor button[type=submit]').click()");await until("!document.querySelector('.membership-editor')");
  assert.ok(await evaluate(`document.querySelector(${JSON.stringify(editSelector)}).closest('article').querySelector('strong').textContent.includes('125')`),'Edit updates the membership row');
  const remove=async accepted=>evaluate(`(()=>{const old=window.confirm;let message='';window.confirm=value=>(message=value,${accepted});try{document.querySelector(${JSON.stringify(deleteSelector)}).click();}finally{window.confirm=old;}return message;})()`);
  assert.ok((await remove(false)).includes('Existing purchases and invoices will be retained'));
  assert.ok(await evaluate(`!!document.querySelector(${JSON.stringify(deleteSelector)})`),'Cancel keeps the membership');
  await remove(true);await until(`!document.querySelector(${JSON.stringify(deleteSelector)})`);
  assert.equal(await evaluate("document.querySelectorAll('.membership-catalogue-list>article').length"),originalCount,'Delete removes only the test membership');
  console.log(JSON.stringify({membershipActions:true,createdEditedDeletedInIsolatedBrowser:true,confirmationCancellation:true}));
}
