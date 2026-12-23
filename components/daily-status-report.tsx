"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { ArrowLeft, Download, Printer } from "lucide-react";
import { useCurrentBusiness } from "@/lib/business-profile-store";
import { useWorkspaceData } from "@/lib/workspace-store";
import { dailyStatusReport } from "@/lib/daily-status-report";
import { downloadExcel } from "@/lib/excel-download";
import { formatINR } from "@/lib/money";
import type { Transaction } from "@/lib/transactions";
import type { StaffMember } from "@/lib/workspace-data";

const displayDate = (date: string) => new Date(date + "T00:00:00Z").toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
function ReportSection({ title, children }: { title: string; children: ReactNode }) { return <section><h2>{title}</h2>{children}</section>; }
function Summary({ value }: { value: ReturnType<typeof dailyStatusReport>["today"] }) { return <div className="dsr-summary">{[["Total Bills", value.bills], ["Total Sales", formatINR(value.total)], ["Average Bill", formatINR(value.average)], ["Net Sales", formatINR(value.net)]].map(([label, amount]) => <div key={label}><span>{label}</span><strong>{amount}</strong></div>)}</div>; }
function ReportTable({ headings, rows }: { headings: string[]; rows: ReactNode[][] }) { return <div className="dsr-table-scroll"><table><thead><tr>{headings.map(heading => <th key={heading}>{heading}</th>)}</tr></thead><tbody>{rows.length ? rows.map((row, index) => <tr key={index}>{row.map((cell, column) => <td key={column}>{cell}</td>)}</tr>) : <tr><td colSpan={headings.length}>No data found!</td></tr>}</tbody></table></div>; }

export function DailyStatusReport({ date, records, staff, onClose }: { date: string; records: Transaction[]; staff: StaffMember[]; onClose: () => void }) {
  const business = useCurrentBusiness(), [leads] = useWorkspaceData("leads");
  const report = dailyStatusReport(records, date, staff), root = useRef<HTMLDivElement>(null);
  useEffect(() => { const previous = document.activeElement; root.current?.querySelector<HTMLButtonElement>("button")?.focus(); return () => { if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); }; }, []);
  const totalItems = report.items.reduce((sum, row) => sum + row.value, 0), totalPayments = report.payments.reduce((sum, row) => sum + row.value, 0);
  const percent = (value: number, total: number) => `${total ? (value / total * 100).toFixed(2) : "0"}%`;
  const statuses = [...new Set(["New", "Follow Up", "Prospective", "Sales Opp.", "Converted", "Not Interested", "Disqualified", ...leads.map(lead => lead.status)])];
  const leadRows = [...new Set(leads.map(lead => lead.source || "No Data"))].map(source => [source, ...statuses.map(status => leads.filter(lead => (lead.source || "No Data") === source && lead.status === status).length)]);
  const exportReport = () => downloadExcel(`daily-status-report-${date}.xlsx`, "Daily Status Report", [
    ["Daily Status Report", business.name, date], ["Address", business.address], [],
    ["Today's Summary"], ["Total Bills", "Total Sales", "Average Bill", "Net Sales"], [report.today.bills, report.today.total, report.today.average, report.today.net], [],
    ["Today's Customer Count"], ["Total Customers", "New Customers", "Returning Customers", "Walk-in Customers"], [report.customers.total, report.customers.newClients, report.customers.returning, report.customers.walkIns], [],
    ["Total Sales by Item (after discounts, before tax/charges)"], ["Item", "Amount", "Percentage"], ...report.items.map(row => [row.label, row.value, percent(row.value, totalItems)]), ["Total", totalItems, percent(totalItems, totalItems)], [],
    ["Payment Modes (receipts on report date)"], ["Payment Mode", "Amount", "Percentage"], ...report.payments.map(row => [row.label, row.value, percent(row.value, totalPayments)]), ["Total", totalPayments, percent(totalPayments, totalPayments)], [],
    ["Today's Staff Performance"], ["Staff Name", "Service Sales", "Retail Sales", "Custom Item", "Total", "Customers", "New", "Returning", "Walk-in"], ...report.todayStaff.map(row => [row.name, row.service, row.retail, row.custom, row.total, row.customers.total, row.customers.newClients, row.customers.returning, row.customers.walkIns]), [],
    [`Last 7 Days Staff Performance (${report.weekFrom} to ${date})`], ["Rank", "Staff Name", "Total (7 Days)", "Daily Average", "Customers"], ...report.weekStaff.map((row, index) => [index + 1, row.name, row.total, Math.round(row.total / 7 * 100) / 100, row.customers.total]), [],
    ["Life Time Lead Status"], ["Source", ...statuses], ...leadRows, [], ["Month to Date Summary"], ["Total Bills", "Total Sales", "Average Bill", "Net Sales"], [report.month.bills, report.month.total, report.month.average, report.month.net],
  ]);
  return <div ref={root} className="dsr-overlay" role="dialog" aria-modal="true" aria-labelledby="dsr-title" onKeyDown={event => {
    if (event.key === "Escape") { event.stopPropagation(); onClose(); }
    if (event.key === "Tab") { const controls = Array.from(root.current?.querySelectorAll<HTMLElement>("button") ?? []); if (event.shiftKey && document.activeElement === controls[0]) { event.preventDefault(); controls.at(-1)?.focus(); } else if (!event.shiftKey && document.activeElement === controls.at(-1)) { event.preventDefault(); controls[0]?.focus(); } }
  }}><article className="dsr-paper"><header className="dsr-header"><div><h1 id="dsr-title">Daily Status Report</h1><p>{business.name} · {business.address}</p><time>{displayDate(date)}</time></div><div className="dsr-actions"><button onClick={onClose}><ArrowLeft size={15}/>Back</button><button onClick={exportReport}><Download size={15}/>Excel</button><button onClick={() => window.print()}><Printer size={15}/>Print / PDF</button></div></header>
    <ReportSection title="Today's Summary"><Summary value={report.today}/></ReportSection>
    <ReportSection title="Today's Customer Count"><div className="dsr-summary">{[["Total Customers", report.customers.total], ["New Customers", report.customers.newClients], ["Returning Customers", report.customers.returning], ["Walk-in Customers", report.customers.walkIns]].map(([label, count]) => <div key={label}><span>{label}</span><strong>{count}</strong></div>)}</div></ReportSection>
    <ReportSection title="Total Sales by Item"><ReportTable headings={["Item", "Amount", "Percentage"]} rows={[...report.items.map(row => [row.label, formatINR(row.value), percent(row.value, totalItems)]), ["Total", formatINR(totalItems), percent(totalItems, totalItems)]]}/></ReportSection>
    <ReportSection title="Payment Modes"><ReportTable headings={["Payment Mode", "Amount", "Percentage"]} rows={[...report.payments.map(row => [row.label, formatINR(row.value), percent(row.value, totalPayments)]), ["Total", formatINR(totalPayments), percent(totalPayments, totalPayments)]]}/></ReportSection>
    <ReportSection title="Today's Staff Performance"><ReportTable headings={["Staff Name", "Service Sales", "Retail Sales", "Custom Item", "Total", "Customers (Total / New / Existing / Walk-in)"]} rows={report.todayStaff.map(row => [row.name, formatINR(row.service), formatINR(row.retail), formatINR(row.custom), formatINR(row.total), `${row.customers.total} / ${row.customers.newClients} / ${row.customers.returning} / ${row.customers.walkIns}`])}/></ReportSection>
    <ReportSection title={`Last 7 Days Staff Performance (${displayDate(report.weekFrom)} - ${displayDate(date)})`}><ReportTable headings={["Rank", "Staff Name", "Total (7 Days)", "Daily Average", "Customers (Total / New / Existing / Walk-in)"]} rows={report.weekStaff.map((row, index) => [index + 1, row.name, formatINR(row.total), formatINR(row.total / 7), `${row.customers.total} / ${row.customers.newClients} / ${row.customers.returning} / ${row.customers.walkIns}`])}/></ReportSection>
    <ReportSection title="Life Time Lead Status"><ReportTable headings={["Source", ...statuses]} rows={leadRows}/></ReportSection>
    <ReportSection title="Month to Date Summary"><Summary value={report.month}/></ReportSection>
    <footer>System-generated report · {business.name}<br/>Sales exclude credit top-ups and staff tips. Item/staff values are after invoice discounts, before tax and extra charges. Payment modes show sales receipts recorded on this date; prepaid redemption is not new cash. Customer cohorts use first recorded invoices; anonymous walk-ins count per invoice.</footer>
  </article></div>;
}
