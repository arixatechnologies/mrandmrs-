"use client";
import { displayDate } from "@/lib/date-display";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { ArrowDownUp } from "lucide-react";
import { useTransactions } from "@/lib/transaction-store";
import { useToday, useWorkspaceData } from "@/lib/workspace-store";
import { type TransactionRange } from "@/lib/transactions";
import { attendanceRangeReport, clientReportRows, feedbackReportRows, membershipReports, prepaidBalanceReports, rewardBalanceRows } from "@/lib/client-operational-reports";
import { formatINR } from "@/lib/money";
import { clientMobileLabel } from "@/lib/client-list";
import { ReportNavigation } from "./report-navigation";
import { DataOptions } from "./data-options";
import { OverlayPanel } from "./overlay-panel";
import { ReportImportDialog } from "./report-import-dialog";
import { reportDateLabel, ReportPeriodControls } from "./report-period-controls";

export const clientOperationalSections=["Notifications","Membership","Clients","Reward Points","Prepaid","Feedback","Attendance"] as const;
export type ClientOperationalSection=typeof clientOperationalSections[number];
type Cell=string|number|null;
type ReportRow={id:string|number;values:Cell[];render?:Record<number,ReactNode>;status?:string};
import { emptyReportWindow, reportPeriod } from "@/lib/report-period";

const stamp=(date:string)=>date?new Date(date).toLocaleString("en-GB",{day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",timeZone:"Asia/Kolkata"}):"—";
const clock=(time:string)=>{if(!time)return "—";const [hour,minute]=time.split(":").map(Number);return `${String(hour%12||12).padStart(2,"0")}:${String(minute).padStart(2,"0")} ${hour<12?"AM":"PM"}`;};
const hours=(minutes:number)=>`${Math.floor(minutes/60)}h${minutes%60?` ${minutes%60}m`:""}`;

function ReportTable({headings,rows,sortable=[],money=[],className=""}:{headings:string[];rows:ReportRow[];sortable?:number[];money?:number[];className?:string}) {
  const [sort,setSort]=useState<{index:number;desc:boolean}|null>(null);
  const sorted=sort?[...rows].sort((a,b)=>{
    const first=a.values[sort.index],second=b.values[sort.index];
    const comparison=first===null?second===null?0:1:second===null?-1:typeof first==="number"&&typeof second==="number"?first-second:String(first).localeCompare(String(second),"en",{numeric:true,sensitivity:"base"});
    return comparison*(sort.desc?-1:1);
  }):rows;
  return <div className="reference-report-scroll"><table className={`reference-report-table client-ops-table ${className}`}><thead><tr>{headings.map((heading,index)=><th key={heading} scope="col" aria-sort={sort?.index===index?sort.desc?"descending":"ascending":"none"}>{sortable.includes(index)?<button aria-label={`Sort by ${heading}`} onClick={()=>setSort({index,desc:sort?.index===index?!sort.desc:false})}>{heading}<ArrowDownUp size={14}/></button>:heading}</th>)}</tr></thead><tbody>{sorted.length?sorted.map(row=><tr key={row.id}>{row.values.map((value,index)=><td key={index} title={row.status} data-label={headings[index]}>{row.render?.[index]??(value===null||value===""?"—":money.includes(index)?formatINR(Number(value)):typeof value==="string"?displayDate(value):value)}</td>)}</tr>):<tr><td colSpan={headings.length} className="report-empty-cell">No data found!</td></tr>}</tbody></table></div>;
}

export function ClientOperationalReports({section,onSection}:{section:ClientOperationalSection;onSection:(section:string)=>void}) {
  const records=useTransactions(),today=useToday();
  const [clients]=useWorkspaceData("clients"),[staff]=useWorkspaceData("staff"),[settings]=useWorkspaceData("staffSettings"),[entries]=useWorkspaceData("reportEntries"),[automations]=useWorkspaceData("automations");
  const [range,setRange]=useState<TransactionRange>("today"),[anchor,setAnchor]=useState<string|null>(null),[end,setEnd]=useState<string|null>(null),[variant,setVariant]=useState("default"),[advanced,setAdvanced]=useState("");
  const [staffChoice,setStaffChoice]=useState(""),[attendanceMonth,setAttendanceMonth]=useState<string|null>(null),[attendanceYear,setAttendanceYear]=useState<string|null>(null);
  const [historyPhone,setHistoryPhone]=useState(""),[importOpen,setImportOpen]=useState(false);
  const date=anchor??today,customEnd=end??today,isAttendance=section==="Attendance",month=attendanceMonth??today.slice(5,7),year=attendanceYear??today.slice(0,4);
  const period=reportPeriod(isAttendance&&year&&month?`month:${year}-${month}`:range,date,customEnd),window=period.window??emptyReportWindow,staffId=staffChoice||String(staff[0]?.id??"");
  const attendanceYears=[...new Set([...(today?Array.from({length:12},(_,index)=>String(Number(today.slice(0,4))+1-index)):[]),...entries.filter(entry=>entry.kind==="Attendance").map(entry=>entry.date.slice(0,4)),...(year?[year]:[])])].sort((a,b)=>Number(b)-Number(a));
  const staffOptions=[...staff,...Array.from(new Set(entries.filter(entry=>entry.kind==="Attendance").map(entry=>entry.staffId))).filter(id=>!staff.some(member=>String(member.id)===id)).map(id=>({id:Number(id),name:`Archived staff #${id}`,mobile:"",email:"",active:false}))];
  const attendance=attendanceRangeReport(entries,settings,staffOptions.find(member=>String(member.id)===staffId),window);
  const memberships=membershipReports(records,today),wallets=prepaidBalanceReports(records,clients),wallet=wallets.find(row=>row.phone===historyPhone);
  let title="",note="",options:[string,string][]=[],headings:string[]=[],rows:ReportRow[]=[],money:number[]=[],sortable:number[]=[],metrics:[string,string|number][]=[];
  const dated=!["Reward Points","Prepaid","Attendance"].includes(section),hasFilter=section!=="Reward Points";
  const inPeriod=(date:string)=>!!date&&date>=window.from&&date<=window.to;
  const error=(dated||isAttendance?period.error:"")||(isAttendance?attendance.error:"");
  if(section==="Notifications") {
    title="Notification Report";options=[["default","WhatsApp Report"],["sms","SMS Report"],["configurations","Saved notification configurations"]];
    if(variant==="configurations") {headings=["Automation","Channel","Schedule (days)","Status"];rows=automations.map(item=>({id:item.id,values:[item.id,item.channel,item.days,"Draft — not sent"]}));note="Saved configurations are drafts, not delivery history. No messages are sent until a delivery provider and scheduler are connected.";}
    else {headings=["Message Type","Total Count","Sent","Failed",variant==="sms"?"SMS Deducted":"WhatsApp Deducted"];note="No delivery provider is connected. Draft campaigns, templates and automation settings do not count as sent messages or deducted credits.";}
  }
  if(section==="Membership") {
    title=variant==="default"?"All Active Membership Reports":"Membership Purchase Reports";options=[["default","All active Membership"],["all","All membership purchases"],["expired","Expired Membership"],["unpaid","Unpaid membership purchases"]];
    headings=["Membership Name","Client","Mobile","Start Date","Expiry Date","No. of Visits","Price","Sold By"];money=[6];sortable=[0,1,3,4,5,6];
    rows=memberships.rows.filter(row=>inPeriod(row.start)).filter(row=>variant==="all"?true:variant==="unpaid"?!row.paid:variant==="expired"?row.paid&&!!row.expiry&&row.expiry<today:row.active).map(row=>({id:row.id,values:[row.name,row.client,clientMobileLabel(row.phone),row.start,row.expiry,row.visits,row.price,row.soldBy],render:{3:reportDateLabel(row.start),4:row.expiry?reportDateLabel(row.expiry):"—"},status:`Invoice ${row.invoice}. ${row.paid?"Paid purchase":"Awaiting full payment"}`}));
    metrics=[["Active Membership Count",memberships.active],["New Membership this month",memberships.newThisMonth],["Membership expired this month",memberships.expiredThisMonth]];
    note="Range filters purchase dates. Summary cards remain current lifetime membership statistics. Paid purchases and original billed validity determine active membership; unknown validity stays unclassified. Visits are recorded retail/service checkouts during validity, not membership-redemption logs. Catalogue edits do not change earlier purchases.";
  }
  if(section==="Clients") {
    title="Client List Report";options=[["default","Client List Reports"]];headings=["Client Name","Gender","Age","Mobile","Email","Added On","First Visited","Last Visited","Total Visits","Total Sales"];sortable=[0,1,2,5,6,7,8,9];money=[9];
    rows=clientReportRows(clients,records,today,window,advanced).map(row=>({id:row.id,values:[row.name,row.gender,row.age,clientMobileLabel(row.mobile),row.email,row.added,row.first,row.last,row.totalVisits,row.totalSales],render:{5:row.added?reportDateLabel(row.added):"—",6:row.first?reportDateLabel(row.first):"—",7:row.last?reportDateLabel(row.last):"—"}}));
    note="Date range filters the last visit. First/last visits use saved sales; clients without a recorded visit do not match a visit-date range. Total Visits and Total Sales are lifetime saved sales, excluding credit purchases and tips. Age needs a recorded date of birth. Added On remains blank when a registration date was not recorded.";
  }
  if(section==="Reward Points") {title="Reward Point Report";headings=["Customer Name","Mobile","Reward Points"];sortable=[0,2];rows=rewardBalanceRows(entries,clients).map(row=>({id:row.phone,values:[row.name,clientMobileLabel(row.phone),row.points]}));note="Balances include all imported historical points, including negative redemptions. Automatic earning and checkout redemption are not configured.";}
  if(section==="Prepaid") {
    title="Prepaid Balance Report";options=[["default","Prepaid Balance"]];headings=["Created Date","Client","Mobile","Prepaid Balance","Action"];sortable=[0,1,3];money=[3];
    rows=wallets.map(row=>({id:row.phone,values:[row.created,row.name,clientMobileLabel(row.phone),row.balance,"View History"],render:{0:stamp(row.created),4:<button className="client-report-link" onClick={()=>setHistoryPhone(row.phone)}>View History</button>}}));note="Current balances use all fully paid top-ups (including bonuses) minus recorded prepaid redemptions. Zero-balance wallets stay visible; incomplete top-ups do not create available credit.";
  }
  if(section==="Feedback") {title="Client Feedback Report";options=[["default","Client feedback report"]];headings=["Customer Name","Mobile number","Invoice number","Response Date","Feedback"];rows=feedbackReportRows(entries,clients,records,window).map(row=>({id:row.id,values:[row.name,clientMobileLabel(row.phone),row.invoice,row.date,row.feedback],render:{2:row.invoice?<Link href={`/invoices/transactions?invoice=${encodeURIComponent(row.invoice)}`}>{row.invoice}</Link>:"—",3:reportDateLabel(row.date)},status:`Imported reference: ${row.reference}`}));note="Recorded/imported feedback only. An invoice is shown only when the imported reference matches that client's saved invoice.";}
  if(section==="Attendance") {
    title="Attendance Report";options=[["default","Attendance Summary"],["daily","Daily Attendance"],["monthly","Monthly Attendance"]];headings=["Date","Shift Time","First Check-in","Last Check-out","Total Hours","Status"];
    rows=attendance.rows.map(row=>({id:row.date,values:[row.date,row.shift,row.checkIn,row.checkOut,row.minutes?hours(row.minutes):"",row.status],render:{0:reportDateLabel(row.date),1:row.shift?row.shift.split(", ").map(period=>period.split(" - ").map(clock).join(" - ")).join(", "):"—",2:clock(row.checkIn),3:clock(row.checkOut),5:<span className={`attendance-report-status ${row.status.toLowerCase().replaceAll(" ","-")}`}>{row.status}</span>}}));
    if(variant==="daily") {
      title="Daily Attendance Report";
      rows=rows.filter(row=>attendance.rows.find(day=>day.date===row.id)?.checkIn);
    }
    if(variant==="monthly") {
      title="Monthly Attendance Report";headings=["Month","Staff","Working Days","Present","Leaves","Not Set","Total Working Hours"];
      const member=staffOptions.find(member=>String(member.id)===staffId);
      rows=member&&year&&month?[{id:staffId,values:[new Date(`${year}-${month}-01T00:00:00Z`).toLocaleDateString("en-GB",{month:"long",year:"numeric",timeZone:"UTC"}),member.name,attendance.working,attendance.present,attendance.leaves,attendance.notSet,roundHours(attendance.minutes)]}]:[];
    }
    metrics=[["Working Days",attendance.working],["Present",attendance.present],["Leaves",attendance.leaves],["Not Set",attendance.notSet],["Total Working Hours",roundHours(attendance.minutes)]];
    note=`${variant==="daily"?"Daily Attendance shows dates with recorded check-ins. ":variant==="monthly"?"Monthly Attendance summarizes the selected staff member and month. ":"Attendance Summary includes every date in the selected month. "}Shift times come from saved staff schedules; attendance comes from manual or imported records, not biometric tracking. Open check-ins do not add hours until checked out. Overlapping attendance periods are counted once. Missing records are labelled Not Set, never automatically Absent.`;
  }
  const exportRows:unknown[][]=[headings,...rows.map(row=>row.values)];
  return <main className={`reports-workspace reference-reports client-operational-report report-${section.toLowerCase().replaceAll(" ","-")}`}><header><h1>Reports</h1><h2>{title} {(dated||isAttendance)&&<small>{window?`(From ${reportDateLabel(window.from,true)} To ${reportDateLabel(window.to,true)} )`:"(All dates)"}</small>}</h2>{error?<button className="data-options-trigger" disabled>Export</button>:<DataOptions label="reports" triggerLabel="Export" exportOnly filename={`${section.toLowerCase().replaceAll(" ","-")}-report.csv`} rows={exportRows}/>}</header><div className="reports-layout"><ReportNavigation section={section} onSection={onSection}/><section>
    {hasFilter&&<div className={`reference-report-filters client-ops-filters ${section==="Clients"?"with-advanced":section==="Attendance"?"with-attendance":!dated?"report-type-only":""}`}>{options.length>0&&<label>Reports<select aria-label="Report variant" value={variant} onChange={event=>setVariant(event.target.value)}>{options.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>}{section==="Clients"&&<label>Advanced Filter<select aria-label="Client report advanced filter" value={advanced} onChange={event=>setAdvanced(event.target.value)}><option value="">Choose filters</option><optgroup label="Client segment">{["active","churn","inactive"].map(value=><option key={value} value={`segment:${value}`}>{value[0].toUpperCase()+value.slice(1)} clients</option>)}</optgroup><optgroup label="Gender">{["Male","Female","Other","Others"].map(value=><option key={value} value={`gender:${value}`}>{value}</option>)}</optgroup></select></label>}{dated&&<ReportPeriodControls range={range} date={date} end={customEnd} onEnd={setEnd} today={today} onDate={setAnchor} onRange={setRange}/>}{section==="Attendance"&&<><label>Month<select aria-label="Attendance month" value={month} onChange={event=>setAttendanceMonth(event.target.value)}>{!month&&<option value="">Choose month</option>}{Array.from({length:12},(_,index)=><option key={index} value={String(index+1).padStart(2,"0")}>{new Date(Date.UTC(2000,index,1)).toLocaleDateString("en-GB",{month:"long",timeZone:"UTC"})}</option>)}</select></label><label>Year<select aria-label="Attendance year" value={year} onChange={event=>setAttendanceYear(event.target.value)}>{!year&&<option value="">Choose year</option>}{attendanceYears.map(value=><option key={value}>{value}</option>)}</select></label><label>Staff<select aria-label="Attendance staff" value={staffId} onChange={event=>setStaffChoice(event.target.value)}>{!staffId&&<option value="">Choose staff</option>}{staffOptions.map(member=><option key={member.id} value={member.id}>{member.name}</option>)}</select></label></>}</div>}
    {today&&error&&<p className="report-period-error" role="alert">{error}</p>}
    {metrics.length>0&&<div className={`client-report-metrics ${section==="Attendance"?"attendance-metrics":""}`}>{metrics.map(([label,value])=><article key={label}><span>{label}</span><b>{value}</b></article>)}</div>}
    <ReportTable key={`${section}:${variant}`} headings={headings} rows={rows} sortable={sortable} money={money} className={section==="Clients"?"client-list-report-table":section==="Reward Points"?"reward-report-table":""}/>
    <p className="reference-report-note">{note}{["Reward Points","Feedback","Attendance"].includes(section)&&<> <button className="client-report-link" onClick={()=>setImportOpen(true)}>Import recorded entries</button></>}</p>
    </section></div>
    {wallet&&<OverlayPanel title={`${wallet.name} — Prepaid History`} className="prepaid-report-history" onClose={()=>setHistoryPhone("")}><div className="prepaid-report-summary"><span>Current prepaid balance</span><b>{formatINR(wallet.balance)}</b></div><ReportTable headings={["Date","Invoice","Type","Principal","Bonus","Credit Added","Redeemed","Balance","Status"]} money={[3,4,5,6,7]} rows={wallet.history.map((row,index)=>({id:index,values:[stamp(row.date),row.invoice,row.type,row.principal,row.bonus,row.credit,row.redeemed,row.balance,row.status],render:{1:<Link href={`/invoices/transactions?invoice=${encodeURIComponent(row.invoice)}`}>{row.invoice}</Link>}}))}/></OverlayPanel>}
    {importOpen&&<ReportImportDialog section={section} onClose={()=>setImportOpen(false)}/>}
  </main>;
}
function roundHours(minutes:number) {return Math.round(minutes/60*100)/100;}
