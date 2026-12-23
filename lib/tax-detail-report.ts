import type { Transaction } from "./transactions";
import { indiaDate } from "./transactions";
import { roundMoney } from "./workspace-data";
import { billedReportLines } from "./sales-appointment-reports";

export const taxDetailGroups=["Service","Products","Custom Item","Membership","Packages","Prepaid","Gift Card"];
const kinds=["services","products","custom","memberships","packages","prepaid","gift-cards"];
export const taxDetailHeadings=["Date","Invoice no","Client name","Contact no",...taxDetailGroups.flatMap(name=>[`${name} value`,`${name} tax`]),"Total discount","Total net total","Total tax","Invoice value","Prepaid payment","Gift card payment","Rewards payment","Complimentary payment","Digital payment","Cash payment","Card payment"];

/** Original billed snapshots, not current catalogue values or estimated payments. */
export function taxDetailReport(records:readonly Transaction[]) {
  const rows=records.map(record=>{
    const values=Array<number>(14).fill(0);let discount=0;
    for(const item of billedReportLines(record)) {
      const index=kinds.indexOf(item.kind)*2;
      values[index]=roundMoney(values[index]+item.net);values[index+1]=roundMoney(values[index+1]+item.tax);discount=roundMoney(discount+item.discount);
    }
    // Extra invoice charges are services; preserve the original invoice's tax remainder.
    values[0]=roundMoney(values[0]+record.charges);
    values[1]=roundMoney(values[1]+record.tax-values.filter((_,index)=>index%2===1).reduce((sum,value)=>sum+value,0));
    const payment=(methods:string[])=>roundMoney(record.payments.filter(entry=>methods.includes(entry.method)).reduce((sum,entry)=>sum+entry.amount,0));
    return [indiaDate(record.createdAt),record.invoice,record.customer?.name??"Walk-in",record.customer?.phone??"—",...values,discount,roundMoney(record.total-record.tax-record.tips),record.tax,record.total,payment(["Prepaid"]),payment(["Gift Card"]),payment(["Rewards"]),payment(["Complimentary"]),payment(["UPI","Bank Transfer"]),payment(["Cash"]),payment(["Card"])];
  });
  const totals=taxDetailHeadings.map((_,index)=>index<4?index===0?"Total":"":roundMoney(rows.reduce((sum,row)=>sum+Number(row[index]),0)));
  return {rows,totals,totalBills:rows.length,totalValue:roundMoney(records.reduce((sum,record)=>sum+record.total,0)),totalTax:roundMoney(records.reduce((sum,record)=>sum+record.tax,0)),csv:[taxDetailHeadings,...rows,...(rows.length?[totals]:[])]};
}
