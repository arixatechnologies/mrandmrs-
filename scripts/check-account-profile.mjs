import assert from 'node:assert/strict';

// Disposable browser mocks only; the parent intercepts every real API mutation.
export async function checkAccountProfile({route,send,evaluate,until,inspectTheme,results}) {
  const live=await evaluate("fetch('/api/account/profile').then(async response=>({ok:response.ok,...await response.json()}))");
  assert.equal(live.ok,true,'The authenticated profile API loads');
  await evaluate(`(()=>{
    const state=window.__accountProfileTest={fetch:window.fetch,original:${JSON.stringify(live.profile)},profile:${JSON.stringify(live.profile)},saves:0};
    window.fetch=async function(input,options){
      const url=new URL(typeof input==='string'?input:input.url,location.origin);
      if(url.pathname!=='/api/account/profile')return state.fetch.call(window,input,options);
      if(options?.method==='PATCH'){
        const value=JSON.parse(options.body),emailChanged=value.email.trim().toLowerCase()!==state.profile.email;
        if(emailChanged&&value.currentPassword!=='ui-test-password')return new Response(JSON.stringify({error:'The current password is incorrect.'}),{status:422,headers:{'Content-Type':'application/json'}});
        state.profile={name:value.name.trim(),email:value.email.trim().toLowerCase(),updatedAt:new Date(Date.parse(state.profile.updatedAt)+1).toISOString()};state.saves++;
        return new Response(JSON.stringify({profile:state.profile,emailChanged}),{status:200,headers:{'Content-Type':'application/json'}});
      }
      return new Response(JSON.stringify({profile:state.profile}),{status:200,headers:{'Content-Type':'application/json'}});
    };
  })()`);
  const fill=async(name,value)=>evaluate(`(()=>{const input=document.querySelector('[name='+${JSON.stringify(name)}+']');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(value)});input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  const openFromMenu=async()=>{
    await evaluate("document.querySelector('[aria-label=\"Open account menu\"]').click()");
    await until("!!document.querySelector('.account-dropdown')");
    await evaluate("[...document.querySelectorAll('.account-dropdown button')].find(button=>button.textContent.includes('Edit Profile')).click()");
    await until("!!document.querySelector('.account-profile-editor input:not(:disabled)')");
  };
  try {
    await openFromMenu();
    assert.ok(await evaluate("document.querySelector('[name=account-name]').value===window.__accountProfileTest.original.name&&document.querySelector('[name=account-email]').value===window.__accountProfileTest.original.email"),'The editor loads actual account details');
    await fill('account-name','Discarded name');
    await evaluate("[...document.querySelectorAll('.account-profile-editor footer button')].find(button=>button.textContent==='Cancel').click()");
    assert.equal(await evaluate('window.__accountProfileTest.saves'),0,'Cancel never saves');
    await openFromMenu();await fill('account-name','Profile UI Owner');
    await evaluate("document.querySelector('.account-profile-editor form').requestSubmit()");
    await until("!document.querySelector('.account-profile-editor')");
    await evaluate("document.querySelector('[aria-label=\"Open account menu\"]').click()");
    await until("document.querySelector('.account-dropdown-name')?.textContent==='Profile UI Owner'");
    await evaluate("[...document.querySelectorAll('.account-dropdown button')].find(button=>button.textContent.includes('Edit Profile')).click()");
    await until("!!document.querySelector('.account-profile-editor input:not(:disabled)')");
    await fill('account-email','profile-ui@example.invalid');
    await until("!!document.querySelector('[name=account-current-password]')");
    assert.ok(await evaluate("!document.querySelector('[name=account-current-password]').checkValidity()"),'An email change requires a password');
    await fill('account-current-password','wrong-password');
    await evaluate("document.querySelector('.account-profile-editor form').requestSubmit()");
    await until("document.querySelector('.account-profile-error')?.textContent.includes('incorrect')");
    assert.equal(await evaluate('window.__accountProfileTest.saves'),1,'A rejected email change keeps the account unchanged');
    for(const width of [768,390,320]){
      await send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:false});
      const state=await evaluate('('+inspectTheme.toString()+')()');results.push({route:route+'#edit-profile',viewport:width,...state});
      assert.ok(state.pageFits,'Profile editor fits at '+width);
      assert.ok(await evaluate("(()=>{const r=document.querySelector('.account-profile-editor').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.height<=innerHeight;})()"));
    }
    await fill('account-current-password','ui-test-password');
    await evaluate("document.querySelector('.account-profile-editor form').requestSubmit()");
    await until("!document.querySelector('.account-profile-editor')");
    assert.equal(await evaluate('window.__accountProfileTest.saves'),2);
    await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
    await evaluate("document.querySelector('.account-profile-toolbar button').click()");
    await until("!!document.querySelector('.account-profile-editor input:not(:disabled)')");
    assert.equal(await evaluate("document.querySelector('[name=account-email]').value"),'profile-ui@example.invalid','Settings reopens the updated profile');
    await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await until("!document.querySelector('.account-profile-editor')");
    console.log(JSON.stringify({accountProfileUI:true,menuAndSettingsEntryPoints:true,saveAndCancel:true,passwordProtection:true,reopenSavedDetails:true,responsiveAndKeyboard:true}));
  }finally{
    await evaluate("(()=>{const state=window.__accountProfileTest;window.fetch=state.fetch;window.dispatchEvent(new CustomEvent('arixa-account-profile-updated',{detail:state.original}));delete window.__accountProfileTest;})()");
  }
}
