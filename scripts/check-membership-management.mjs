import assert from 'node:assert/strict';
import path from 'node:path';
import {writeFile} from 'node:fs/promises';

// The parent audit runs in a temporary browser profile and intercepts every API
// mutation. This exercises local form state without saving test plans to the DB.
export async function checkMembershipManagement({send,evaluate,until,artifacts,inspectTheme,results}) {
  const route='/catalogue/memberships/manage';
  const capture=async name=>{const shot=await send('Page.captureScreenshot',{format:'png'});await writeFile(path.join(artifacts,name+'.png'),Buffer.from(shot.data,'base64'));};
  await until("!!document.querySelector('.membership-catalogue-list')");
  // Model persistence inside this disposable browser so background polling does
  // not replace the temporary plan with the untouched real database snapshot.
  await evaluate(`(async()=>{
    const workspace=await fetch('/api/workspace').then(response=>response.json());
    const key=[...Array(localStorage.length)].map((_,i)=>localStorage.key(i)).find(key=>key.endsWith('arixa-data:memberships'));
    const state=window.__membershipManagementTest={fetch:window.fetch,workspace,key,original:localStorage.getItem(key)};
    window.fetch=async function(input,options){
      const url=new URL(typeof input==='string'?input:input.url,location.origin);
      if(url.pathname!=='/api/workspace')return state.fetch.call(window,input,options);
      if(options?.method==='PUT'){const saved=JSON.parse(options.body);state.workspace={revision:saved.revision+1,data:saved.data};return new Response(JSON.stringify({revision:state.workspace.revision}),{status:200,headers:{'Content-Type':'application/json'}});}
      return new Response(JSON.stringify(state.workspace),{status:200,headers:{'Content-Type':'application/json'}});
    };
  })()`);
  try {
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
  assert.deepEqual(await evaluate("[...document.querySelector('[name=membership-type]').options].map(option=>option.value)"),['Single membership','Family Membership','Couple membership','Custom']);
  const select=async(name,value)=>evaluate(`(()=>{const input=document.querySelector('[name='+${JSON.stringify(name)}+']');input.value=${JSON.stringify(value)};input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await select('membership-type','Family Membership');await select('membership-validity','6 months');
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
  assert.deepEqual(await evaluate("['membership-type','membership-validity'].map(name=>document.querySelector('[name='+name+']').value)"),['Family Membership','6 months']);
  await select('membership-type','Custom');await until("!!document.querySelector('[name=membership-custom-type]')");
  await evaluate("document.querySelector('.membership-editor button[type=submit]').click()");
  assert.ok(await evaluate("!!document.querySelector('.membership-editor')&&!document.querySelector('[name=membership-custom-type]').checkValidity()"),'A custom type name is required');
  await fill('[name=membership-custom-type]','  VIP studio club  ');
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
  assert.ok(await evaluate("document.documentElement.scrollWidth<=innerWidth+1"),'Custom type field fits mobile');
  results.push({route:route+'#custom-type',viewport:390,...await evaluate('('+inspectTheme.toString()+')()')});
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  await evaluate("document.querySelector('.membership-editor button[type=submit]').click()");await until("!document.querySelector('.membership-editor')");
  assert.equal(await evaluate(`document.querySelector(${JSON.stringify(editSelector)}).closest('article').children[1].textContent`),'VIP studio club','The saved row shows the chosen custom type');
  await evaluate(`document.querySelector(${JSON.stringify(editSelector)}).click()`);await until("!!document.querySelector('.membership-editor')");
  assert.deepEqual(await evaluate("['membership-type','membership-custom-type'].map(name=>document.querySelector('[name='+name+']').value)"),['Custom','VIP studio club'],'Reopening retains the custom type and name');
  await select('membership-type','Couple membership');await select('membership-validity','custom');
  assert.ok(!(await evaluate("!!document.querySelector('[name=membership-custom-type]')")),'Built-in types hide the custom name field');
  await until("!!document.querySelector('[name=membership-custom-duration]')");
  await fill('[name=membership-custom-duration]','45');await select('membership-custom-unit','days');
  await fill('[name=membership-price]','125');await evaluate("document.querySelector('.membership-editor button[type=submit]').click()");await until("!document.querySelector('.membership-editor')");
  assert.ok(await evaluate(`document.querySelector(${JSON.stringify(editSelector)}).closest('article').querySelector('strong').textContent.includes('125')`),'Edit updates the membership row');
  assert.ok(await evaluate(`document.querySelector(${JSON.stringify(editSelector)}).closest('article').textContent.includes('Couple membership')&&document.querySelector(${JSON.stringify(editSelector)}).closest('article').textContent.includes('45 days')`),'Membership type and custom validity are saved');
  const remove=async accepted=>evaluate(`(()=>{const old=window.confirm;let message='';window.confirm=value=>(message=value,${accepted});try{document.querySelector(${JSON.stringify(deleteSelector)}).click();}finally{window.confirm=old;}return message;})()`);
  assert.ok((await remove(false)).includes('Existing purchases and invoices will be retained'));
  assert.ok(await evaluate(`!!document.querySelector(${JSON.stringify(deleteSelector)})`),'Cancel keeps the membership');
  await remove(true);await until(`!document.querySelector(${JSON.stringify(deleteSelector)})`);
  assert.equal(await evaluate("document.querySelectorAll('.membership-catalogue-list>article').length"),originalCount,'Delete removes only the test membership');
  const deleteNotice="document.querySelector('.sale-toast[role=status]')?.textContent.includes('Membership deleted.')";
  assert.ok(await evaluate(deleteNotice),'Delete confirmation is visible immediately');
  await evaluate('new Promise(resolve=>setTimeout(resolve,1000))');
  assert.ok(await evaluate(deleteNotice),'Delete confirmation stays visible before three seconds');
  await evaluate('new Promise(resolve=>setTimeout(resolve,2300))');
  assert.ok(!(await evaluate(deleteNotice)),'Delete confirmation disappears after three seconds');
  console.log(JSON.stringify({membershipActions:true,customTypeSavedAndReopened:true,customTypeNameRequired:true,createdEditedDeletedInIsolatedBrowser:true,confirmationCancellation:true,deleteNoticeAutoDismiss:true}));
  } finally {
    await evaluate("(()=>{const state=window.__membershipManagementTest;window.fetch=state.fetch;if(state.original===null)localStorage.removeItem(state.key);else localStorage.setItem(state.key,state.original);window.dispatchEvent(new Event('storage'));delete window.__membershipManagementTest;})()");
  }
}
