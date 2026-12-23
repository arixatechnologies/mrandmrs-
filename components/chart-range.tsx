"use client";
import { FormattedDateInput } from "./formatted-date-input";

import { useState } from "react";
import { useToday } from "@/lib/workspace-store";
import { transactionWindow, type TransactionRange } from "@/lib/transactions";
import { type DateWindow } from "@/lib/date-range";
import { reportPeriod, emptyReportWindow } from "@/lib/report-period";
import { DateRangeOptions } from "./date-range-options";

export type ChartPeriod={range:TransactionRange;custom?:DateWindow};
export function chartPeriodWindow(period:ChartPeriod,anchor:string) {
  return reportPeriod(period.range,period.range==="custom"?period.custom?.from??anchor:anchor,period.custom?.to??anchor).window??emptyReportWindow;
}
export function useChartPeriod(anchor:string) {
  const today=useToday();
  const [period,setPeriod]=useState<ChartPeriod>({range:"this-month"});
  return {range:period.range,custom:period.custom,window:period.range==="all"?null:chartPeriodWindow(period,today||anchor),onChange:(range:TransactionRange,custom?:DateWindow)=>setPeriod({range,custom})};
}
export function ChartRange({ label, value, custom, onChange }: { label: string; value: TransactionRange; custom?:DateWindow; onChange: (range: TransactionRange,custom?:DateWindow) => void }) {
  const today=useToday();
  const start=custom?.from??today,to=custom?.to??today,error=value==="custom"?reportPeriod(value,start,to).error:"";
  const selected:TransactionRange=value==="last-month"&&today?`month:${transactionWindow(value,today)!.from.slice(0,7)}`:value;
  return <div className="chart-range-control"><select className="chart-range-select" aria-label={`${label} range`} value={selected} onChange={event=>onChange(event.target.value as TransactionRange,{from:start,to})}><DateRangeOptions today={today} value={selected} currentMonthLabel="Current Month"/></select>{value==="custom"&&<div className="chart-custom-dates"><label>From<FormattedDateInput aria-label={`${label} start date`}  value={start} onChange={event=>onChange("custom",{from:event.target.value,to})}/></label><label>To<FormattedDateInput aria-label={`${label} end date`}  min={start} value={to} onChange={event=>onChange("custom",{from:start,to:event.target.value})}/></label>{error&&<small role="alert">{error}</small>}</div>}</div>;
}
