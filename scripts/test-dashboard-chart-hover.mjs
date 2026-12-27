// Isolated browser test: synthetic chart data only; never connects to the app or database.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const code = `
import React from 'react';
import { createRoot } from 'react-dom/client';
import { DonutChart, RevenueChart, HorizontalBarChart } from './components/dashboard-charts';
import { ClientDashboardAnalytics } from './components/client-dashboard-analytics';
import { RevenueReport } from './components/revenue-report';
import { createTransaction, indiaDate } from './lib/transactions';
const day=indiaDate(new Date().toISOString());
const sale=createTransaction({idempotencyKey:'test',route:'/sales/quick-sale',checkoutType:'service',customer:{name:'Test',phone:'9876543210'},lines:[{id:'service-1',name:'Hair cut',category:'Services',duration:'30 mins',quantity:1,price:199,original:199}],subtotal:199,discount:0,tips:0,charges:0,tax:0,total:199,paid:199,method:'Cash',note:''},1);
const clients=[{id:1,name:'Test',phone:'9876543210',segment:'active',lastVisit:day,gender:'Female'}];
createRoot(document.getElementById('root')).render(<><DonutChart title='Services' currency data={[{label:'Hair cut',value:199}]}/><RevenueChart title='Sales' data={[{label:day,value:199}]}/><HorizontalBarChart title='Staff' currency data={[{label:'Stylist',value:199}]}/><RevenueReport records={[sale]} anchor={day}/><ClientDashboardAnalytics allRecords={[sale]} records={[sale]} clients={clients} anchor={day} windowRange={null} range='all'/></>);
`;
const bundle=await build({stdin:{contents:code,resolveDir:process.cwd(),sourcefile:'chart-hover-fixture.tsx',loader:'tsx'},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic'});
const css=await readFile('app/dashboard-analytics.css','utf8');
const server=createServer((request,response)=>{response.setHeader('content-type',request.url==='/app.js'?'text/javascript':'text/html');response.end(request.url==='/app.js'?bundle.outputFiles[0].text:`<!doctype html><style>${css}</style><div id="root"></div><script src="/app.js"></script>`);});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browserPath=[process.env.SMOKE_BROWSER_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(value=>value&&existsSync(value));
assert.ok(browserPath,'Chrome or Edge is needed for the chart hover test.');
const profile=await mkdtemp(path.join(os.tmpdir(),'arixa-chart-hover-'));
const browser=spawn(browserPath,['--headless=new','--disable-gpu','--no-first-run','--remote-debugging-port=0',`--user-data-dir=${profile}`,'about:blank'],{windowsHide:true,stdio:'ignore'});
let socket;
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
try {
  let port;for(let n=0;n<100;n++){try{port=Number((await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);break;}catch{await pause(100);}}
  assert.ok(port,'Browser failed to start');
  const targets=await fetch(`http://127.0.0.1:${port}/json/list`).then(r=>r.json());
  socket=new WebSocket(targets.find(target=>target.type==='page').webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
  let id=0;const pending=new Map();
  socket.addEventListener('message',event=>{const msg=JSON.parse(event.data),task=pending.get(msg.id);if(task){pending.delete(msg.id);if(msg.error)task.reject(new Error(msg.error.message));else task.resolve(msg.result);}});
  const send=(method,params={})=>new Promise((resolve,reject)=>{const key=++id;pending.set(key,{resolve,reject});socket.send(JSON.stringify({id:key,method,params}));});
  const evaluate=async expression=>{const result=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(result.exceptionDetails)throw new Error(result.exceptionDetails.text);return result.result.value;};
  await send('Runtime.enable');await send('Page.enable');await send('Emulation.setFocusEmulationEnabled',{enabled:true});await send('Page.navigate',{url:`http://127.0.0.1:${server.address().port}`});
  for(let n=0;n<100&&!await evaluate("!!document.querySelector('[data-chart=donut] circle[tabindex]')");n++)await pause(100);
  for(const [chart,selector,expected] of [
    ['donut','circle[tabindex]','Hair cut'],['revenue','circle[tabindex]','199'],['bar','[tabindex]','Stylist'],['client-pie','g[tabindex]','Female'],['client-lines','circle[tabindex]','Revenue'],
  ]) {
    const target=`[data-chart="${chart}"] ${selector}`;
    const result=await evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(target)});if(!el)return 'missing target';el.dispatchEvent(new PointerEvent('pointerover',{bubbles:true,pointerType:'mouse'}));return 'sent'})()`);
    assert.equal(result,'sent',`${chart} chart exists`);await pause(50);
    assert.ok((await evaluate(`document.querySelector('[data-chart="${chart}"] [role=tooltip]')?.textContent`))?.includes(expected),`${chart} displays hover details`);
    await evaluate(`document.querySelector(${JSON.stringify(target)}).dispatchEvent(new PointerEvent('pointerout',{bubbles:true,pointerType:'mouse'}))`);await pause(30);
    await evaluate(`document.querySelector(${JSON.stringify(target)}).focus()`);await pause(30);
    assert.ok((await evaluate(`document.querySelector('[data-chart="${chart}"] [role=tooltip]')?.textContent`))?.includes(expected),`${chart} displays focus details`);
    await evaluate('document.activeElement.blur()');
  }
  await evaluate("document.querySelector('.revenue-report-bar').dispatchEvent(new MouseEvent('mouseover',{bubbles:true}))");await pause(50);
  assert.ok((await evaluate("document.querySelector('.revenue-report-plot [role=tooltip]')?.textContent"))?.includes('bills'),'year comparison displays bill details');
  console.log('PASS: synthetic service, sales, staff and client chart details appear on hover and keyboard focus.');
} finally {socket?.close();browser.kill();server.close();}
