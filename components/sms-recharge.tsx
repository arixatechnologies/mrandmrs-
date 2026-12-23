"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Check, Info, Send, X } from "lucide-react";

// Reference prices supplied in the design. No provider or payment is connected;
// these are informational and must not create receipts or increase any balance.
const referenceSmsPacks = [
  { sms: 1000, price: 200, tax: 36, total: 236 },
  { sms: 2000, price: 400, tax: 72, total: 472 },
  { sms: 5000, price: 1000, tax: 180, total: 1180 },
  { sms: 10000, price: 2000, tax: 360, total: 2360 },
] as const;
type SmsPack = (typeof referenceSmsPacks)[number];
type SmsType = "transactional" | "promotional";
type RechargeDialogState = { kind: "purchase" | "tax"; pack: SmsPack } | { kind: "history" } | null;

export function SmsRecharge({ backHref = "/campaigns/sms" }: { backHref?: string }) {
  const [type, setType] = useState<SmsType>("transactional");
  const [dialog, setDialog] = useState<RechargeDialogState>(null);
  const transactional = type === "transactional";
  return <main className="sms-recharge-page">
    <header className="sms-recharge-heading"><Link href={backHref} aria-label={backHref === "/settings" ? "Back to Settings" : "Back to SMS"}><ArrowLeft size={23} /></Link><h1>SMS Recharge</h1></header>
    <div className="sms-recharge-layout"><div className="sms-recharge-main">
    <div className="sms-recharge-subheading"><span>Add credits</span></div>
    <div className="sms-recharge-content">
      <div className="sms-recharge-toolbar">
        <div className="sms-type-switch" role="tablist" aria-label="SMS credit type">{(["transactional", "promotional"] as const).map((value, index) => <button key={value} id={`sms-tab-${value}`} role="tab" type="button" aria-selected={type === value} aria-controls={`sms-panel-${value}`} tabIndex={type === value ? 0 : -1} onClick={() => setType(value)} onKeyDown={event => {
          if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
          event.preventDefault();
          const next = event.key === "Home" ? "transactional" : event.key === "End" ? "promotional" : index === 0 ? "promotional" : "transactional";
          setType(next); document.getElementById(`sms-tab-${next}`)?.focus();
        }}>{value === "transactional" ? "Transactional SMS" : "Promotional SMS"}</button>)}</div>
        <div className="sms-credit-tools"><span>{transactional ? "Transaction SMS:" : "Promotional SMS:"} <b>Not connected</b></span><button type="button" onClick={() => setDialog({ kind: "history" })}>{transactional ? "Transaction" : "Promotional"} credit history</button></div>
      </div>
      <section id="sms-panel-transactional" role="tabpanel" aria-labelledby="sms-tab-transactional" hidden={!transactional} tabIndex={0}>
        <article className="sms-sender-information"><Info size={21} /><div><h2>Transaction Sender ID : Not configured</h2><p>Send messages to your customers about invoices, appointments and reminders. Connect an SMS provider and an approved sender ID before sending notifications.</p></div></article>
        <h2 className="sms-package-heading">SMS Package for Transactional Messages</h2>
        {transactional&&<SmsPackages type="transactional" onDetails={setDialog}/>}
        <p className="sms-recharge-provider-note">Reference packages from your design. SMS balances, validity and purchases require a connected provider; no payment will be taken here.</p>
      </section>
      <section id="sms-panel-promotional" role="tabpanel" aria-labelledby="sms-tab-promotional" hidden={transactional} tabIndex={0}>
        <article className="sms-sender-information"><Info size={21} /><div><h2>Promotional Sender ID : Not configured</h2><p>Send promotional SMS to your customers about latest offers, discounts, birthday and anniversary wishes. An approved promotional sender ID and SMS provider must be connected before sending.</p></div></article>
        <h2 className="sms-package-heading">SMS Package for Promotional Messages</h2>
        {!transactional&&<SmsPackages type="promotional" onDetails={setDialog}/>}
        <p className="sms-recharge-provider-note">Promotional reference packages from your design. Unlimited validity, rates and credit balances must be confirmed by your connected provider; purchases are not enabled and no payment will be taken here.</p>
      </section>
    </div></div></div>
    {dialog && <RechargeDialog title={dialog.kind === "history" ? `${transactional ? "Transaction" : "Promotional"} credit history` : dialog.kind === "tax" ? "SMS package tax details" : "SMS recharge unavailable"} onClose={() => setDialog(null)}>
      {dialog.kind === "history" ? <><p className="sms-dialog-note">SMS credit history is unavailable until a provider is connected. Salon checkout invoices are not SMS recharge receipts.</p><div className="sms-history-scroll"><table><thead><tr><th>Date</th><th>Reference</th><th>Credits</th><th>Amount</th><th>Status</th></tr></thead><tbody><tr><td colSpan={5}>No SMS recharge records available.</td></tr></tbody></table></div></> : <>
        <h3>Get {dialog.pack.sms} {transactional?"Transaction":"Promotional"} SMS</h3>
        <dl className="sms-pack-breakdown"><div><dt>Package price</dt><dd>₹{dialog.pack.price}</dd></div><div><dt>Tax (18%, reference estimate)</dt><dd>₹{dialog.pack.tax}</dd></div><div><dt>Total payable</dt><dd>₹{dialog.pack.total}</dd></div></dl>
        <p className="sms-dialog-note">{dialog.kind === "purchase" ? "SMS recharge is not connected to a payment gateway or SMS provider. No charge was made and no credits were added." : "These are the reference totals shown in your design, not a tax invoice or a payment request. No provider is connected."}</p>
      </>}
    </RechargeDialog>}
  </main>;
}

function SmsPackages({type,onDetails}:{type:SmsType;onDetails:(value:RechargeDialogState)=>void}) {
  return <div className="sms-recharge-packages">{referenceSmsPacks.map(pack=><article className="sms-pack-option" key={pack.sms}>
    <div className="sms-pack-body"><h3><Send size={26}/>Get {pack.sms} SMS</h3><p className="sms-pack-price"><b>₹{pack.price}</b> <i>+ Taxes</i> <button type="button" aria-label={`Tax details for ${pack.sms} SMS`} onClick={()=>onDetails({kind:"tax",pack})}><Info size={17}/></button></p><p className="sms-pack-feature-heading">This includes below features</p><ul><li><Check size={21}/>{pack.sms} {type==="transactional"?"Transaction":"Promotional"} SMS</li><li><Check size={21}/>Unlimited Validity</li></ul></div>
    <footer><p>Total Payable: <strong>₹{pack.total}</strong></p><button type="button" className="sms-buy-button" aria-label={`Buy ${pack.sms} ${type} SMS`} onClick={()=>onDetails({kind:"purchase",pack})}>BUY NOW</button></footer>
  </article>)}</div>;
}

export function RechargeDialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement;
    element?.showModal();
    return () => { element?.close(); if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  }, []);
  return <dialog ref={dialog} className="sms-recharge-dialog" aria-labelledby="sms-recharge-dialog-heading" onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="sms-dialog-surface"><header><h2 id="sms-recharge-dialog-heading">{title}</h2><button type="button" aria-label="Close details" onClick={onClose}><X size={22} /></button></header><div className="sms-dialog-content">{children}</div><footer><button type="button" onClick={onClose}>Close</button></footer></div>
  </dialog>;
}
