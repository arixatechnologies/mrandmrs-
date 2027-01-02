import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {mkdtemp,readFile,writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {checkInvoiceReference} from './check-invoice-reference.mjs';

// Actual React preview and application styles, with synthetic receipts only.
// Never connects to the database, creates a payment, sends a message or issues a stamp.
const artifacts=await mkdtemp(path.join(os.tmpdir(),'aniq-invoice-preview-'));
const layout=await readFile('app/layout.tsx','utf8');
const styles=[...layout.matchAll(/import "(\.\/.+\.css)";/g)].map(match=>`@import "${match[1]}";`).join('\n');
const cssBundle=await build({stdin:{contents:styles,resolveDir:path.resolve('app'),sourcefile:'invoice-preview.css',loader:'css'},bundle:true,write:false,external:['/fonts/*','/login-pattern.svg','/whatsapp-doodles.svg'],logLevel:'silent'});
const bundle=await build({stdin:{contents:`
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {InvoiceBillDialog} from './components/invoice-bill-dialog';
import {WhatsAppBillingMonitor} from './components/whatsapp-billing-monitor';
const basic={business:{name:'AniQ Studio',address:'Visakhapatnam',phone:'7733884221',email:'sample@example.com',headerArtwork:'aniq'},invoice:'AS26123101',createdAt:'2026-12-31T12:00:00.000Z',customer:'Sample customer',customerPhone:'+91 9876543210',paymentMethod:'Digital (UPI)',lines:[{name:'Hair Cut',quantity:1,price:199,amount:199,staff:'Sample staff'},{name:'Shaving / Trimming',quantity:1,price:99,amount:99,staff:'Sample staff'}],subtotal:298,discount:0,tax:0,tips:0,charges:0,roundOff:0,total:298,paid:298,outstanding:0,gstNumber:'',footer:[]};
window.previewTest={receipt:basic,requests:[],shared:null,opened:null,mode:'ready'};
const originalTimeout=window.setTimeout.bind(window);
window.setTimeout=(callback,delay,...args)=>originalTimeout(callback,window.previewTest.fastPolling&&delay===15000?30:delay,...args);
window.fetch=async(input,options)=>{
 const url=String(input),state=window.previewTest;state.requests.push({url,method:options?.method||'GET'});
 if(options?.method&&options.method!=='GET')throw new Error('Writes forbidden in preview test');
 if(url.startsWith('/api/invoices/pdf')){
   if(!url.includes('format=json'))return new Response('%PDF-test-fixture',{headers:{'Content-Type':'application/pdf'}});
   if(state.mode==='error')return Response.json({error:'Could not load the bill.'},{status:503});
   if(state.mode==='loading')return new Promise(()=>{});
   return Response.json({document:state.receipt,sharePhone:state.sharePhone??'919876543210',manualWhatsAppAllowed:state.manualAllowed!==false,whatsappReceiptConsent:true});
 }
 if(url.startsWith('/api/loyalty-stamps'))return Response.json({status:{transactionId:'preview',customerName:state.receipt.customer,serviceAmount:298,eligible:false,alreadyIssued:false,count:0,target:7,ready:false,reason:'Service value must be above ₹500 to receive a stamp.'}});
 if(url.startsWith('/api/invoice-receipts?'))return Response.json({receipt:state.delivery||null});
 if(url.startsWith('/api/whatsapp/health'))return Response.json(state.health||{state:'ready',title:'Connection available',message:'Delivery is confirmed separately',checkedAt:new Date().toISOString(),issues:[]});
 throw new Error('Unexpected API request');
};
Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>true});
Object.defineProperty(navigator,'share',{configurable:true,value:async data=>{window.previewTest.shared={name:data.files[0].name,type:data.files[0].type,text:await data.files[0].text()};}});
window.open=url=>{window.previewTest.opened=url;return null;};
document.addEventListener('click',event=>{const anchor=event.target.closest('a');if(anchor?.href.startsWith('https://wa.me/')){event.preventDefault();window.previewTest.manualOpened=anchor.href;}},true);
function App(){const [open,setOpen]=useState(false),[version,setVersion]=useState(0);window.openPreview=(long=false,artwork=true)=>{window.previewTest.receipt={...basic,business:{...basic.business,headerArtwork:artwork?'aniq':undefined},...(long?{invoice:'AS261231-VERY-LONG-INVOICE-REFERENCE-000001',customer:'Sample customer with a very long name that must wrap',lines:Array.from({length:30},(_,i)=>({name:'Long service name with conditioner and treatment '+(i+1),quantity:1,price:199,amount:199,staff:'First staff, Second staff'})),subtotal:5970,total:5970,paid:5970}:{} )};setVersion(v=>v+1);setOpen(true);};return <main><WhatsAppBillingMonitor enabled/><button id="open" onClick={()=>window.openPreview()}>Open bill</button>{open&&<InvoiceBillDialog key={version} transactionId="preview" customerLink={window.previewTest.noPublicLink?undefined:'https://example.com/bill/sample'} onClose={()=>setOpen(false)}/>}</main>;}
createRoot(document.getElementById('root')).render(<App/>);
`,resolveDir:process.cwd(),sourcefile:'invoice-preview.tsx',loader:'tsx'},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',tsconfig:'tsconfig.json',define:{'process.env.NODE_ENV':'"production"'}});
const html='<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/preview.css"></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>';
const server=createServer(async(req,res)=>{
 try{
  if(req.url==='/bundle.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.outputFiles[0].text);}
  else if(req.url==='/preview.css'){res.setHeader('Content-Type','text/css');res.end(cssBundle.outputFiles[0].text);}
  else if(req.url==='/invoice-header.png'||/^\/fonts\/Roboto-Invoice-[A-Za-z]+\.woff$/.test(req.url)){res.setHeader('Content-Type',req.url.endsWith('.png')?'image/png':'font/woff');res.end(await readFile(path.join('public',req.url)));}
  else{res.setHeader('Content-Type','text/html');res.end(html);}
 }catch{res.statusCode=404;res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const executable=['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);assert.ok(executable);
const browser=spawn(executable,['--headless=new','--disable-gpu','--no-first-run','--remote-debugging-port=0',`--user-data-dir=${artifacts}`,'about:blank'],{windowsHide:true,stdio:'ignore'});
let socket,sequence=0;const pending=new Map(),errors=[];
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));});
const evaluate=async expression=>{const result=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(result.exceptionDetails)throw new Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);return result.result.value;};
const until=async expression=>{for(let i=0;i<100;i++){if(await evaluate(expression))return;await pause(100);}throw new Error('Preview condition timed out: '+expression);};
const visibleControls=()=>evaluate(`(()=>{const dialog=document.querySelector('.invoice-bill-dialog'),r=dialog.getBoundingClientRect(),body=document.querySelector('.invoice-bill-body');return {fits:r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight,compact:r.width<=540,noOverflow:body.scrollWidth<=body.clientWidth&&dialog.scrollWidth<=dialog.clientWidth,controls:[...document.querySelectorAll('.invoice-bill-close,.invoice-bill-actions a,.invoice-bill-actions button')].every(el=>{const b=el.getBoundingClientRect();return b.top>=0&&b.bottom<=innerHeight&&document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)?.closest('button,a')===el}),font:parseFloat(getComputedStyle(document.querySelector('td')).fontSize)};})()`);
try{
 let port;for(let i=0;i<100;i++){try{port=Number((await readFile(path.join(artifacts,'DevToolsActivePort'),'utf8')).split('\n')[0]);break;}catch{await pause(100);}}
 const pages=await fetch(`http://127.0.0.1:${port}/json/list`).then(r=>r.json());socket=new WebSocket(pages.find(page=>page.type==='page').webSocketDebuggerUrl);await new Promise(resolve=>socket.addEventListener('open',resolve,{once:true}));
 socket.addEventListener('message',event=>{const message=JSON.parse(event.data);if(message.id){const task=pending.get(message.id);pending.delete(message.id);if(message.error)task.reject(new Error(message.error.message));else task.resolve(message.result);}if(message.method==='Runtime.exceptionThrown')errors.push(message.params.exceptionDetails.exception?.description??message.params.exceptionDetails.text);});
 await send('Page.enable');await send('Runtime.enable');await send('Emulation.setFocusEmulationEnabled',{enabled:true});await send('Page.navigate',{url:origin});await until("!!document.querySelector('#open')");
 await evaluate("document.querySelector('#open').focus();document.querySelector('#open').click()");await until("!!document.querySelector('td')&&document.querySelector('.invoice-bill-brand img')?.complete");await evaluate('document.fonts.ready');
 for(const [width,height] of [[1920,1080],[1440,900],[1366,768],[1280,600],[768,1024],[390,844],[320,568],[844,390]]){
   await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await pause(220);
   assert.deepEqual(await visibleControls(),{fits:true,compact:true,noOverflow:true,controls:true,font:width<=420?12:13},'Compact readable preview at '+width+'x'+height);
   assert.equal(await evaluate("document.querySelector('.invoice-bill-details section:first-child p').textContent"),'+91 9876543210');
   const screenshot=await send('Page.captureScreenshot',{format:'png'});await writeFile(path.join(artifacts,`preview-${width}-${height}.png`),Buffer.from(screenshot.data,'base64'));
 }
 await checkInvoiceReference({evaluate,send,screenshot:async name=>{const screenshot=await send('Page.captureScreenshot',{format:'png'});await writeFile(path.join(artifacts,name+'.png'),Buffer.from(screenshot.data,'base64'));}});
 await evaluate("document.querySelector('.invoice-bill-actions button').click()");await until('!!window.previewTest.shared');assert.deepEqual(await evaluate('window.previewTest.shared'),{name:'AS26123101.pdf',type:'application/pdf',text:'%PDF-test-fixture'});
 await evaluate("Object.defineProperty(navigator,'share',{configurable:true,value:undefined});document.querySelector('.invoice-bill-actions button').click()");await until('!!window.previewTest.opened');assert.ok((await evaluate('window.previewTest.opened')).startsWith('https://wa.me/919876543210?text='));assert.ok(await evaluate("document.querySelector('.invoice-bill-notice').getBoundingClientRect().bottom<=innerHeight"),'Share feedback remains visible');
 assert.equal(await evaluate("document.querySelector('.invoice-bill-actions a').getAttribute('href')"),'/api/invoices/pdf?transactionId=preview');assert.ok(await evaluate("document.querySelector('.invoice-bill-actions a').hasAttribute('download')"));
 await evaluate("document.querySelector('.invoice-bill-actions button').focus()");await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});assert.ok(await evaluate("document.activeElement===document.querySelector('.invoice-bill-close')"),'Focus stays inside the modal');
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await until("!document.querySelector('.invoice-bill-dialog')");assert.ok(await evaluate("document.activeElement===document.querySelector('#open')&&document.body.style.overflow===''") ,'Closing restores focus and scrolling');
 for(const [width,height] of [[1366,768],[390,844],[320,568]]){
   await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await evaluate('window.openPreview(true)');await until("document.querySelectorAll('tbody tr').length===30");await pause(220);
   assert.ok(await evaluate("document.querySelector('.invoice-bill-body').scrollHeight>document.querySelector('.invoice-bill-body').clientHeight"),'Long bills scroll inside the dialog');
   assert.ok(Object.entries(await visibleControls()).every(([key,value])=>key==='font'||value===true),'Long bill fits without clipping '+width);
   await evaluate("document.querySelector('.invoice-bill-body').scrollTop=100000");assert.ok((await visibleControls()).controls,'Footer and close stay accessible after scrolling');
   const screenshot=await send('Page.captureScreenshot',{format:'png'});await writeFile(path.join(artifacts,`long-bill-${width}.png`),Buffer.from(screenshot.data,'base64'));
 }
 await evaluate('window.openPreview(false,false)');await until("!!document.querySelector('.invoice-bill-brand h3')");await pause(220);assert.ok((await visibleControls()).noOverflow,'Text-only business header also fits');
 await evaluate("window.previewTest.delivery={id:'qa-receipt',status:'FAILED',error:'Simulated API rejection',createdAt:new Date().toISOString(),expiresAt:new Date(Date.now()+60000).toISOString()};window.previewTest.noPublicLink=true;window.openPreview()");
 await until("!!document.querySelector('.invoice-bill-body .invoice-whatsapp-warning')");
 assert.ok(await evaluate("document.querySelector('.invoice-whatsapp-warning').textContent.includes('Contact your developer')"),'API failure warning is visible inside the paid invoice');
 assert.ok(await evaluate("document.querySelector('.invoice-whatsapp-manual').textContent.includes('does not attach the file automatically')"),'No public URL falls back to downloading and attaching the PDF');
 for(const [width,height] of [[1366,768],[390,844]]){
   await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await pause(180);
   assert.ok((await visibleControls()).controls&&(await visibleControls()).noOverflow,'Failure and manual fallback remain responsive');
   const failureScreenshot=await send('Page.captureScreenshot',{format:'png'});await writeFile(path.join(artifacts,'whatsapp-failure-'+width+'.png'),Buffer.from(failureScreenshot.data,'base64'));
 }
 await evaluate("document.querySelector('.invoice-whatsapp-manual a').click()");
 const manualUrl=new URL(await evaluate('window.previewTest.manualOpened'));assert.equal(manualUrl.pathname,'/919876543210');assert.ok(!manualUrl.searchParams.get('text').includes('http'),'Private local billing URLs are never shared');
 assert.ok(await evaluate("document.querySelector('.invoice-bill-notice').textContent.includes('not tracked by the API')"),'Opening a chat never claims delivery');
 assert.equal(await evaluate('window.previewTest.delivery.status'),'FAILED','Manual sharing does not rewrite API status');
 await evaluate("window.previewTest.manualAllowed=false;window.openPreview()");await until("document.querySelector('.invoice-whatsapp-manual')?.textContent.includes('declined WhatsApp')");
 assert.ok(await evaluate("!document.querySelector('.invoice-whatsapp-manual a')&&document.querySelector('.invoice-bill-actions button').disabled"),'Explicit customer opt-out cannot be bypassed with manual sharing');
 await evaluate("window.previewTest.manualAllowed=true;window.previewTest.sharePhone='invalid';window.openPreview()");await until("document.querySelector('.invoice-whatsapp-manual')?.textContent.includes('No valid customer')");assert.ok(await evaluate("!document.querySelector('.invoice-whatsapp-manual a')"),'Invalid phones do not open an arbitrary chat');
 await evaluate("window.previewTest.sharePhone='919876543210';window.previewTest.delivery={...window.previewTest.delivery,status:'ACCEPTED',claimedAt:new Date(Date.now()-360000).toISOString()};window.openPreview()");await until("document.querySelector('.invoice-whatsapp-warning')?.textContent.includes('Delivery is not confirmed')");
 await evaluate("window.previewTest.fastPolling=true;window.previewTest.delivery={...window.previewTest.delivery,status:'ACCEPTED',claimedAt:new Date().toISOString()};window.openPreview()");await until("!!document.querySelector('.invoice-bill-card')&&!document.querySelector('.invoice-bill-body .invoice-whatsapp-warning')");
 await evaluate("window.previewTest.delivery={...window.previewTest.delivery,status:'FAILED'}");await until("document.querySelector('.invoice-whatsapp-warning')?.textContent.includes('Automatic WhatsApp bill was not sent')");
 await evaluate("window.previewTest.delivery={...window.previewTest.delivery,status:'DELIVERED'};document.dispatchEvent(new Event('visibilitychange'))");await until("!document.querySelector('.invoice-bill-body .invoice-whatsapp-warning')");await evaluate("window.previewTest.fastPolling=false");
 await evaluate("window.previewTest.health={state:'error',title:'Automatic WhatsApp messaging is not working',message:'Contact your developer. Send bills manually while this is being fixed.',checkedAt:new Date().toISOString(),issues:[]};window.dispatchEvent(new Event('aniq-whatsapp-status-changed'))");await until("document.querySelector('.whatsapp-billing-monitor')?.textContent.includes('Contact your developer')");
 await evaluate("window.previewTest.health={...window.previewTest.health,state:'ready'};window.dispatchEvent(new Event('aniq-whatsapp-status-changed'))");await until("!document.querySelector('.whatsapp-billing-monitor')");
 await evaluate("window.previewTest.delivery=null");
 await evaluate("window.previewTest.mode='error';window.openPreview()");await until("document.querySelector('.invoice-bill-loading')?.textContent==='Could not load the bill.'");assert.ok(await evaluate("!!document.querySelector('.invoice-bill-close')&&!document.querySelector('.invoice-bill-actions')"),'Load errors can be closed without misleading download actions');
 await evaluate("window.previewTest.mode='loading';window.openPreview()");await until("document.querySelector('.invoice-bill-loading')?.textContent==='Loading paid bill…'");await evaluate("document.querySelector('.invoice-bill-close').click()");await until("!document.querySelector('.invoice-bill-dialog')");
 assert.ok(await evaluate("window.previewTest.requests.every(request=>request.method==='GET')"),'No payment, message or stamp writes');assert.deepEqual(errors,[]);
 console.log(JSON.stringify({actualReactAndAppStyles:true,viewports:8,longBills:true,keyboardAndFocus:true,shareAndPdfLink:true,loadingAndError:true,whatsappFailureAndRecovery:true,manualFallbackWithoutAPI:true,consentAndRecipientProtection:true,noDatabaseOrMessageWrites:true,artifacts}));
}finally{socket?.close();browser.kill();server.close();}
