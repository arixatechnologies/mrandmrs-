import assert from 'node:assert/strict';
import path from 'node:path';
import { writeFile } from 'node:fs/promises';

// Read-only UI checks; the parent audit blocks all API mutations.
export async function checkSettingsOverview({send,evaluate,until,artifacts,inspectTheme,results}) {
  const expected=['/settings/login','/settings/billing','/settings/sms-recharge','/settings/whatsapp-recharge','/settings/business-details','/settings/notifications','/settings/expenses','/settings/clients','/settings/point-of-sale','/settings/cash-registry','/settings/security','/settings/rewards','/settings/hsn-sac-codes','/settings/resources'];
  await until("document.querySelectorAll('.settings-overview .settings-tile').length===14");
  assert.deepEqual(await evaluate("[...document.querySelectorAll('.settings-overview .settings-tile')].map(link=>link.getAttribute('href'))"),expected,'Every existing setting and destination is preserved');
  const search=value=>evaluate(`(()=>{const input=document.querySelector('[aria-label="Search settings"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(value)});input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  for(const [query,count] of [[' INVOICE ',1],['sms',1],['security',1],['__NO_SETTINGS__',0]]){
    await search(query);await until(`document.querySelectorAll('.settings-overview .settings-tile').length===${count}`);
    assert.ok(await evaluate(`document.querySelector('.settings-overview-count').textContent.startsWith('${count} ')`));
  }
  assert.ok(await evaluate("!!document.querySelector('.settings-overview-empty')"));
  await evaluate("document.querySelector('.settings-overview-empty button').click()");await until("document.querySelectorAll('.settings-overview .settings-tile').length===14");
  await search('billing');await until("document.querySelectorAll('.settings-overview .settings-tile').length===1");await evaluate("document.querySelector('[aria-label=\"Clear settings search\"]').click()");await until("document.querySelectorAll('.settings-overview .settings-tile').length===14");
  await evaluate("document.querySelector('[aria-label=\"Search settings\"]').focus()");await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});assert.ok(await evaluate("document.activeElement.classList.contains('settings-tile')"),'Keyboard moves from search to the first setting');
  for(const width of [1600,1280,768,390,320]){
    await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:false});
    const metrics=await evaluate("(()=>{const cards=[...document.querySelectorAll('.settings-overview .settings-tile')],search=document.querySelector('.settings-overview-search'),first=cards[0];return {searchHeight:search.getBoundingClientRect().height,heading:parseFloat(getComputedStyle(document.querySelector('.settings-overview h1')).fontSize),title:parseFloat(getComputedStyle(first.querySelector('b')).fontSize),fits:cards.every(card=>card.scrollWidth<=card.clientWidth+1),columns:getComputedStyle(document.querySelector('.settings-tile-grid')).gridTemplateColumns.split(' ').length};})()");
    assert.equal(metrics.heading,26);assert.ok(metrics.title>=15&&metrics.searchHeight>=44&&metrics.fits);assert.equal(metrics.columns,width>=1450?4:width>700?2:1,'Account settings keep balanced rows without empty card slots');
    const theme=await evaluate('('+inspectTheme.toString()+')()');results.push({route:'/settings/business',viewport:width,...theme});
    const image=await send('Page.captureScreenshot',{format:'png'});await writeFile(path.join(artifacts,'settings-overview-'+width+'.png'),Buffer.from(image.data,'base64'));
  }
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  await evaluate("document.querySelector('.settings-tile[href=\"/settings/business-details\"]').click()");await until("!!document.querySelector('.business-settings-page .business-reference-card')");
  await evaluate("document.querySelector('.settings-reference-heading a').click()");await until("document.querySelectorAll('.settings-overview .settings-tile').length===14");
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});assert.equal(await evaluate("getComputedStyle(document.querySelector('.settings-tile')).transitionDuration"),'0s');await send('Emulation.setEmulatedMedia',{features:[]});
  console.log(JSON.stringify({settingsOverview:{all14Links:true,searchAndClear:true,keyboardNavigation:true,businessDetailsNavigation:true,reducedMotion:true,responsiveWidths:[1600,1280,768,390,320]}}));
}
