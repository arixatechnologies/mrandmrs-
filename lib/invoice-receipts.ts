import { staffAssignmentLabel } from "./staff-allocation";
import type { Transaction } from "./transactions";
import type { BusinessProfile } from "./business-profiles";
import type { WorkspaceSnapshotData } from "./workspace-snapshot";
import type { Client } from "./workspace-data";
import { paymentMethodLabel } from "./operational-settings";
import { invoiceDiscountLabel, type InvoiceDiscount } from "./invoice-discount";

export type ReceiptDocument = {
  business: {name:string;address:string;phone:string;email:string;logo?:string;headerArtwork?:"aniq"};
  invoice:string;createdAt:string;customer:string;
  customerPhone?:string;paymentMethod?:string;paidAt?:string;
  payments?:{method:string;amount:number;recordedAt:string}[];
  lines:{name:string;quantity:number;price:number;amount:number;staff?:string;discount?:InvoiceDiscount}[];
  subtotal:number;discount:number;invoiceDiscount?:InvoiceDiscount;paymentStatus?:"Paid"|"Partial"|"Unpaid";tax:number;tips:number;charges:number;roundOff:number;
  total:number;paid:number;outstanding:number;gstNumber:string;footer:string[];
};
export function maskedReceiptPhone(value?:string) {
  const phone=value?receiptPhone(value):null;
  if(!phone)return "";
  const country=phone.length===12&&phone.startsWith("91")?"+91 ":"+";
  const local=country==="+91 "?phone.slice(2):phone;
  return country+local.slice(0,2)+"•".repeat(Math.max(1,local.length-6))+local.slice(-4);
}
export function receiptDisplayPhone(value?:string) {
  const phone=value?receiptPhone(value):null;
  return !phone?"":phone.length===12&&phone.startsWith("91")?"+91 "+phone.slice(2):"+"+phone;
}
// Older receipt documents contain a masked display value. Use only the phone
// frozen on that same receipt, never a subsequently edited client record.
export function receiptWithCustomerPhone(document:ReceiptDocument,phone?:string):ReceiptDocument {
  const customerPhone=receiptDisplayPhone(phone);
  return customerPhone?{...document,customerPhone}:document;
}
export function receiptTotalDisplay(receipt:ReceiptDocument,label:string,value:number) {return label==="Discount"?invoiceDiscountLabel(value,receipt.invoiceDiscount,receiptMoney):receiptMoney(value);}
export const receiptMoney=(value:number)=>"₹"+value.toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
export const invoiceHeaderImage="/invoice-header.png";
export const receiptInvoiceScale=(value:string)=>Math.max(.6,Math.min(1,14/value.length));
export const receiptPaymentLabel=(value?:string)=>(value==="Digital (UPI)"?"Digital":value||"")+(value?" Payment":"Payment");
export const receiptServiceDisplayName=(value:string)=>value.replace(/\s+\/\s+/g," /\n");
export function receiptDate(value:string,time=false) {
  const date=new Date(value);
  return Number.isNaN(date.getTime())?"—":new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Kolkata",day:"2-digit",month:"short",year:"numeric",...(time?{hour:"2-digit",minute:"2-digit",hour12:true}:{})}).format(date).replace(/\b(am|pm)\b/gi,value=>value.toUpperCase());
}
export function receiptTotals(receipt:ReceiptDocument):[string,number][] {
  return [["Subtotal",receipt.subtotal],["Discount",receipt.discount],...(receipt.tax?[["Tax",receipt.tax] as [string,number]]:[]),...(receipt.tips?[["Tips",receipt.tips] as [string,number]]:[]),...(receipt.charges?[["Charges",receipt.charges] as [string,number]]:[]),...(receipt.roundOff?[["Round off",receipt.roundOff] as [string,number]]:[])];
}
// Never load a remote URL or local path supplied by workspace data into the PDF.
export function receiptLogo(value?:string) {
  return value&&value.length<=1_500_000&&/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(value)?value:undefined;
}
export function receiptPhone(value:string) {
  const digits=value.replace(/[\s()+-]/g,"");
  if(digits.length===10&&!/^[6-9]\d{9}$/.test(digits)&&!value.trim().startsWith("+"))return null;
  const normalized=/^[6-9]\d{9}$/.test(digits)?"91"+digits:digits;
  return /^[1-9]\d{7,14}$/.test(normalized)?normalized:null;
}
export function customerInvoicePreference(clients:readonly Client[],phone?:string):boolean|undefined {
  const normalized=phone?receiptPhone(phone):null;
  const client=normalized?clients.find(client=>receiptPhone(client.phone)===normalized):undefined;
  return client?.archived===true?false:client?.invoiceWhatsAppNotification;
}
export function hasInvoiceReceiptConsent(record:Transaction,data:WorkspaceSnapshotData) {
  const preference=customerInvoicePreference((data["arixa-data:clients"]??[]) as Client[],record.customer?.phone);
  // An explicit opt-out overrides earlier permission, including queued receipts.
  return record.whatsappReceiptConsent!==false&&preference!==false&&(record.whatsappReceiptConsent===true||preference===true);
}
export function completedReceiptTransactions(data:WorkspaceSnapshotData,previous:WorkspaceSnapshotData) {
  return completedPaidTransactions(data,previous).filter(row=>hasInvoiceReceiptConsent(row,data)&&row.customer?.phone&&receiptPhone(row.customer.phone));
}
export function completedPaidTransactions(data:WorkspaceSnapshotData,previous:WorkspaceSnapshotData) {
  const old=new Map(((previous["arixa-checkout-transactions"]??[]) as Transaction[]).map(row=>[row.id,row]));
  return ((data["arixa-checkout-transactions"]??[]) as Transaction[]).filter(row=>row.paymentStatus==="Paid"&&row.outstanding===0&&old.get(row.id)?.paymentStatus!=="Paid");
}
export function invoiceWhatsAppEnabled(data:WorkspaceSnapshotData) {
  return ((data["arixa-data:notificationSettings"]??[]) as {id:string;enabled?:boolean}[]).some(row=>row.id==="client:WhatsApp:invoice"&&row.enabled===true);
}
export function receiptDocument(record:Transaction,data:WorkspaceSnapshotData,businessName:string):ReceiptDocument {
  const profile=(data["arixa-business-profiles"] as BusinessProfile[]|undefined)?.find(row=>row.id==="aniq-studio-vizag");
  return {
    business:{name:profile?.name||businessName,address:profile?.address??"",phone:profile?.phone??"",email:profile?.email??"",...(receiptLogo(profile?.image)?{logo:receiptLogo(profile?.image)}:{})},
    invoice:record.invoice,createdAt:record.createdAt,customer:record.customer?.name??"Customer",
    customerPhone:receiptDisplayPhone(record.customer?.phone),
    paymentMethod:[...new Set(record.payments.map(payment=>paymentMethodLabel(payment.method)))].join(" + ")||paymentMethodLabel(record.method),
    paidAt:record.payments.at(-1)?.recordedAt??record.createdAt,
    payments:record.payments.map(payment=>({...payment,method:paymentMethodLabel(payment.method)})),
    lines:record.lines.map(line=>({name:line.name,quantity:line.quantity,price:line.price,amount:Math.round(line.price*line.quantity*100)/100,staff:staffAssignmentLabel(line,record.staff),...(line.lineDiscount&&line.lineDiscountUnit?{discount:{unit:line.lineDiscountUnit,value:line.lineDiscount}}:{})})),
    subtotal:record.subtotal,discount:record.discount,...(record.invoiceDiscount?{invoiceDiscount:record.invoiceDiscount}:{}),paymentStatus:record.paymentStatus,tax:record.tax,tips:record.tips,charges:record.charges,roundOff:record.roundOff??0,
    total:record.total,paid:record.paid,outstanding:record.outstanding,gstNumber:record.gstNumber??"",footer:record.invoiceFooter??[],
  };
}
