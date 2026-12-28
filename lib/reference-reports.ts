import { allocateStaffAmount, staffShares } from "./staff-allocation";
import type { Appointment, Client, InventoryItem, StaffMember } from "./workspace-data";
import { phoneKey, roundMoney } from "./workspace-data";
import { indiaDate, type Transaction } from "./transactions";
import { availableStock } from "./workspace-selectors";

type Window = { from:string; to:string } | null;
export const reportDateMatches = (date:string, window:Window) => !window || date >= window.from && date <= window.to;
export function filteredReportAppointments(appointments:Appointment[], clients:Client[], staff:StaffMember[], window:Window, query:string, gender:string) {
  const search=query.trim().toLowerCase();
  return appointments.filter(record=> {
    const client=record.clientId ? clients.find(client=>client.id===record.clientId) : clients.find(client=>client.name===record.client);
    const member=staff.find(member=>String(member.id)===record.staffId);
    return reportDateMatches(record.date,window) && (gender==="All"||client?.gender===gender) && [record.date,record.time,record.client,record.service,member?.name,record.status,client?.phone,client?.email].join(" ").toLowerCase().includes(search);
  });
}
export function appointmentReportRows(appointments:Appointment[], clients:Client[], staff:StaffMember[], window:Window, query:string, gender:string) {
  return filteredReportAppointments(appointments,clients,staff,window,query,gender).map(record=>[record.date,record.time,record.client,record.service,staff.find(member=>String(member.id)===record.staffId)?.name??record.staffId,record.status]);
}

export const staffReportKinds=["Service by Staff","Custom Service by Staff","Package Service by Staff","Product by Staff","Membership by Staff"] as const;
export type StaffReportKind=typeof staffReportKinds[number];
export type StaffSalesRow={ id:string; name:string; customers:number; services:number; amount:number; discount:number; net:number; tax:number; prepaid:number; gross:number; average:number };
const credit=(line:Transaction["lines"][number])=>!!line.prepaid||!!line.giftCard||["gift-cards","Gift Card"].includes(line.category);
const kindFor=(line:Transaction["lines"][number]):StaffReportKind=>line.id.startsWith("product-")||line.category==="Product"?"Product by Staff":line.id.startsWith("custom-")||line.category==="Custom Item"?"Custom Service by Staff":line.id.startsWith("package-")||["Package","packages"].includes(line.category)?"Package Service by Staff":line.id.startsWith("membership-")||line.category==="memberships"?"Membership by Staff":"Service by Staff";

/** Cumulative cent allocation conserves invoice totals, including rounding. */
function allocate(total:number,weights:number[]) {
  const weight=weights.reduce((sum,value)=>sum+value,0); let accumulated=0,previous=0;
  return weights.map(value=>{accumulated+=value;const next=weight?Math.round(total*100*accumulated/weight):0,result=(next-previous)/100;previous=next;return result;});
}

export function staffSalesReports(records:Transaction[], window:Window, selected="all", staff:StaffMember[]=[]) {
  const groups=new Map<StaffReportKind,Map<string,StaffSalesRow&{seen:Set<string>}>>(staffReportKinds.map(kind=>[kind,new Map()]));
  for(const record of records.filter(record=>reportDateMatches(indiaDate(record.createdAt),window))) {
    const prices=record.lines.map(line=>roundMoney(line.price*line.quantity)), discounts=allocate(record.discount,prices);
    const net=prices.map((price,index)=>roundMoney(price-discounts[index]));
    const taxWeights=record.lines.map((line,index)=>credit(line)?0:net[index]*(line.taxRate??0));
    const taxes=allocate(record.tax,taxWeights.some(Boolean)?taxWeights:net.map((value,index)=>credit(record.lines[index])?0:value));
    const prepaid=record.payments.filter(payment=>payment.method==="Prepaid").reduce((sum,payment)=>sum+payment.amount,0);
    // Include charges/tips/credit in the denominator, so their prepaid share is
    // never incorrectly assigned to staff service revenue.
    const prepaidShares=allocate(prepaid,[...net.map((value,index)=>value+taxes[index]),record.charges,record.tips]);
    record.lines.forEach((line,index)=>{
      if(credit(line))return;
      const shares=staffShares(line,record.staff),netAmounts=allocateStaffAmount(net[index],shares),discountAmounts=allocateStaffAmount(roundMoney(Math.max(line.price,line.unitPrice??line.original??line.price)*line.quantity-net[index]),shares),taxAmounts=allocateStaffAmount(taxes[index],shares),prepaidAmounts=allocateStaffAmount(prepaidShares[index],shares);
      shares.forEach((share,staffIndex)=>{
        const name=share.staffName,memberId=share.staffId??staff.find(member=>member.name===name)?.id,id=memberId!==undefined?String(memberId):`name:${name}`;
        if(selected!=="all"&&selected!==id&&selected!==`name:${name}`)return;
        const rows=groups.get(kindFor(line))!;
        const row=rows.get(id)??{id,name,customers:0,services:0,amount:0,discount:0,net:0,tax:0,prepaid:0,gross:0,average:0,seen:new Set<string>()};
        row.seen.add(record.customer?phoneKey(record.customer.phone):`walkin:${record.id}`);row.customers=row.seen.size;row.services+=line.quantity;
        row.amount=roundMoney(row.amount+netAmounts[staffIndex]+discountAmounts[staffIndex]);row.discount=roundMoney(row.discount+discountAmounts[staffIndex]);row.net=roundMoney(row.net+netAmounts[staffIndex]);row.tax=roundMoney(row.tax+taxAmounts[staffIndex]);row.prepaid=roundMoney(row.prepaid+prepaidAmounts[staffIndex]);row.gross=roundMoney(row.net+row.tax-row.prepaid);row.average=roundMoney(row.gross/row.customers);rows.set(id,row);
      });
    });
  }
  return staffReportKinds.map(kind=>({kind,rows:[...groups.get(kind)!.values()].map(({seen,...row})=>{void seen;return row;}).sort((a,b)=>a.name.localeCompare(b.name))}));
}

export type ProductUsage={ invoice:string; date:string; service:string; quantity:number };
export function productConsumptionReports(records:Transaction[],products:InventoryItem[],window:Window,query="") {
  const usage=new Map<number,ProductUsage[]>();
  for(const record of records.filter(record=>reportDateMatches(indiaDate(record.createdAt),window)))for(const line of record.lines)for(const rule of line.consumption??[]) {
    const rows=usage.get(rule.productId)??[];rows.push({invoice:record.invoice,date:indiaDate(record.createdAt),service:line.name,quantity:roundMoney(rule.quantity*line.quantity)});usage.set(rule.productId,rows);
  }
  return [...usage].map(([id,history])=>{
    const product=products.find(product=>product.id===id),stock=product?availableStock(product,records):null;
    return {id,name:product?.name??`Archived product #${id}`,category:product?.category??"—",stock,consumed:roundMoney(history.reduce((sum,row)=>sum+row.quantity,0)),history};
  }).filter(row=>row.name.toLowerCase().includes(query.trim().toLowerCase())).sort((a,b)=>a.name.localeCompare(b.name));
}

export function cashReceiptReports(records:Transaction[],window:Window) {
  return records.flatMap(record=>record.payments.filter(payment=>payment.method==="Cash"&&reportDateMatches(indiaDate(payment.recordedAt),window)).map(payment=>({date:payment.recordedAt,user:record.staff==="—"?"Unassigned":record.staff,shift:"Receipt",amount:payment.amount,denominations:"Not recorded",notes:record.invoice})));
}
