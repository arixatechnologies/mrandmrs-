import { staffAssignmentLabel } from "./staff-allocation";
import { indiaDate, shiftDate, type Transaction } from "./transactions";
import { phoneKey, roundMoney, type Client, type StaffMember, type StaffSetting } from "./workspace-data";
import { transactionRevenue } from "./workspace-selectors";
import { prepaidBalance } from "./workspace-selectors";
import type { ReportEntry } from "./report-entries";
import { scheduleIntervals, staffScheduleOnDate, staffTimeOffOnDate } from "./staff-schedule";
import { businessClosureOnDate } from "./staff-policies";

export type ReportWindow={from:string;to:string}|null;
const inWindow=(date:string,window:ReportWindow)=>!window||!!date&&date>=window.from&&date<=window.to;
const isSale=(record:Transaction)=>record.lines.some(line=>!line.prepaid&&!line.giftCard&&!["gift-cards","Gift Card"].includes(line.category));
export function ageOnDate(birthday:string|undefined,date:string):number|null {
  if(!birthday||!/^\d{4}-\d{2}-\d{2}$/.test(birthday)||!date||birthday>date)return null;
  return Number(date.slice(0,4))-Number(birthday.slice(0,4))-(date.slice(5)<birthday.slice(5)?1:0);
}
export function clientReportRows(clients:Client[],records:Transaction[],date:string,window:ReportWindow,filter="") {
  return clients.filter(client=>client.segment!=="lead").map(client=>{
    const sales=records.filter(record=>record.customer&&phoneKey(record.customer.phone)===phoneKey(client.phone)&&isSale(record));
    const visits=sales.map(record=>indiaDate(record.createdAt)).sort();
    const saved=(client as Client&{createdAt?:string}).createdAt;
    const added=saved&&Number.isFinite(Date.parse(saved))?(saved.length===10?saved:indiaDate(saved)):"";
    const last=visits.at(-1)??(/^\d{4}-\d{2}-\d{2}$/.test(client.lastVisit)?client.lastVisit:"");
    return {id:client.id,name:client.name,gender:client.gender??"",age:ageOnDate(client.birthday,date),mobile:client.phone,email:client.email??"",added,first:visits[0]??"",last,segment:client.segment,totalVisits:sales.length,totalSales:roundMoney(sales.reduce((sum,record)=>sum+transactionRevenue(record).gross,0))};
  }).filter(row=>inWindow(row.last,window)&&(!filter||(filter.startsWith("segment:")?row.segment===filter.slice(8):row.gender===filter.slice(7))));
}

/** Validity is from the billed line only; catalogue edits never extend a sale. */
export function membershipExpiry(start:string,validity:string):string|null {
  const match=/^(\d+)\s*(day|week|month|year)s?$/i.exec(validity.trim());
  if(!match||!Number(match[1])||Number(match[1])>10000)return null;
  const count=Number(match[1]),unit=match[2].toLowerCase();
  if(unit==="day"||unit==="week") {const end=shiftDate(start,count*(unit==="week"?7:1)-1);return /^\d{4}-\d{2}-\d{2}$/.test(end)?end:null;}
  const date=new Date(start+"T00:00:00Z"),months=count*(unit==="year"?12:1);
  const target=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+months,1)),last=new Date(Date.UTC(target.getUTCFullYear(),target.getUTCMonth()+1,0)).getUTCDate();
  if(target.getUTCFullYear()>9999)return null;
  target.setUTCDate(Math.min(date.getUTCDate(),last));
  return shiftDate(target.toISOString().slice(0,10),-1);
}
export function membershipReports(records:Transaction[],today:string) {
  const rows=records.flatMap(record=>record.lines.flatMap((line,index)=>{
    if(!line.id.startsWith("membership-")&&!["memberships","Membership"].includes(line.category))return [];
    const start=indiaDate(record.createdAt),expiry=membershipExpiry(start,line.duration),paid=record.paymentStatus==="Paid";
    const visits=record.customer?records.filter(sale=>sale.customer&&phoneKey(sale.customer.phone)===phoneKey(record.customer!.phone)&&sale.lines.some(item=>!item.id.startsWith("membership-")&&!item.prepaid&&!item.giftCard&&!["memberships","Membership","gift-cards","Gift Card"].includes(item.category))&&indiaDate(sale.createdAt)>=start&&indiaDate(sale.createdAt)<=today&&(!expiry||indiaDate(sale.createdAt)<=expiry)).length:0;
    return [{id:`${record.id}:${index}`,name:line.name,client:record.customer?.name??"Walk-in",phone:record.customer?.phone??"",start,expiry:expiry??"",visits,quantity:line.quantity,price:roundMoney(line.price*line.quantity*(record.subtotal?1-record.discount/record.subtotal:1)),soldBy:staffAssignmentLabel(line,record.staff),paid,active:paid&&!!record.customer&&!!expiry&&start<=today&&expiry>=today,invoice:record.invoice}];
  }));
  return {rows,active:rows.filter(row=>row.active).reduce((sum,row)=>sum+row.quantity,0),newThisMonth:rows.filter(row=>row.paid&&row.start.slice(0,7)===today.slice(0,7)&&row.start<=today).reduce((sum,row)=>sum+row.quantity,0),expiredThisMonth:rows.filter(row=>row.paid&&row.expiry.slice(0,7)===today.slice(0,7)&&row.expiry<today).reduce((sum,row)=>sum+row.quantity,0)};
}

export function rewardBalanceRows(entries:ReportEntry[],clients:Client[]) {
  const groups=new Map<string,number>();
  for(const entry of entries.filter(entry=>entry.kind==="Reward Points"))groups.set(phoneKey(entry.phone),(groups.get(phoneKey(entry.phone))??0)+(entry.points??0));
  return [...groups].map(([phone,points])=>({phone,name:clients.find(client=>phoneKey(client.phone)===phone)?.name??"Archived client",points}));
}

export type PrepaidHistoryRow={date:string;invoice:string;type:string;principal:number;bonus:number;credit:number;redeemed:number;balance:number;status:string};
export function prepaidBalanceReports(records:Transaction[],clients:Client[]) {
  const groups=new Map<string,{phone:string;name:string;created:string;history:PrepaidHistoryRow[]}>();
  for(const record of records) {
    if(!record.customer||!record.lines.some(line=>line.prepaid)&&!record.payments.some(payment=>payment.method==="Prepaid"))continue;
    const phone=phoneKey(record.customer.phone),group=groups.get(phone)??{phone,name:clients.find(client=>phoneKey(client.phone)===phone)?.name??record.customer.name,created:record.createdAt,history:[]};
    if(record.createdAt<group.created)group.created=record.createdAt;
    for(const line of record.lines.filter(line=>line.prepaid)) {
      const paid=record.paymentStatus==="Paid",posted=record.payments.map(payment=>payment.recordedAt).sort().at(-1)??record.createdAt;
      group.history.push({date:paid?posted:record.createdAt,invoice:record.invoice,type:"Top-up",principal:roundMoney(line.prepaid!.amount*line.quantity),bonus:roundMoney(line.prepaid!.bonus*line.quantity),credit:paid?roundMoney(line.prepaid!.credit*line.quantity):0,redeemed:0,balance:0,status:paid?"Credited":"Awaiting full payment"});
    }
    for(const payment of record.payments.filter(payment=>payment.method==="Prepaid"))group.history.push({date:payment.recordedAt,invoice:record.invoice,type:"Redemption",principal:0,bonus:0,credit:0,redeemed:payment.amount,balance:0,status:"Recorded"});
    groups.set(phone,group);
  }
  return [...groups.values()].map(group=>{
    let running=0;const history=group.history.sort((a,b)=>a.date.localeCompare(b.date)||b.credit-a.credit).map(row=>{running=roundMoney(running+row.credit-row.redeemed);return {...row,balance:running};});
    return {...group,history,balance:prepaidBalance(group.phone,records)};
  });
}

export function feedbackReportRows(entries:ReportEntry[],clients:Client[],records:Transaction[],window:ReportWindow) {
  return entries.filter(entry=>entry.kind==="Feedback"&&inWindow(entry.date,window)).map(entry=>({id:entry.id,name:clients.find(client=>phoneKey(client.phone)===phoneKey(entry.phone))?.name??"Archived client",phone:entry.phone,invoice:records.find(record=>record.invoice===entry.reference&&record.customer&&phoneKey(record.customer.phone)===phoneKey(entry.phone))?.invoice??"",date:entry.date,feedback:`${entry.rating}/5${entry.notes?` — ${entry.notes}`:""}`,reference:entry.reference}));
}

const timeMinutes=(time:string)=>{const [hour,minute,second="0"]=time.split(":");return Number(hour)*3600+Number(minute)*60+Number(second);};
export function attendanceReport(entries:ReportEntry[],settings:StaffSetting[],staff:StaffMember|undefined,year:number,month:number) {
  if(!staff||!Number.isInteger(year)||year<1900||year>9999||!Number.isInteger(month)||month<1||month>12)return {rows:[],working:0,present:0,leaves:0,notSet:0,minutes:0};
  const length=new Date(Date.UTC(year,month,0)).getUTCDate(),prefix=`${year}-${String(month).padStart(2,"0")}`;
  const rows=Array.from({length},(_,index)=>{
    const date=`${prefix}-${String(index+1).padStart(2,"0")}`,dayIndex=(new Date(date+"T00:00:00Z").getUTCDay()+6)%7;
    const scheduled=staffScheduleOnDate(settings,staff.id,date)?.schedule?.days[dayIndex],leave=staffTimeOffOnDate(settings,staff.id,date),closed=businessClosureOnDate(settings,date);
    const records=entries.filter(entry=>entry.kind==="Attendance"&&entry.staffId===String(staff.id)&&entry.date===date);
    const logs=records.filter(entry=>entry.checkIn).sort((a,b)=>a.checkIn!.localeCompare(b.checkIn!));
    const intervals=logs.filter(entry=>entry.checkOut).map(entry=>({start:timeMinutes(entry.checkIn!),end:timeMinutes(entry.checkOut!)}));let minutes=0,end=-1;
    for(const interval of intervals){minutes+=Math.max(0,interval.end-Math.max(end,interval.start));end=Math.max(end,interval.end);} minutes=Math.floor(minutes/60);
    const status=logs.length?"Present":records.find(entry=>entry.attendanceStatus)?.attendanceStatus??(leave?"Leave":closed?"Closed":scheduled&&!scheduled.working?"Off":"Not Set");
    const employed=(!staff.startDate||date>=staff.startDate)&&(!staff.endDate||date<=staff.endDate);
    const working=employed&&!!scheduled?.working&&!closed;
    return {date,shift:employed&&scheduled?.working?scheduleIntervals(scheduled).map(period=>`${period.startTime} - ${period.endTime}`).join(", "):"",checkIn:logs[0]?.checkIn??"",checkOut:logs.flatMap(entry=>entry.checkOut?[entry.checkOut]:[]).sort().at(-1)??"",minutes,status:employed||records.length?status:"Not Employed",working};
  });
  return {rows,working:rows.filter(row=>row.working).length,present:rows.filter(row=>row.status==="Present").length,leaves:rows.filter(row=>row.status==="Leave").length,notSet:rows.filter(row=>row.status==="Not Set").length,minutes:rows.reduce((sum,row)=>sum+row.minutes,0)};
}

export function attendanceRangeReport(entries:ReportEntry[],settings:StaffSetting[],staff:StaffMember|undefined,window:ReportWindow) {
  const rows:ReturnType<typeof attendanceReport>["rows"]=[];
  if(window&&window.from<=window.to) {
    const from=new Date(window.from+"T00:00:00Z"),to=new Date(window.to+"T00:00:00Z");
    if((to.getTime()-from.getTime())/86400000>3660)return {rows,working:0,present:0,leaves:0,notSet:0,minutes:0,error:"For attendance, choose a range of no more than 10 years."};
    for(let year=from.getUTCFullYear(),month=from.getUTCMonth()+1;year<to.getUTCFullYear()||year===to.getUTCFullYear()&&month<=to.getUTCMonth()+1;) {
      rows.push(...attendanceReport(entries,settings,staff,year,month).rows.filter(row=>inWindow(row.date,window)));
      if(month===12){year++;month=1;}else month++;
    }
  }
  return {rows,working:rows.filter(row=>row.working).length,present:rows.filter(row=>row.status==="Present").length,leaves:rows.filter(row=>row.status==="Leave").length,notSet:rows.filter(row=>row.status==="Not Set").length,minutes:rows.reduce((sum,row)=>sum+row.minutes,0),error:""};
}

