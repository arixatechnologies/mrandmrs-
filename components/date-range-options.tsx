import { dateRangeOptions } from "@/lib/date-range";
import { transactionWindow, type TransactionRange } from "@/lib/transactions";

export function DateRangeOptions({today,value,currentMonthLabel}:{today:string;value:TransactionRange;currentMonthLabel?:string}) {
  const options=dateRangeOptions(today);
  // Keep internal all-history links and older saved chart selections readable,
  // without adding them to the reference dropdown's visible choices.
  const fallback=value==="all"||options.some(([key])=>key===value)?null:value==="this-month"||value==="last-month"?transactionWindow(value,today)?.from.slice(0,7):value;
  return <>{options.map(([key,label])=><option key={key} value={key}>{label}</option>)}<option value="all" hidden>All dates</option>{(fallback||value==="this-month"&&currentMonthLabel)&&<option value={value} hidden>{value==="this-month"&&currentMonthLabel?currentMonthLabel:fallback}</option>}</>;
}
