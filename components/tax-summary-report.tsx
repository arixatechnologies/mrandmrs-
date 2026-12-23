"use client";

import Link from "next/link";
import { formatINR } from "@/lib/money";
import { type Transaction, type TransactionRange } from "@/lib/transactions";
import { taxDetailReport, taxDetailGroups, taxDetailHeadings } from "@/lib/tax-detail-report";
import { DataOptions } from "./data-options";
import { ReportNavigation } from "./report-navigation";

import { ReportPeriodControls } from "./report-period-controls";

const compactMoney=(value:number)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",minimumFractionDigits:0,maximumFractionDigits:2}).format(value);
const dateLabel = (date: string, weekday = false) => date ? new Intl.DateTimeFormat("en-GB", {day:"2-digit",month:"short",year:"numeric",...(weekday?{weekday:"short" as const}:{})}).format(new Date(date+"T12:00:00Z")).replaceAll(",", "") : "";

export function TaxSummaryReport({records,sections,onSection,range,onRange,date,onDate,today,windowRange,end,onEnd,error}: {
  records: Transaction[]; sections: readonly string[]; onSection: (section:string)=>void;
  range: TransactionRange; onRange: (range:string)=>void; date:string; onDate:(date:string)=>void;
  end:string;onEnd:(date:string)=>void;error:string;today:string; windowRange:{from:string;to:string}|null;
}) {
  const report = taxDetailReport(records);
  return <main className="reports-workspace tax-summary-report">
    <header><h1>Reports</h1><h2>Taxes summary Report <small>{windowRange?`(From ${dateLabel(windowRange.from,true)} To ${dateLabel(windowRange.to,true)} )`:"(All dates)"}</small></h2>{error?<button className="data-options-trigger" disabled>Export</button>:<DataOptions label="tax report" triggerLabel="Export" exportOnly filename="tax-summary-report.csv" rows={report.csv}/>}</header>
    <div className="reports-layout"><ReportNavigation section="Tax report" onSection={onSection}/>
      <section>
        <div className="tax-report-filters">
          <label>Reports<select aria-label="Report type" value="Tax report" onChange={event=>onSection(event.target.value)}>{sections.map(section=><option key={section} value={section}>{section==="Tax report"?"Tax Report":section}</option>)}</select></label>
          <ReportPeriodControls range={range} date={date} end={end} today={today} onRange={onRange} onDate={onDate} onEnd={onEnd}/>
        </div>
        {today&&error&&<p className="report-period-error" role="alert">{error}</p>}
        <div className="tax-summary-metrics">{[["Total bills",String(report.totalBills)],["Total Value",formatINR(report.totalValue)],["Total Tax Value",formatINR(report.totalTax)]].map(([label,value])=><article key={label}><span>{label}</span><b>{value}</b></article>)}</div>
        <div className="connected-report-scroll tax-report-scroll" role="region" aria-label="Tax report columns" tabIndex={0}><table className="connected-report-table tax-report-table tax-detail-table"><colgroup><col className="tax-date-column"/><col className="tax-invoice-column"/><col className="tax-client-column"/><col className="tax-contact-column"/><col span={taxDetailHeadings.length-4} className="tax-amount-column"/></colgroup><thead><tr>{taxDetailHeadings.slice(0,4).map(label=><th key={label} rowSpan={2} scope="col">{label.toUpperCase()}</th>)}{taxDetailGroups.map(label=><th key={label} colSpan={2} scope="colgroup">{label.toUpperCase()}</th>)}<th rowSpan={2}>TOTAL DISCOUNT</th><th colSpan={3} scope="colgroup">TOTAL</th><th colSpan={7} scope="colgroup">PAYMENT MODE</th></tr><tr>{taxDetailGroups.flatMap(label=>["Value","Tax"].map(sub=><th key={label+sub} scope="col">{sub}</th>))}{["Net Total","Total Tax","Invoice Value","Prepaid","Gift Card","Rewards","Complimentary","Digital","Cash","Card"].map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{report.rows.length?report.rows.map(row=><tr key={String(row[1])}>{row.map((value,index)=><td key={index} data-label={taxDetailHeadings[index]}>{index===0?dateLabel(String(value)):index===1?<Link href={`/invoices/transactions?invoice=${encodeURIComponent(String(value))}`}>{value}</Link>:index>=4?compactMoney(Number(value)):value}</td>)}</tr>):<tr><td colSpan={taxDetailHeadings.length}>No data found!</td></tr>}</tbody>
          {report.rows.length>0&&<tfoot><tr>{report.totals.map((value,index)=><td key={index} data-label={taxDetailHeadings[index]}>{index>=4?formatINR(Number(value)):value}</td>)}</tr></tfoot>}
        </table></div>
        <p className="reference-report-note">Billed category values are after discounts; extra charges are included in Service. Invoice value includes any staff tips. Payment columns show recorded receipts and prepaid redemptions against each invoice, not only receipts made in the selected period. Unused payment modes remain zero.</p>
      </section>
    </div>
  </main>;
}
