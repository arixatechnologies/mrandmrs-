import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import path from 'node:path';

export async function checkTopLoadingBar({send,evaluate,until,artifacts}) {
  await until("!!document.querySelector('.top-loading-bar')&&!document.querySelector('.top-loading-bar.is-loading')");
  // The audit delays only read requests. Reload proves the initial workspace
  // indicator is real, not a permanently animated decoration.
  await send('Page.reload',{ignoreCache:false});
  await until("!!document.querySelector('.connection-screen')&&!!document.querySelector('.top-loading-bar.is-loading')");
  await until("!!document.querySelector('.shell')&&!document.querySelector('.top-loading-bar.is-loading')");
  const header=await evaluate("document.querySelector('.topbar').getBoundingClientRect().top");
  await evaluate("document.querySelector('a[href=\"/staff\"]').click()");
  await until("!!document.querySelector('.top-loading-bar.is-loading')");
  await until("Number(getComputedStyle(document.querySelector('.top-loading-bar')).opacity)>.95");
  const style=await evaluate("(()=>{const bar=document.querySelector('.top-loading-bar'),r=bar.getBoundingClientRect(),s=getComputedStyle(bar);return {top:r.top,left:r.left,width:r.width,height:r.height,position:s.position,pointer:s.pointerEvents,color:getComputedStyle(bar.firstElementChild).backgroundColor,hidden:bar.getAttribute('aria-hidden'),role:bar.getAttribute('role')};})()");
  assert.deepEqual(style,{top:0,left:0,width:1440,height:3,position:'fixed',pointer:'none',color:'rgb(245, 140, 43)',hidden:'false',role:'progressbar'});
  assert.equal(await evaluate("document.querySelector('.topbar').getBoundingClientRect().top"),header,'No layout shift while loading');
  const screenshot=await send('Page.captureScreenshot',{format:'png'});await writeFile(path.join(artifacts,'top-loading-navigation.png'),Buffer.from(screenshot.data,'base64'));
  await until("location.pathname==='/staff'&&!document.querySelector('.top-loading-bar.is-loading')");
  await evaluate('history.back()');
  await until("location.pathname==='/dashboard'&&!document.querySelector('.top-loading-bar.is-loading')");
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  // Reduced-motion rules apply even while idle; temporarily setting the visual
  // class verifies CSS without creating any fake application/network activity.
  await evaluate("document.querySelector('.top-loading-bar').classList.add('is-loading')");
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.top-loading-bar span')).animationName"),'none');
  await evaluate("document.querySelector('.top-loading-bar').classList.remove('is-loading')");
  await send('Emulation.setEmulatedMedia',{features:[]});
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
  assert.equal(await evaluate("document.querySelector('.top-loading-bar').getBoundingClientRect().width"),390,'Line fits mobile');
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  console.log(JSON.stringify({topLoadingBar:true,initialWorkspace:true,routerNavigation:true,backNavigation:true,orangeThreePixelLine:true,noLayoutShift:true,reducedMotion:true,mobileFits:true}));
}
