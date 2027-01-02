import assert from 'node:assert/strict';
import { checkMembershipPaymentLayout } from './check-membership-purchase.mjs';

// Only run under the parent audit's temporary profile/API-write interception.
export async function checkMembershipCheckout({route,evaluate,until,send}) {
  const quick=route==='/sales/quick-sale',product=route==='/catalogue/products';
  const source=await evaluate(`(()=>{
    const key=[...Array(localStorage.length)].map((_,i)=>localStorage.key(i)).find(key=>key.endsWith('arixa-data:${product?'products':'services'}'));
    const items=JSON.parse(localStorage.getItem(key)||'[]');
    const cards=[...document.querySelectorAll(${JSON.stringify(quick?'.catalogue-item':'.service-list .service-card')})];
    const button=cards.find(card=>items.some(item=>item.name===card.querySelector('b')?.textContent));
    if(!button)return null;
    const item=items.find(item=>item.name===button.querySelector('b').textContent);button.click();return {id:item.id,name:item.name,price:item.price};
  })()`);
  assert.ok(source,'A live catalogue item is available for the isolated membership test');
  await until("!!document.querySelector('.checkout-item-row')");
  const fill=async(selector,value)=>evaluate(`(()=>{const input=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(value)});input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await evaluate("document.querySelector('.service-cart-tools button').click()");await until("!!document.querySelector('[role=dialog] input[type=number]')");
  await fill('[role=dialog] input[type=number]','1');
  await evaluate("[...document.querySelectorAll('[role=dialog] button')].find(button=>button.textContent.trim()==='Save').click()");
  await until("!document.querySelector('[role=dialog]')");
  await evaluate(`(async()=>{
    const workspace=await fetch('/api/workspace').then(response=>response.json());
    const keys=[...Array(localStorage.length)].map((_,i)=>localStorage.key(i)),clientKey=keys.find(key=>key.endsWith('arixa-data:clients')),transactionKey=keys.find(key=>key.endsWith('arixa-checkout-transactions'))||clientKey.replace('arixa-data:clients','arixa-checkout-transactions');
    const state=window.__memberAuditBackup={clientKey,transactionKey,clients:localStorage.getItem(clientKey),records:localStorage.getItem(transactionKey),fetch:window.fetch,workspace};
    window.fetch=async function(input,options){
      const url=new URL(typeof input==='string'?input:input.url,location.origin);
      if(url.pathname!=='/api/workspace')return state.fetch.call(window,input,options);
      if(options?.method==='PUT'){const saved=JSON.parse(options.body);state.workspace={revision:saved.revision+1,data:saved.data};return new Response(JSON.stringify({revision:state.workspace.revision}),{status:200,headers:{'Content-Type':'application/json'}});}
      return new Response(JSON.stringify(state.workspace),{status:200,headers:{'Content-Type':'application/json'}});
    };
    const clients=JSON.parse(localStorage.getItem(clientKey)||'[]'),records=JSON.parse(localStorage.getItem(transactionKey)||'[]');
    const customer={name:'Membership Checkout UI Test',phone:'9876501234'};
    clients.push({...customer,id:Math.max(0,...clients.map(item=>item.id))+1,segment:'active',lastVisit:''});
    const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),createdAt=new Date().toISOString();
    const benefit={kind:${JSON.stringify(product?'product':'service')},id:${source.id},name:${JSON.stringify(source.name)},price:${source.price},discount:10,memberPrice:${Math.round(source.price*90)/100}};
    records.push({id:'membership-ui-audit',idempotencyKey:'membership-ui-audit',invoice:'UI-MEMBER',createdAt,saleDate:today,route:'/catalogue/memberships',checkoutType:'membership',customer,lines:[{id:'membership-999999',name:'UI Test Membership',price:399,original:399,quantity:1,duration:'30 days',category:'memberships',membership:{type:'Single membership',description:'UI test',taxRate:0,discountUnit:'percent',discountValue:10,benefits:[benefit]}}],subtotal:399,total:399,discount:0,tax:0,tips:0,charges:0,note:'',method:'Cash',paid:399,outstanding:0,paymentStatus:'Paid',status:'Completed',staff:'—',payments:[{method:'Cash',amount:399,recordedAt:createdAt}]});
    localStorage.setItem(clientKey,JSON.stringify(clients));localStorage.setItem(transactionKey,JSON.stringify(records));window.dispatchEvent(new Event('arixa-workspace-change'));window.dispatchEvent(new Event('arixa-checkout-transactions-change'));
    state.workspace.data['arixa-data:clients']=clients;state.workspace.data['arixa-checkout-transactions']=records;
  })()`);
  try {
    await evaluate("document.querySelector('.add-client-button').click()");await until("!!document.querySelector('[aria-label=\"Search client\"]')");
    await fill('[aria-label="Search client"]','Membership Checkout UI Test');
    await until("document.querySelectorAll('.customer-options button').length===1");await evaluate("document.querySelector('.customer-options button').click()");
    await until("!!document.querySelector('.membership-pricing-notice')");
    await checkMembershipPaymentLayout({send,evaluate,until});
    await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
    assert.ok(await evaluate("document.querySelector('.service-cart-tools button').disabled"),'Additional bill discount is disabled');
    const price=await evaluate("Number(document.querySelector('.checkout-item-price-value').textContent.replaceAll(',',''))");
    assert.equal(price,Math.round(source.price*90)/100,'Only the agreed membership price applies');
    const invoiceDiscount=await evaluate("document.querySelector('.service-summary span:nth-last-child(n) b').textContent");
    if(quick)assert.match(invoiceDiscount,/0/,'The pre-existing invoice discount is ignored');
    await evaluate("document.querySelector('.cart-edit-icon').click()");await until("!!document.querySelector('.cart-item-dialog')");
    assert.ok(await evaluate("document.querySelector('[name=cart-unit-price]').disabled&&document.querySelector('[name=cart-discount]').closest('fieldset').disabled&&!document.querySelector('[name=cart-quantity]').disabled"),'Member price/discount locked while quantity remains editable');
    await evaluate("document.querySelector('[aria-label=\"Close cart item editor\"]').click()");
    await evaluate("(()=>{const key=window.__memberAuditBackup.transactionKey,records=JSON.parse(localStorage.getItem(key));const record=records.find(item=>item.id==='membership-ui-audit');record.saleDate='2000-01-01';localStorage.setItem(key,JSON.stringify(records));window.dispatchEvent(new Event('arixa-checkout-transactions-change'));})()");
    await until("!document.querySelector('.membership-pricing-notice')");
    assert.ok(!(await evaluate("document.querySelector('.service-cart-tools button').disabled")),'Expired memberships do not block normal discounts');
    console.log(JSON.stringify({membershipCheckout:route,memberPriceApplied:true,extraDiscountLocked:true,expiredMembershipUnlocked:true}));
  } finally {
    await until("![...Array(localStorage.length)].map((_,i)=>localStorage.key(i)).some(key=>key.endsWith('arixa-unsynced')&&localStorage.getItem(key)!==null)");
    await evaluate("(()=>{const saved=window.__memberAuditBackup;window.fetch=saved.fetch;for(const [key,value] of [[saved.clientKey,saved.clients],[saved.transactionKey,saved.records]]){if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value);}window.dispatchEvent(new Event('storage'));delete window.__memberAuditBackup;})()");
  }
}
