import { transactionWindow, type TransactionRange } from "./transactions";

export const emptyReportWindow = {from:"9999-12-31",to:"0001-01-01"};
export function reportPeriod(range:TransactionRange,date:string,end:string) {
  const valid=(value:string)=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+"T00:00:00Z"))&&new Date(value+"T00:00:00Z").toISOString().slice(0,10)===value;
  if(!valid(date)||range==="custom"&&!valid(end))return {window:null,error:range==="custom"?"Choose a valid start and end date.":"Choose a valid date."};
  if(range==="custom"&&end<date)return {window:null,error:"End date must not precede the start date."};
  return {window:transactionWindow(range,date,end),error:""};
}
