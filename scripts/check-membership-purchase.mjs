import assert from 'node:assert/strict';

export async function checkMembershipPaymentLayout({send,evaluate,until}) {
  // Quick Sale's requested three-second confirmation temporarily covers the
  // footer; measure the settled checkout after that existing toast disappears.
  await until("!document.querySelector('.sale-toast')");
  for(const [width,height] of [[1920,1080],[1440,1000],[1440,900],[1440,768],[1366,768],[1280,700]]){
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
    const layout=await evaluate("(()=>{const button=document.querySelector('.service-total-button'),r=button.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {buttonInViewport:r.top>=0&&r.bottom<=innerHeight,buttonReceivesClicks:!!hit&&button.contains(hit),top:r.top,bottom:r.bottom,height:innerHeight,memberNotice:!!document.querySelector('.membership-pricing-notice'),rows:getComputedStyle(document.querySelector('.service-cart-pane')).gridTemplateRows};})()");
    if(!layout.buttonInViewport||!layout.buttonReceivesClicks)console.log(JSON.stringify({checkoutLayoutFailure:layout}));
    assert.ok(layout.buttonInViewport&&layout.buttonReceivesClicks,'Total Amount must stay visible and clickable at '+width+' x '+height);
  }
}

// Called only by the read-only parent browser audit. Payments and polling are
// simulated in its disposable profile; no real invoice or provider request.
export async function checkMembershipPurchase({evaluate,until,send}) {
  await until("!!document.querySelector('.membership-card')&&!!document.querySelector('.workspace-connection-status.server')");
  await evaluate(`(async()=>{
    const workspace=await fetch('/api/workspace').then(response=>response.json());
    const keys=[...Array(localStorage.length)].map((_,i)=>localStorage.key(i));
    const transactionKey=keys.find(key=>key.endsWith('arixa-checkout-transactions'))||keys.find(key=>key.endsWith('arixa-data:clients')).replace('arixa-data:clients','arixa-checkout-transactions');
    const state=window.__membershipPurchaseTest={fetch:window.fetch,workspace,transactionKey,records:localStorage.getItem(transactionKey)};
    window.fetch=async function(input,options){
      const url=new URL(typeof input==='string'?input:input.url,location.origin);
      if(url.pathname!=='/api/workspace')return state.fetch.call(window,input,options);
      if(options?.method==='PUT'){const saved=JSON.parse(options.body);state.workspace={revision:saved.revision+1,data:saved.data};return new Response(JSON.stringify({revision:state.workspace.revision}),{status:200,headers:{'Content-Type':'application/json'}});}
      return new Response(JSON.stringify(state.workspace),{status:200,headers:{'Content-Type':'application/json'}});
    };
  })()`);
  try {
    await evaluate("document.querySelector('.membership-card').click();document.querySelector('.add-client-button').click()");
    await until("!!document.querySelector('.customer-options button')");
    await evaluate("document.querySelector('.customer-options button').click()");
    await until("!document.querySelector('.customer-picker-inline')");
    await checkMembershipPaymentLayout({send,evaluate,until});
    // Exercise a real pointer click; element.click() would hide offscreen bugs.
    const point=await evaluate("(()=>{const r=document.querySelector('.service-total-button').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()");
    await send('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'left',clickCount:1});
    await send('Input.dispatchMouseEvent',{type:'mouseReleased',...point,button:'left',clickCount:1});
    await until("!!document.querySelector('.transaction-payment-dialog')");
    console.log(JSON.stringify({membershipPaymentForm:await evaluate("(()=>{const form=document.querySelector('.transaction-payment-dialog');return {valid:form.checkValidity(),submitDisabled:form.querySelector('button[type=submit]').disabled,invalidControls:[...form.querySelectorAll(':invalid')].map(input=>({name:input.name,type:input.type,min:input.min,max:input.max,value:input.value}))};})()") }));
    await evaluate("document.querySelector('.transaction-payment-dialog button[type=submit]').click()");
    await until("!document.querySelector('.transaction-payment-dialog')||!!document.querySelector('.sale-toast')");
    const result=await evaluate("(()=>{const state=window.__membershipPurchaseTest,before=JSON.parse(state.records||'[]'),after=JSON.parse(localStorage.getItem(state.transactionKey)||'[]'),created=after.filter(row=>!before.some(old=>old.id===row.id));return {paymentClosed:!document.querySelector('.transaction-payment-dialog'),message:document.querySelector('.sale-toast')?.textContent,newInvoices:created.length,paid:created[0]?.paymentStatus,kind:created[0]?.checkoutType,hasMembership:!!created[0]?.lines[0]?.membership};})()");
    console.log(JSON.stringify({membershipPaymentResult:result}));
    assert.ok(result.paymentClosed,'Membership payment must complete');
    assert.equal(result.newInvoices,1);assert.equal(result.paid,'Paid');assert.equal(result.kind,'membership');assert.equal(result.hasMembership,true);
    console.log(JSON.stringify({membershipPurchase:true,paymentButtonVisibleAtSixDesktopSizes:true,realPointerOpensPayment:true,paidInvoiceCreatedInDisposableBrowser:true}));
  } finally {
    await until("![...Array(localStorage.length)].map((_,i)=>localStorage.key(i)).some(key=>key.endsWith('arixa-unsynced')&&localStorage.getItem(key)!==null)");
    await evaluate("(()=>{const state=window.__membershipPurchaseTest;window.fetch=state.fetch;if(state.records===null)localStorage.removeItem(state.transactionKey);else localStorage.setItem(state.transactionKey,state.records);window.dispatchEvent(new Event('storage'));delete window.__membershipPurchaseTest;})()");
  }
}
