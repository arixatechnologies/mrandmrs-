"use client";

import Link from "next/link";
import { type ReactNode } from "react";
import { CalendarDays, CircleDollarSign, ExternalLink, ReceiptText, UserPlus, UserRound, UserRoundCheck, Wallet } from "lucide-react";
import { DonutChart, RevenueChart } from "./dashboard-charts";
import { appointmentSeries, clientAnalytics, netItemSales, paymentSeries, revenueSeries, topItemSales } from "@/lib/dashboard-charts";
import { RevenueReport } from "./revenue-report";
import { filterTransactions, type Transaction } from "@/lib/transactions";
import { transactionRevenue } from "@/lib/workspace-selectors";
import { formatINR } from "@/lib/money";
import type { Appointment } from "@/lib/workspace-data";
import { ChartRange as Range, useChartPeriod } from "./chart-range";
import { appointmentStatuses } from "@/lib/workspace-data";

function Card({ title, href, action, children, className = "" }: { title: string; href?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`dashboard-analytics-card ${className}`}><header><h2>{title}</h2>{href && <Link href={href} aria-label={`Open ${title}`}><ExternalLink size={17}/></Link>}{action}</header>{children}</section>;
}
function Rows({ rows }: { rows: { label: string; value: ReactNode }[] }) {
  return <dl className="analytics-rows">{rows.map(row => <div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}</dl>;
}
function TopItems({ records, kind, anchor }: { records: Transaction[]; kind: "Services" | "Product"; anchor: string }) {
  const period=useChartPeriod(anchor);
  const title = kind === "Services" ? "Top Services" : "Top Products";
  const rows = topItemSales(filterTransactions(records, { query: "", method: "all", paymentStatus: "all", ...period.window }), kind);
  return <Card title={title} href={kind === "Services" ? "/reports/sales" : "/reports/product"} action={<Range label={title} value={period.range} custom={period.custom} onChange={period.onChange}/> }>
    {!rows.length ? <p className="analytics-empty">No data found!</p> : <><DonutChart title={title} data={rows} currency/><div className="analytics-table-scroll"><table><thead><tr><th>Top 10 revenue {kind === "Services" ? "services" : "products"}</th><th>Count</th><th>Value</th><th>Percentage</th></tr></thead><tbody>{rows.map((row, index) => <tr key={index}><td>{row.label}</td><td>{row.count}</td><td>{formatINR(row.value)}</td><td>{row.percentage}%</td></tr>)}</tbody></table></div></>}
  </Card>;
}
export function DashboardAnalytics({ allRecords, records, appointments, anchor, windowRange }: { allRecords: Transaction[]; records: Transaction[]; appointments: Appointment[]; anchor: string; windowRange: { from: string; to: string } | null }) {
  const salesPeriod=useChartPeriod(anchor),appointmentsPeriod=useChartPeriod(anchor);
  const cohorts = clientAnalytics(allRecords, records), payments = paymentSeries(allRecords, windowRange), items = netItemSales(records);
  const shownAppointments = appointments.filter(record => !windowRange || record.date >= windowRange.from && record.date <= windowRange.to);
  const extra = records.reduce((sum, record) => sum + record.charges, 0), tips = records.reduce((sum, record) => sum + record.tips, 0);
  const creditReceipts = records.reduce((sum, record) => sum + transactionRevenue(record).creditReceipts, 0);
  const salesWindow = salesPeriod.window;
  const appointmentDates = appointments.map(record => record.date).sort();
  const appointmentWindow = appointmentsPeriod.window ?? { from: appointmentDates[0] ?? anchor, to: appointmentDates.at(-1) ?? anchor };
  const paymentRows = [
    {label:"Cash",value:formatINR(payments.find(row=>row.id==="Cash")?.value??0)},
    {label:"Digital",value:formatINR(payments.filter(row=>["UPI","Card","Bank Transfer"].includes(row.id??"")).reduce((sum,row)=>sum+row.value,0))},
    ...payments.filter(row=>row.id==="Prepaid"&&row.value>0).map(row=>({label:"Prepaid credit used",value:formatINR(row.value)})),
    ...payments.filter(row=>row.id?.startsWith("custom:")&&row.value>0).map(row=>({label:`${row.label} (custom)`,value:formatINR(row.value)})),
  ];
  return <div className="dashboard-analytics">
    <div className="analytics-pair">
      <Card title="Client Analytics" href="/customers" className="client-analytics"><p className="analytics-subtitle">Breakdown by customer type</p><div className="cohort-tiles">{cohorts.map((group,index) => { const Icon=[UserPlus,UserRoundCheck,UserRound][index]; return <article key={group.label}><h3><Icon size={23}/>{group.label}</h3><strong>{group.count}</strong><span>{formatINR(group.value)}</span></article>; })}</div><small className="analytics-note">New/returning is based on first recorded invoice; walk-ins count invoices.</small></Card>
      <Card title="Additional Revenue"><p className="analytics-subtitle">Extra charges and tips</p><div className="additional-tiles"><article><h3><Wallet size={23}/>Extra Charges</h3><strong>{formatINR(extra)}</strong></article><article><h3><CircleDollarSign size={23}/>Staff Tips</h3><strong>{formatINR(tips)}</strong></article></div></Card>
    </div>
    <div className="analytics-summary-grid"><Card title="Payment Mode" href="/invoices/transactions"><Rows rows={paymentRows}/><small className="analytics-note">Payments received in the selected date range, including payments for earlier bills.</small></Card><div className="analytics-small-grid">{[{label:"Total Appointments",value:shownAppointments.length,href:"/appointments",icon:CalendarDays},{label:"Online Sales",value:"—",note:"Online payments are not connected",icon:CalendarDays},{label:"Cancelled bill count",value:"—",note:"Invoice cancellation is not recorded",icon:ReceiptText},{label:"Cancelled bill value",value:"—",note:"Invoice cancellation is not recorded",icon:CircleDollarSign}].map((item,index)=><section className="analytics-small" key={item.label}><span className={index>1?"red":""}><item.icon size={23}/></span><div>{item.label}{item.href&&<Link href={item.href} aria-label={`Open ${item.label}`}><ExternalLink size={17}/></Link>}{item.note&&<small>{item.note}</small>}</div><strong>{item.value}</strong></section>)}</div></div>
    <div className="analytics-wide-grid"><Card title="Total Sales"><Rows rows={items.map(row=>({label:row.label,value:formatINR(row.value)}))}/><small className="analytics-note">Item revenue after discounts, before tax and charges. Credit receipts excluded: {formatINR(creditReceipts)}.</small></Card><Card title="Total sales over time" action={<Range label="Total sales" value={salesPeriod.range} custom={salesPeriod.custom} onChange={salesPeriod.onChange}/>}><RevenueChart title="Total sales over time" data={revenueSeries(allRecords,salesWindow)}/></Card></div>
    <div className="analytics-wide-grid"><Card title="Appointment Status" href="/appointments"><Rows rows={appointmentStatuses.map(label=>({label,value:shownAppointments.filter(row=>row.status===label).length}))}/></Card><Card title="Appointments over time" action={<Range label="Appointments" value={appointmentsPeriod.range} custom={appointmentsPeriod.custom} onChange={appointmentsPeriod.onChange}/>}><RevenueChart title="Appointments over time" data={appointmentSeries(appointments,appointmentWindow)} currency={false}/></Card></div>
    <div className="analytics-pair"><Card title="Bill Items"><DonutChart title="Bill Items" data={items} currency/><small className="analytics-note">Discounted item values before tax and charges; credit receipts excluded.</small></Card><RevenueReport records={allRecords} anchor={anchor}/></div>
    <div className="analytics-pair"><TopItems records={allRecords} kind="Services" anchor={anchor}/><TopItems records={allRecords} kind="Product" anchor={anchor}/></div>
  </div>;
}
