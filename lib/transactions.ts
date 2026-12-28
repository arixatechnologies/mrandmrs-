import type { CheckoutDraft } from "./checkout-drafts";
import { validateStaffTips } from "./staff-tips";
import { formatInvoiceNumber } from "./invoice-number";
import { validateInvoiceDiscount } from "./invoice-discount";
import { validateMembership } from "./memberships";
import { validatePrepaid } from "./prepaid";
import { validateGiftCardLines } from "./gift-cards";
import { validateCartAdjustments } from "./cart-items";
import { validPaymentMethod } from "./operational-settings";

export const paymentMethods = ["Cash", "UPI", "Card", "Bank Transfer", "Prepaid"] as const;
export type PaymentMethod = (typeof paymentMethods)[number] | `custom:${string}`;
export type Transaction = Omit<CheckoutDraft, "id" | "createdAt"> & {
  id: string;
  createdAt: string;
  invoice: string;
  idempotencyKey: string;
  method: PaymentMethod;
  paid: number;
  outstanding: number;
  paymentStatus: "Paid" | "Partial" | "Unpaid";
  status: "Completed" | "Pending";
  staff: string;
  payments: { method: PaymentMethod; amount: number; recordedAt: string }[];
  whatsappReceiptConsent?: boolean;
};
export type TransactionInput = Omit<CheckoutDraft, "id" | "createdAt"> & { idempotencyKey: string; method: PaymentMethod; paid: number; staff?: string; saleDate?: string; whatsappReceiptConsent?:boolean };
const money = (amount: number) => Math.round((amount + Number.EPSILON) * 100) / 100;
export const roundFinancialPayment=money;

export function createTransaction(input: TransactionInput, sequence: number, now = new Date()): Transaction {
  validateStaffTips(input.tips, input.staffTips);
  if(input.whatsappReceiptConsent!==undefined&&typeof input.whatsappReceiptConsent!=="boolean")throw new Error("Invalid WhatsApp receipt consent.");
  input.lines.forEach(validateCartAdjustments);
  input.lines.forEach(line=>{if(line.membership!==undefined){validateMembership(line.membership);if(!line.id.startsWith("membership-"))throw new Error("Invalid membership invoice item.");}});
  validateGiftCardLines(input.lines);
  if (!input.lines.length || input.lines.some((line) => !Number.isFinite(line.price) || line.price < 0 || !Number.isSafeInteger(line.quantity) || line.quantity < 1)) throw new Error("Add valid items before recording payment.");
  for(const line of input.lines){if(line.taxRate!==undefined&&(!Number.isFinite(line.taxRate)||line.taxRate<0||line.taxRate>100))throw new Error("Invalid tax rate.");if(line.consumption&&(!Array.isArray(line.consumption)||line.consumption.some(rule=>!Number.isSafeInteger(rule.productId)||rule.productId<1||!Number.isFinite(rule.quantity)||rule.quantity<=0)))throw new Error("Invalid stock consumption details.");if(line.prepaid){const result=validatePrepaid({...line.prepaid,amount:String(line.prepaid.amount),bonus:String(line.prepaid.bonus)});if(!result.details||result.details.credit!==line.prepaid.credit||result.details.amount!==line.price)throw new Error("Invalid prepaid credit details.");}}
  if (![input.discount, input.tips, input.charges, input.tax, input.total, input.paid].every((value) => Number.isFinite(value) && value >= 0)) throw new Error("Enter valid payment amounts.");
  if (!validPaymentMethod(input.method)) throw new Error("Choose a payment method.");
  const subtotal = money(input.lines.reduce((sum, line) => sum + line.price * line.quantity, 0));
  if (input.discount > subtotal) throw new Error("Discount cannot exceed the subtotal.");
  validateInvoiceDiscount(input.invoiceDiscount,subtotal,input.discount);
  const baseTotal = money(subtotal - input.discount + input.tips + input.charges + input.tax);
  const adjustment = input.roundOff ?? 0;
  if (!Number.isFinite(adjustment) || adjustment !== 0 && (Math.abs(adjustment) > .5 || Math.abs(adjustment - money(Math.round(baseTotal) - baseTotal)) > .00001)) throw new Error("Round-off must adjust the total to the nearest whole rupee.");
  if (input.invoiceFooter !== undefined && (!Array.isArray(input.invoiceFooter) || input.invoiceFooter.length > 2 || input.invoiceFooter.some((value, i) => typeof value !== "string" || value.length > (i === 0 ? 1000 : 200)))) throw new Error("Invalid invoice footer.");
  if (input.cashierId !== undefined && (!Number.isSafeInteger(input.cashierId) || input.cashierId < 1 || !input.cashierName?.trim())) throw new Error("Choose a valid cashier.");
  if (input.gstNumber !== undefined && input.gstNumber !== "" && !/^[A-Z0-9]{15}$/.test(input.gstNumber)) throw new Error("Invalid GST number.");
  const total = money(baseTotal + adjustment);
  const paid = money(input.paid);
  if (money(input.total) !== total || paid > total) throw new Error("Payment does not match the invoice total.");
  const outstanding = money(total - paid);
  const issuedAt=input.saleDate&&input.saleDate!==indiaDate(now.toISOString())?new Date(input.saleDate+"T12:00:00+05:30"):now;
  if(input.saleDate&&(!/^\d{4}-\d{2}-\d{2}$/.test(input.saleDate)||Number.isNaN(issuedAt.getTime())||indiaDate(issuedAt.toISOString())!==input.saleDate))throw new Error("Choose a valid sale date.");
  const invoiceDay = indiaDate(issuedAt.toISOString());
  return { ...input, subtotal, total, paid, outstanding, id: input.idempotencyKey, createdAt: issuedAt.toISOString(), invoice: formatInvoiceNumber(invoiceDay, sequence), staff: input.staff || "—", payments: paid > 0 ? [{ method: input.method, amount: paid, recordedAt: now.toISOString() }] : [], paymentStatus: outstanding === 0 ? "Paid" : paid > 0 ? "Partial" : "Unpaid", status: outstanding === 0 ? "Completed" : "Pending" };
}

export function applyTransactionPayment(record: Transaction, payment: { method: PaymentMethod; paid: number; whatsappReceiptConsent?:boolean }, now = new Date()): Transaction {
  if(payment.whatsappReceiptConsent!==undefined&&typeof payment.whatsappReceiptConsent!=="boolean")throw new Error("Invalid WhatsApp receipt consent.");
  if (!validPaymentMethod(payment.method) || !Number.isFinite(payment.paid) || money(payment.paid) <= 0 || money(payment.paid) > record.outstanding) throw new Error("Enter a payment greater than zero and no more than the outstanding balance.");
  const paid = money(record.paid + payment.paid);
  const outstanding = money(record.total - paid);
  return { ...record, ...(payment.whatsappReceiptConsent!==undefined?{whatsappReceiptConsent:payment.whatsappReceiptConsent}:{}), paid, outstanding, method: payment.method, payments: [...record.payments, { method: payment.method, amount: money(payment.paid), recordedAt: now.toISOString() }], paymentStatus: outstanding === 0 ? "Paid" : "Partial", status: outstanding === 0 ? "Completed" : "Pending" };
}

export function indiaDate(iso: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}
export type TransactionRange = "today" | "yesterday" | "this-week" | "last-week" | "last-7" | "last-30" | "last-3-months" | "last-6-months" | "last-year" | "this-year" | "past-year" | "this-month" | "last-month" | "custom" | "all" | `month:${string}`;
export function shiftDate(date: string, days: number) {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
}
export function transactionWindow(range: TransactionRange, anchor: string, customEnd = anchor) {
  if (range === "all" || !anchor) return null;
  if (range.startsWith("month:")) {
    const month=range.slice(6);
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw new Error("Choose a valid month.");
    const end=new Date(`${month}-01T00:00:00Z`);end.setUTCMonth(end.getUTCMonth()+1,0);
    return {from:`${month}-01`,to:end.toISOString().slice(0,10)};
  }
  if (range === "custom") return { from: anchor, to: customEnd };
  if (range === "yesterday") { const day = shiftDate(anchor, -1); return { from: day, to: day }; }
  if (range === "last-30" || range === "last-7") return { from: shiftDate(anchor, range === "last-7" ? -6 : -29), to: anchor };
  if (["last-3-months", "last-6-months", "last-year"].includes(range)) {
    const date = new Date(`${anchor}T00:00:00Z`), months = range === "last-3-months" ? 3 : range === "last-6-months" ? 6 : 12;
    const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - months, 1));
    const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
    target.setUTCDate(Math.min(date.getUTCDate(), lastDay));
    return { from: shiftDate(target.toISOString().slice(0, 10), 1), to: anchor };
  }
  if (range === "this-year" || range === "past-year") {
    const year = Number(anchor.slice(0, 4)) - (range === "past-year" ? 1 : 0);
    return { from: `${year}-01-01`, to: range === "past-year" ? `${year}-12-31` : anchor };
  }
  if (range === "this-week" || range === "last-week") {
    const weekday = new Date(`${anchor}T00:00:00Z`).getUTCDay();
    const from = shiftDate(anchor, -weekday - (range === "last-week" ? 7 : 0));
    return { from, to: shiftDate(from, 6) };
  }
  if (range === "this-month" || range === "last-month") {
    const date = new Date(`${anchor}T00:00:00Z`);
    const from = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - (range === "last-month" ? 1 : 0), 1));
    const to = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 0));
    return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) };
  }
  return { from: anchor, to: anchor };
}
export function filterTransactions(records: Transaction[], filters: { query: string; method: string; paymentStatus: string; from?: string; to?: string }) {
  const query = filters.query.trim().toLowerCase();
  return records.filter((record) => {
    const date = indiaDate(record.createdAt);
    return (!filters.from || date >= filters.from) && (!filters.to || date <= filters.to)
      && (filters.method === "all" || record.method === filters.method || record.payments.some((payment) => payment.method === filters.method))
      && (filters.paymentStatus === "all" || record.paymentStatus === filters.paymentStatus)
      && (!query || `${record.invoice} ${record.customer?.name ?? "Walk-in"} ${record.customer?.phone ?? ""}`.toLowerCase().includes(query));
  });
}
