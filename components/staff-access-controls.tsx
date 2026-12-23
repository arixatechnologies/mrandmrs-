"use client";
import { useGuardedNavigation } from "./checkout-navigation-guard";

import { useCallback, useEffect, useState } from "react";
import type { StaffMember } from "@/lib/workspace-data";
import { storageKey } from "@/lib/storage-scope";
import { useWorkspaceConnection } from "./workspace-connection";
import { OverlayPanel } from "./overlay-panel";

export type StaffLoginAccess={staffId:number;email:string;enabled:boolean;access:string};
export function useStaffLoginAccess() {
  const [access,setAccess]=useState<StaffLoginAccess[]>([]),[error,setError]=useState(""),[loading,setLoading]=useState(true);
  const reload=useCallback(async()=>{setLoading(true);try {const response=await fetch("/api/staff-access",{cache:"no-store"}),result=await response.json();if(!response.ok)throw new Error(result.error||"Could not load staff login access.");setAccess(result.access);setError("");}catch(error){setError(error instanceof Error?error.message:"Could not load staff logins.");}finally{setLoading(false);}},[]);
  useEffect(()=>{const timer=setTimeout(()=>void reload(),0);return()=>clearTimeout(timer);},[reload]);
  return {access,error,loading,reload};
}

export function StaffModeSwitch({owner=false}:{owner?:boolean}) {
 const navigate=useGuardedNavigation();
 const connection=useWorkspaceConnection(),[busy,setBusy]=useState(false),[error,setError]=useState("");
 if(!connection.canOwner)return null;
 return <span className="staff-mode-switch"><button type="button" className="account-outline-button" disabled={busy} onClick={()=>navigate(async()=>{
  if(window.localStorage.getItem(storageKey("arixa-unsynced"))!==null){setError("Wait for changes to sync before switching views.");return;}
  setBusy(true);setError("");try {const response=await fetch("/api/session",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({mode:owner?"owner":"staff"})}),result=await response.json();if(!response.ok)throw new Error(result.error||"Could not switch workspace.");window.location.assign(result.redirect);}catch(error){setError(error instanceof Error?error.message:"Could not switch view.");setBusy(false);}
 })}>{busy?"Opening…":owner?"Return to owner workspace":"Open staff checkout view"}</button>{error&&<small role="alert">{error}</small>}</span>;
}

export function StaffAccessDialog({member,access,onClose,onSaved}:{member:StaffMember;access?:StaffLoginAccess;onClose:()=>void;onSaved:()=>void}) {
 const [email,setEmail]=useState(access?.email??member.email),[password,setPassword]=useState(""),[enabled,setEnabled]=useState(access?.enabled??true),[busy,setBusy]=useState(false),[error,setError]=useState("");
 return <OverlayPanel title={`${member.name} — Login Access`} onClose={onClose} className="staff-access-panel"><form onSubmit={async event=>{
  event.preventDefault();if(busy)return;
  if(window.localStorage.getItem(storageKey("arixa-unsynced"))!==null){setError("Wait for the staff record to sync before managing login access.");return;}
  setBusy(true);setError("");try {const response=await fetch("/api/staff-access",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({staffId:member.id,email,password,enabled})}),result=await response.json();if(!response.ok)throw new Error(result.error||"Could not save staff access.");onSaved();onClose();}catch(error){setError(error instanceof Error?error.message:"Could not save access.");setBusy(false);}
 }}><label>Login email<input aria-label="Staff login email" type="email" autoComplete="off" maxLength={254} required value={email} onChange={event=>setEmail(event.target.value)}/></label><label>{access?"New password (leave blank to keep current password)":"Password"}<input aria-label="Staff login password" type="password" autoComplete="new-password" minLength={10} maxLength={72} required={!access} value={password} onChange={event=>setPassword(event.target.value)}/></label><small>At least 10 characters. Existing passwords are never displayed.</small><label className="staff-access-toggle"><input type="checkbox" checked={enabled} onChange={event=>setEnabled(event.target.checked)}/>Enable staff login</label><section className="staff-access-scope"><h3>Access control</h3><p>✓ Checkouts only</p><p>Quick Sale, Services, Products, Custom Item, Membership, Prepaid, Packages, Gift Card, Drafts and Transactions.</p><p>No Dashboard, Reports, Clients management, Catalogues management, Staff, Settings or campaign access. Clients may be added during checkout; existing clients cannot be changed.</p><p>Saved checkout activity is shared with the owner. Disabling access or saving new login details signs out existing staff sessions.</p></section>{error&&<p role="alert">{error}</p>}<footer><button type="button" onClick={onClose}>Cancel</button><button type="submit" className="ops-primary" disabled={busy}>{busy?"Saving…":"Save access"}</button></footer></form></OverlayPanel>;
}
