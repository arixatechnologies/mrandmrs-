import assert from 'node:assert/strict';
import path from 'node:path';
import { writeFile } from 'node:fs/promises';

// Layout and navigation only. The calling audit blocks all API mutations.
export async function checkShellBranding({route,send,evaluate,until,artifacts,inspectTheme,results}) {
  const businessList=route.startsWith('/settings/businesses');
  await until("document.querySelector('.header-brand .aniq-logo img')?.complete&&document.querySelector('.header-brand .aniq-logo img')?.naturalWidth>0");
  assert.ok(await evaluate("[...document.querySelectorAll('.aniq-logo img')].every(image=>decodeURIComponent(image.currentSrc||image.src).includes('aniq-logo')&&getComputedStyle(image).objectFit==='contain')"),'Header and sidebar use the original logo without invoice cropping');
  assert.ok(await evaluate("(()=>{const group=document.querySelector('.header-brand-group'),logo=group.querySelector('.header-brand'),toggle=group.querySelector('.desktop-navigation-toggle,.mobile-navigation-toggle');return (!toggle||!!(toggle.compareDocumentPosition(logo)&Node.DOCUMENT_POSITION_FOLLOWING))&&!document.querySelector('.studio-sidebar-brand button');})()"),'Navigation control precedes the logo and the duplicate sidebar control is removed');
  assert.ok(await evaluate("![...document.querySelectorAll('.reference-header,.sidebar')].some(el=>/Arixa|FROM IDEAS TO IMPACT/i.test(el.textContent)||el.getAttribute('aria-label')?.includes('Arixa'))"),'Old agency branding is absent from the header and sidebar');
  const capture=async label=>{const image=await send('Page.captureScreenshot',{format:'png'});await writeFile(path.join(artifacts,label+'.png'),Buffer.from(image.data,'base64'));};
  const collapseDesktop=async()=>{await evaluate("(()=>{const toggle=document.querySelector('.desktop-navigation-toggle');if(toggle&&toggle.getClientRects().length&&!document.querySelector('.sidebar').classList.contains('collapsed'))toggle.click();})()");await new Promise(resolve=>setTimeout(resolve,220));};
  for(const [width,height] of [[1600,1000],[1280,720],[390,844],[320,740]]){
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
    if(width>950)await collapseDesktop();
    const bounds=await evaluate("(()=>{const rect=el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height};};return {header:rect(document.querySelector('.reference-header')),sidebar:rect(document.querySelector('.sidebar')),main:rect(document.querySelector('.shell>.main')),logo:rect(document.querySelector('.header-brand .aniq-logo')),links:[...document.querySelectorAll('.sidebar .nav-link,.sidebar .checkout-toggle')].map(rect),visible:!!document.querySelector('.sidebar').getClientRects().length};})()");
    assert.ok(bounds.logo.width>=100&&bounds.logo.height>=25,'Logo stays legible at '+width);
    assert.equal(await evaluate("[...document.querySelectorAll('.shell .aniq-logo')].filter(logo=>logo.getClientRects().length>0).length"),1,'Exactly one logo is visible with the menu closed');
    assert.ok(bounds.main.y>=bounds.header.bottom-1,'Content stays below the header');
    if(width>950&&!businessList){assert.ok(bounds.visible&&Math.abs(bounds.sidebar.y-bounds.header.y)<1,'Sidebar starts level with the header');assert.ok(Math.abs(bounds.sidebar.right-bounds.header.x)<1,'Header sits beside the rail');assert.ok(bounds.links.every(link=>link.y>=bounds.sidebar.y&&link.bottom<=bounds.sidebar.bottom+1),'All compact navigation items fit, including shorter laptop screens');}
    else assert.ok(!bounds.visible,'The desktop rail is hidden on mobile and on the business registry');
    const theme=await evaluate('('+inspectTheme.toString()+')()');results.push({route,viewport:width,...theme});await capture('shell-'+route.replaceAll('/','-').slice(1)+'-'+width);
    if(width===390&&!businessList){
      await evaluate("document.querySelector('[aria-label=\"Open navigation\"]').click()");await until("!!document.querySelector('.sidebar.mobile-open[role=dialog]')");
      assert.ok(await evaluate("document.querySelector('.sidebar.mobile-open').getBoundingClientRect().top===0&&document.querySelector('.reference-header').inert&&document.querySelector('.sidebar .aniq-logo img').naturalWidth>0"),'Mobile menu is full height with studio branding');await capture('shell-mobile-menu-'+route.replaceAll('/','-').slice(1));
      assert.equal(await evaluate("[...document.querySelectorAll('.shell .aniq-logo')].filter(logo=>logo.getClientRects().length>0).length"),1,'Mobile menu never shows a second header logo');
      await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await until("!document.querySelector('.sidebar.mobile-open')&&!document.querySelector('.reference-header').inert");
      assert.ok(await evaluate("document.querySelector('.header-brand').getClientRects().length>0"),'Header logo returns when the mobile menu closes');
    }
  }
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  await collapseDesktop();
  if(route==='/staff/shift-timings'){
    assert.deepEqual(await evaluate("[...document.querySelectorAll('.shift-timings-table thead th')].map(el=>el.textContent.trim())"),['SHIFT NAME','START TIME','END TIME','ACTION']);
    const hasShift=await evaluate("!!document.querySelector('.shift-row-actions button')");
    if(hasShift){
      await evaluate("document.querySelector('.shift-row-actions button').click()");
      await until("!!document.querySelector('.shift-timing-dialog')");
      assert.ok(await evaluate("!!document.querySelector('.shift-timing-dialog input[name=shift-name]')"),'Edit opens the shift editor');
      await evaluate("document.querySelector('[aria-label=\"Close shift timings\"]').click()");
      assert.ok(await evaluate("(()=>{const old=window.confirm;let message='';window.confirm=value=>(message=value,false);document.querySelector('.shift-row-delete').click();window.confirm=old;return message.includes('Existing saved schedules will be retained')&&!!document.querySelector('.shift-row-delete');})()"),'Delete requests confirmation and cancellation preserves the shift');
    }
  }
  if(!businessList&&['/dashboard','/sales/quick-sale','/catalogue/services'].includes(route)){
    assert.ok(await evaluate("!!document.querySelector('.desktop-navigation-toggle')?.getClientRects().length"),'Desktop sidebar toggle is available');
    await evaluate("document.querySelector('.desktop-navigation-toggle').click()");await until("!document.querySelector('.sidebar').classList.contains('collapsed')");
    await new Promise(resolve=>setTimeout(resolve,220));assert.ok(await evaluate("document.querySelector('.sidebar .aniq-logo').getBoundingClientRect().width===140&&!document.querySelector('.header-brand').getClientRects().length"));assert.equal(await evaluate("[...document.querySelectorAll('.shell .aniq-logo')].filter(logo=>logo.getClientRects().length>0).length"),1,'Expanded sidebar has a single smaller logo');await capture('shell-expanded-navigation-'+route.replaceAll('/','-').slice(1));
    if(route!=='/dashboard') assert.ok(await evaluate("!!document.querySelector('#checkout-navigation')?.getClientRects().length&&!document.querySelector('#mobile-checkout-navigation')?.getClientRects().length"),'Checkout menu remains visible without a duplicate in the expanded sidebar');
    await evaluate("document.querySelector('.desktop-navigation-toggle').click()");await until("document.querySelector('.sidebar').classList.contains('collapsed')&&document.querySelector('.header-brand').getClientRects().length>0");
  }
  if(route==='/dashboard'){
    await evaluate("document.querySelector('[aria-label=\"Mark attendance\"]').click()");
    await until("!!document.querySelector('.attendance-modal[role=dialog]')");
    assert.ok(await evaluate("!!document.querySelector('.attendance-table')&&!!document.querySelector('[aria-label=\"Attendance date\"]')"),'Manual attendance opens from the header');
    await capture('attendance-dialog');
    if(await evaluate("!!document.querySelector('.attendance-actions button[aria-label^=\"Edit attendance for\"]')")){
      await evaluate("document.querySelector('.attendance-actions button[aria-label^=\"Edit attendance for\"]').click()");
      await until("!!document.querySelector('.attendance-edit[role=dialog]')");
      assert.ok(await evaluate("!!document.querySelector('.attendance-status-field select')&&!!document.querySelector('.attendance-add')"),'Attendance editor offers status and entry controls');
      await capture('attendance-editor');
      await evaluate("document.querySelector('.attendance-add').click()");
      assert.ok(await evaluate("!!document.querySelector('.attendance-entry-form input[type=time]')"),'Manual entry form opens');
      await evaluate("document.querySelector('[aria-label=\"Close attendance editor\"]').click()");
    }
    await evaluate("document.querySelector('[aria-label=\"Close attendance\"]').click()");
    await until("!document.querySelector('.attendance-modal')");
    const files=['/aniq-logo.png','/invoice-header.png','/login-salon-interior.png','/login-pattern.svg','/whatsapp-doodles.svg','/fonts/NotoSans-Regular.ttf','/fonts/NotoSans-Bold.ttf','/fonts/Roboto-Invoice-Regular.woff','/fonts/Roboto-Invoice-Bold.woff','/fonts/Roboto-Invoice-BoldItalic.woff'];
    const statuses=await evaluate(`Promise.all(${JSON.stringify(files)}.map(async url=>({url,status:(await fetch(url)).status})))`);assert.ok(statuses.every(item=>item.status===200),'Every in-use image and invoice font still loads');
  }
  console.log(JSON.stringify({shellBranding:route,desktopRailAligned:true,studioLogoLoaded:true,mobileMenu:true}));
}
