import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';

export async function checkLegacyAppointment({ go, evaluate, workspace, fill, click, until, synced }) {
  const original=await workspace(),seeded=structuredClone(original);
  await go('/appointments/calendar');
  const date=await evaluate(`document.querySelector('[aria-label="Appointment date"]').value`);
  const member=seeded['arixa-data:staff'][0];
  seeded['arixa-data:staff']=seeded['arixa-data:staff'].map(row=>row.id===member.id?{...row,allowCalendarBookings:false}:row);
  seeded['arixa-data:appointments']=[{id:8765,date,time:'10:00',staffId:String(member.id),client:'QA Legacy Client',service:'QA Historical Service',duration:30,status:'Booked'}];
  const save=async data=>assert.equal(await evaluate(`(async()=>{const saved=await (await fetch('/api/workspace',{cache:'no-store'})).json();saved.data=${JSON.stringify(data)};return (await fetch('/api/workspace',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(saved)})).status})()`),200);
  await save(seeded);await go('/appointments/calendar');
  await evaluate(`document.querySelector('.calendar-appointment').click()`);
  await until(`!!document.querySelector('.appointment-editor-panel')`);
  await fill('.appointment-editor-panel select[name=status]','Completed');
  await click('Save Appointment');await until(`!document.querySelector('.appointment-editor-panel')`);await synced();
  const updated=(await workspace())['arixa-data:appointments'][0];
  assert.equal(updated.status,'Completed');assert.equal(updated.duration,30);
  assert.equal(Object.hasOwn(updated,'price'),false,'Status editing does not invent an unknown historical price');
  await go('/appointments/calendar');
  assert.ok(await evaluate(`document.querySelector('.calendar-appointment')?.textContent.includes('Completed')`),'Saved status survives reload');
  await save(original);await go('/dashboard');assert.deepEqual(await workspace(),original);
  console.log('PASS: legacy unpriced appointment status updates persist without inventing a price, changing duration or reopening disabled staff bookings.');
}

export async function checkBookingFeedback({ go, evaluate, workspace, fill, click, until }) {
  const original=await workspace(), seeded=structuredClone(original);
  const date=new Date(Date.now()+86400000).toISOString().slice(0,10);
  seeded['arixa-data:booking']={...seeded['arixa-data:booking'],enabled:true,showStaff:true,weeklyHours:['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'].map(day=>({day,enabled:true,start:'08:00',end:'22:00'}))};
  seeded['arixa-data:staffSettings']=[{id:1,kind:'Business Closed Dates',name:'QA closed date',value:'',closedDates:{startDate:date,endDate:date,description:'QA validation only'}}];
  const save=async data=>assert.equal(await evaluate(`(async()=>{const saved=await (await fetch('/api/workspace',{cache:'no-store'})).json();saved.data=${JSON.stringify(data)};return (await fetch('/api/workspace',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(saved)})).status})()`),200);
  await save(seeded);
  await go('/online-booking');
  await evaluate(`document.querySelector('.ob-customer-services article button').click()`);
  await until(`!!document.querySelector('.connected-editor')`);
  await fill('.connected-editor [name=client]','1');await fill('.connected-editor [name=staff]','1');
  await fill('.connected-editor [name=date]',date);await fill('.connected-editor [name=time]','12:00');
  await click('Save',"document.querySelector('.connected-editor')");
  await until(`document.querySelector('.connected-editor [role=alert]')?.textContent.includes('business is closed')`,'Precise closed-date feedback in the form');
  assert.deepEqual(await workspace(),seeded,'Invalid booking creates no appointment or other record');
  await click('Cancel',"document.querySelector('.connected-editor')");
  await save(original);await go('/dashboard');
  assert.deepEqual(await workspace(),original,'QA fixture restored');
  console.log('PASS: internal booking shows the specific closed-date error and saves no data for an invalid appointment.');
}

// Called only by the isolated QA-tenant browser runner. No customer data is logged.
export async function checkDesignSystem({ go, evaluate, send, pause, workspace, screenshot, artifacts, click, fill, until, audit }) {
  const original = await workspace();
  const routes = process.argv.includes('--design-interactions') ? [] : [
    '/dashboard','/customers','/appointments/calendar','/online-booking','/leads',
    '/campaigns','/campaigns/whatsapp','/campaigns/sms','/campaigns/sms-recharge','/campaigns/reminders','/campaigns/greetings','/expenses',
    ...['sales','appointments','cash-registry','tax-report','staffs','product','notifications','membership','clients','reward-points','prepaid','feedback','attendance'].map(name=>'/reports/'+name),
    '/loyalty','/catalogue','/catalogue/services/manage','/catalogue/products/manage','/catalogue/discounts','/catalogue/memberships/manage','/catalogue/packages/manage','/catalogue/gift-cards/manage',
    ...['','/shift-timings','/schedule','/commission-profile','/staff-commission','/business-closed-dates','/time-off-type','/access-controls'].map(name=>'/staff'+name),
    ...['','/business-details','/businesses','/locations','/notifications','/expenses','/clients','/point-of-sale','/cash-registry','/security','/rewards','/hsn-sac-codes','/resources','/whatsapp-recharge','/sms-recharge','/login','/billing'].map(name=>'/settings'+name),
    '/catalogue/services','/catalogue/products','/catalogue/memberships','/catalogue/packages','/catalogue/gift-cards','/catalogue/custom-items','/catalogue/prepaid','/invoices/drafts','/invoices/transactions','/sales/quick-sale',
  ];
  const results=[];
  for (const route of routes) {
    await go(route);
    for (const width of [1280,768,390,320]) {
      await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
      await pause(60);
      const result=await evaluate(`(()=>{
        const visible=el=>el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden';
        const headings=[...document.querySelectorAll('.main h1')].filter(el=>visible(el)&&!el.closest('.service-cart-empty')).map(el=>{const s=getComputedStyle(el);return {className:el.parentElement.className,size:s.fontSize,weight:s.fontWeight,color:s.color,font:s.fontFamily}});
        const dialogs=[...document.querySelectorAll('[role=dialog],dialog[open]')].filter(visible).map(el=>{const r=el.getBoundingClientRect();return {className:el.className,fits:r.left>=-1&&r.right<=innerWidth+1&&r.top>=-1&&r.bottom<=innerHeight+1}});
        return {fits:document.documentElement.scrollWidth<=innerWidth+1,headings,dialogs};
      })()`);
      results.push({route,width,...result});
      if (!audit) {
        assert.ok(result.fits,route+' must not overflow at '+width);
        for (const heading of result.headings) {
          assert.equal(heading.size,'22px',route+' page heading at '+width);
          assert.equal(heading.weight,'600',route+' heading weight');
          assert.equal(heading.color,'rgb(23, 43, 70)',route+' heading shade');
        }
        assert.ok(result.dialogs.every(dialog=>dialog.fits),route+' popup fits at '+width);
      }
    }
    if(['/dashboard','/customers','/settings/cash-registry','/settings/resources','/reports/staffs','/loyalty'].includes(route)) {
      await screenshot('consistency-'+route.replaceAll('/','-')+'-320');
    }
    console.log('Reviewed:',route);
  }
  const report=path.join(artifacts,'design-system-review.json');
  await writeFile(report,JSON.stringify(results,null,2));
  if (!audit) {
    // Exercise forms, input focus, native modals and tabs without saving QA edits.
    await send('Emulation.setFocusEmulationEnabled',{enabled:true});
    const cases=[
      ['/customers','Add Client','.entry-client','input[name=firstName]'],
      ['/staff','Add staff member','.entry-staff','input[name=firstName]'],
      ['/settings/cash-registry','Add Denomination','.denomination-dialog','#denomination-value'],
      ['/settings/hsn-sac-codes','Add HSN / SAC code','.reference-business-dialog','input'],
    ];
    for (const [route,action,dialog,field] of cases) {
      await go(route);await click(action);await until(`!!document.querySelector(${JSON.stringify(dialog)})`);
      for (const width of [1280,390,320]) {
        await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});await pause(60);
        await evaluate(`document.querySelector(${JSON.stringify(dialog+' '+field)}).focus()`);
        const state=await evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(dialog)}),r=el.getBoundingClientRect(),input=el.querySelector(${JSON.stringify(field)}),s=getComputedStyle(input),h=getComputedStyle(el.querySelector('h2'));return {fits:r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight,overflow:el.scrollWidth>el.clientWidth+1,input:s.fontSize,outline:s.outlineStyle,shadow:s.boxShadow,shade:s.backgroundColor,title:h.fontSize}})()`);
        assert.deepEqual(state,{fits:true,overflow:false,input:width<=600?'16px':'15px',outline:'none',shadow:'none',shade:'rgb(245, 242, 255)',title:'20px'},route+' consistent popup and inset-only input focus at '+width);
      }
      await fill(dialog+' '+field,'123');await click('Cancel',`document.querySelector(${JSON.stringify(dialog)})`);await until(`!document.querySelector(${JSON.stringify(dialog)})`);
    }
    await go('/expenses');await evaluate(`document.querySelector('button[aria-label="Add Expenses"]').click()`);await until(`!!document.querySelector('.entry-expense')`);
    assert.deepEqual(await evaluate(`[...document.querySelector('.entry-expense select[name=category]').options].map(option=>option.textContent).filter(text=>!text.startsWith('Select'))`),['Daily Expenses','Products']);
    await click('Cancel',"document.querySelector('.entry-expense')");
    await go('/settings/point-of-sale');
    for (const title of ['Invoice settings','Tax Settings','Payment setting','Cashier settings','Staff revenue']) {
      await click(title);assert.ok(await evaluate(`!![...document.querySelectorAll('[role=tab]')].find(el=>el.textContent===${JSON.stringify(title)}&&el.getAttribute('aria-selected')==='true')`),'POS tab responds: '+title);
    }
    for (const route of ['/reports/staffs','/reports/tax-report']) {
      await go(route);
      assert.ok(await evaluate(`(()=>{const tables=[...document.querySelectorAll('.staff-summary-table,.tax-detail-table')];return tables.length>0&&tables.every(table=>[...table.querySelectorAll('th,td')].every(cell=>getComputedStyle(cell).fontSize==='12px'))})()`),'Dense report cells stay compact: '+route);
    }
    await send('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});
    await go('/settings/resources');await screenshot('consistency-resources-desktop');
    await go('/dashboard');await screenshot('consistency-dashboard-desktop');
    console.log('PASS: client/staff/cash/code forms open and cancel, input focus stays inset, expense categories, five POS tabs and compact staff/tax report text.');
  }
  assert.deepEqual(await workspace(),original,'Browsing and resizing cannot modify stored business data');
  console.log('UI review report:',report);
  console.log(audit?'AUDIT complete: '+results.filter(row=>!row.fits).map(row=>row.route+'@'+row.width).join(', '):'PASS: '+routes.length+' pages × 4 widths; consistent headings, contained popups, no page overflow and no stored-data changes.');
}
