"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, Check, Info } from "lucide-react";
import { WhatsAppIcon } from "./whatsapp-icon";
import { RechargeDialog } from "./sms-recharge";

const packs = [100, 500, 1000, 2000, 5000, 10000];
const money = (value: number) => `₹${Number(value.toFixed(2))}`;

export function WhatsAppRecharge() {
  const [tab, setTab] = useState("credits");
  const [details, setDetails] = useState<{ credits: number; tax: boolean } | null>(null);
  return <main className="whatsapp-recharge-page sms-recharge-page">
    <header className="sms-recharge-heading"><Link href="/settings" aria-label="Back to Settings"><ArrowLeft size={23} /></Link><h1>WhatsApp Recharge</h1></header>
    <div className="settings-reference-tabs" role="tablist" aria-label="WhatsApp recharge">
      {[['credits', 'Add Credits'], ['transactions', 'Transactions']].map(([id, label], index) => <button key={id} role="tab" id={`wa-recharge-${id}`} aria-controls={`wa-recharge-panel-${id}`} aria-selected={tab === id} tabIndex={tab === id ? 0 : -1} onClick={() => setTab(id)} onKeyDown={event => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
        event.preventDefault(); const next = event.key === "Home" ? "credits" : event.key === "End" ? "transactions" : index === 0 ? "transactions" : "credits";
        setTab(next); document.getElementById(`wa-recharge-${next}`)?.focus();
      }}>{label}</button>)}
    </div>
    <section className="whatsapp-recharge-content" id={`wa-recharge-panel-${tab}`} role="tabpanel" aria-labelledby={`wa-recharge-${tab}`}>
      {tab === "credits" ? <>
        <article className="sms-sender-information"><Info size={21} /><div><h2>WhatsApp Display Name: Not configured</h2><p>Send instant messages about invoices, appointments and reminders. Connect your WhatsApp provider and approved display name before sending notifications.</p></div></article>
        <p className="whatsapp-credit-balance">Available Credits: <b>Not connected</b></p>
        <h2 className="sms-package-heading">WhatsApp Package (Only Transactional Message)</h2>
        <div className="sms-recharge-packages">{packs.map(credits => <article className="sms-pack-option" key={credits}>
          <div className="sms-pack-body"><h3><WhatsAppIcon width={24} height={24} />WhatsApp - {credits}</h3><p className="sms-pack-price"><b>{money(credits * .25)}</b> <i>+ Taxes</i> <button aria-label={`Tax details for ${credits} WhatsApp messages`} onClick={() => setDetails({ credits, tax: true })}><Info size={17} /></button></p><p className="sms-pack-feature-heading">This includes below features</p><ul><li><Check size={21} />{credits} WhatsApp messages</li><li><Check size={21} />Unlimited Validity</li></ul></div>
          <footer><p>Total Payable: <strong>{money(credits * .295)}</strong></p><button className="sms-buy-button" aria-label={`Buy ${credits} WhatsApp messages`} onClick={() => setDetails({ credits, tax: false })}>BUY NOW</button></footer>
        </article>)}</div><p className="sms-recharge-provider-note">Reference packages from your design. Prices and validity require provider confirmation. Purchases are not connected; no payment will be taken and no credits will be added.</p>
      </> : <><div className="settings-reference-table-scroll" tabIndex={0} role="region" aria-label="WhatsApp recharge transactions"><table className="settings-reference-table"><thead><tr>{["Date", "Name", "Credits", "Invoice Reference", "Opening Balance", "Closing Balance"].map(label => <th key={label}>{label}</th>)}</tr></thead><tbody><tr><td colSpan={6}>No WhatsApp recharge records available.</td></tr></tbody></table></div><p className="sms-recharge-provider-note">A WhatsApp provider is not connected. Salon sales invoices are not WhatsApp recharge transactions.</p></>}
    </section>
    {details && <RechargeDialog title={details.tax ? "WhatsApp package tax details" : "WhatsApp recharge unavailable"} onClose={() => setDetails(null)}><h3>WhatsApp - {details.credits}</h3><dl className="sms-pack-breakdown"><div><dt>Package price</dt><dd>{money(details.credits * .25)}</dd></div><div><dt>Tax (18%, reference estimate)</dt><dd>{money(details.credits * .045)}</dd></div><div><dt>Total payable</dt><dd>{money(details.credits * .295)}</dd></div></dl><p className="sms-dialog-note">No payment gateway or WhatsApp provider is connected. No charge was made and no credits were added.</p></RechargeDialog>}
  </main>;
}
