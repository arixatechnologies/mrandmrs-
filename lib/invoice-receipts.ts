import type { Transaction } from "./transactions";
import type { BusinessProfile } from "./business-profiles";
import type { WorkspaceSnapshotData } from "./workspace-snapshot";
import type { Client } from "./workspace-data";

export type ReceiptDocument = {
  business: {name:string;address:string;phone:string;email:string};
  invoice:string;createdAt:string;customer:string;
  lines:{name:string;quantity:number;price:number;amount:number}[];
  subtotal:number;discount:number;tax:number;tips:number;charges:number;roundOff:number;
  total:number;paid:number;outstanding:number;gstNumber:string;footer:string[];
};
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
  const old=new Map(((previous["arixa-checkout-transactions"]??[]) as Transaction[]).map(row=>[row.id,row]));
  return ((data["arixa-checkout-transactions"]??[]) as Transaction[]).filter(row=>row.paymentStatus==="Paid"&&row.outstanding===0&&hasInvoiceReceiptConsent(row,data)&&row.customer?.phone&&receiptPhone(row.customer.phone)&&old.get(row.id)?.paymentStatus!=="Paid");
}
export function invoiceWhatsAppEnabled(data:WorkspaceSnapshotData) {
  return ((data["arixa-data:notificationSettings"]??[]) as {id:string;enabled?:boolean}[]).some(row=>row.id==="client:WhatsApp:invoice"&&row.enabled===true);
}
export function receiptDocument(record:Transaction,data:WorkspaceSnapshotData,businessName:string):ReceiptDocument {
  const profile=(data["arixa-business-profiles"] as BusinessProfile[]|undefined)?.find(row=>row.id==="aniq-studio-vizag");
  return {
    business:{name:profile?.name||businessName,address:profile?.address??"",phone:profile?.phone??"",email:profile?.email??""},
    invoice:record.invoice,createdAt:record.createdAt,customer:record.customer?.name??"Customer",
    lines:record.lines.map(line=>({name:line.name,quantity:line.quantity,price:line.price,amount:Math.round(line.price*line.quantity*100)/100})),
    subtotal:record.subtotal,discount:record.discount,tax:record.tax,tips:record.tips,charges:record.charges,roundOff:record.roundOff??0,
    total:record.total,paid:record.paid,outstanding:record.outstanding,gstNumber:record.gstNumber??"",footer:record.invoiceFooter??[],
  };
}
