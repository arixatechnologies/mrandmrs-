import assert from 'node:assert/strict';
import path from 'node:path';
import {writeFile} from 'node:fs/promises';

// Run only inside the parent audit's temporary browser with API writes blocked.
export async function checkStaffChartTips({send,evaluate,until,artifacts,inspectTheme,results}) {
  await evaluate("[...document.querySelectorAll('.dashboard-tabs button')].find(button=>button.textContent.trim()==='Staff').click()");
  await until("!!document.querySelector('[data-chart=staff-revenue]')");
  await evaluate(`(()=>{
    const keys=[...Array(localStorage.length)].map((_,i)=>localStorage.key(i)),staffKey=keys.find(key=>key.endsWith('arixa-data:staff'));
    if(!staffKey)throw new Error('Staff storage not initialized');
    const prefix=staffKey.slice(0,-'arixa-data:staff'.length),recordKey=prefix+'arixa-checkout-transactions',configKey=prefix+'arixa-data:operationalSettings';
    window.__staffChartBackup=[staffKey,recordKey,configKey].map(key=>[key,localStorage.getItem(key)]);
    const staff=['Ada','Bela','Chitra','Devi','Elena'].map((name,index)=>({id:index+1,name,mobile:'',email:'',active:true}));
    const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    const yesterdayDate=new Date(today+'T12:00:00+05:30');yesterdayDate.setDate(yesterdayDate.getDate()-1);
    const yesterday=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(yesterdayDate);
    const sale=(id,person,amount,tips,staffTips,date=today)=>{
      const createdAt=date+'T06:00:00Z',total=amount+tips;
      return {id,idempotencyKey:id,invoice:id,createdAt,saleDate:date,route:'/sales/quick-sale',checkoutType:'service',customer:null,lines:[{id:'service-1',name:'UI test service',category:'Service',duration:'30 mins',price:amount,original:amount,quantity:1,staffId:person.id,staffName:person.name,staffAllocations:[{staffId:person.id,staffName:person.name,percentage:100}]}],subtotal:amount,total,discount:0,tax:0,tips,staffTips,charges:0,note:'',method:'Cash',paid:total,outstanding:0,paymentStatus:'Paid',status:'Completed',staff:person.name,payments:[{method:'Cash',amount:total,recordedAt:createdAt}]};
    };
    const records=[sale('TIP-UI-1',staff[0],100,35.35,[{staffId:1,staffName:'Ada',amount:10.25},{staffId:4,staffName:'Devi',amount:20.1}]),sale('TIP-UI-2',staff[1],50,200,[{staffId:2,staffName:'Bela',amount:200}]),sale('TIP-UI-3',staff[2],25,0,[]),sale('TIP-UI-OLD',staff[0],99,999,[{staffId:1,staffName:'Ada',amount:999}],yesterday)];
    localStorage.setItem(staffKey,JSON.stringify(staff));localStorage.setItem(recordKey,JSON.stringify(records));localStorage.setItem(configKey,'[]');
    window.dispatchEvent(new Event('arixa-workspace-change'));window.dispatchEvent(new Event('arixa-checkout-transactions-change'));
  })()`);
  try {
    await until("document.querySelector('.staff-revenue-column')?.getAttribute('aria-label').startsWith('Ada,')");
    assert.deepEqual(await evaluate("[...document.querySelectorAll('.staff-revenue-name')].map(el=>el.textContent)"),['Ada','Bela','Chitra','Devi','Elena']);
    assert.deepEqual(await evaluate("[...document.querySelectorAll('.staff-revenue-tip-value')].map(el=>el.textContent)"),['Tips ₹10.25','Tips ₹200','Tips ₹0','Tips ₹20.1','Tips ₹0']);
    assert.deepEqual(await evaluate("[...document.querySelectorAll('.staff-revenue-value')].map(el=>el.textContent)"),['₹110.25','₹250','₹25','₹20.1','₹0']);
    assert.equal(await evaluate("document.querySelectorAll('.staff-revenue-tips-bar').length"),3);
    assert.ok(await evaluate("!document.querySelector('.staff-revenue-empty')"),'Tip-only staff are not shown as empty');
    const focus=async index=>{await evaluate(`document.querySelectorAll('.staff-revenue-column')[${index}].focus()`);await until("!!document.querySelector('.staff-revenue-tooltip')");};
    await focus(0);
    assert.deepEqual(await evaluate("[...document.querySelectorAll('.staff-revenue-tooltip strong')].map(el=>el.textContent)"),['₹100','₹10.25','₹110.25']);
    await evaluate("document.activeElement.blur();document.querySelectorAll('.staff-revenue-column')[1].dispatchEvent(new PointerEvent('pointerover',{bubbles:true,pointerType:'mouse'}))");
    await until("document.querySelector('.staff-revenue-tooltip>div')?.textContent==='Bela'");
    assert.deepEqual(await evaluate("[...document.querySelectorAll('.staff-revenue-tooltip strong')].map(el=>el.textContent)"),['₹50','₹200','₹250']);
    await evaluate("document.querySelectorAll('.staff-revenue-column')[1].dispatchEvent(new PointerEvent('pointerout',{bubbles:true,pointerType:'mouse'}));document.querySelectorAll('.staff-revenue-column')[3].dispatchEvent(new MouseEvent('click',{bubbles:true}))");
    await until("document.querySelector('.staff-revenue-tooltip>div')?.textContent==='Devi'");
    assert.deepEqual(await evaluate("[...document.querySelectorAll('.staff-revenue-tooltip strong')].map(el=>el.textContent)"),['₹0','₹20.1','₹20.1']);
    await evaluate("document.querySelector('.staff-revenue-column').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))");
    await until("!document.querySelector('.staff-revenue-tooltip')");
    for(const width of [1440,768,390,320]) {
      await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:false});
      await evaluate('new Promise(resolve=>setTimeout(resolve,120))');await focus(1);
      assert.ok(await evaluate("(()=>{const r=document.querySelector('.staff-revenue-tooltip').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1})()"),'Tips tooltip fits '+width);
      assert.ok(await evaluate("(()=>{const labels=[...document.querySelectorAll('.staff-revenue-tip-value')].map(el=>el.getBoundingClientRect());return labels.every((r,i)=>i===0||labels[i-1].right<=r.left)})()"),'Tip amounts do not overlap at '+width);
      await evaluate('new Promise(resolve=>setTimeout(resolve,180))');
      results.push({route:'/dashboard#staff-tips',viewport:width,...await evaluate('('+inspectTheme.toString()+')()')});
      const shot=await send('Page.captureScreenshot',{format:'png'});await writeFile(path.join(artifacts,'staff-tips-'+width+'.png'),Buffer.from(shot.data,'base64'));
      await evaluate('document.activeElement.blur()');
    }
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    assert.equal(await evaluate("getComputedStyle(document.querySelector('.staff-revenue-stack')).animationName"),'none');
    await send('Emulation.setEmulatedMedia',{features:[]});
    await evaluate("document.querySelector('[aria-label=\"Previous day\"]').click()");
    await until("document.querySelector('.staff-revenue-tip-value')?.textContent==='Tips ₹999'");
    await evaluate("document.querySelector('[aria-label=\"Next day\"]').click()");
    await until("document.querySelector('.staff-revenue-tip-value')?.textContent==='Tips ₹10.25'");
    await evaluate("document.querySelector('[aria-label=\"Next day\"]').click()");
    await until("!!document.querySelector('.staff-revenue-empty')");
    assert.equal(await evaluate("document.querySelectorAll('.staff-revenue-tips-bar').length"),0);
    await evaluate("document.querySelector('[aria-label=\"Reset date to today\"]').click()");
    console.log(JSON.stringify({staffChartTips:true,revenueRankingPreserved:true,exactAmountsAndDateFilters:true,hoverKeyboardAndTouchSelection:true,tipOnlyAndZeroStates:true}));
  } finally {
    await evaluate("(()=>{for(const [key,value] of window.__staffChartBackup){if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value);}window.dispatchEvent(new Event('arixa-workspace-change'));window.dispatchEvent(new Event('arixa-checkout-transactions-change'));delete window.__staffChartBackup;})()");
  }
}
