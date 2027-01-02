"use client";
import { staffAssignmentLabel } from "@/lib/staff-allocation";
import { FormattedDateInput } from "./formatted-date-input";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, UserRound, List, UsersRound, Clock3, Star, IndianRupee, CreditCard, BadgeCheck, X, ChevronLeft, ChevronRight, Search, Eye, ArrowLeft, Download, Printer } from "lucide-react";
import { recordOutstandingPayment, useTransactionLoadError, useTransactions } from "@/lib/transaction-store";
import { CheckoutPaymentDialog } from "@/components/checkout-payment-dialog";
import { filterTransactions, indiaDate, paymentMethods, transactionWindow, type Transaction, type TransactionRange } from "@/lib/transactions";
import { formatINR } from "@/lib/money";
import { paymentMethodLabel, validPaymentMethod } from "@/lib/operational-settings";
import { useToday } from "@/lib/workspace-store";
import { DateRangeOptions } from "./date-range-options";
import { moveDateRange } from "@/lib/date-range";
import { InvoiceReceiptStatus } from "./invoice-receipt-status";
import { InvoiceLoyaltyStamp } from './loyalty-stamp-card';
import { OverlayPanel } from './overlay-panel';
import { Award } from 'lucide-react';
import { downloadSpreadsheet } from "@/lib/spreadsheet";

function displayDate(iso: string, time = false) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", ...(time ? { hour: "2-digit", minute: "2-digit", hour12: true } as const : { day: "2-digit", month: "short", year: "numeric" } as const) }).format(new Date(iso));
}
function downloadInvoice(record: Transaction) {
  const rows: (string | number)[][] = [["Invoice", record.invoice], ["Date", displayDate(record.createdAt)], ["Client", record.customer?.name ?? "Walk-in"], ["Item", "Quantity", "Unit price", "Amount", "Assigned staff", "Item discount per unit"], ...record.lines.map((line) => [line.name, line.quantity, line.price, line.price * line.quantity, staffAssignmentLabel(line,record.staff), (line.unitPrice??line.price)-line.price]), ["Subtotal", record.subtotal], ["Discount", record.discount], ["Tax", record.tax], ["Tips", record.tips], ["Charges", record.charges], ["Round off", record.roundOff??0], ["Total", record.total], ["Paid", record.paid], ["Outstanding", record.outstanding], ["Payment method", paymentMethodLabel(record.method)], ["Cashier", record.cashierName??""], ["GST number", record.gstNumber??""], ...(record.invoiceFooter??[]).map((text,i)=>["Invoice footer "+(i+1),text])];
  downloadSpreadsheet(`${record.invoice.replaceAll("/", "-")}.xlsx`, rows);
}

export function TransactionsWorkspace({ onClose }: { onClose?: () => void }) {
  const router = useRouter();
  const records = useTransactions();
  const today=useToday();
  const loadError = useTransactionLoadError();
  const [range, setRange] = useState<TransactionRange>("today");
  const [anchor, setAnchor] = useState("");
  const [end, setEnd] = useState("");
  const [method, setMethod] = useState("all");
  const [paymentStatus, setPaymentStatus] = useState("all");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Transaction | null>(null);
  const [settling, setSettling] = useState<Transaction | null>(null);
  const [loyaltyBill,setLoyaltyBill]=useState<Transaction|null>(null);
  const [notice, setNotice] = useState("");
  const dialog = useRef<HTMLElement>(null);
  const close = () => onClose ? onClose() : router.push("/sales/quick-sale");
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement;
    document.body.style.overflow = "hidden";
    dialog.current?.focus();
    const timer = window.setTimeout(() => {
      const today = indiaDate(new Date().toISOString()); setAnchor(today); setEnd(today);
      const params=new URLSearchParams(window.location.search);const invoice=params.get("invoice");if(invoice){setQuery(invoice);setRange("all");}
      const requestedMethod = params.get("method");
      if (requestedMethod && validPaymentMethod(requestedMethod)) setMethod(requestedMethod!);
    }, 0);
    return () => { window.clearTimeout(timer); document.body.style.overflow = previousOverflow; if (previousFocus instanceof HTMLElement) previousFocus.focus(); };
  }, []);
  const windowDates = transactionWindow(range, anchor, end);
  const invalidDates = range === "custom" && Boolean(anchor && end && end < anchor);
  const listed = useMemo(() => anchor && !invalidDates ? filterTransactions(records, { query, method, paymentStatus, from: windowDates?.from, to: windowDates?.to }) : [], [records, anchor, invalidDates, query, method, paymentStatus, windowDates?.from, windowDates?.to]);
  const step = (direction: number) => {
    if (!anchor) return;
    if(invalidDates)return;
    const next=moveDateRange(range,anchor,end,direction);setRange(next.range);setAnchor(next.date);setEnd(next.end);
  };
  const columns = [{ label: "Date", icon: CalendarDays }, { label: "Client", icon: UserRound }, { label: "Type", icon: List }, { label: "Staff", icon: UsersRound }, { label: "Invoice Time", icon: Clock3 }, { label: "Invoice", icon: Star }, { label: "Amount", icon: IndianRupee }, { label: "Paid" }, { label: "Outstanding" }, { label: "Payments", icon: CreditCard }, { label: "Status", icon: BadgeCheck }, { label: "Action" }];

  return <div className="transactions-overlay"><section ref={dialog} tabIndex={-1} className="transactions-sheet" role="dialog" aria-modal="true" aria-labelledby="transactions-title" onKeyDown={(event) => {
    if (event.key === "Escape") { event.preventDefault(); if (selected) setSelected(null); else close(); }
    if (event.key !== "Tab") return;
    const controls = dialog.current?.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled)');
    if (!controls?.length) return;
    const first = controls[0]; const last = controls[controls.length - 1];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }}>
    <header className="transactions-heading"><h1 id="transactions-title">Transactions</h1><button type="button" aria-label="Close transactions" onClick={close}><X size={21} /></button></header>
    {selected ? <article className="transaction-invoice"><nav><button onClick={() => setSelected(null)}><ArrowLeft size={17} />Back to transactions</button>{selected.paymentStatus==="Paid"?<a className="transaction-download-pdf" href={"/api/invoices/pdf?transactionId="+encodeURIComponent(selected.id)} download><Download size={17}/>Download PDF</a>:<button onClick={()=>downloadInvoice(selected)}><Download size={17}/>Download invoice</button>}<button onClick={() => window.print()}><Printer size={17} />Print</button></nav><header><div><h2>Arixa Technologies</h2><p>{selected.invoice}</p></div><div><p>{displayDate(selected.createdAt)} · {displayDate(selected.createdAt, true)}</p><span className={`transaction-payment-badge ${selected.paymentStatus.toLowerCase()}`}>{selected.paymentStatus}</span></div></header><section><p><b>Client:</b> {selected.customer?.name ?? "Walk-in"}{selected.customer?.phone && ` · ${selected.customer.phone}`}</p><p><b>Payment method:</b> {paymentMethodLabel(selected.method)}</p>{selected.cashierName&&<p><b>Cashier:</b> {selected.cashierName}</p>}{selected.gstNumber&&<p><b>GST number:</b> {selected.gstNumber}</p>}<p><b>Checkout:</b> {selected.checkoutType}</p></section><div className="transaction-invoice-lines"><table><thead><tr><th>Item</th><th>Qty</th><th>Price</th><th>Amount</th></tr></thead><tbody>{selected.lines.map((line, index) => <tr key={`${line.id}-${index}`}><td>{line.name}{<small>Staff: {staffAssignmentLabel(line,selected.staff)}</small>}{line.unitPrice!==undefined&&line.unitPrice>line.price&&<small>Item discount: {formatINR((line.unitPrice-line.price)*line.quantity)}</small>}{line.prepaid && <small>Prepaid credit {formatINR(line.prepaid.credit)} · Bonus {formatINR(line.prepaid.bonus)}</small>}</td><td>{line.quantity}</td><td>{formatINR(line.price)}</td><td>{formatINR(line.price * line.quantity)}</td></tr>)}</tbody></table></div><dl>{[["Subtotal", selected.subtotal], ["Discount", selected.discount], ["Tax", selected.tax], ["Tips", selected.tips], ["Charges", selected.charges], ["Round off", selected.roundOff??0], ["Total", selected.total], ["Paid", selected.paid], ["Outstanding", selected.outstanding]].map(([label, amount]) => <div key={label}><dt>{label}</dt><dd>{formatINR(Number(amount))}</dd></div>)}</dl>{selected.note && <p className="transaction-invoice-note"><b>Sale note:</b> {selected.note}</p>}{!!selected.invoiceFooter?.some(Boolean)&&<footer className="transaction-invoice-footer">{selected.invoiceFooter.map((text,index)=><p key={index}>{text}</p>)}</footer>}</article> : <>
    <div className="transactions-controls">{loadError && <p role="alert" className="transactions-error">{loadError}</p>}<div className="transactions-filters">
      <select aria-label="Transaction date range" value={range} onChange={(event) => {setRange(event.target.value as TransactionRange);if(event.target.value!=="custom")setAnchor(today);}}><DateRangeOptions today={today} value={range}/></select>
      <div className="transactions-date"><button aria-label="Previous period" disabled={range === "all"} onClick={() => step(-1)}><ChevronLeft size={19} /></button><button className="transactions-today" onClick={() => { setRange("today"); setAnchor(indiaDate(new Date().toISOString())); }}>Today</button><FormattedDateInput aria-label={range === "custom" ? "Start date" : "Transaction date"}  value={anchor} onChange={(event) => { if (event.target.value) { setAnchor(event.target.value); if (range !== "custom") setRange("today"); } }} /><button aria-label="Next period" disabled={range === "all"} onClick={() => step(1)}><ChevronRight size={19} /></button></div>
      {range === "custom" && <FormattedDateInput  aria-label="End date" value={end} min={anchor} onChange={(event) => setEnd(event.target.value)} />}
      <select aria-label="Payment method filter" value={method} onChange={(event) => setMethod(event.target.value)}><option value="all">All Payment Methods</option>{[...new Set([...paymentMethods,...records.flatMap(record=>record.payments.map(payment=>payment.method))])].map((entry) => <option key={entry} value={entry}>{paymentMethodLabel(entry)}</option>)}</select>
      <select aria-label="Payment status filter" value={paymentStatus} onChange={(event) => setPaymentStatus(event.target.value)}><option value="all">All Payment Status</option><option>Paid</option><option>Partial</option><option>Unpaid</option></select>
    </div><label className="transactions-search"><Search size={19} /><input aria-label="Search transactions" placeholder="Invoice, Name, Phone..." value={query} onChange={(event) => setQuery(event.target.value)} /></label>{invalidDates && <p role="alert" className="transactions-error">End date must be on or after the start date.</p>}</div>
    <div className="transactions-table-scroll"><table className="transactions-table"><thead><tr>{columns.map(({ label, icon: Icon }) => <th key={label}><span>{Icon && <Icon size={15} />}{label}</span></th>)}</tr></thead><tbody>{listed.length ? listed.map((record) => <tr key={record.id}>
      <td>{displayDate(record.createdAt)}</td><td><b>{record.customer?.name ?? "Walk-in"}</b></td><td>Walk-in</td><td>{record.staff}</td><td>{displayDate(record.createdAt, true)}</td>
      <td><a className="transaction-invoice-link" href={"/api/invoices/pdf?preview=1&transactionId="+encodeURIComponent(record.id)} target="_blank" rel="noopener noreferrer" title={`Preview ${record.invoice}`}>{record.invoice}</a></td>
      <td>{formatINR(record.total)}</td><td>{formatINR(record.paid)}</td><td>{record.outstanding ? formatINR(record.outstanding) : "—"}</td>
      <td><span className={`transaction-payment-badge ${record.paymentStatus.toLowerCase()}`} title={record.method}>{record.paymentStatus.toUpperCase()}</span></td><td><span className={`transaction-status ${record.status.toLowerCase()}`}>{record.status}</span></td>
      <td>{record.outstanding > 0 && <button className="transaction-view" aria-label={`Collect payment for ${record.invoice}`} onClick={() => setSettling(record)}><CreditCard size={17} /></button>}
        <a className="transaction-view" aria-label={`View invoice ${record.invoice}`} href={"/api/invoices/pdf?preview=1&transactionId="+encodeURIComponent(record.id)} target="_blank" rel="noopener noreferrer"><Eye size={17} /></a>
        {record.paymentStatus==='Paid'&&record.customer&&<button type="button" className="transaction-view" aria-label={`Loyalty for ${record.invoice}`} title="Customer loyalty stamp" onClick={()=>setLoyaltyBill(record)}><Award size={17}/></button>}
      </td>
    </tr>) : <tr><td className="transactions-empty" colSpan={12}>No data found!</td></tr>}</tbody></table></div>
    </>}
    {selected?.customer?.phone&&selected.paymentStatus==="Paid"&&<InvoiceReceiptStatus key={selected.id} transactionId={selected.id}/>}
    {loyaltyBill&&<div onKeyDown={event=>event.stopPropagation()}><OverlayPanel title="Customer loyalty" className="invoice-loyalty-dialog" onClose={()=>setLoyaltyBill(null)}><p className="invoice-loyalty-reference">Invoice {loyaltyBill.invoice}</p><InvoiceLoyaltyStamp key={loyaltyBill.id} transactionId={loyaltyBill.id}/></OverlayPanel></div>}
    {settling && <CheckoutPaymentDialog total={settling.outstanding} customer={settling.customer?.name ?? "Walk-in sale"} customerPhone={settling.customer?.phone} receiptConsent={settling.whatsappReceiptConsent} onClose={() => setSettling(null)} onConfirm={(payment) => {
      try { const updated = recordOutstandingPayment(settling.id, payment); if (selected?.id === updated.id) setSelected(updated); setSettling(null); setNotice("Payment recorded successfully."); return true; }
      catch (error) { setNotice(error instanceof Error ? error.message : "Could not record payment. Please try again."); return false; }
    }} />}
    {notice && <div className="sale-toast" role="status">{notice}<button aria-label="Dismiss message" onClick={() => setNotice("")}>×</button></div>}
  </section></div>;
}
