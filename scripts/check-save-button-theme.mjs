import assert from 'node:assert/strict';

// Opens and cancels real forms only; no fields are submitted or records changed.
export async function checkSaveButtonTheme({route,send,evaluate,until,inspectTheme,results}) {
  const shift=route==='/staff/shift-timings';
  const trigger=shift?'.shift-timings-toolbar .ops-primary':'.clients-add';
  const dialog=shift?'.shift-timing-dialog':'.entry-dialog';
  await until(`!!document.querySelector(${JSON.stringify(trigger)})`);
  await evaluate(`document.querySelector(${JSON.stringify(trigger)}).click()`);
  await until(`!!document.querySelector(${JSON.stringify(dialog+' footer button[type=submit]')})`);
  const selector=dialog+' footer button[type=submit]';
  const colors=()=>evaluate(`(()=>{const s=getComputedStyle(document.querySelector(${JSON.stringify(selector)}));return {background:s.backgroundColor,border:s.borderTopColor,text:s.color};})()`);
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:1,y:1});
  assert.deepEqual(await colors(),{background:'rgb(245, 140, 43)',border:'rgb(245, 140, 43)',text:'rgb(27, 39, 74)'},'Save uses orange with navy text');
  const box=await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',...box});
  await until(`getComputedStyle(document.querySelector(${JSON.stringify(selector)})).backgroundColor==='rgb(228, 123, 27)'`);
  assert.equal((await colors()).text,'rgb(27, 39, 74)','Hover keeps readable navy text');
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:1,y:1});
  results.push({route,viewport:1440,form:'orange-save',...await evaluate('('+inspectTheme.toString()+')()')});
  await evaluate(`[...document.querySelectorAll(${JSON.stringify(dialog+' footer button')})].find(button=>button.textContent.trim()==='Cancel').click()`);
  await until(`!document.querySelector(${JSON.stringify(dialog)})`);
}
