import { initialCollections, validateCollection } from "./workspace-data";
import { validateGiftCardLines } from "./gift-cards";
import { createTransaction, roundFinancialPayment, type Transaction } from "./transactions";
import { validateMultiLocationSettings } from "./multi-location";
import { validateBusinessProfile } from "./business-profiles";
import { availableStock, prepaidBalance } from "./workspace-selectors";
import { validateAppointment, validateBusinessBookingDate } from "./appointments";
import type { WorkspaceCollections } from "./workspace-data";
import { validPaymentMethod } from "./operational-settings";
import { validateCartAdjustments } from "./cart-items";
import { validateInvoiceDiscount } from "./invoice-discount";
import { validateStaffTips } from "./staff-tips";
import { buildAutomation } from "./automation-rules";
import { consumptionStockQuantity } from "./inventory-consumption";
import { validateSettingsPolicies } from "./operational-policies";
import { validateMembershipCheckout } from "./membership-policy";
import { indiaDate } from "./transactions";

export const snapshotKeys=[...Object.keys(initialCollections).map(key=>"arixa-data:"+key),"arixa-checkout-transactions","arixa-checkout-drafts","arixa-business-profiles","arixa-multi-location-settings"];
export type WorkspaceSnapshotData=Record<string,unknown>;
// PostgreSQL JSONB reorders object keys. Object order is not invoice content;
// array order (including existing payment history) must still be preserved.
function stableJson(value:unknown):string {
 const canonical=(item:unknown):unknown=>Array.isArray(item)?item.map(canonical):item&&typeof item==="object"?Object.fromEntries(Object.entries(item).sort(([a],[b])=>a.localeCompare(b)).map(([key,entry])=>[key,canonical(entry)])):item;
 return JSON.stringify(canonical(value));
}
export function validateSnapshot(value:unknown,previous:WorkspaceSnapshotData={},enforcePolicies=Object.keys(previous).length>0) {
 if(!value||typeof value!=="object"||Array.isArray(value))throw new Error("Invalid workspace snapshot.");
 const data=value as WorkspaceSnapshotData;
 for(const key of Object.keys(data)) {
  if(!snapshotKeys.includes(key))throw new Error("Unknown workspace data key.");
  const item=data[key];
  if(key.startsWith("arixa-data:"))validateCollection(key.slice(11),item);
  else if(key==="arixa-multi-location-settings")validateMultiLocationSettings(item);
  else if(key==="arixa-business-profiles") {if(!Array.isArray(item)||!item.length)throw new Error("Invalid business profiles.");for(const profile of item)validateBusinessProfile(profile);}
  else if(key==="arixa-checkout-drafts") {if(!Array.isArray(item))throw new Error("Invalid drafts.");for(const draft of item){if(!draft?.id||!Array.isArray(draft.lines))throw new Error("Invalid draft.");validateGiftCardLines(draft.lines);draft.lines.forEach(validateCartAdjustments);validateInvoiceDiscount(draft.invoiceDiscount,draft.subtotal,draft.discount);validateStaffTips(draft.tips,draft.staffTips);}}
  else if(key==="arixa-checkout-transactions") {
   if(!Array.isArray(item))throw new Error("Invalid transactions.");const invoices=new Set();const ids=new Set();
   for(const record of item as Transaction[]) {
    if(!record.idempotencyKey||record.id!==record.idempotencyKey||ids.has(record.id)||invoices.has(record.invoice)||!Array.isArray(record.payments)||record.payments.some(payment=>!validPaymentMethod(payment.method)||!Number.isFinite(payment.amount)||payment.amount<=0))throw new Error("Invalid or duplicate invoice.");
    const checked=createTransaction(record,1,new Date(record.createdAt));
    if(record.outstanding!==checked.outstanding||record.paymentStatus!==checked.paymentStatus||record.status!==checked.status||roundFinancialPayment(record.payments.reduce((sum,payment)=>sum+payment.amount,0))!==record.paid)throw new Error("Invoice balance does not match its payment history.");
    ids.add(record.id);invoices.add(record.invoice);
   }
   const oldRecords=(previous[key]??[]) as Transaction[];
   for(const oldRecord of oldRecords) {
    const updated=(item as Transaction[]).find(record=>record.id===oldRecord.id);if(!updated)throw new Error("Recorded invoices cannot be deleted.");
    const immutable=(record:Transaction)=>stableJson({invoice:record.invoice,createdAt:record.createdAt,saleDate:record.saleDate,lines:record.lines,customer:record.customer,total:record.total,subtotal:record.subtotal,tax:record.tax,discount:record.discount,invoiceDiscount:record.invoiceDiscount,tips:record.tips,staffTips:record.staffTips,charges:record.charges,note:record.note,roundOff:record.roundOff,invoiceFooter:record.invoiceFooter,gstNumber:record.gstNumber,cashierId:record.cashierId,cashierName:record.cashierName});
    if(immutable(oldRecord)!==immutable(updated)||updated.paid<oldRecord.paid||stableJson(updated.payments.slice(0,oldRecord.payments.length))!==stableJson(oldRecord.payments))throw new Error("Finalised invoice contents and existing payment history cannot be changed.");
    if(oldRecord.whatsappReceiptConsent!==updated.whatsappReceiptConsent&&!(typeof updated.whatsappReceiptConsent==="boolean"&&updated.paid>oldRecord.paid))throw new Error("Receipt consent can only be recorded with a new payment.");
   }
  }
 }
 for(const key of Object.keys(previous))if(!(key in data))throw new Error("The snapshot is incomplete. Reload before saving.");
 const transactions=(data["arixa-checkout-transactions"]??[]) as Transaction[];
 if(enforcePolicies){
  const existing=(previous['arixa-checkout-transactions']??[]) as Transaction[];
  const catalogue={services:(data['arixa-data:services']??[]) as WorkspaceCollections['services'],products:(data['arixa-data:products']??[]) as WorkspaceCollections['products'],memberships:(data['arixa-data:memberships']??[]) as WorkspaceCollections['memberships'],packages:(data['arixa-data:packages']??[]) as WorkspaceCollections['packages']};
  for(const record of transactions)if(!existing.some(old=>old.id===record.id))validateMembershipCheckout(record,transactions.filter(other=>other.id!==record.id&&other.createdAt<=record.createdAt),record.saleDate||indiaDate(record.createdAt),catalogue);
 }
 validateGiftCardLines(transactions.flatMap(record=>record.lines));
 if(transactions.some(record=>record.customer&&prepaidBalance(record.customer.phone,transactions)<0))throw new Error("Prepaid payments exceed this client's paid-up credit.");
 const products=(data["arixa-data:products"]??[]) as WorkspaceCollections["products"];
 const rules=(data["arixa-data:consumption"]??[]) as WorkspaceCollections["consumption"], oldRules=(previous["arixa-data:consumption"]??[]) as WorkspaceCollections["consumption"];
 // Validate changed rules, but keep archived rules readable after catalogue removals.
 for(const rule of rules)if(Object.hasOwn(previous,"arixa-data:consumption")&&JSON.stringify(rule)!==JSON.stringify(oldRules.find(old=>old.id===rule.id))){
  const product=products.find(item=>item.id===rule.productId);
  const services=(data["arixa-data:services"]??[]) as WorkspaceCollections["services"];
  if(!product||!services.some(item=>item.id===rule.serviceId))throw new Error("Choose an existing service and product for auto consumption.");
  if(rules.some(other=>other.id!==rule.id&&other.serviceId===rule.serviceId&&other.productId===rule.productId))throw new Error("A consumption rule already exists for this service and product.");
  consumptionStockQuantity(rule,product);
 }
 if(products.some(product=>availableStock(product,transactions)<0))throw new Error("Saved sales exceed available product stock.");
 const appointments=(data["arixa-data:appointments"]??[]) as WorkspaceCollections["appointments"];
 const staffSettings=(data["arixa-data:staffSettings"]??[]) as WorkspaceCollections["staffSettings"];
 const oldAppointments=(previous["arixa-data:appointments"]??[]) as WorkspaceCollections["appointments"];
 const automations=(data["arixa-data:automations"]??[]) as WorkspaceCollections["automations"], oldAutomations=(previous["arixa-data:automations"]??[]) as WorkspaceCollections["automations"];
 for(const rule of automations)if(Object.hasOwn(previous,"arixa-data:automations")&&rule.kind&&JSON.stringify(rule)!==JSON.stringify(oldAutomations.find(old=>old.id===rule.id))){
  buildAutomation({kind:rule.kind,name:rule.name??"",channel:rule.channel as "WhatsApp"|"SMS",message:rule.message,templateName:rule.templateName??"",templateId:rule.templateId,serviceIds:rule.serviceIds??[],days:rule.days,reminderCount:rule.reminderCount??1,greetingType:rule.greetingType??"",segment:rule.segment??""},(data["arixa-data:services"]??[]) as WorkspaceCollections["services"],(data["arixa-data:whatsappTemplates"]??[]) as WorkspaceCollections["whatsappTemplates"],rule,rule.updatedAt??new Date().toISOString(),rule.id);
 }
 // Loading a persisted snapshot checks its structure, not today's booking rules.
 // Closures/leave may have been added after an appointment was booked. Only
 // writes (with a previous snapshot or explicit policy enforcement) check those
 // policies; new/rescheduled bookings must still be rejected on blocked dates.
 for(const appointment of appointments){
  validateAppointment(appointment,appointments);
  if(enforcePolicies||Object.hasOwn(previous,"arixa-data:appointments"))validateBusinessBookingDate(appointment,staffSettings,oldAppointments.find(record=>record.id===appointment.id));
 }
 if(enforcePolicies)validateSettingsPolicies(data,previous);
 return data;
}
