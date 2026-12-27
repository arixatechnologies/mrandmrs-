"use client";
/* eslint-disable @next/next/no-img-element -- validated embedded business image, also used by the PDF renderer; no remote image request. */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { invoiceDiscountLabel } from "@/lib/invoice-discount";
import { invoiceHeaderImage, receiptDate, receiptInvoiceScale, receiptLogo, receiptMoney, receiptPaymentLabel, receiptServiceDisplayName, receiptTotals, receiptTotalDisplay, type ReceiptDocument } from "@/lib/invoice-receipts";

function BillIcon({kind}:{kind:"user"|"invoice"|"calendar"|"card"|"check"|"rule"|"download"|"share"}) {
  return <svg aria-hidden="true" viewBox={kind==="card"?"0 0 26 26":kind==="rule"?"0 0 25 15":"0 0 24 24"}>
    {kind==="user"?<><circle cx="12" cy="7" r="4.7"/><path d="M2.5 22v-2a5 5 0 0 1 5-5h9a5 5 0 0 1 5 5v2z"/></>:
      kind==="invoice"?<path d="M5 3h10l5 5v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM14 3v6h6M8 12h7M8 16h7"/>:
      kind==="calendar"?<><rect x="2.5" y="5" width="19" height="16" rx="2.5"/><path d="M7 2v5m10-5v5m-5 6h.1m3.9 0h.1M8 16.5h.1m3.9 0h.1"/></>:
      kind==="card"?<><rect x="1.5" y="5" width="23" height="16" rx="2.5"/><path d="M2 10h22M6 15.5h3"/><circle cx="19" cy="15.5" r=".45"/></>:
      kind==="check"?<path d="m4 12 5 5L21 6"/>:kind==="rule"?<path d="M3 12l9-9m2 9 9-9"/>:
      kind==="download"?<path d="M12 1v13m-5-5 5 5 5-5M2 15v3a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-3"/>:
      <path d="M12 14V1M8 5l4-4 4 4M6 9H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2h-2"/>}
  </svg>;
}

export function InvoiceBillDialog({transactionId,customerLink,onClose}:{transactionId:string;customerLink?:string;onClose:()=>void}) {
  const [receipt,setReceipt]=useState<ReceiptDocument|null>(null),[phone,setPhone]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
  const dialog=useRef<HTMLElement>(null);
  const download="/api/invoices/pdf?transactionId="+encodeURIComponent(transactionId);
  const whatsappLink=receipt&&customerLink?`https://wa.me/${phone}?text=${encodeURIComponent(`Your paid bill from ${receipt.business.name} (${receipt.invoice}): ${customerLink}`)}`:undefined;
  useEffect(()=>{
    const controller=new AbortController(),previous=document.activeElement,overflow=document.body.style.overflow;
    document.body.style.overflow="hidden";dialog.current?.focus();
    void fetch(download+"&format=json",{cache:"no-store",signal:controller.signal}).then(async response=>{const result=await response.json();if(!response.ok)throw new Error(result.error||"Could not load the bill.");if(!controller.signal.aborted){setReceipt(result.document);setPhone(result.sharePhone||"");}}).catch(error=>{if(!controller.signal.aborted)setNotice(error instanceof Error?error.message:"Could not load the bill.");});
    return()=>{controller.abort();document.body.style.overflow=overflow;if(previous instanceof HTMLElement&&previous.isConnected)previous.focus();};
  },[download]);
  const share=async()=>{
    if(!receipt||busy)return;
    setBusy(true);setNotice("");
    try {
      // File sharing passes the actual PDF, not a screenshot or CSV.
      if(navigator.share&&navigator.canShare){
        const response=await fetch(download,{cache:"no-store"});
        if(!response.ok)throw new Error("Could not prepare the PDF. Please try again.");
        const file=new File([await response.blob()],receipt.invoice.replace(/[^a-zA-Z0-9_.-]/g,"-")+".pdf",{type:"application/pdf"});
        if(navigator.canShare({files:[file]})){await navigator.share({files:[file],title:`Invoice ${receipt.invoice}`});setNotice("Share request completed. Delivery is confirmed separately in WhatsApp.");return;}
      }
      if(whatsappLink){
        window.open(whatsappLink,"_blank","noopener,noreferrer");
        setNotice("Bill link ready. If WhatsApp did not open, use the link below. Review the customer's chat and tap Send.");
      }else{
        const link=document.createElement("a");link.href=download;link.download="";link.click();
        setNotice("PDF downloaded. Attach it to this customer's WhatsApp chat. This browser does not support direct file sharing.");
      }
    }catch(error){if(error instanceof Error&&error.name==="AbortError")return;setNotice(error instanceof Error?error.message:"Sharing is unavailable. Download the PDF and attach it in WhatsApp.");}
    finally{setBusy(false);}
  };
  return createPortal(<div className="invoice-bill-overlay" onClick={event=>{if(event.target===event.currentTarget)onClose();}}>
    <section ref={dialog} tabIndex={-1} className="invoice-bill-dialog" role="dialog" aria-modal="true" aria-labelledby="invoice-bill-title" onKeyDown={event=>{
      if(event.key==="Escape"){event.stopPropagation();onClose();}
      if(event.key!=="Tab")return;
      const controls=dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href]');if(!controls?.length)return;
      const first=controls[0],last=controls[controls.length-1];
      if(event.shiftKey&&(document.activeElement===first||document.activeElement===dialog.current)){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
    }}>
      <button type="button" className="invoice-bill-close" aria-label="Close bill preview" onClick={onClose}><X size={20}/></button>
      <h2 id="invoice-bill-title" className="invoice-bill-sr">Paid invoice</h2>
      {receipt?<article className="invoice-bill-card">
        <header className={"invoice-bill-brand"+(receipt.business.headerArtwork==="aniq"?" invoice-bill-artwork":"")}>{receipt.business.headerArtwork==="aniq"?<img src={invoiceHeaderImage} alt="SALON AniQ TATTOOS — Unisex-Beauty; address, phone and email"/>:<>{receiptLogo(receipt.business.logo)?<img src={receipt.business.logo} alt={receipt.business.name}/>:<h3>{receipt.business.name}</h3>}{[receipt.business.address,receipt.business.phone,receipt.business.email].filter(Boolean).map((text,i)=><p key={i}>{text}</p>)}</>}</header>
        <div className="invoice-bill-details"><section><BillIcon kind="user"/><div><span>Billed to</span><strong>{receipt.customer}</strong>{receipt.customerPhone&&<p>{receipt.customerPhone}</p>}</div></section><section className="invoice-bill-meta"><BillIcon kind="invoice"/><div><span>Invoice No.</span><strong style={{fontSize:`${3.1*receiptInvoiceScale(receipt.invoice)}em`}}>{receipt.invoice}</strong></div><BillIcon kind="calendar"/><div><span>Date</span><strong>{receiptDate(receipt.createdAt)}</strong></div></section></div>
        <div className="invoice-bill-table"><table><colgroup><col style={{width:"40.2%"}}/><col style={{width:"21%"}}/><col style={{width:"12%"}}/><col style={{width:"26.8%"}}/></colgroup><thead><tr><th>Service</th><th>Staff</th><th>Qty</th><th>Amount</th></tr></thead><tbody>{receipt.lines.map((line,i)=><tr key={i}><td>{receiptServiceDisplayName(line.name)}{line.discount&&<small className="invoice-bill-item-discount">Discount: {invoiceDiscountLabel(line.discount.value,line.discount,receiptMoney)}{line.quantity>1?" each":""}</small>}</td><td>{line.staff||"—"}</td><td>{line.quantity}</td><td>{receiptMoney(line.amount)}</td></tr>)}</tbody></table></div>
        <dl className="invoice-bill-totals">{receiptTotals(receipt).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{receiptTotalDisplay(receipt,label,value)}</dd></div>)}<div className="invoice-bill-grand-total"><dt>Total</dt><dd>{receiptMoney(receipt.total)}</dd></div></dl>
        <div className="invoice-bill-payment"><BillIcon kind="card"/><div><strong>{receiptPaymentLabel(receipt.paymentMethod)}</strong><p>{receiptDate(receipt.paidAt||receipt.createdAt,true)}</p></div><span><BillIcon kind="check"/><strong>Paid</strong></span></div>
        {(receipt.payments?.length??0)>1&&<p className="invoice-bill-extra">{receipt.payments!.map(payment=>`${payment.method}: ${receiptMoney(payment.amount)}`).join(" · ")}</p>}
        {receipt.gstNumber&&<p className="invoice-bill-extra">GST: {receipt.gstNumber}</p>}
        <div className="invoice-bill-divider" aria-hidden="true"><i/><BillIcon kind="rule"/><i/></div><p className="invoice-bill-thanks">Thank you! Visit again.</p>
        {receipt.footer.filter(Boolean).map((text,i)=><p className="invoice-bill-extra" key={i}>{text}</p>)}
        <div className="invoice-bill-actions"><a href={download} download referrerPolicy="no-referrer"><BillIcon kind="download"/><strong>Download PDF</strong></a><button type="button" disabled={busy} onClick={()=>void share()}><BillIcon kind="share"/><strong>{busy?"Preparing…":"Share"}</strong></button></div>
      </article>:<p role="status">{notice||"Loading paid bill…"}</p>}
      {receipt&&notice&&<p className="invoice-bill-notice" role="status">{notice}{whatsappLink&&<a href={whatsappLink} target="_blank" rel="noopener noreferrer">Open customer’s WhatsApp</a>}</p>}
    </section>
  </div>,document.body);
}
