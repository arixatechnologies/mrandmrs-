import { shiftDate, transactionWindow, type TransactionRange } from "./transactions";

export type DateWindow={from:string;to:string};
export const shortDate=(date:string)=>date?new Date(date+"T00:00:00Z").toLocaleDateString("en-GB",{day:"2-digit",month:"short",timeZone:"UTC"}):"";
export function dateRangeOptions(today:string):[TransactionRange,string][] {
  const week=today?transactionWindow("this-week",today):null,last=today?transactionWindow("last-week",today):null;
  const span=(period:DateWindow|null)=>period?` (${shortDate(period.from)} - ${shortDate(period.to)})`:"";
  const options:[TransactionRange,string][]=[
    ["today",`Today${today?` (${shortDate(today)})`:""}`],
    ["yesterday",`Yesterday${today?` (${shortDate(shiftDate(today,-1))})`:""}`],
    ["this-week",`This week${span(week)}`],["last-week",`Last week${span(last)}`],
    ["last-30",`Last 30 days${span(today?transactionWindow("last-30",today):null)}`],["custom","Custom Range"],
  ];
  if(!today)return options;
  for(let offset=0;offset<=12;offset++) {
    const month=new Date(today+"T00:00:00Z");month.setUTCDate(1);month.setUTCMonth(month.getUTCMonth()-offset);
    options.push([`month:${month.toISOString().slice(0,7)}`,month.toLocaleDateString("en-GB",{month:"short",year:"numeric",timeZone:"UTC"})]);
  }
  return options;
}
export function dashboardPeriodLabel(range:TransactionRange,today:string,date:string,end:string) {
  if(range==="this-month")return "Current month";
  if(range==="today"&&date===today)return "Today";
  if(range==="yesterday"&&date===today)return "Yesterday";
  if(range.startsWith("month:"))return dateRangeOptions(today).find(([key])=>key===range)?.[1]??range.slice(6);
  if(["this-week","last-week","last-30"].includes(range)&&date===today)return dateRangeOptions(today).find(([key])=>key===range)?.[1]??"";
  const period=transactionWindow(range,date,end);
  const label=(day:string)=>new Date(day+"T00:00:00Z").toLocaleDateString("en-GB",{day:"2-digit",month:"short",year:"numeric",timeZone:"UTC"});
  return period?period.from===period.to?label(period.from):`From ${label(period.from)} To ${label(period.to)}`:"All dates";
}
/** Label a specific calendar day relative to today, without assigning a range to it. */
export function dashboardDayLabel(day:string,today:string) {
  if (!day || !today) return "Date";
  if (day === today) return "Today";
  if (day === shiftDate(today,-1)) return "Yesterday";
  if (day < today) return "Past Today";
  return "Future date";
}
/** Compact caption and a single, fully dated interval for the dashboard control. */
export function dashboardRangeCaption(range:TransactionRange,today:string) {
  if (range === "custom") return "Custom range";
  if (range === "this-month") return "Current month";
  if (range === "last-month") return "Last month";
  return dateRangeOptions(today).find(([key])=>key===range)?.[1].replace(/ \(.*\)$/, "") ?? "Selected range";
}
export function dashboardDateSpan(window:DateWindow) {
  const format=(day:string)=>new Date(day+"T00:00:00Z").toLocaleDateString("en-GB",{weekday:"short",day:"2-digit",month:"short",year:"numeric",timeZone:"UTC"});
  return `${format(window.from)} - ${format(window.to)}`;
}
/** Move by the selected period, preserving full calendar months and custom lengths. */
export function moveDateRange(range:TransactionRange,date:string,end:string,direction:number):{range:TransactionRange;date:string;end:string} {
  const period=transactionWindow(range,date,end);
  if(!period)return {range,date,end};
  if(range.startsWith("month:")||range==="this-month"||range==="last-month") {
    const next=new Date(period.from+"T00:00:00Z");next.setUTCMonth(next.getUTCMonth()+direction);
    return {range:`month:${next.toISOString().slice(0,7)}`,date,end};
  }
  const length=Math.round((Date.parse(period.to)-Date.parse(period.from))/86400000)+1;
  if(range==="custom")return {range,date:shiftDate(date,length*direction),end:shiftDate(end,length*direction)};
  return {range:range==="last-week"?"this-week":range==="yesterday"?"today":range,date:shiftDate(range==="last-week"||range==="yesterday"?period.from:date,length*direction),end};
}
