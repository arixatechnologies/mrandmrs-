"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { paymentMethods, type PaymentMethod } from "@/lib/transactions";
import { formatINR } from "@/lib/money";
import { useWorkspaceData } from "@/lib/workspace-store";
import { posSettings, paymentMethodLabel } from "@/lib/operational-settings";
import { customerInvoicePreference, receiptPhone } from "@/lib/invoice-receipts";

export function CheckoutPaymentDialog({ total, customer, customerPhone, receiptConsent, onClose, onConfirm, collectCashier = false }: { total: number; customer: string; customerPhone?:string; receiptConsent?:boolean; onClose: () => void; collectCashier?: boolean; onConfirm: (payment: { method: PaymentMethod; paid: number; cashierId?: number; cashierName?: string; whatsappReceiptConsent?:boolean }) => boolean }) {
  const [configuration] = useWorkspaceData("operationalSettings"), [staff] = useWorkspaceData("staff");
  const [clients,setClients]=useWorkspaceData("clients");
  const phone=customerPhone?receiptPhone(customerPhone):null;
  const savedCustomer=phone?clients.find(client=>receiptPhone(client.phone)===phone):undefined;
  const hasClient=Boolean(savedCustomer&&customer.trim());
  const settings = posSettings(configuration), configured = configuration.some(row => row.id === "pos");
  const availableMethods = (configured ? settings.methods : paymentMethods) as PaymentMethod[];
  const [chosenMethod, setMethod] = useState<PaymentMethod>(settings.defaultMethod as PaymentMethod);
  const method = availableMethods.includes(chosenMethod) ? chosenMethod : settings.defaultMethod as PaymentMethod;
  const [cashierId, setCashierId] = useState("");
  const [paid, setPaid] = useState(total.toFixed(2));
  // Use the saved opt-in on every visit; never infer invoice consent from marketing.
  const [receiptChoice,setReceiptChoice]=useState<boolean|null>(null);
  const sendReceipt=receiptChoice??customerInvoicePreference(clients,customerPhone)??receiptConsent??false;
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    form.current?.querySelector<HTMLInputElement>("input")?.focus();
    return () => { document.body.style.overflow = previousOverflow; if (previousFocus instanceof HTMLElement) previousFocus.focus(); };
  }, []);
  const remaining = Math.max(0, total - (Number(paid) || 0));
  return <div className="sale-overlay transaction-payment-overlay" role="presentation" onClick={onClose}><form ref={form} className="transaction-payment-dialog" role="dialog" aria-modal="true" aria-labelledby="transaction-payment-title" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => {
      if (event.key === "Escape") { event.stopPropagation(); onClose(); }
      if (event.key !== "Tab") return;
      const controls = form.current?.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), select:not(:disabled)");
      if (!controls?.length) return;
      const first = controls[0]; const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }} onSubmit={(event) => {
      event.preventDefault();
      if(!hasClient)return;
      const cashier=staff.find(member=>String(member.id)===cashierId);
      const recorded=onConfirm({method,paid:Number(paid),...(phone?{whatsappReceiptConsent:sendReceipt}:{}),...(collectCashier&&settings.cashierEnabled?{cashierId:cashier?.id,cashierName:cashier?.name}:{})});
      if(!recorded)return;
      // Both changes join the same debounced workspace save. Failed payments and
      // cancelled dialogs never change the client's saved permission.
      if(savedCustomer&&receiptChoice!==null&&savedCustomer.invoiceWhatsAppNotification!==sendReceipt){
        setClients(current=>current.map(client=>client.id===savedCustomer.id?{...client,invoiceWhatsAppNotification:sendReceipt}:client));
      }
    }}>
    <header><h2 id="transaction-payment-title">Confirm payment</h2><button type="button" aria-label="Close payment" onClick={onClose}><X size={21} /></button></header>
    <div><p>{customer || "Walk-in sale"}</p><section className="transaction-amount-due"><span>Amount due</span><strong>{formatINR(total)}</strong></section><label>Payment method<select value={method} onChange={(event) => setMethod(event.target.value as PaymentMethod)}>{availableMethods.map((entry) => <option key={entry} value={entry}>{paymentMethodLabel(entry)}</option>)}</select></label>{collectCashier&&settings.cashierEnabled&&<label>Cashier<select name="checkout-cashier" required value={cashierId} onChange={event=>setCashierId(event.target.value)}><option value="">Select cashier</option>{staff.filter(member=>member.active&&settings.cashierIds.includes(member.id)).map(member=><option value={member.id} key={member.id}>{member.name}</option>)}</select></label>}<label>Amount received<input name="amount-received" type="number" inputMode="decimal" min="0" max={total.toFixed(2)} step="0.01" required value={paid} onChange={(event) => setPaid(event.target.value)} /></label><p className="transaction-outstanding">Outstanding <b>{formatINR(remaining)}</b></p></div>
    {phone?<section className="checkout-receipt-consent"><label><input type="checkbox" name="whatsapp-receipt-consent" checked={sendReceipt} onChange={event=>setReceiptChoice(event.target.checked)}/><span>{savedCustomer?"Automatically send paid PDF bills via WhatsApp to ":"Send PDF bill via WhatsApp to "}{customerPhone}</span></label><small>{savedCustomer?"Enable once with the customer’s permission; it is remembered for future visits. Uncheck to stop automatic bills. ":"Select only with the customer’s permission. "}The bill sends after full payment is saved, provided WhatsApp invoice notifications and Meta are connected.</small></section>:<section className="checkout-receipt-consent"><small>Select a customer with a valid WhatsApp number to send their bill automatically.</small></section>}
    {!hasClient&&<p role="alert">Add or select a client before recording payment.</p>}
    <footer><button type="button" onClick={onClose}>Cancel</button><button type="submit" className="ops-primary" disabled={!hasClient}>{remaining > 0 ? "Record payment" : "Mark as paid"}</button></footer>
  </form></div>;
}
