"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ClipboardList, Download, ReceiptText, Users } from "lucide-react";
import { StaffRevenueChart } from "./staff-revenue-chart";
import { ClientDashboardAnalytics } from "./client-dashboard-analytics";
import { DashboardAnalytics } from "./dashboard-analytics";
import { useTransactionLoadError, useTransactions } from "@/lib/transaction-store";
import { useToday, useWorkspaceData } from "@/lib/workspace-store";
import { filterTransactions, shiftDate, type TransactionRange } from "@/lib/transactions";
import { formatINR } from "@/lib/money";
import { transactionRevenue } from "@/lib/workspace-selectors";
import { phoneKey } from "@/lib/workspace-data";
import { DataOptions } from "./data-options";
import { downloadExcel } from "@/lib/excel-download";
import { DateRangeOptions } from "./date-range-options";
import { dashboardDateSpan, dashboardDayLabel, dashboardPeriodLabel, dashboardRangeCaption } from "@/lib/date-range";
import { clientListRows } from "@/lib/client-list";
import { emptyReportWindow, reportPeriod } from "@/lib/report-period";
import { DailyStatusReport } from "./daily-status-report";
import { FormattedDateInput } from "./formatted-date-input";
import { posSettings, revenueKinds, revenueLabels } from "@/lib/operational-settings";
import { staffPerformance } from "@/lib/staff-performance";

function Panel({ title, children, action, className="" }: { title: string; children: ReactNode; action?: ReactNode; className?:string }) {
  return <section className={`dashboard-panel flex min-w-0 flex-col rounded-xl border border-line bg-white shadow-sm ${className}`}>
    <header className="flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3"><h2 className="m-0 text-base font-semibold">{title}</h2>{action}</header>{children}
  </section>;
}


export function DashboardView() {
  const allRecords = useTransactions();
  const transactionError = useTransactionLoadError();
  const [expenses] = useWorkspaceData("expenses"), [appointments] = useWorkspaceData("appointments"), [clients] = useWorkspaceData("clients"), [staff] = useWorkspaceData("staff");
  const today = useToday();
  const [tab, setTab] = useState("Sales"), [date, setDate] = useState<string|null>(null);
  const anchor = date ?? today;
  const [range, setRange] = useState<TransactionRange>("today"), [customEnd,setCustomEnd]=useState<string|null>(null);
  const [dsrOpen, setDsrOpen] = useState(false);
  const end=customEnd??today,period=reportPeriod(range,anchor,end),windowRange=period.error?emptyReportWindow:period.window;
  const displayedDate=period.window?.from??anchor;
  const chartDate=period.window?.to??anchor;
  const moveDay=(direction:number)=>{if(period.error||!displayedDate)return;setDate(shiftDate(displayedDate,direction));setRange("today");setCustomEnd(null);};
  const records = filterTransactions(allRecords, { query: "", method: "all", paymentStatus: "all", ...windowRange });
  const total = records.reduce((sum, record) => sum + transactionRevenue(record).gross, 0);
  const tax = records.reduce((sum, record) => sum + record.tax, 0);
  const expenseTotal = expenses.filter(record => !windowRange || record.date >= windowRange.from && record.date <= windowRange.to).reduce((sum, record) => sum + record.amount, 0);
  const [configuration] = useWorkspaceData("operationalSettings");
  const performance = staffPerformance(records, posSettings(configuration));
  const staffNames = Array.from(new Set([...staff.map(member => member.name), ...performance.map(row => row.name)])).filter(name => name !== "—");
  const staffRecords = staffNames.map(name => {
    return performance.find(row => row.name === name) ?? { name, clients: 0, invoices: 0, services: 0, revenue: 0, tips: 0, avg: 0 };
  });
  const uniqueClients = new Set(records.filter(record => record.customer).map(record => phoneKey(record.customer!.phone))).size;
  const repeatClients = clientListRows(clients,allRecords).filter(client => client.totalVisits > 1).length;
  const clientStatistics = [["Lifetime Unique Clients", clients.length], ["Lifetime Repeat Clients", repeatClients], ["Unique Clients in Range", uniqueClients]] as const;
  const downloadClientStatistics = () => downloadExcel(`lifetime-client-statistics-${windowRange ? `${windowRange.from}-to-${windowRange.to}` : "all-dates"}.xlsx`, "Lifetime Client Statistics", [["Metric", "Count", "Period"], ...clientStatistics.map(([label, count], index) => [label, count, index === 2 ? windowRange ? `${windowRange.from} to ${windowRange.to}` : "All recorded dates" : "Lifetime (all recorded dates)"])]);
  const staffExportRows = [["Staff", "Clients served", "Invoices", "Services", "Revenue", "Tips", "Average ticket"], ...staffRecords.map(record => [record.name, record.clients, record.invoices, record.services, record.revenue, record.tips, record.avg])];
  const metricRows = [["Total bill count", String(records.length)], ["Sales value", formatINR(total)], ["Net sales", formatINR(total - tax)], ["Outstanding", formatINR(records.reduce((sum, record) => sum + record.outstanding, 0))], ["Average bill value", formatINR(records.filter(record => transactionRevenue(record).gross > 0).length ? total / records.filter(record => transactionRevenue(record).gross > 0).length : 0)], ["Expense value", formatINR(expenseTotal)]];

  return <div className="dashboard-page min-w-0 bg-surface pb-8 text-ink">
    <div className="dashboard-title flex h-auto min-h-14 flex-wrap items-center gap-2 bg-white px-4 py-3 sm:px-6"><h1 className="m-0 text-xl font-semibold">Dashboard</h1><span className="dashboard-period-label text-sm text-muted">({period.error?"Choose dates":dashboardPeriodLabel(range,today,anchor,end)})</span></div>
    <div className="dashboard-tabs flex h-auto gap-3 border-b border-line px-4 py-3 sm:px-6" role="tablist" aria-label="Dashboard reports">{["Sales", "Staff", "Clients"].map(item => <button type="button" key={item} role="tab" aria-selected={tab === item} aria-controls="dashboard-tab-panel" id={`dashboard-tab-${item}`} className={`rounded-lg px-5 py-2 text-sm font-semibold ${tab === item ? "active bg-brand text-white" : "bg-surface text-muted"}`} onClick={() => setTab(item)}>{item}</button>)}</div>
    <div className="flex min-w-0 flex-wrap items-end gap-4 border-b border-line bg-white p-4 sm:px-6">
      <label className="grid w-full min-w-0 gap-2 text-sm font-semibold sm:w-56">Range<select aria-label="Dashboard range" className="h-10 min-w-0 rounded-md border border-line bg-white px-3 font-normal" value={range==="this-month"&&today?`month:${today.slice(0,7)}`:range} onChange={event => {setRange(event.target.value as TransactionRange);setDate(today);setCustomEnd(null);}}><DateRangeOptions today={today} value={range}/></select></label>
      <div className="grid min-w-0 w-full gap-2 sm:w-auto"><span className="text-sm font-semibold">Date</span><div className="flex h-10 min-w-0 overflow-hidden rounded-md border border-line">
        <button className="w-9 shrink-0 bg-white" aria-label="Previous day" disabled={!displayedDate||!!period.error} onClick={() => moveDay(-1)}>‹</button><button className="shrink-0 bg-violet-50 px-3 text-sm font-semibold text-brand" aria-label="Reset date to today" onClick={() => { setDate(today); setRange("today"); setCustomEnd(null); }}>{period.window&&period.window.from!==period.window.to?dashboardRangeCaption(range,today):dashboardDayLabel(displayedDate,today)}</button>{range!=="custom"&&period.window&&period.window.from!==period.window.to?<span aria-label="Selected date range" className="flex min-w-0 items-center justify-center bg-white px-3 text-center text-sm">{dashboardDateSpan(period.window)}</span>:<FormattedDateInput aria-label={range==="custom"?"Dashboard start date":"Dashboard date"} className="min-w-0 w-full flex-1 border-0 bg-transparent px-2 text-sm sm:w-40" value={displayedDate} onChange={event => { setDate(event.target.value); if(range!=="custom")setRange("today"); }} />}<button className="w-9 shrink-0 bg-white" aria-label="Next day" disabled={!displayedDate||!!period.error} onClick={() => moveDay(1)}>›</button>
      </div></div>
      {range==="custom"&&<label className="grid gap-2 text-sm font-semibold">To date<FormattedDateInput className="h-10 rounded-md border border-line bg-transparent px-3 font-normal" aria-label="Dashboard end date"  min={anchor} value={end} onChange={event=>setCustomEnd(event.target.value)}/></label>}
      {period.error&&!!today&&<p role="alert" className="text-sm text-red-700">{period.error}</p>}
      {transactionError&&<p role="alert" className="text-sm text-red-700">{transactionError} The DSR report is unavailable until transactions can be loaded.</p>}
      <button type="button" className="flex h-10 items-center gap-2 rounded-md border border-line bg-white px-3 text-sm font-semibold sm:ml-auto" aria-haspopup="dialog" disabled={!displayedDate||!!period.error||!!transactionError} onClick={() => setDsrOpen(true)}><ClipboardList size={18} /> DSR Report</button>
    </div>
    <div id="dashboard-tab-panel" role="tabpanel" aria-labelledby={`dashboard-tab-${tab}`} className={`grid min-w-0 gap-5 p-4 sm:p-6 ${tab === "Staff" ? "staff-dashboard" : tab === "Clients" ? "clients-dashboard" : ""}`}>
      {tab === "Sales" ? <>
        <div className="dashboard-metrics" aria-label="Sales summary">{metricRows.map(([label, value], index) => <section className={`dashboard-metric ${["blue", "violet", "teal", "orange", "mint", "cyan"][index]}`} key={label}><span className="metric-symbol" aria-hidden="true"><ReceiptText size={18} /></span><div><p>{label}</p><strong className="tabular-nums">{value}</strong></div></section>)}</div>
        <DashboardAnalytics allRecords={allRecords} records={records} appointments={appointments} anchor={chartDate} windowRange={windowRange}/>
      </> : tab === "Staff" ? <>
        <Panel title="Top performers" className="staff-top-performers"><p className="staff-revenue-subtitle">Top 5 staff by revenue this period · Tips shown separately</p><StaffRevenueChart key={`${range}-${anchor}-${end}`} data={staffRecords.map(record => ({ label: record.name, value: record.revenue, tips: record.tips }))} /></Panel>
        <Panel title="Staff commission"><p className="commission-empty m-0">Commission calculation is not connected. <Link className="text-brand underline" href="/staff">Manage commission settings</Link></p></Panel>
        <Panel title="Staff Performance Summary Report" action={<DataOptions label="staff performance" filename="staff-performance.csv" rows={staffExportRows} importHref="/staff"/>}><div className="staff-table-wrap"><table className="staff-report-table"><thead><tr>{["Staff", "Clients served", "Invoices", "Services", "Total revenue", "Staff tips", "Avg ticket"].map(label => <th key={label}>{label}</th>)}</tr></thead><tbody>{staffRecords.map(record => <tr key={record.name}><td><Link href="/staff">{record.name}</Link></td><td>{record.clients}</td><td>{record.invoices}</td><td>{record.services}</td><td>{formatINR(record.revenue)}</td><td>{formatINR(record.tips)}</td><td>{formatINR(record.avg)}</td></tr>)}{!staffRecords.length && <tr><td colSpan={7}>No staff records yet.</td></tr>}</tbody></table></div></Panel>
        <Panel title="Staff Performance Revenue Breakdown"><p className="m-0 px-5 pt-4 text-sm text-muted">After invoice discounts, before tax, tips and charges. Excluded categories show —. <Link href="/settings/point-of-sale">Manage included sales</Link></p><div className="staff-table-wrap"><table className="staff-report-table staff-performance-breakdown"><thead><tr><th>Staff</th>{revenueKinds.map(kind=><th key={kind}>{revenueLabels[kind]}</th>)}<th>Total Performance Revenue</th></tr></thead><tbody>{performance.map(row=><tr key={row.name}><td>{row.name}</td>{revenueKinds.map(kind=><td key={kind}>{posSettings(configuration).revenue[kind]?formatINR(row.categories[kind]):"—"}</td>)}<td>{formatINR(row.revenue)}</td></tr>)}{!performance.length&&<tr><td colSpan={10}>No staff sales recorded.</td></tr>}</tbody></table></div></Panel>
      </> : <>
        <section className="client-lifetime"><header className="client-lifetime-heading"><h2 className="text-lg">Lifetime Client Statistics</h2><button type="button" className="lifetime-excel-download" onClick={downloadClientStatistics}><Download size={17} aria-hidden="true" />Download Excel</button></header><div className="client-stat-grid">{clientStatistics.map(([label, value]) => <article className="client-stat" key={label}><span className="client-stat-icon blue"><Users /></span><div><h3>{label}</h3><strong>{value}</strong></div></article>)}</div></section>
        <ClientDashboardAnalytics key={`${range}-${chartDate}`} allRecords={allRecords} records={records} clients={clients} anchor={chartDate} windowRange={windowRange} range={range} />
      </>}
    </div>
    {dsrOpen && createPortal(<DailyStatusReport date={displayedDate} records={allRecords} staff={staff} onClose={() => setDsrOpen(false)} />, document.body)}
  </div>;
}
