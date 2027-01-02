"use client";

import Link from "next/link";
import { Pencil, Power } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useWorkspaceConnection } from "./workspace-connection";
import { AccountProfileDialog } from './account-profile-dialog';

// Reference account details until a signed-in account provider is connected.
const referenceAccount = {
  name: "Ch Divya Bharathi",
  mobile: "+91 9491424510",
  email: "aniqstudiovizag@gmail.com",
};

export function AccountMenu({ onTransactions, onSignout }: { onTransactions: () => void; onSignout: () => void }) {
  const {account,canOwner,checkoutOnly,mode}=useWorkspaceConnection();
  const profile=account?{name:account.name,email:account.email,mobile:"Not provided"}:referenceAccount;
  const [open, setOpen] = useState(false);
  const [editing,setEditing]=useState(false),[notice,setNotice]=useState('');
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const firstAction = useRef<HTMLAnchorElement>(null);
  const editAction = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(()=>{if(!notice)return;const timer=setTimeout(()=>setNotice(''),3000);return()=>clearTimeout(timer);},[notice]);

  useEffect(() => {
    if (!open) return;
    (editAction.current??firstAction.current)?.focus();
    const dismiss = (event: Event) => {
      if (event.target instanceof Node && !container.current?.contains(event.target)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return <div className="account-menu-container" ref={container}>
    <button ref={trigger} type="button" className="header-profile" aria-label="Open account menu" aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen((current) => !current)} onKeyDown={(event) => { if (event.key === "ArrowDown") { event.preventDefault(); setOpen(true); } }}>{profile.name.trim().slice(0,1).toUpperCase()||'A'}</button>
    {open && <section className="account-dropdown" id={id} role="dialog" aria-label="Account menu">
      <div className="account-dropdown-row account-dropdown-name">{profile.name}</div>
      <div className="account-dropdown-row"><strong>Mobile:</strong><span>{profile.mobile}</span></div>
      <div className="account-dropdown-row"><strong>Email:</strong><span className="account-dropdown-email" title={profile.email}>{profile.email}</span></div>
      {mode==='server'&&canOwner&&!checkoutOnly&&<button ref={editAction} type="button" className="account-dropdown-row account-dropdown-action" onClick={()=>{setOpen(false);setNotice('');trigger.current?.focus();setEditing(true);}}><Pencil size={18} aria-hidden="true"/>Edit Profile</button>}
      <Link ref={firstAction} className="account-dropdown-row account-dropdown-action" href="/invoices/transactions" onClick={(event) => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        setOpen(false);
        trigger.current?.focus();
        onTransactions();
      }}>Transactions</Link>
      <button type="button" className="account-dropdown-row account-dropdown-action" onClick={() => { setOpen(false); trigger.current?.focus(); onSignout(); }}><Power size={28} strokeWidth={2.7} aria-hidden="true" />Signout</button>
    </section>}
    {editing&&<AccountProfileDialog onClose={()=>{setEditing(false);trigger.current?.focus();}} onSaved={setNotice}/>}
    {notice&&<div className="account-profile-notice" role="status">{notice}</div>}
  </div>;
}
