"use client";

import { useEffect, useState } from 'react';
import { AlertTriangle, ChevronDown, RefreshCw } from 'lucide-react';
import { invoiceWhatsAppStatusChanged } from '@/lib/invoice-whatsapp-status';
import type { WhatsAppBillingHealth } from '@/services/whatsapp-health';
import { InvoiceBillDialog } from './invoice-bill-dialog';

export function WhatsAppBillingMonitor({enabled}:{enabled:boolean}) {
  const [health,setHealth] = useState<WhatsAppBillingHealth|null>(null);
  const [unavailable,setUnavailable] = useState(false);
  const [busy,setBusy] = useState(false);
  const [refresh,setRefresh] = useState(0);
  const [expanded,setExpanded] = useState(false);
  const [invoice,setInvoice] = useState<string|null>(null);
  useEffect(()=>{
    if (!enabled) return;
    let alive=true,reading=false;
    const controller=new AbortController();
    const read=async()=>{
      if (!alive || reading || document.visibilityState==='hidden') return;
      reading=true;setBusy(true);
      try {
        const response=await fetch('/api/whatsapp/health',{cache:'no-store',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(20000)])});
        if (!alive) return;
        if (response.status===401 || response.status===403) {setHealth(null);setUnavailable(false);return;}
        if (!response.ok) throw new Error('Status unavailable');
        const result=await response.json();
        if(alive){setHealth(result);setUnavailable(false);}
      } catch {if(alive)setUnavailable(true);}
      finally {reading=false;if(alive)setBusy(false);}
    };
    const visible=()=>{if(document.visibilityState!=='hidden')void read();};
    const timer=setInterval(()=>void read(),60000);
    window.addEventListener(invoiceWhatsAppStatusChanged,visible);
    window.addEventListener('focus',visible);
    document.addEventListener('visibilitychange',visible);
    void read();
    return()=>{alive=false;controller.abort();clearInterval(timer);window.removeEventListener(invoiceWhatsAppStatusChanged,visible);window.removeEventListener('focus',visible);document.removeEventListener('visibilitychange',visible);};
  },[enabled,refresh]);
  if(!enabled || !unavailable && (!health || health.state==='ready'))return null;
  const warning=unavailable || health?.state!=='off';
  return <section className={'whatsapp-billing-monitor'+(warning?' is-warning':'')} aria-label="WhatsApp billing connection">
    <div className="whatsapp-billing-monitor-summary" role={warning?'alert':'status'}>
      <AlertTriangle size={18} aria-hidden="true"/>
      <div><strong>{unavailable?'Could not check automatic WhatsApp sending':health?.title}</strong><p>{unavailable?'Refresh the status. If this persists, contact your developer. Check delivery before sharing a bill manually.':health?.message}</p></div>
      {!!health?.issues.length&&<button type="button" aria-expanded={expanded} onClick={()=>setExpanded(value=>!value)}>Review bills <ChevronDown size={15}/></button>}
      <button type="button" disabled={busy} onClick={()=>setRefresh(value=>value+1)}><RefreshCw size={15} className={busy?'is-checking':''}/>{busy?'Checking…':'Check again'}</button>
    </div>
    {expanded&&!!health?.issues.length&&<ul>{health.issues.map(row=><li key={row.transactionId}><span>{row.invoice} <small>{row.status==='ACCEPTED'?'Delivery unconfirmed':row.status.replaceAll('_',' ')}</small></span><button type="button" onClick={()=>setInvoice(row.transactionId)}>View / send manually</button></li>)}</ul>}
    {invoice&&<InvoiceBillDialog key={invoice} transactionId={invoice} onClose={()=>setInvoice(null)}/>}
  </section>;
}
