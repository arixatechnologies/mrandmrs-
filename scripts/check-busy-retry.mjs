import assert from 'node:assert/strict';

// Browser-only fault simulation in a disposable QA profile, not a production
// fault-injection API. Real server error classification is covered separately.
export async function checkBusyRetry({go,evaluate,workspace,fill,click,until,synced,send,socket,pause}) {
  await go('/customers');
  const before=await evaluate(`fetch('/api/workspace',{cache:'no-store'}).then(response=>response.json())`);
  let intercepted=0,attempts=0,handlerError;
  const listener=event=>{
    const message=JSON.parse(event.data);
    if(message.method!=='Fetch.requestPaused')return;
    const {requestId,request}=message.params;
    void (async()=>{
      if(request.method==='PUT'&&intercepted<2) {
        intercepted++;attempts++;
        await send('Fetch.fulfillRequest',{requestId,responseCode:503,responseHeaders:[{name:'Content-Type',value:'application/json'},{name:'Cache-Control',value:'no-store'},{name:'Retry-After',value:'1'}],body:Buffer.from(JSON.stringify({error:'Database is busy. Please wait a moment and try again.',code:'DATABASE_BUSY'})).toString('base64')});
      } else {if(request.method==='PUT')attempts++;await send('Fetch.continueRequest',{requestId});}
    })().catch(error=>{handlerError=error;});
  };
  socket.addEventListener('message',listener);
  await send('Fetch.enable',{patterns:[{urlPattern:'*/api/workspace',requestStage:'Request'}]});
  try {
    await click('Add Client');await until(`!!document.querySelector('.entry-client')`);
    await fill('.entry-client input[name=firstName]','QA Busy Recovery');
    await fill('.entry-client input[name=phone]','9876543289');
    await click('Save',"document.querySelector('.entry-client')");
    await until(`document.querySelector('.workspace-connection-status')?.textContent.includes('Database is busy')`);
    await pause(800);assert.equal(intercepted,1);assert.equal(attempts,1,'No blind automatic write retry');
    assert.deepEqual(await workspace(),before.data,'Failed save did not alter the server');
    assert.ok(await evaluate(`(()=>{const key=Object.keys(localStorage).find(key=>key.endsWith(':arixa-data:clients'));return Object.keys(localStorage).some(key=>key.endsWith(':arixa-unsynced'))&&JSON.parse(localStorage.getItem(key)).some(row=>row.name==='QA Busy Recovery')})()`),'Client and unsynced revision remain recoverable on this device');
    await click('Retry sync',"document.querySelector('.workspace-connection-status')");
    for(let count=0;attempts<2&&count<100;count++)await pause(20);
    await until(`document.querySelector('.workspace-connection-status')?.textContent.includes('Database is busy')`);
    assert.equal(intercepted,2);assert.equal(attempts,2);
    assert.deepEqual(await workspace(),before.data,'A second busy response still does not drop or overwrite data');
    await click('Retry sync',"document.querySelector('.workspace-connection-status')");await synced();
    const saved=await evaluate(`fetch('/api/workspace',{cache:'no-store'}).then(response=>response.json())`);
    assert.equal(saved.revision,before.revision+1);
    assert.equal(saved.data['arixa-data:clients'].filter(row=>row.name==='QA Busy Recovery').length,1);
    assert.equal(saved.data['arixa-data:clients'].length,before.data['arixa-data:clients'].length+1);
    await click('Retry sync',"document.querySelector('.workspace-connection-status')");await pause(400);
    assert.equal(attempts,3,'Retry on a clean workspace does not replay a committed save');
    if(handlerError)throw handlerError;
    await go('/customers');assert.deepEqual(await workspace(),saved.data,'Recovered data survives reload');
  } finally {await send('Fetch.disable');socket.removeEventListener('message',listener);}
  assert.equal(await evaluate(`(async()=>{const current=await (await fetch('/api/workspace',{cache:'no-store'})).json();return (await fetch('/api/workspace',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:current.revision,data:${JSON.stringify(before.data)}})})).status})()`),200);
  await go('/dashboard');assert.deepEqual(await workspace(),before.data,'QA fixture restored');
  console.log('PASS: two busy saves preserve local data and server revision; explicit Retry sync commits once, no automatic replay or duplicate client, and reload retains the recovered data.');
}
