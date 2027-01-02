import type { DraftLine } from './checkout-drafts';
import type { Transaction } from './transactions';
import type { InventoryItem, ManagedPlan } from './workspace-data';
import { phoneKey } from './workspace-data';
import type { InvoiceDiscount } from './invoice-discount';

export const membershipDiscountNotice = 'Membership pricing applies. Additional bill and item discounts are not allowed.';
export type ActiveMembership = { invoiceId:string; lineId:string; name:string; expiresOn:string; definition?:DraftLine['membership'] };
export type MembershipCatalogue = { services:readonly InventoryItem[]; products:readonly InventoryItem[]; memberships:readonly ManagedPlan[]; packages:readonly ManagedPlan[] };

export function membershipExpiry(start:string, validity:string):string | null {
  const match=/^(\d+)\s+(day|month|year)s?$/i.exec(validity.trim());
  const count=Number(match?.[1]);
  const date=new Date(start+'T00:00:00Z');
  if(!match||!Number.isSafeInteger(count)||count<1||count>3650||!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==start)return null;
  if(match[2].toLowerCase()==='day')date.setUTCDate(date.getUTCDate()+count);
  else {
    const day=date.getUTCDate();date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth()+count*(match[2].toLowerCase()==='year'?12:1));
    date.setUTCDate(Math.min(day,new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate()));
  }
  date.setUTCDate(date.getUTCDate()-1);
  return date.toISOString().slice(0,10);
}

export function activeMemberships(customer:{phone:string}|null,records:readonly Transaction[],day:string):ActiveMembership[] {
  if(!customer||!day)return [];
  const phone=phoneKey(customer.phone);
  if(!phone)return [];
  return records.filter(record=>record.paymentStatus==='Paid'&&record.customer&&phoneKey(record.customer.phone)===phone).flatMap(record=>{
    const start=record.saleDate||new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(record.createdAt));
    if(start>day)return [];
    return record.lines.flatMap(line=>{
      if(!line.id.startsWith('membership-'))return [];
      const expiresOn=membershipExpiry(start,line.duration);
      return expiresOn&&day<=expiresOn?[{invoiceId:record.id,lineId:line.id,name:line.name,expiresOn,definition:line.membership}]:[];
    });
  });
}

export function membershipDiscountLocked(lines:readonly DraftLine[],memberships:readonly ActiveMembership[]) {
  return memberships.length>0||lines.some(line=>line.id.startsWith('membership-'));
}

function cataloguePrice(line:DraftLine,catalogue:MembershipCatalogue) {
  return catalogue.services.find(item=>line.id==='service-'+item.id)?.price
    ??catalogue.products.find(item=>line.id==='product-'+item.id)?.price
    ??catalogue.memberships.find(item=>line.id==='membership-'+item.id)?.value
    ??catalogue.packages.find(item=>line.id==='package-'+item.id)?.value
    ??line.original;
}

/** Use agreed purchase snapshots, never stack manual/promo discounts.
 * Raw cart state is untouched so customer/date changes are reversible. */
export function membershipCheckoutLines(lines:readonly DraftLine[],memberships:readonly ActiveMembership[],catalogue:MembershipCatalogue):DraftLine[] {
  const locked=membershipDiscountLocked(lines,memberships);
  return lines.map(line=>{
    if(!locked&&!line.membershipBenefit)return line;
    const options=memberships.flatMap(member=>(member.definition?.benefits??[]).filter(benefit=>line.id===benefit.kind+'-'+benefit.id).map(benefit=>({member,benefit}))).sort((a,b)=>a.benefit.memberPrice-b.benefit.memberPrice);
    const match=options[0];
    if(match){const {member,benefit}=match;return {...line,price:benefit.memberPrice,original:benefit.price,unitPrice:benefit.price,lineDiscount:benefit.discount,lineDiscountUnit:member.definition!.discountUnit,membershipBenefit:{invoiceId:member.invoiceId,lineId:member.lineId}};}
    const price=cataloguePrice(line,catalogue);
    return {...line,price,original:price,unitPrice:price,lineDiscount:0,lineDiscountUnit:'amount',membershipBenefit:undefined};
  });
}

export function validateMembershipCheckout(input:{customer:{phone:string}|null;lines:DraftLine[];discount:number;invoiceDiscount?:InvoiceDiscount},records:readonly Transaction[],day:string,catalogue:MembershipCatalogue) {
  const memberships=activeMemberships(input.customer,records,day);
  const locked=membershipDiscountLocked(input.lines,memberships);
  if(locked&&(input.discount>0||(input.invoiceDiscount?.value??0)>0))throw new Error(membershipDiscountNotice);
  const expected=membershipCheckoutLines(input.lines,memberships,catalogue);
  input.lines.forEach((line,index)=>{
    const price=expected[index];
    if((locked||line.membershipBenefit)&&(line.price!==price.price||line.original!==price.original||(line.lineDiscount??0)!==(price.lineDiscount??0)||(line.unitPrice??line.original)!==(price.unitPrice??price.original)||(line.lineDiscount??0)>0&&line.lineDiscountUnit!==price.lineDiscountUnit||line.membershipBenefit?.invoiceId!==price.membershipBenefit?.invoiceId||line.membershipBenefit?.lineId!==price.membershipBenefit?.lineId))throw new Error(membershipDiscountNotice);
  });
}
