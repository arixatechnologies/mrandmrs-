"use client";
import { useState } from "react";
import { InvoiceBillDialog } from "./invoice-bill-dialog";
import { InvoiceLoyaltyStamp } from "./loyalty-stamp-card";
import { InvoiceWhatsAppNotice, useInvoiceWhatsAppState } from './invoice-whatsapp-state';
import { invoiceWhatsAppStatusChanged, publicInvoiceCustomerLink } from '@/lib/invoice-whatsapp-status';

const labels:Record<string,string>={CANCELLED:"WhatsApp bill cancelled — customer opted out",PENDING:"Queued for WhatsApp",BLOCKED:"WhatsApp bill not sent",SENDING:"Submitting bill to WhatsApp",ACCEPTED:"Submitted to WhatsApp — delivery not yet confirmed",DELIVERED:"Bill delivered on WhatsApp",READ:"WhatsApp bill read",FAILED:"WhatsApp bill failed",UNKNOWN:"WhatsApp acceptance unconfirmed"};
export function InvoiceReceiptStatus({transactionId,onClose,autoPreview=false}:{transactionId:string;onClose?:()=>void;autoPreview?:boolean}) {
  const [showBill,setShowBill]=useState(autoPreview);
  const {receipt,error:readError,refresh}=useInvoiceWhatsAppState(transactionId);
  const customerLink=publicInvoiceCustomerLink(receipt?.url);
  const [error,setError]=useState(""),[busy,setBusy]=useState(false),[copied,setCopied]=useState(false);
  const retry=async()=>{if(!receipt||busy)return;if(receipt.status==='FAILED'&&!window.confirm('Send this bill again? Check WhatsApp Manager first to ensure it was not already delivered.'))return;setBusy(true);try{const response=await fetch('/api/invoice-receipts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:receipt.id})}),result=await response.json();if(!response.ok)throw new Error(result.error||'Could not submit receipt.');refresh();window.dispatchEvent(new Event(invoiceWhatsAppStatusChanged));setError('');}catch(error){setError(error instanceof Error?error.message:'Could not submit receipt.');}finally{setBusy(false);}};
  return <>
    <InvoiceLoyaltyStamp transactionId={transactionId}/>
    <section className="invoice-receipt-status" aria-label="WhatsApp bill status">
      <header><strong>{receipt?labels[receipt.status]??receipt.status:'WhatsApp bill status'}</strong>{onClose&&<button type="button" aria-label="Dismiss WhatsApp bill status" onClick={onClose}>×</button>}</header>
      <InvoiceWhatsAppNotice receipt={receipt} error={error||readError}/>
      {!receipt&&!readError&&<p role="status">No automatic WhatsApp bill has been requested for this payment. Manual sharing is available below.</p>}
      <div><button type="button" onClick={()=>setShowBill(true)}>View bill</button><button type="button" onClick={()=>setShowBill(true)}>Manual WhatsApp / PDF</button><a href={"/api/invoices/pdf?transactionId="+encodeURIComponent(transactionId)} download referrerPolicy="no-referrer">Download PDF bill</a>{customerLink&&<button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(customerLink);setCopied(true);}catch{setError('Copy is unavailable in this browser. Open Download PDF bill instead.');}}}>{copied?'Link copied':'Copy customer link'}</button>}{receipt&&['PENDING','BLOCKED','FAILED'].includes(receipt.status)&&<button type="button" disabled={busy} onClick={()=>void retry()}>{busy?'Submitting…':'Retry WhatsApp send'}</button>}<button type="button" onClick={refresh}>Refresh status</button></div>
      {customerLink&&receipt&&<small>Private customer link; expires {new Date(receipt.expiresAt).toLocaleDateString('en-GB')}. Share only with this customer.</small>}
      {showBill&&<InvoiceBillDialog key={transactionId} transactionId={transactionId} customerLink={customerLink} onClose={()=>setShowBill(false)}/>}
    </section>
  </>;
}
