"use client";

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { accountProfileChangedEvent, type AccountProfile } from '@/lib/account-profile';
import { OverlayPanel } from './overlay-panel';

export function AccountProfileDialog({onClose,onSaved}:{onClose:()=>void;onSaved?:(message:string)=>void}) {
  const [profile,setProfile]=useState<AccountProfile|null>(null);
  const [name,setName]=useState(''),[email,setEmail]=useState(''),[password,setPassword]=useState('');
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[reload,setReload]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    void fetch('/api/account/profile',{cache:'no-store',signal:controller.signal}).then(async response=>{
      const result=await response.json();
      if(!response.ok)throw new Error(result.error||'Could not load your profile.');
      if(!controller.signal.aborted){setProfile(result.profile);setName(result.profile.name);setEmail(result.profile.email);setPassword('');setError('');}
    }).catch(failure=>{if(!controller.signal.aborted)setError(failure instanceof Error?failure.message:'Could not load your profile.');});
    return()=>controller.abort();
  },[reload]);
  const emailChanged=!!profile&&email.trim().toLowerCase()!==profile.email;
  return createPortal(<OverlayPanel title="Edit Profile" className="account-profile-editor" onClose={()=>{if(!busy)onClose();}}>
    <form aria-busy={busy} onSubmit={async event=>{
      event.preventDefault();if(!profile||busy)return;
      setBusy(true);setError('');
      try {
        const response=await fetch('/api/account/profile',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,email,updatedAt:profile.updatedAt,...(emailChanged?{currentPassword:password}:{})}),signal:AbortSignal.timeout(20000)});
        const result=await response.json();
        if(!response.ok)throw new Error(result.error||'Could not save your profile.');
        window.dispatchEvent(new CustomEvent(accountProfileChangedEvent,{detail:result.profile}));
        setPassword('');onSaved?.(result.emailChanged?'Profile saved. Use your new email the next time you sign in.':'Profile saved.');onClose();
      }catch(failure){setError(failure instanceof Error?failure.message:'Could not save your profile.');}finally{setBusy(false);}
    }}>
      <p>Update your account details. Salon business details and customer records will not change.</p>
      {!profile&&!error&&<p role="status">Loading your profile…</p>}
      <fieldset disabled={!profile||busy}>
        <label>Name<input name="account-name" autoComplete="name" required maxLength={100} value={name} onChange={event=>setName(event.target.value)}/></label>
        <label>Login email<input name="account-email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={event=>setEmail(event.target.value)}/></label>
        {emailChanged&&<label>Current password<input name="account-current-password" type="password" autoComplete="current-password" required maxLength={128} value={password} onChange={event=>setPassword(event.target.value)}/><small>Required to change your sign-in email. Other signed-in sessions will be signed out.</small></label>}
      </fieldset>
      {error&&<div className="account-profile-error" role="alert"><p>{error}</p><button type="button" disabled={busy} onClick={()=>{setProfile(null);setError('');setReload(value=>value+1);}}>Reload profile</button></div>}
      <footer><button type="button" disabled={busy} onClick={onClose}>Cancel</button><button type="submit" className="ops-primary" disabled={!profile||busy}>{busy?'Saving…':'Save profile'}</button></footer>
    </form>
  </OverlayPanel>,document.body);
}
