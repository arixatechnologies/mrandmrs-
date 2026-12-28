import { staffAssignmentLabel } from "./staff-allocation";
import { indiaDate, type Transaction, type TransactionRange } from "./transactions";
import { phoneKey, roundMoney, type Appointment, type Client, type StaffMember } from "./workspace-data";
import { filteredReportAppointments } from "./reference-reports";

export const salesReportOptions=[
  ["list","Sales list"],["services","Services sales"],["products","Product sales"],["memberships","Membership sales"],["prepaid","Prepaid sales"],["payments","Payment mode reports"],["cancelled","Cancelled invoice reports"],["hsn","HSN/ SAC sales reports"],["round-off","Round off reports"],["gift-cards","Gift Card sales"],["consolidated","Consolidated sales report"],
] as const;
export type SalesReportType=typeof salesReportOptions[number][0];
export const appointmentReportOptions=[["list","Appointment List"],["services","Appointment by Service"],["staff","Appointment by Staff"]] as const;
export type AppointmentReportType=typeof appointmentReportOptions[number][0];
export { dateRangeOptions as salesAppointmentRanges } from "./date-range";
export { reportPeriod as salesAppointmentWindow } from "./report-period";
import { reportPeriod as salesAppointmentWindow } from "./report-period";
export type ReportCell=string|number;
export type TabularReport={headings:string[];rows:ReportCell[][];money:number[];invoiceColumn?:number;note:string;records:Transaction[]};
export type SalesReportFilters={range:TransactionRange;date:string;end:string;query:string;gender:string;staffId?:string;status?:string};

export function invoiceLineKind(line:Transaction["lines"][number]) {
  if(line.prepaid)return "prepaid";
  if(line.giftCard||["gift-cards","Gift Card"].includes(line.category))return "gift-cards";
  if(line.id.startsWith("product-")||line.category==="Product")return "products";
  if(line.id.startsWith("membership-")||["Membership","memberships"].includes(line.category))return "memberships";
  if(line.id.startsWith("package-")||["Package","packages"].includes(line.category))return "packages";
  if(line.id.startsWith("custom-")||line.category==="Custom Item")return "custom";
  return "services";
}
function allocate(total:number,weights:number[]) {
  const sum=weights.reduce((sum,value)=>sum+value,0);let accumulated=0,previous=0;
  return weights.map(weight=>{accumulated+=weight;const next=sum?Math.round(total*100*accumulated/sum):0,share=(next-previous)/100;previous=next;return share;});
}
/** Read-only cent-conserving allocation of saved discounts and tax. */
export function billedReportLines(record:Transaction) {
  const bases=record.lines.map(line=>roundMoney(line.price*line.quantity)),discounts=allocate(record.discount,bases);
  const nets=bases.map((amount,index)=>roundMoney(amount-discounts[index]));
  const sales=record.lines.map(line=>!["prepaid","gift-cards"].includes(invoiceLineKind(line)));
  const weights=record.lines.map((line,index)=>sales[index]?nets[index]*(line.taxRate??0):0);
  const taxes=allocate(record.tax,weights.some(Boolean)?weights:nets.map((amount,index)=>sales[index]?amount:0));
  return record.lines.map((line,index)=>({line,kind:invoiceLineKind(line),net:nets[index],discount:roundMoney(Math.max(line.price,line.unitPrice??line.original??line.price)*line.quantity-nets[index]),tax:taxes[index],gross:roundMoney(nets[index]+taxes[index])}));
}

export function salesReport(type:SalesReportType,allRecords:Transaction[],clients:Client[],filters:SalesReportFilters):TabularReport {
  const {window,error}=salesAppointmentWindow(filters.range,filters.date,filters.end),needle=filters.query.trim().toLowerCase();
  const inRange=(date:string)=>!!window&&date>=window.from&&date<=window.to;
  const genderMatch=(record:Transaction)=>filters.gender==="All"||clients.find(client=>record.customer&&phoneKey(client.phone)===phoneKey(record.customer.phone))?.gender===filters.gender;
  const textMatch=(record:Transaction,extra="")=>`${record.invoice} ${record.customer?.name??"Walk-in"} ${record.customer?.phone??""} ${extra}`.toLowerCase().includes(needle);
  const candidates=error?[]:allRecords.filter(genderMatch);
  const dated=candidates.filter(record=>inRange(indiaDate(record.createdAt)));
  const invoiceRecords=dated.filter(record=>textMatch(record));
  const base:TabularReport={headings:[],rows:[],money:[],note:"",records:invoiceRecords};
  if(type==="list")return {...base,headings:["Date","Invoice","Client","Mobile","Net total","Tax amount","Gross total","Paid","Outstanding","Status","Payment mode"],rows:invoiceRecords.map(record=>[indiaDate(record.createdAt),record.invoice,record.customer?.name??"Walk-in",record.customer?.phone??"—",roundMoney(record.total-record.tax),record.tax,record.total,record.paid,record.outstanding,record.paymentStatus,[...new Set(record.payments.filter(payment=>payment.amount>0).map(payment=>payment.method))].join(" + ")||"Not recorded"]),money:[4,5,6,7,8],invoiceColumn:1,note:"Invoice rows retain their original billed totals. Sales metrics exclude prepaid/gift-card credit receipts; payment collections include actual non-prepaid receipts."};
  if(type==="cancelled")return {...base,headings:["Date","Invoice","Client","Mobile","Invoice total","Cancelled on","Reason"],money:[4],records:[],invoiceColumn:1,note:"No cancelled-invoice ledger is recorded in this version. Pending or unpaid invoices are not cancellations, and no invoice was changed."};
  if(type==="round-off") {
    const adjusted=invoiceRecords.filter(record=>typeof record.roundOff==="number"&&record.roundOff!==0);
    return {...base,headings:["Date","Invoice","Client","Round-off amount"],rows:adjusted.map(record=>[indiaDate(record.createdAt),record.invoice,record.customer?.name??"Walk-in",record.roundOff!]),money:[3],records:adjusted,invoiceColumn:1,note:"Shows saved positive and negative round-off adjustments. Older invoices without a saved adjustment are not inferred."};
  }
  if(type==="payments") {
    const groups=new Map<string,{count:number;amount:number}>(),records=new Set<Transaction>();
    for(const record of candidates)for(const payment of record.payments)if(inRange(indiaDate(payment.recordedAt))&&textMatch(record,payment.method)) {
      const group=groups.get(payment.method)??{count:0,amount:0};group.count++;group.amount=roundMoney(group.amount+payment.amount);groups.set(payment.method,group);records.add(record);
    }
    return {...base,headings:["Payment mode","Payment count","Amount","Type"],rows:[...groups].map(([method,group])=>[method,group.count,group.amount,method==="Prepaid"?"Wallet redemption":"Receipt"]),money:[2],records:[...records],note:"Uses actual payment dates, including later settlements. Prepaid is wallet redemption, not a new receipt. Receipts may include prepaid top-ups and gift-card purchases; they are not all sales revenue."};
  }
  const lines=dated.flatMap(record=>billedReportLines(record).filter(item=>textMatch(record,`${item.line.name} ${item.line.hsnCode??""}`)).map(item=>({...item,record})));
  if(type==="prepaid") {
    const selected=lines.filter(item=>item.kind==="prepaid");
    return {...base,headings:["Date","Invoice","Client","Mobile","Principal","Bonus","Credit added","Payment status"],rows:selected.map(({record,line})=>[indiaDate(record.createdAt),record.invoice,record.customer?.name??"Walk-in",record.customer?.phone??"—",line.prepaid!.amount*line.quantity,line.prepaid!.bonus*line.quantity,record.paymentStatus==="Paid"?line.prepaid!.credit*line.quantity:0,record.paymentStatus]),money:[4,5,6],invoiceColumn:1,records:[...new Set(selected.map(item=>item.record))],note:"Prepaid purchases only; principal/bonus are billed promises. Credit is added only after full payment. Redemptions are not new prepaid sales."};
  }
  if(type==="gift-cards") {
    const selected=lines.filter(item=>item.kind==="gift-cards");
    return {...base,headings:["Date","Invoice","Client","Gift card","Code","Quantity","Sale value","Card value","Payment status"],rows:selected.map(({record,line,net})=>[indiaDate(record.createdAt),record.invoice,record.customer?.name??"Walk-in",line.name,line.giftCard?.code??"Not recorded",line.quantity,net,line.giftCard?line.giftCard.cardValue*line.quantity:"Not recorded",record.paymentStatus]),money:[6,7],invoiceColumn:1,records:[...new Set(selected.map(item=>item.record))],note:"Sale value is the billed charge, not the gift-card face value. Missing legacy voucher details remain unrecorded; gift-card credit is not service/product revenue."};
  }
  if(type==="hsn") {
    const selected=lines.filter(item=>!["prepaid","gift-cards"].includes(item.kind)),groups=new Map<string,{quantity:number;net:number;tax:number}>();
    for(const item of selected){const code=item.line.hsnCode?.trim()||"Not recorded",group=groups.get(code)??{quantity:0,net:0,tax:0};group.quantity+=item.line.quantity;group.net=roundMoney(group.net+item.net);group.tax=roundMoney(group.tax+item.tax);groups.set(code,group);}
    return {...base,headings:["HSN / SAC","Quantity","Net amount","Tax amount","Gross total"],rows:[...groups].map(([code,group])=>[code,group.quantity,group.net,group.tax,roundMoney(group.net+group.tax)]),money:[2,3,4],records:[...new Set(selected.map(item=>item.record))],note:"Uses HSN/SAC and tax saved on billed lines, never today's catalogue. Missing codes remain Not recorded. Discounts and tax are allocated by billed values/rates; extra charges, tips and credit purchases are excluded."};
  }
  if(type==="consolidated") {
    const groups=new Map<string,{count:number;services:number;products:number;memberships:number;packages:number;custom:number;charges:number;tax:number;revenue:number;prepaid:number;gift:number;tips:number}>();
    for(const record of invoiceRecords){const date=indiaDate(record.createdAt),row=groups.get(date)??{count:0,services:0,products:0,memberships:0,packages:0,custom:0,charges:0,tax:0,revenue:0,prepaid:0,gift:0,tips:0};row.count++;
      for(const item of billedReportLines(record)){const key=item.kind==="gift-cards"?"gift":item.kind as "services"|"products"|"memberships"|"packages"|"custom"|"prepaid";row[key]=roundMoney(row[key]+item.net);}
      row.charges=roundMoney(row.charges+record.charges);row.tax=roundMoney(row.tax+record.tax);row.tips=roundMoney(row.tips+record.tips);row.revenue=roundMoney(row.services+row.products+row.memberships+row.packages+row.custom+row.charges+row.tax);groups.set(date,row);
    }
    return {...base,headings:["Date","Total bills","Services","Products","Memberships","Packages","Custom items","Charges","Tax","Total sales","Prepaid billed","Gift cards billed","Staff tips"],rows:[...groups].sort(([a],[b])=>a.localeCompare(b)).map(([date,row])=>[date,row.count,row.services,row.products,row.memberships,row.packages,row.custom,row.charges,row.tax,row.revenue,row.prepaid,row.gift,row.tips]),money:[2,3,4,5,6,7,8,9,10,11,12],note:"Daily consolidated billed values after discounts. Total sales excludes prepaid and gift-card credit purchases and staff tips, which are shown separately; it is not a cash-collection total."};
  }
  const selected=lines.filter(item=>type==="services"?["services","custom","packages"].includes(item.kind):item.kind===type);
  return {...base,headings:["Date","Invoice","Client","Item","Quantity","Unit price","Discount amount","Net amount","Tax amount","Gross total","Staff"],rows:selected.map(({record,line,net,discount,tax,gross})=>[indiaDate(record.createdAt),record.invoice,record.customer?.name??"Walk-in",line.name,line.quantity,Math.max(line.price,line.unitPrice??line.original??line.price),discount,net,tax,gross,staffAssignmentLabel(line,record.staff)]),money:[5,6,7,8,9],invoiceColumn:1,records:[...new Set(selected.map(item=>item.record))],note:"Saved billed lines, quantities, staff, discounts and allocated invoice tax. Services includes packages and custom services; credit top-ups and gift cards are reported separately. Catalogue edits never reprice these rows."};
}

export function appointmentReport(type:AppointmentReportType,appointments:Appointment[],clients:Client[],staff:StaffMember[],filters:SalesReportFilters) {
  const {window,error}=salesAppointmentWindow(filters.range,filters.date,filters.end);
  const records=error?[]:filteredReportAppointments(appointments,clients,staff,window,filters.query,filters.gender).filter(record=>(!filters.staffId||filters.staffId==="all"||record.staffId===filters.staffId)&&(!filters.status||filters.status==="all"||record.status===filters.status));
  const totalValue=roundMoney(records.reduce((sum,record)=>sum+((record as Appointment&{price?:number}).price??0),0));
  if(type==="list")return {headings:["Ref #","Client","Mobile","Services","Created Date","Scheduled Date","Appt Slot","Duration","Staff","Price","Status","Payment Status"],rows:records.map(record=>{
    const saved=record as Appointment&{price?:number;createdAt?:string;paymentStatus?:string};
    const client=clients.find(client=>record.clientId?client.id===record.clientId:client.name===record.client);
    return [`#${record.id}`,record.client,client?.phone??"Not recorded",record.service,saved.createdAt?indiaDate(saved.createdAt):"Not recorded",record.date,record.time,`${record.duration} mins`,staff.find(member=>String(member.id)===record.staffId)?.name??`Archived staff #${record.staffId}`,saved.price??"Not recorded",record.status,saved.paymentStatus??"Not recorded"];
  }),count:records.length,totalValue};
  const groups=new Map<string,{name:string;count:number;booked:number;completed:number;cancelled:number;noShow:number;confirmed:number;inService:number;duration:number}>();
  for(const record of records){const key=type==="services"?record.service:record.staffId,name=type==="services"?record.service:staff.find(member=>String(member.id)===record.staffId)?.name??record.staffId,row=groups.get(key)??{name,count:0,booked:0,completed:0,cancelled:0,noShow:0,confirmed:0,inService:0,duration:0};row.count++;row.duration+=record.duration;if(record.status==="Booked")row.booked++;if(record.status==="Completed")row.completed++;if(record.status==="Cancelled")row.cancelled++;if(record.status==="No show")row.noShow++;if(record.status==="Confirmed")row.confirmed++;if(record.status==="In Service")row.inService++;groups.set(key,row);}
  return {headings:[type==="services"?"Service":"Staff","Appointments","Booked","Completed","Cancelled","No show","Confirmed","In Service","Total duration (mins)"],rows:[...groups.values()].sort((a,b)=>a.name.localeCompare(b.name)).map(row=>[row.name,row.count,row.booked,row.completed,row.cancelled,row.noShow,row.confirmed,row.inService,row.duration]),count:records.length,totalValue};
}
