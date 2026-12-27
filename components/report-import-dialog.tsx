"use client";

import { useState } from "react";
import { EntryDialog } from "./entry-dialog";
import { downloadSpreadsheet, readSpreadsheet, spreadsheetAccept } from "@/lib/spreadsheet";
import { buildReportImport, reportImportColumns, reportImportKinds, reportImportTarget, reportSlug, type ReportImportKind } from "@/lib/report-imports";
import { readCollection, useWorkspaceData, writeCollection } from "@/lib/workspace-store";

export function ReportImportDialog({ section, onClose }: { section: string; onClose: () => void }) {
  const initial: ReportImportKind = section === "Clients" ? "clients" : section === "Staffs" || section === "Attendance" ? section === "Attendance" ? "Attendance" : "staff" : section === "Product" ? "products" : section === "Feedback" || section === "Reward Points" ? section : "appointments";
  const [kind, setKind] = useState<ReportImportKind>(initial);
  const [staff] = useWorkspaceData("staff");
  const [notice, setNotice] = useState("");
  const [failure, setFailure] = useState(false);
  const [reading, setReading] = useState(false);
  return <EntryDialog title="Import report source data" variant="report-import-dialog" sections={[]} initial={{}} submitLabel="Done" onClose={onClose} onSave={onClose}>
    <p className="mb-5 text-sm leading-relaxed text-muted">Import source records using their template. Imports append records, validate every row and save to this business. Sales, tax and prepaid reports are calculated from checkout; finalised invoices, payment history and wallet balances cannot be imported or overwritten here.</p>
    <label className="mb-5 block text-base">Source to import<select className="mt-2 h-12 w-full rounded border border-line bg-white px-3" aria-label="Report import source" value={kind} disabled={reading} onChange={event => { setKind(event.target.value as ReportImportKind); setNotice(""); }}>{reportImportKinds.map(value => <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>)}</select></label>
    <p className="mb-4 break-words text-sm text-muted">Columns: {reportImportColumns[kind].join(", ")}</p>
    {kind === "Attendance" && <p className="mb-4 text-sm text-muted">Use the staff ID, not the staff name. Times use HH:mm (24-hour). Same-day shifts only; this is imported attendance, not biometric tracking.</p>}
    {(kind === "Attendance" || kind === "appointments") && <details className="mb-4 text-sm"><summary className="cursor-pointer">Available staff IDs</summary><ul className="mt-2 list-inside list-disc">{staff.map(member => <li key={member.id}>{member.id}: {member.name}</li>)}</ul>{!staff.length && <p>Create staff members first.</p>}</details>}
    {kind === "Reward Points" && <p className="mb-4 text-sm text-muted">Manual historical points only: positive for credit, negative for redemption. Import does not enable automatic earning or checkout redemption.</p>}
    <button type="button" className="ops-secondary mb-5" onClick={() => downloadSpreadsheet(`${reportSlug(kind)}-source-template.csv`, [reportImportColumns[kind]])}>Download import template</button>
    <label className="block text-base">Excel file<input key={kind} className="mt-2 block w-full min-w-0 rounded border border-line p-3 text-sm" type="file" accept={spreadsheetAccept} aria-label="Import report source Excel" disabled={reading} onChange={async event => {
      const input = event.currentTarget, file = input.files?.[0]; if (!file) return;
      setReading(true); setNotice(""); setFailure(false);
      try {
        if (file.size > 2_000_000) throw new Error("Choose an Excel workbook under 2 MB.");
        const rows = await readSpreadsheet(file);
        const collections = { clients: readCollection("clients"), staff: readCollection("staff"), products: readCollection("products"), services: readCollection("services"), appointments: readCollection("appointments"), staffSettings: readCollection("staffSettings"), reportEntries: readCollection("reportEntries") };
        const records = buildReportImport(kind, rows, collections), target = reportImportTarget(kind);
        // The builder returns the selected target's records; a single write is atomic.
        writeCollection(target, records as typeof collections[typeof target]);
        setNotice(`${rows.length - 1} record(s) imported. Wait for Synced before leaving.`);
      } catch (error) { setFailure(true); setNotice(error instanceof Error ? error.message : "Import failed. No rows were saved."); }
      finally { setReading(false); input.value = ""; }
    }} /></label>
    {reading && <p role="status" className="mt-4 text-sm">Importing...</p>}
    {notice && <p className="data-options-notice mt-4" role={failure ? "alert" : "status"}>{notice}</p>}
  </EntryDialog>;
}
