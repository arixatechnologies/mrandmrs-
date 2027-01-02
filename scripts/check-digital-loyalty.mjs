import assert from 'node:assert/strict';
import path from 'node:path';
import {writeFile} from 'node:fs/promises';

// Temporary browser only. The parent blocks API writes; all fixtures below are
// browser mocks, never customer stamps or invoice changes in the database.
export async function checkDigitalLoyalty({send,evaluate,until,artifacts,inspectTheme,results}) {
  const live=await evaluate("fetch('/api/loyalty-stamps').then(async response=>({ok:response.ok,...await response.json()}))");
  assert.equal(live.ok,true,'The real loyalty API must load after applying the migration/restarting');
  assert.ok(Array.isArray(live.cards));
  await evaluate(`(async()=>{
    const workspace=await fetch('/api/workspace').then(response=>response.json());
    const keys=[...Array(localStorage.length)].map((_,i)=>localStorage.key(i)),clientKey=keys.find(key=>key.endsWith('arixa-data:clients'));
    const transactionKey=clientKey.replace('arixa-data:clients','arixa-checkout-transactions');
    const state=window.__digitalLoyaltyTest={fetch:window.fetch,workspace,transactionKey,records:localStorage.getItem(transactionKey),count:0,issued:false,posts:0};
    const now=new Date().toISOString(),today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    const record={id:'digital-loyalty-ui',idempotencyKey:'digital-loyalty-ui',invoice:'LOYALTY-UI',createdAt:now,saleDate:today,route:'/sales/quick-sale',checkoutType:'service',customer:{name:'Digital Loyalty UI Customer',phone:'9876501234'},lines:[{id:'service-1',name:'UI Service',category:'Grooming',duration:'30 mins',price:600,original:600,quantity:1}],subtotal:600,total:600,discount:0,tax:0,tips:0,charges:0,note:'',method:'Cash',paid:600,outstanding:0,paymentStatus:'Paid',status:'Completed',staff:'—',payments:[{method:'Cash',amount:600,recordedAt:now}]};
    localStorage.setItem(transactionKey,JSON.stringify([record]));window.dispatchEvent(new Event('arixa-checkout-transactions-change'));
    state.workspace.data['arixa-checkout-transactions']=[record];
    window.fetch=async function(input,options){
      const url=new URL(typeof input==='string'?input:input.url,location.origin);
      if(url.pathname==='/api/workspace'){
        if(options?.method==='PUT'){const saved=JSON.parse(options.body);state.workspace={revision:saved.revision+1,data:saved.data};return new Response(JSON.stringify({revision:state.workspace.revision}),{status:200,headers:{'Content-Type':'application/json'}});}
        return new Response(JSON.stringify(state.workspace),{status:200,headers:{'Content-Type':'application/json'}});
      }
      if(url.pathname!=='/api/loyalty-stamps')return state.fetch.call(window,input,options);
      if(options?.method==='POST'){state.posts++;if(!state.issued&&state.count<7){state.count++;state.issued=true;}}
      const status={transactionId:record.id,customerName:record.customer.name,serviceAmount:600,eligible:!state.issued&&state.count<7,alreadyIssued:state.issued,count:state.count,target:7,ready:state.count>=7,reason:state.count>=7?'7 stamps complete — reward ready. Choose the offer or gift before redemption.':state.issued?'Loyalty stamp saved. One stamp issued for this bill.':'Eligible for one loyalty stamp. It is issued only when you click.'};
      const card={customerId:999999,name:record.customer.name,phone:record.customer.phone,archived:false,count:state.count,ready:state.count>=7,lastActivity:now,history:Array.from({length:state.count},(_,i)=>({invoice:'LOYALTY-UI-'+i,createdAt:now,serviceAmount:600}))};
      return new Response(JSON.stringify(url.searchParams.has('transactionId')||options?.method==='POST'?{status}:{cards:state.count?[card]:[],page:1,hasNext:false}),{status:200,headers:{'Content-Type':'application/json'}});
    };
    window.dispatchEvent(new Event('aniq-loyalty-stamps-change'));
  })()`);
  const open=async()=>{
    await evaluate("document.querySelector('[aria-label=\"Open account menu\"]').click()");
    await until("!!document.querySelector('.account-dropdown a[href=\"/invoices/transactions\"]')");
    await evaluate("document.querySelector('.account-dropdown a[href=\"/invoices/transactions\"]').click()");
    await until("!!document.querySelector('[aria-label=\"Loyalty for LOYALTY-UI\"]')");
    await evaluate("document.querySelector('[aria-label=\"Loyalty for LOYALTY-UI\"]').click()");
    await until("!!document.querySelector('.invoice-loyalty-dialog .digital-stamp-track')");
  };
  try {
    await until("document.querySelector('.digital-loyalty-empty')?.textContent.includes('No stamps issued yet')");
    await open();
    assert.equal(await evaluate('window.__digitalLoyaltyTest.posts'),0,'Opening the card must not issue a stamp');
    assert.equal(await evaluate("document.querySelectorAll('.invoice-loyalty-dialog .digital-stamp-track .is-stamped').length"),0);
    await evaluate("document.querySelector('.invoice-loyalty-dialog .invoice-loyalty-actions button').click()");
    await until("document.querySelector('.invoice-loyalty-dialog .digital-stamp-track')?.getAttribute('aria-label')==='1 of 7 loyalty stamps'");
    assert.ok(await evaluate("document.querySelector('.invoice-loyalty-dialog .invoice-loyalty-actions button').disabled"),'The button disables after the stamp is issued');
    await evaluate("document.querySelector('.invoice-loyalty-dialog .invoice-loyalty-actions button').click()");
    assert.equal(await evaluate('window.__digitalLoyaltyTest.posts'),1);
    await evaluate("document.querySelector('[aria-label=\"Close Customer loyalty\"]').click()");
    await evaluate("document.querySelector('[aria-label=\"Loyalty for LOYALTY-UI\"]').click()");
    await until("document.querySelector('.invoice-loyalty-dialog .digital-stamp-track')?.getAttribute('aria-label')==='1 of 7 loyalty stamps'");
    assert.equal(await evaluate('window.__digitalLoyaltyTest.posts'),1,'Reopening cannot issue another stamp');
    await evaluate("window.__digitalLoyaltyTest.count=6;window.__digitalLoyaltyTest.issued=false;window.dispatchEvent(new Event('aniq-loyalty-stamps-change'))");
    await until("document.querySelector('.invoice-loyalty-dialog .invoice-loyalty-actions button')?.disabled===false");
    await evaluate("document.querySelector('.invoice-loyalty-dialog .invoice-loyalty-actions button').click()");
    await until("document.querySelector('.invoice-loyalty-dialog .digital-stamp-track')?.getAttribute('aria-label')==='7 of 7 loyalty stamps'");
    assert.ok(await evaluate("document.querySelector('.invoice-loyalty-dialog').textContent.includes('reward ready')"));
    assert.equal(await evaluate('window.__digitalLoyaltyTest.posts'),2);
    for(const width of [1440,768,390,320]){
      await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:false});
      await evaluate('new Promise(resolve=>setTimeout(resolve,160))');
      results.push({route:'/loyalty#paid-bill-stamp',viewport:width,...await evaluate('('+inspectTheme.toString()+')()')});
      const fits=await evaluate("(()=>{const r=document.querySelector('.invoice-loyalty-dialog').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1})()");assert.ok(fits,'Stamp dialog fits '+width);
      const image=await send('Page.captureScreenshot',{format:'png'});await writeFile(path.join(artifacts,'loyalty-stamp-dialog-'+width+'.png'),Buffer.from(image.data,'base64'));
    }
    await evaluate("document.querySelector('[aria-label=\"Close Customer loyalty\"]').click();document.querySelector('[aria-label=\"Close transactions\"]').click()");
    await until("document.querySelector('.digital-loyalty-card')?.textContent.includes('Reward ready')");
    for(const width of [1440,390,320]){
      await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:false});
      results.push({route:'/loyalty#digital-card',viewport:width,...await evaluate('('+inspectTheme.toString()+')()')});
      const image=await send('Page.captureScreenshot',{format:'png'});await writeFile(path.join(artifacts,'loyalty-digital-card-'+width+'.png'),Buffer.from(image.data,'base64'));
    }
    console.log(JSON.stringify({digitalLoyaltyUI:true,manualIssuanceOnly:true,repeatClicksBlocked:true,sevenStampRewardReady:true,invoiceRecoveryAction:true}));
  } finally {
    await evaluate("(()=>{const s=window.__digitalLoyaltyTest;window.fetch=s.fetch;if(s.records===null)localStorage.removeItem(s.transactionKey);else localStorage.setItem(s.transactionKey,s.records);window.dispatchEvent(new Event('arixa-checkout-transactions-change'));window.dispatchEvent(new Event('aniq-loyalty-stamps-change'));delete window.__digitalLoyaltyTest;})()");
  }
}
