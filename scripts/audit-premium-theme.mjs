import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { checkCheckoutTips } from './check-checkout-tips.mjs';
import { checkSettingsOverview } from './check-settings-overview.mjs';
import { checkShellBranding } from './check-shell-branding.mjs';
import { checkMembershipManagement } from './check-membership-management.mjs';
import { checkMembershipCheckout } from './check-membership-checkout.mjs';
import { checkStaffChartTips } from './check-staff-chart-tips.mjs';
import { checkDigitalLoyalty } from './check-digital-loyalty.mjs';
import { checkMembershipPurchase } from './check-membership-purchase.mjs';
import { checkAccountProfile } from './check-account-profile.mjs';
import { checkSaveButtonTheme } from './check-save-button-theme.mjs';
import { checkTopLoadingBar } from './check-top-loading-bar.mjs';

// Isolated, read-only browser audit. Supply a short-lived test session in the
// environment, never the command line. All API mutations are intercepted.
const origin=process.env.NEXTAUTH_URL||'http://localhost:3000';
assert.ok(['localhost','127.0.0.1'].includes(new URL(origin).hostname));
assert.ok(process.env.THEME_AUDIT_TOKEN,'A short-lived audit session is required');
const artifacts=await mkdtemp(path.join(os.tmpdir(),'arixa-premium-theme-'));
const executable=['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
assert.ok(executable,'Chrome or Edge is required');
const browser=spawn(executable,['--headless=new','--disable-gpu','--no-first-run','--remote-debugging-port=0',`--user-data-dir=${artifacts}`,'about:blank'],{windowsHide:true,stdio:'ignore'});
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let socket;let sequence=0;const pending=new Map();const consoleErrors=[];
const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence;const timer=setTimeout(()=>{pending.delete(id);reject(new Error('Browser command timed out: '+method));},60000);pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params}));});
const evaluate=async expression=>{const result=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(result.exceptionDetails)throw new Error(result.exceptionDetails.text);return result.result.value;};
const until=async expression=>{for(let i=0;i<150;i++){if(await evaluate(expression))return;await pause(200);}throw new Error('Page did not become ready');};

function inspectTheme(){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=1;const context=canvas.getContext('2d',{willReadFrequently:true}),cache=new Map();
  const rgba=text=>{if(cache.has(text))return cache.get(text);context.clearRect(0,0,1,1);context.fillStyle=text;context.fillRect(0,0,1,1);const pixel=[...context.getImageData(0,0,1,1).data];pixel[3]/=255;cache.set(text,pixel);return pixel;};
  const luminance=c=>c.slice(0,3).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
  const ratio=(a,b)=>(Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05);
  const background=element=>{let color=[255,255,255,1];for(let node=element;node;node=node.parentElement){const s=getComputedStyle(node),c=rgba(s.backgroundColor);if(c[3]>.95)return c;if(s.backgroundImage.includes('gradient')){const g=s.backgroundImage.match(/rgba?\([^)]+\)/);if(g)return rgba(g[0]);}}return color;};
  const failures=[];const seen=new Set();let checked=0;const walker=document.createTreeWalker(document.querySelector('[role=dialog]')||document.querySelector('.shell')||document.body,NodeFilter.SHOW_TEXT);
  for(let node=walker.nextNode();node;node=walker.nextNode()){
    const text=node.textContent.trim(),element=node.parentElement;if(!text||!element||element.closest('script,style,svg,option,[aria-hidden=true],button:disabled,[aria-disabled=true]'))continue;
    const s=getComputedStyle(element),rect=element.getBoundingClientRect();if(!rect.width||!rect.height||rect.bottom<0||rect.top>innerHeight||rect.right<0||rect.left>innerWidth||s.visibility!=='visible'||Number(s.opacity)<.9)continue;
    const fg=rgba(s.color),bg=background(element),contrast=ratio(fg,bg),large=parseFloat(s.fontSize)>=24||(parseFloat(s.fontSize)>=18.66&&Number(s.fontWeight)>=700),minimum=large?3:4.5;
    checked++;const key=element.className+'|'+s.color+'|'+bg.join(',');if(contrast+.02<minimum&&!seen.has(key)){seen.add(key);failures.push({text:text.slice(0,65),element:element.tagName,className:String(element.className).slice(0,140),color:s.color,background:bg.slice(0,3),contrast:Number(contrast.toFixed(2)),minimum});}
  }
  const sidebar=document.querySelector('.sidebar'),action=document.querySelector('.ops-primary:not(:disabled),.clients-add:not(:disabled),.marketing-primary:not(:disabled),.auth-primary:not(:disabled)'),head=document.querySelector('thead th,.ops-table>header,.inventory-table>header');
  return {checkedTextNodes:checked,contrastFailures:failures,pageFits:document.documentElement.scrollWidth<=innerWidth+1,theme:getComputedStyle(document.documentElement).getPropertyValue('--navy').trim(),sidebar:sidebar?getComputedStyle(sidebar).backgroundImage:null,primary:action?{background:getComputedStyle(action).backgroundColor,color:getComputedStyle(action).color}:null,tableHeading:head?getComputedStyle(head).backgroundColor:null};
}

const results=[];
console.log(JSON.stringify({artifacts}));
try{
  let port;for(let i=0;i<100;i++){try{port=Number((await readFile(path.join(artifacts,'DevToolsActivePort'),'utf8')).split('\n')[0]);break;}catch{await pause(100);}}
  assert.ok(port,'Browser could not start');const targets=await fetch(`http://127.0.0.1:${port}/json/list`).then(r=>r.json());socket=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
  socket.addEventListener('message',event=>{
    const message=JSON.parse(event.data);
    if(message.id){const task=pending.get(message.id);if(task){pending.delete(message.id);clearTimeout(task.timer);if(message.error)task.reject(new Error(message.error.message));else task.resolve(message.result);}}
    if(message.method==='Runtime.exceptionThrown')consoleErrors.push(message.params.exceptionDetails.text);
    if(message.method==='Fetch.requestPaused'){
      const p=message.params;
      if(!['GET','HEAD','OPTIONS'].includes(p.request.method)){
        void send('Fetch.fulfillRequest',{requestId:p.requestId,responseCode:200,responseHeaders:[{name:'content-type',value:'application/json'}],body:Buffer.from(JSON.stringify({ok:true,readOnlyVisualAudit:true})).toString('base64')}).catch(()=>{});
      }else{
        const proceed=()=>{void send('Fetch.continueRequest',{requestId:p.requestId}).catch(()=>{});};
        const url=new URL(p.request.url);
        if(process.env.THEME_AUDIT_TOP_LOADING==='1'&&(url.searchParams.has('_rsc')||['/api/session','/api/workspace'].includes(url.pathname)))setTimeout(proceed,1000);
        else proceed();
      }
    }
  });
  // Temporary-profile edits are intentionally not saved to the real database.
  // Do not let their beforeunload prompt block navigation between audit pages.
  socket.addEventListener('message',event=>{const message=JSON.parse(event.data);if(message.method==='Page.javascriptDialogOpening'&&message.params.type==='beforeunload')void send('Page.handleJavaScriptDialog',{accept:true}).catch(()=>{});});
  await send('Page.enable');await send('Runtime.enable');await send('Network.enable');await send('Fetch.enable',{patterns:[{urlPattern:origin+'/api/*',requestStage:'Request'},...(process.env.THEME_AUDIT_TOP_LOADING==='1'?[{urlPattern:origin+'/*_rsc*',requestStage:'Request'}]:[])]});await send('Emulation.setFocusEmulationEnabled',{enabled:true});
  await send('Network.setCookie',{name:'arixa_session',value:process.env.THEME_AUDIT_TOKEN,url:origin,httpOnly:true,sameSite:'Strict'});
  const routes=process.env.THEME_AUDIT_ROUTES?JSON.parse(process.env.THEME_AUDIT_ROUTES):['/dashboard','/expenses','/customers','/catalogue','/catalogue/services/manage','/catalogue/services','/catalogue/products','/sales/quick-sale','/appointments/calendar','/reports/sales','/reports/appointments','/reports/tax','/staff','/campaigns','/online-booking','/leads','/loyalty','/settings/business','/settings/notifications'];
  for(const route of routes){
    await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});await send('Page.navigate',{url:origin+route});await until("document.readyState==='complete'&&!!document.querySelector('.shell')&&getComputedStyle(document.documentElement).getPropertyValue('--navy').trim().toLowerCase()==='#1b274a'");await pause(250);
    if(process.env.THEME_AUDIT_STABILITY==='1'){
      const navigationStarted=await evaluate('performance.timeOrigin');
      await pause(20000);
      assert.equal(await evaluate('performance.timeOrigin'),navigationStarted,'The page must not reload itself while idle');
      assert.ok(await evaluate("!!document.querySelector('.shell')&&!document.querySelector('.connection-screen')"),'The connected workspace must stay visible');
      console.log(JSON.stringify({stablePage:route,noReloadForSeconds:20}));
    }
    const desktop=await evaluate('('+inspectTheme.toString()+')()');results.push({route,viewport:1440,...desktop});
    if(process.env.THEME_AUDIT_TOP_LOADING==='1'&&route==='/dashboard')await checkTopLoadingBar({send,evaluate,until,artifacts});
    if(process.env.THEME_AUDIT_SAVE_BUTTON==='1'&&['/customers','/staff/shift-timings'].includes(route))await checkSaveButtonTheme({route,send,evaluate,until,inspectTheme,results});
    if(process.env.THEME_AUDIT_DIGITAL_LOYALTY==='1'&&route==='/loyalty')await checkDigitalLoyalty({send,evaluate,until,artifacts,inspectTheme,results});
    if(process.env.THEME_AUDIT_STAFF_TIPS==='1'&&route==='/dashboard')await checkStaffChartTips({send,evaluate,until,artifacts,inspectTheme,results});
    if(process.env.THEME_AUDIT_MEMBERSHIPS==='1'&&route==='/catalogue/memberships/manage')await checkMembershipManagement({send,evaluate,until,artifacts,inspectTheme,results});
    if(process.env.THEME_AUDIT_MEMBERSHIP_PURCHASE==='1'&&route==='/catalogue/memberships')await checkMembershipPurchase({evaluate,until,send});
    if(process.env.THEME_AUDIT_ACCOUNT_PROFILE==='1'&&route==='/settings/login')await checkAccountProfile({route,send,evaluate,until,inspectTheme,results});
    if(process.env.THEME_AUDIT_MEMBER_CHECKOUT==='1'&&['/catalogue/services','/catalogue/products','/sales/quick-sale'].includes(route))await checkMembershipCheckout({route,evaluate,until,send});
    if(process.env.THEME_AUDIT_REPORT_INTERACTIONS==='1'&&route==='/dashboard'){
      for(const tab of ['Staff','Clients','Sales']){await evaluate(`[...document.querySelectorAll('.dashboard-tabs button')].find(button=>button.textContent.trim()===${JSON.stringify(tab)}).click()`);await until(`document.querySelector('.dashboard-tabs [aria-selected=true]')?.textContent.trim()===${JSON.stringify(tab)}`);}
      await evaluate("[...document.querySelectorAll('button')].find(button=>button.textContent.includes('DSR Report')).click()");await until("!!document.querySelector('.dsr-paper')");
      assert.ok(await evaluate("document.querySelector('.dsr-paper h1')?.textContent==='Daily Status Report'"),'Daily Status Report opens');await evaluate("document.querySelector('.dsr-actions button').click()");await until("!document.querySelector('.dsr-paper')");
    }
    if(process.env.THEME_AUDIT_REPORT_INTERACTIONS==='1'&&route==='/reports/sales'){
      await evaluate("(()=>{const select=document.querySelector('[aria-label=\"Sales report type\"]');select.value='round-off';select.dispatchEvent(new Event('change',{bubbles:true}));})()");
      await until("document.querySelector('[aria-label=\"Sales report type\"]')?.value==='round-off'");
      assert.ok(await evaluate("document.querySelector('.connected-report-table')?.textContent.includes('ROUND-OFF AMOUNT')"),'Round-off report opens with its amount column');
    }
    if(process.env.THEME_AUDIT_TIPS==='1'&&['/catalogue/services','/catalogue/products','/sales/quick-sale'].includes(route)) await checkCheckoutTips({route,send,evaluate,until,artifacts});
    if(process.env.THEME_AUDIT_SETTINGS==='1'&&route==='/settings/business') await checkSettingsOverview({send,evaluate,until,artifacts,inspectTheme,results});
    if(process.env.THEME_AUDIT_SHELL==='1') await checkShellBranding({route,send,evaluate,until,artifacts,inspectTheme,results});
    if(['/expenses','/dashboard','/catalogue/services/manage','/customers','/staff'].includes(route)){const image=await send('Page.captureScreenshot',{format:'png'});await writeFile(path.join(artifacts,route.replaceAll('/','-').slice(1)+'.png'),Buffer.from(image.data,'base64'));}
    if(route==='/staff'&&process.env.THEME_AUDIT_STAFF==='1'){
      await until("!!document.querySelector('.staff-tools .management-search input')");
      const sizing=await evaluate("(()=>{const size=s=>{const e=document.querySelector(s);return e?{font:parseFloat(getComputedStyle(e).fontSize),height:e.getBoundingClientRect().height}:null;};return {heading:size('.staff-page h1'),tab:size('.staff-tabs button'),search:size('.staff-tools .management-search'),input:size('.staff-tools .management-search input'),action:size('.staff-tools-actions .ops-primary'),header:size('.staff-table>header'),row:size('.staff-table>article'),name:size('.staff-name-edit'),access:size('.staff-access-control')};})()");
      assert.equal(sizing.heading.font,26);assert.equal(sizing.tab.font,16);assert.ok(sizing.search.height>=46&&sizing.input.font>=16&&sizing.action.height>=46&&sizing.action.font>=15);assert.ok(sizing.header.font>=14);if(sizing.row){assert.ok(sizing.row.font>=15&&sizing.row.height>=78&&sizing.name.font>=16&&sizing.access.height>=40);}console.log(JSON.stringify({staffSizing:sizing}));
      await evaluate("(()=>{const input=document.querySelector('.staff-tools .management-search input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'__STAFF_UI_NO_MATCH__');input.dispatchEvent(new Event('input',{bubbles:true}));})()");await until("document.querySelectorAll('.staff-table>article').length===0");await evaluate("(()=>{const input=document.querySelector('.staff-tools .management-search input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'');input.dispatchEvent(new Event('input',{bubbles:true}));})()");
      await evaluate("document.querySelector('[aria-label=\"Options for staff\"]').click()");await until("!!document.querySelector('.staff-tools [role=menu]')");assert.ok(await evaluate("[...document.querySelectorAll('.staff-tools [role=menuitem]')].some(button=>button.textContent.includes('Export'))"));await evaluate("document.querySelector('[aria-label=\"Options for staff\"]').click()");
      await evaluate("document.querySelector('.staff-tools-actions .ops-primary').click()");await until("!!document.querySelector('.entry-staff')");assert.ok(await evaluate("parseFloat(getComputedStyle(document.querySelector('.entry-staff input')).fontSize)>=15"));await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await until("!document.querySelector('.entry-staff')");
      for(const width of [1280,768,390,320]){await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});await pause(100);const result=await evaluate('('+inspectTheme.toString()+')()');results.push({route,viewport:width,...result});const shot=await send('Page.captureScreenshot',{format:'png'});await writeFile(path.join(artifacts,'staff-'+width+'.png'),Buffer.from(shot.data,'base64'));}
    }
    if(route==='/customers'){await evaluate("document.querySelector('.clients-add').click()");await until("!!document.querySelector('[role=dialog],dialog[open]')");results.push({route:route+'#add-client',viewport:1440,...await evaluate('('+inspectTheme.toString()+')()')});}
    if(route==='/expenses'){await evaluate("document.querySelector('.ops-primary').click()");await until("!!document.querySelector('[role=dialog],dialog[open]')");results.push({route:route+'#add-expense',viewport:1440,...await evaluate('('+inspectTheme.toString()+')()')});await evaluate("document.querySelector('[role=dialog] input')?.focus()");const image=await send('Page.captureScreenshot',{format:'png'});await writeFile(path.join(artifacts,'expense-dialog.png'),Buffer.from(image.data,'base64'));}
    await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});await pause(100);results.push({route,viewport:390,...await evaluate('('+inspectTheme.toString()+')()')});
    await writeFile(path.join(artifacts,'results.json'),JSON.stringify({results,consoleErrors},null,2));
    console.log(JSON.stringify({checked:route,desktopContrastIssues:desktop.contrastFailures.length}));
  }
  await send('Network.clearBrowserCookies');await send('Page.navigate',{url:origin+'/login'});await until("document.readyState==='complete'&&!!document.querySelector('.auth-page')");await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});await evaluate('document.fonts.ready');await pause(150);assert.match(await evaluate('document.title'),/AniQ Studio/);await evaluate("[...document.querySelectorAll('.auth-channel-tabs button')].find(b=>b.textContent.includes('Email'))?.click()");await pause(50);results.push({route:'/login',viewport:1440,...await evaluate('('+inspectTheme.toString()+')()')});const login=await send('Page.captureScreenshot',{format:'png'});await writeFile(path.join(artifacts,'login.png'),Buffer.from(login.data,'base64'));
  await writeFile(path.join(artifacts,'results.json'),JSON.stringify({results,consoleErrors},null,2));console.log(JSON.stringify({artifacts,pagesChecked:results.length,consoleErrors:consoleErrors.length,contrastIssues:results.reduce((sum,r)=>sum+r.contrastFailures.length,0),overflow:results.filter(r=>!r.pageFits).map(r=>({route:r.route,width:r.viewport}))}));
  assert.equal(consoleErrors.length,0,'No browser runtime errors');
  assert.equal(results.filter(r=>!r.pageFits).length,0,'Pages must fit desktop and mobile');
  assert.equal(results.reduce((sum,r)=>sum+r.contrastFailures.length,0),0,'Visible text must meet contrast thresholds');
}catch(error){
  if(socket?.readyState===WebSocket.OPEN){
    const diagnostic=await evaluate("({url:location.pathname,ready:document.readyState,shell:!!document.querySelector('.shell'),navy:getComputedStyle(document.documentElement).getPropertyValue('--navy'),status:document.querySelector('.connection-screen,.workspace-connection-status')?.textContent})").catch(()=>null);
    console.log(JSON.stringify({diagnostic,consoleErrors,artifacts}));
    const screenshot=await send('Page.captureScreenshot',{format:'png'}).catch(()=>null);
    if(screenshot)await writeFile(path.join(artifacts,'failed.png'),Buffer.from(screenshot.data,'base64'));
  }
  throw error;
}finally{socket?.close();browser.kill();}
