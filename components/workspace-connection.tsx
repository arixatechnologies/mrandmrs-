"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { checkoutPath } from "@/lib/staff-access";
import { createContext, useContext, useEffect, useState } from "react";
import { setStorageScope, storageKey } from "@/lib/storage-scope";
import { snapshotKeys, validateSnapshot, type WorkspaceSnapshotData } from "@/lib/workspace-snapshot";
import { InvoiceReceiptStatus } from "./invoice-receipt-status";
import { accountProfileChangedEvent } from '@/lib/account-profile';
import { beginTopLoading } from '@/lib/top-loading';

type Connection={mode:"checking"|"local"|"server"|"error";account?:{name:string;email:string};role?:string;checkoutOnly?:boolean;canOwner?:boolean;message:string};
const ConnectionContext=createContext<Connection>({mode:"checking",message:"Connecting…"});
export const useWorkspaceConnection=()=>useContext(ConnectionContext);
const changes=["arixa-workspace-change","arixa-checkout-transactions-change","arixa-checkout-drafts-change","arixa-business-profiles-change","arixa-multi-location-change"];
function capture(recover=false) {return Object.fromEntries(snapshotKeys.map(key=>[key,window.localStorage.getItem(storageKey(key))]).filter(([,value])=>value!==null).map(([key,value])=>{try{return [key,JSON.parse(value!)];}catch(error){if(!recover)throw error;return [key,{rawRecovery:value,error:"Invalid JSON preserved for recovery"}];}}));}
function downloadBackup() {const url=URL.createObjectURL(new Blob([JSON.stringify(capture(true),null,2)],{type:"application/json"}));const link=document.createElement("a");link.href=url;link.download="arixa-workspace-backup.json";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
export function WorkspaceConnection({children}:{children:React.ReactNode}) {
 const pathname=usePathname();
 const [connection,setConnection]=useState<Connection>({mode:"checking",message:"Checking workspace connection…"});
 const [receiptTransactionId,setReceiptTransactionId]=useState<string|null>(null);
 useEffect(()=>{
  const finishInitialLoading=beginTopLoading();
  let alive=true;let revision=0;let saving=false;let dirty=0;let blocked=false;let timer:ReturnType<typeof setTimeout>|undefined;let account:Connection["account"];let role:Connection["role"];let server=false;let applying=false;let checkoutOnly=false;let canOwner=false;let poll:ReturnType<typeof setInterval>|undefined;
  const status=(message:string)=>{if(alive)setConnection({mode:"server",account,role,checkoutOnly,canOwner,message});};
  const sync=async()=>{
   if(!alive||!server||saving||blocked||!dirty)return;saving=true;const version=dirty;
   try {
    status("Saving to database…");const response=await fetch("/api/workspace",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({revision,data:capture()})});const result=await response.json();
    if(!response.ok){blocked=true;throw new Error(result.error||"Database save failed.");}
    revision=result.revision;
    if(alive&&result.paidInvoices?.length)setReceiptTransactionId(result.paidInvoices[0]);
    if(dirty===version){dirty=0;window.localStorage.removeItem(storageKey("arixa-unsynced"));status("Saved to database");}
    else{window.localStorage.setItem(storageKey("arixa-unsynced"),String(revision));status("Saving pending changes…");}
   }catch(error){blocked=true;status((error instanceof Error?error.message:"Could not sync.")+" Changes remain on this device; export a backup before reloading.");}
   finally{saving=false;if(dirty&&!blocked&&alive)timer=setTimeout(()=>void sync(),500);}
  };
  const changed=()=>{if(!server||applying)return;dirty++;try{window.localStorage.setItem(storageKey("arixa-unsynced"),String(revision));}catch{blocked=true;status("Browser storage is full. Export a backup before leaving this page.");return;}if(timer)clearTimeout(timer);timer=setTimeout(()=>void sync(),250);};
  const retry=()=>{blocked=false;void sync();};
  const leave=(event:BeforeUnloadEvent)=>{if(server&&(dirty||saving)){event.preventDefault();}};
  const profileChanged=(event:Event)=>{const profile=(event as CustomEvent<{name?:unknown;email?:unknown}>).detail;if(!profile||typeof profile.name!=='string'||typeof profile.email!=='string')return;account={name:profile.name,email:profile.email};if(alive)setConnection(current=>current.mode==='server'?{...current,account}:current);};
  window.addEventListener(accountProfileChangedEvent,profileChanged);
  window.addEventListener("arixa-sync-retry",retry);window.addEventListener("beforeunload",leave);
  const init=async()=>{
   try {
    const response=await fetch("/api/session",{cache:"no-store"});const result=await response.json();if(!alive)return;
    if(response.status===503&&String(result.error).startsWith("PostgreSQL is not configured")){setStorageScope("");setConnection({mode:"local",message:"Local preview — changes are saved only in this browser. Database is not configured."});return;}
    if(response.status===401){window.location.replace(new URL("/login",window.location.origin).href);return;}if(!response.ok)throw new Error(result.error||"Could not verify account.");
    account=result.user;role=result.role;checkoutOnly=result.checkoutOnly===true;canOwner=result.canOwner===true;
    if(checkoutOnly) {
     const ownerPrefix="arixa-business:"+result.business.id+":";
     if(window.localStorage.getItem(ownerPrefix+"arixa-unsynced")!==null)throw new Error("Sign in as the owner to sync or export pending owner changes before using Staff Login on this device.");
     for(const key of snapshotKeys)window.localStorage.removeItem(ownerPrefix+key);
    }
    setStorageScope(checkoutOnly?result.business.id+":staff:"+result.user.email:result.business.id);
    const workspaceResponse=await fetch("/api/workspace",{cache:"no-store"});const workspace=await workspaceResponse.json();if(!workspaceResponse.ok)throw new Error(workspace.error||"Could not load saved workspace.");if(!alive)return;
    const data=validateSnapshot(workspace.data) as WorkspaceSnapshotData;revision=workspace.revision;
    const pending=window.localStorage.getItem(storageKey("arixa-unsynced"));
    if(pending===null){for(const key of snapshotKeys)if(key in data)window.localStorage.setItem(storageKey(key),JSON.stringify(data[key]));}
    server=true;for(const name of changes)window.addEventListener(name,changed);
    if(pending!==null){dirty=1;if(Number(pending)!==revision){blocked=true;status("Unsynced changes conflict with a newer database revision. Export a backup before reloading; no server records were overwritten.");}else{status("Restoring unsynced changes…");void sync();}}
    else status("Connected to database");
    poll=setInterval(()=>{void (async()=>{
     if(!alive||saving||dirty||blocked||document.visibilityState==="hidden")return;
     const checkedRevision=revision;
     try {
      const response=await fetch("/api/workspace",{cache:"no-store"}),latest=await response.json();
      if(!alive)return;
      if(response.status===401||response.status===403){window.location.replace("/login");return;}
      if(!response.ok||!alive||saving||dirty||blocked||revision!==checkedRevision||latest.revision===revision)return;
      const data=validateSnapshot(latest.data);
      applying=true;
      try {for(const key of snapshotKeys)if(key in data)window.localStorage.setItem(storageKey(key),JSON.stringify(data[key]));revision=latest.revision;for(const name of changes)window.dispatchEvent(new Event(name));window.dispatchEvent(new Event("storage"));}
      finally{applying=false;}
      status("Updated from database");
     }catch{ /* A transient read failure must not overwrite the local checkout or disable saving. */ }
    })();},5000);
   }catch(error){if(alive)setConnection({mode:"error",message:error instanceof Error?error.message:"Could not load workspace. Saved data has not been changed."});}
  };
  void init().finally(finishInitialLoading);return()=>{finishInitialLoading();alive=false;window.removeEventListener("arixa-sync-retry",retry);window.removeEventListener("beforeunload",leave);window.removeEventListener(accountProfileChangedEvent,profileChanged);if(timer)clearTimeout(timer);if(poll)clearInterval(poll);for(const name of changes)window.removeEventListener(name,changed);};
 },[]);
 useEffect(()=>{if(connection.mode==="server"&&connection.checkoutOnly&&!checkoutPath(pathname))window.location.replace("/sales/quick-sale");},[connection.mode,connection.checkoutOnly,pathname]);
 if(connection.mode==="checking"||connection.mode==="error")return <main className="connection-screen"><h1>AniQ Studio</h1><p role="status">{connection.message}</p>{connection.mode==="error"&&<><button onClick={()=>window.location.reload()}>Retry connection</button><Link href="/login">Sign in</Link></>}</main>;
 if(connection.checkoutOnly&&!checkoutPath(pathname))return <main className="connection-screen">Opening Checkouts…</main>;
 return <ConnectionContext.Provider value={connection}><div className={"workspace-connection-status "+connection.mode} role="status"><span>{connection.message}</span><button onClick={downloadBackup}>Export backup</button>{connection.mode==="local"?<Link href="/login">Sign in</Link>:<><button onClick={()=>window.dispatchEvent(new Event("arixa-sync-retry"))}>Retry sync</button>{/conflict|saved first|changed this workspace|Concurrent update/i.test(connection.message)&&<button onClick={()=>{if(window.confirm("Replace this business's unsynced browser cache with the latest server version? Export a backup first. Server records will not be deleted.")){window.localStorage.removeItem(storageKey("arixa-unsynced"));window.location.reload();}}}>Use latest server version</button>}</>}</div>{receiptTransactionId&&<div className="invoice-receipt-banner"><InvoiceReceiptStatus key={receiptTransactionId} transactionId={receiptTransactionId} autoPreview onClose={()=>setReceiptTransactionId(null)}/></div>}{children}</ConnectionContext.Provider>;
}
