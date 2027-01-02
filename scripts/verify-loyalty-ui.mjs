import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {mkdtemp,readFile,writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

// Verify the actual React components in an isolated local browser. No Next dev
// hot reloader, authentication secrets, customer data or real API writes.
const artifacts=await mkdtemp(path.join(os.tmpdir(),'aniq-loyalty-components-'));
const bundle=await build({stdin:{contents:`
import React from 'react';
import {createRoot} from 'react-dom/client';
import {InvoiceLoyaltyStamp,DigitalLoyaltyCards} from './components/loyalty-stamp-card';
const state=window.loyaltyTest={count:0,issued:false,posts:0};
window.fetch=async(input,options)=>{
  if(!String(input).startsWith('/api/loyalty-stamps'))throw new Error('Real API access is forbidden in this isolated preview');
  const url=new URL(input,location.origin);
  if(options?.method==='POST'){state.posts++;if(!state.issued&&state.count<7){state.count++;state.issued=true;}}
  const status={transactionId:'preview',customerName:'Sample customer',serviceAmount:600,eligible:!state.issued&&state.count<7,alreadyIssued:state.issued,count:state.count,target:7,ready:state.count>=7,reason:state.count>=7?'7 stamps complete — reward ready. Choose the offer or gift before redemption.':state.issued?'Loyalty stamp saved. One stamp issued for this bill.':'Eligible for one loyalty stamp. It is issued only when you click.'};
  const card={customerId:1,name:'Sample customer',phone:'9876543210',archived:false,count:state.count,ready:state.count>=7,lastActivity:new Date().toISOString(),history:Array.from({length:state.count},(_,i)=>({invoice:'SAMPLE-'+(i+1),createdAt:new Date().toISOString(),serviceAmount:600}))};
  return new Response(JSON.stringify(url.searchParams.has('transactionId')||options?.method==='POST'?{status}:{cards:state.count?[card]:[],page:1,hasNext:false}),{status:200,headers:{'Content-Type':'application/json'}});
};
const root=createRoot(document.getElementById('root'));let version=0;
window.reopenLoyalty=()=>{version++;root.render(<main><section className="paid-preview"><h1>Payment complete</h1><p>Sample paid service bill · ₹600</p><InvoiceLoyaltyStamp key={version} transactionId="preview"/></section><DigitalLoyaltyCards/></main>);};
window.reopenLoyalty();
`,resolveDir:process.cwd(),sourcefile:'loyalty-preview.tsx',loader:'tsx'},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',tsconfig:'tsconfig.json',define:{'process.env.NODE_ENV':'"production"'}});
const css=await readFile('app/digital-loyalty.css','utf8');
const html=`<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>*{box-sizing:border-box}body{margin:0;background:#FAF7F1;color:#1B274A;font:14px Arial,sans-serif}main{max-width:1120px;margin:24px auto;padding:16px;display:grid;gap:20px}h1{font-size:21px}.paid-preview{max-width:500px}button,input{font:inherit}${css}</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
const server=createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/bundle.js'?'text/javascript':'text/html');res.end(req.url==='/bundle.js'?bundle.outputFiles[0].text:html);});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const executable=['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);assert.ok(executable);
const browser=spawn(executable,['--headless=new','--disable-gpu','--no-first-run','--remote-debugging-port=0',`--user-data-dir=${artifacts}`,'about:blank'],{windowsHide:true,stdio:'ignore'});
let socket,sequence=0;const pending=new Map(),errors=[];
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));});
const evaluate=async expression=>{const result=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(result.exceptionDetails)throw new Error(result.exceptionDetails.text);return result.result.value;};
const until=async expression=>{for(let i=0;i<100;i++){if(await evaluate(expression))return;await pause(100);}throw new Error('Preview condition timed out: '+expression);};
try {
  let port;for(let i=0;i<50;i++){try{port=Number((await readFile(path.join(artifacts,'DevToolsActivePort'),'utf8')).split('\n')[0]);break;}catch{await pause(100);}}
  const pages=await fetch(`http://127.0.0.1:${port}/json/list`).then(r=>r.json());socket=new WebSocket(pages.find(page=>page.type==='page').webSocketDebuggerUrl);
  await new Promise(resolve=>socket.addEventListener('open',resolve,{once:true}));
  socket.addEventListener('message',event=>{const message=JSON.parse(event.data);if(message.id){const task=pending.get(message.id);pending.delete(message.id);if(message.error)task.reject(new Error(message.error.message));else task.resolve(message.result);}if(message.method==='Runtime.exceptionThrown')errors.push(message.params.exceptionDetails.exception?.description??message.params.exceptionDetails.text);});
  await send('Page.enable');await send('Runtime.enable');await send('Page.navigate',{url:origin});
  await until("document.querySelector('.invoice-loyalty-actions button')?.disabled===false");
  assert.equal(await evaluate('window.loyaltyTest.posts'),0,'Viewing the paid bill never auto-issues a stamp');
  await evaluate("document.querySelector('.invoice-loyalty-actions button').click()");
  await until("document.querySelector('.invoice-loyalty-stamp .digital-stamp-track')?.getAttribute('aria-label')==='1 of 7 loyalty stamps'");
  await until("!!document.querySelector('.digital-loyalty-card')");
  await evaluate("document.querySelector('.invoice-loyalty-actions button').click()");
  assert.equal(await evaluate('window.loyaltyTest.posts'),1,'Repeat clicking is blocked');
  await evaluate('window.reopenLoyalty()');
  await until("document.querySelector('.invoice-loyalty-stamp .digital-stamp-track')?.getAttribute('aria-label')==='1 of 7 loyalty stamps'");
  assert.equal(await evaluate('window.loyaltyTest.posts'),1,'Reopening preserves issued status');
  await evaluate("window.loyaltyTest.count=6;window.loyaltyTest.issued=false;window.dispatchEvent(new Event('aniq-loyalty-stamps-change'))");
  await until("document.querySelector('.invoice-loyalty-actions button')?.disabled===false");
  await evaluate("document.querySelector('.invoice-loyalty-actions button').click()");
  await until("document.querySelector('.digital-loyalty-card .is-ready')?.textContent==='Reward ready'");
  assert.equal(await evaluate("document.querySelectorAll('.invoice-loyalty-stamp .is-stamped').length"),7);
  assert.ok(await evaluate("document.querySelector('.invoice-loyalty-actions button').disabled"));
  for(const width of [1440,768,390,320]){
    await send('Emulation.setDeviceMetricsOverride',{width,height:1100,deviceScaleFactor:1,mobile:false});await pause(150);
    assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'),'Components fit at '+width);
    assert.ok(await evaluate("[...document.querySelectorAll('.digital-stamp-track')].every(track=>track.children.length===7)"));
    const screenshot=await send('Page.captureScreenshot',{format:'png'});await writeFile(path.join(artifacts,'loyalty-'+width+'.png'),Buffer.from(screenshot.data,'base64'));
  }
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({isolatedActualReactComponents:true,manualOnly:true,repeatClicksBlocked:true,persistenceOnReopen:true,sevenStampsReady:true,desktopAndMobileFit:true,artifacts}));
}finally{socket?.close();browser.kill();server.close();}
