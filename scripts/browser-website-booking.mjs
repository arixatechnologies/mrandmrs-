import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const website=process.env.BOOKING_WEBSITE_URL,billing=process.env.BOOKING_BILLING_URL,id=process.env.BOOKING_QA_BUSINESS_ID,date=process.env.BOOKING_QA_DATE,artifacts=process.env.BOOKING_QA_ARTIFACTS;
assert.ok(website&&billing&&id&&date&&artifacts&&process.env.BOOKING_QA_TOKEN);
for(const origin of [website,billing])assert.ok(['localhost','127.0.0.1'].includes(new URL(origin).hostname));
const executable=['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);assert.ok(executable);
const profile=await mkdtemp(path.join(os.tmpdir(),'arixa-booking-browser-'));
const browser=spawn(executable,['--headless=new','--disable-gpu','--no-first-run','--remote-debugging-port=0',`--user-data-dir=${profile}`,'about:blank'],{windowsHide:true,stdio:'ignore'});
let socket,sequence=0;const pending=new Map(),errors=[];
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const send=(method,params={})=>new Promise((resolve,reject)=>{const key=++sequence,timer=setTimeout(()=>{pending.delete(key);reject(new Error('Browser timed out: '+method));},45000);pending.set(key,{resolve,reject,timer});socket.send(JSON.stringify({id:key,method,params}));});
const evaluate=async expression=>{const result=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(result.exceptionDetails)throw new Error(result.exceptionDetails.text);return result.result.value;};
const until=async(expression)=>{for(let attempt=0;attempt<180;attempt++){try{if(await evaluate(expression))return;}catch{/* Navigation can replace the execution context between polls. */}await pause(200);}throw new Error('Browser condition timed out: '+expression);};
const click=async(label)=>evaluate(`[...document.querySelectorAll('button')].find(button=>button.textContent.trim()===${JSON.stringify(label)}).click()`);
const field=async(selector,value)=>evaluate(`(()=>{const input=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(value)});input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
const screenshot=async name=>{const result=await send('Page.captureScreenshot',{format:'png'});await writeFile(path.join(artifacts,name+'.png'),Buffer.from(result.data,'base64'));};
try {
  let port;for(let attempt=0;attempt<100;attempt++){try{port=Number((await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);break;}catch{await pause(100);}}
  assert.ok(port);const targets=await fetch(`http://127.0.0.1:${port}/json/list`).then(response=>response.json());socket=new WebSocket(targets.find(target=>target.type==='page').webSocketDebuggerUrl);await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
  socket.addEventListener('message',event=>{const message=JSON.parse(event.data);if(message.id){const task=pending.get(message.id);if(task){pending.delete(message.id);clearTimeout(task.timer);if(message.error)task.reject(new Error(message.error.message));else task.resolve(message.result);}}if(message.method==='Runtime.exceptionThrown')errors.push(message.params.exceptionDetails.text);if(message.method==='Fetch.requestPaused'){const p=message.params;void(async()=>{if(!['GET','HEAD','OPTIONS'].includes(p.request.method)){if(p.request.method==='POST'&&p.request.url.split('?')[0]===billing+'/api/public-booking/'+id){await writeFile(path.join(artifacts,'request.json'),p.request.postData);await send('Fetch.continueRequest',{requestId:p.requestId});}else await send('Fetch.fulfillRequest',{requestId:p.requestId,responseCode:403,body:Buffer.from('{"error":"QA blocks non-test mutations"}').toString('base64')});}else await send('Fetch.continueRequest',{requestId:p.requestId});})().catch(()=>{});}});
  await send('Page.enable');await send('Runtime.enable');await send('Network.enable');await send('Fetch.enable',{patterns:[{urlPattern:'*://*/api/*',requestStage:'Request'}]});await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  // Client-only test wiring targets the isolated tenant; application config is unchanged.
  await send('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{const native=window.fetch.bind(window);window.fetch=(input,init)=>{const value=typeof input==='string'?input:input instanceof URL?input.href:input.url;const url=new URL(value,location.href);if(url.origin===${JSON.stringify(billing)}&&url.pathname.startsWith('/api/public-booking/'))url.pathname='/api/public-booking/'+${JSON.stringify(id)};return native(url.href,init);};})()`});
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1100,deviceScaleFactor:1,mobile:false});await send('Page.navigate',{url:website+'/book-appointment/'});
  await until("!!document.querySelector('[aria-label=\"Salon service menu\"] button')");
  assert.equal(await evaluate("document.querySelectorAll('[aria-label=\"Salon service menu\"] button').length"),3);
  await screenshot('services-desktop');
  await evaluate("document.querySelectorAll('[aria-label=\"Salon service menu\"] button')[0].click()");await evaluate("document.querySelectorAll('[aria-label=\"Salon service menu\"] button')[1].click()");
  await click('Choose time & stylist');await until("!!document.querySelector('[aria-label=\"Choose a stylist\"]')");
  await evaluate("[...document.querySelectorAll('[aria-label=\"Choose a stylist\"] button')].find(button=>button.textContent.includes('QA Stylist Two')).click()");await field('[aria-label="Appointment date"]',date);
  await until("!!document.querySelector('[aria-label=\"Available appointment times\"] button')");await screenshot('time-desktop');
  await evaluate("document.querySelector('[aria-label=\"Available appointment times\"] button').click()");await click('Continue to details');await until("!!document.querySelector('#salon-booking-details')");
  await field('[name="name"]','Website QA Customer');await field('[name="phone"]','9876543211');await evaluate("document.querySelector('[name=acceptPolicy]').click()");
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});await pause(150);assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth+1'),'Mobile has no horizontal overflow');await screenshot('details-mobile');
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1100,deviceScaleFactor:1,mobile:false});await click('Book appointment');await until("document.body.textContent.includes('You’re in the diary.')||document.body.textContent.includes(\"You're in the diary.\")");await screenshot('confirmed-desktop');
  assert.ok(await evaluate("document.body.textContent.includes('QA Stylist Two')&&document.body.textContent.includes('₹298')"));
  await send('Network.setCookie',{name:'arixa_session',value:process.env.BOOKING_QA_TOKEN,url:billing,httpOnly:true,sameSite:'Strict'});await send('Page.navigate',{url:billing+'/appointments/calendar'});
  await until("document.body.textContent.includes('Connected to database')&&!!document.querySelector('[aria-label=\"Appointment date\"]')");await field('[aria-label="Appointment date"]',date);await until("document.body.textContent.includes('Website QA Customer')");await screenshot('staff-calendar');
  assert.equal(errors.length,0,'No browser runtime exceptions');console.log(JSON.stringify({browserBookingAndCalendarPassed:true,mobileFits:true,artifacts}));
}catch(error){if(socket?.readyState===WebSocket.OPEN){await screenshot('failed').catch(()=>{});console.log(JSON.stringify({diagnostic:await evaluate('({path:location.pathname,text:document.body.innerText.slice(-2500)})').catch(()=>null),errors,artifacts}));}throw error;}
finally{for(const task of pending.values())clearTimeout(task.timer);socket?.close();browser.kill();}
