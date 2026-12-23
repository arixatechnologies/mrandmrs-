"use client";
import { FormattedDateInput } from "./formatted-date-input";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { type TransactionRange } from "@/lib/transactions";
import { moveDateRange } from "@/lib/date-range";
import { DateRangeOptions } from "./date-range-options";

import { reportPeriod } from "@/lib/report-period";

export const reportDateLabel=(date:string,weekday=false)=>date?new Date(date+"T00:00:00Z").toLocaleDateString("en-GB",{day:"2-digit",month:"short",year:"numeric",...(weekday?{weekday:"short" as const}:{}),timeZone:"UTC"}):"";
export function ReportPeriodControls({range,date,end,today,onRange,onDate,onEnd}:{range:TransactionRange;date:string;end:string;today:string;onEnd:(date:string)=>void;onRange:(range:TransactionRange)=>void;onDate:(date:string)=>void}) {
  const {window,error}=reportPeriod(range,date,end);
  const move=(direction:number)=>{
    if(!date||error)return;
    const next=moveDateRange(range,date,end,direction);onRange(next.range);onDate(next.date);onEnd(next.end);
  };
  return <><label>Range<select aria-label="Report date range" value={range} onChange={event=>{onRange(event.target.value as TransactionRange);if(event.target.value!=="custom")onDate(today);}}><DateRangeOptions today={today} value={range}/></select></label>{range==="custom"?<div className="report-custom-dates"><label>From<FormattedDateInput  aria-label="Report start date" value={date} onChange={event=>onDate(event.target.value)}/></label><label>To<FormattedDateInput  aria-label="Report end date" min={date} value={end} onChange={event=>onEnd(event.target.value)}/></label></div>:<div className="reference-report-date"><span>Date</span><div className="reference-date-controls"><button aria-label="Previous report period" disabled={!date} onClick={()=>move(-1)}><ChevronLeft size={20}/></button><button className="reference-date-today" disabled={!today} onClick={()=>{onDate(today);onRange("today");}}>Today</button><label><span>{window&&window.from!==window.to?`${reportDateLabel(window.from)} - ${reportDateLabel(window.to)}`:reportDateLabel(window?.from??date,true)||"Choose date"}</span><input aria-label="Report date" type="date" value={date} onChange={event=>{if(event.target.value){onDate(event.target.value);onRange("today");}}}/></label><button aria-label="Next report period" disabled={!date} onClick={()=>move(1)}><ChevronRight size={20}/></button></div></div>}</>;
}
