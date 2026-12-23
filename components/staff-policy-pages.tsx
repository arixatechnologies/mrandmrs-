"use client";

import { useState } from "react";
import { GripHorizontal, Pencil, Trash2 } from "lucide-react";
import { EntryDialog } from "./entry-dialog";
import { nextId, type StaffSetting } from "@/lib/workspace-data";
import { useWorkspaceData } from "@/lib/workspace-store";
import { validateClosedDates, validateTimeOffType } from "@/lib/staff-policies";
import { scheduleDateLabel } from "@/lib/staff-schedule";
import type { EntryValues } from "@/lib/management-records";

export function BusinessClosedDates() {
  const [records, setRecords] = useWorkspaceData("staffSettings");
  const [editor, setEditor] = useState<StaffSetting | "new" | null>(null);
  const [notice, setNotice] = useState("");
  const existing = editor && editor !== "new" ? editor : undefined;
  const closedDates = records.filter(record => record.kind === "Business Closed Dates").sort((a, b) => (a.closedDates?.startDate ?? "").localeCompare(b.closedDates?.startDate ?? ""));
  function save(values: EntryValues) {
    const details = validateClosedDates({ startDate: String(values.startDate ?? ""), endDate: String(values.endDate ?? ""), description: String(values.description ?? "") }, records, existing?.id);
    if (!setRecords(entries => {
      validateClosedDates(details, entries, existing?.id);
      const record: StaffSetting = { id: existing?.id ?? nextId(entries), kind: "Business Closed Dates", name: details.description, value: `${details.startDate} - ${details.endDate}`, closedDates: details };
      return existing ? entries.map(entry => entry.id === existing.id ? record : entry) : [...entries, record];
    })) throw new Error("Closed dates could not be saved. Your entries are still available.");
    setEditor(null); setNotice("Business closed dates saved.");
  }
  return <section className="staff-policy-page" aria-label="Business closed dates">
    <div className="staff-policy-toolbar"><span /><button type="button" className="ops-primary" onClick={() => setEditor("new")}>Add closed dates</button></div>
    <div className="staff-policy-scroll"><table className="staff-policy-table closed-dates-table"><thead><tr><th>START DATE</th><th>END DATE</th><th>DESCRIPTION</th><th>ACTIONS</th></tr></thead><tbody>{closedDates.length ? closedDates.map(record => <tr key={record.id}><td>{dateLabel(record.closedDates?.startDate)}</td><td>{dateLabel(record.closedDates?.endDate)}</td><td>{record.closedDates?.description ?? record.value}<small>{!record.closedDates && "Legacy note — edit to configure dates"}</small></td><td><button type="button" aria-label={`Edit closed dates ${record.id}`} onClick={() => setEditor(record)}><Pencil size={17} /></button><button type="button" aria-label={`Delete closed dates ${record.id}`} onClick={() => { if (window.confirm("Delete these closed dates? This will restore the underlying scheduled hours.") && setRecords(entries => entries.filter(entry => entry.id !== record.id))) setNotice("Closed dates deleted."); }}><Trash2 size={17} /></button></td></tr>) : <tr><td colSpan={4} className="staff-policy-empty">No closed dates added.</td></tr>}</tbody></table></div>
    <p className="schedule-help">Closed dates apply to this business, including both dates. Existing appointments are not cancelled automatically; review them before closing.</p>
    {editor && <EntryDialog key={editor === "new" ? "new" : editor.id} title="Closed Dates" variant="closed-dates-dialog" initial={{ startDate: existing?.closedDates?.startDate ?? "", endDate: existing?.closedDates?.endDate ?? "", description: existing?.closedDates?.description ?? existing?.value ?? "" }} sections={[{ fields: [{ key: "startDate", label: "Start date", type: "date", required: true }, { key: "endDate", label: "End date", type: "date", required: true }, { key: "description", label: "Description", placeholder: "Add description or note", type: "textarea", full: true, required: true }] }]} onClose={() => setEditor(null)} onSave={save} />}
    <PolicyNotice text={notice} onClose={() => setNotice("")} />
  </section>;
}

export function TimeOffTypes() {
  const [records, setRecords] = useWorkspaceData("staffSettings");
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<"Leave" | "Permission">("Leave");
  const [notice, setNotice] = useState("");
  const [reason, setReason] = useState("");
  const types = records.filter(record => record.kind === "Time off type");
  function save(values: EntryValues) {
    const details = validateTimeOffType({ name: reason || String(values.name ?? ""), category }, records);
    if (!setRecords(entries => {
      validateTimeOffType(details, entries);
      return [...entries, { id: nextId(entries), kind: "Time off type", name: details.name, value: details.name, timeOffType: details }];
    })) throw new Error("Time-off type could not be saved. Your entries are still available.");
    setOpen(false); setNotice("Time-off type saved.");
  }
  return <section className="staff-policy-page" aria-label="Time off types">
    <div className="staff-policy-toolbar"><p>Time off types - Set specific reasons for when you add time off.</p><button type="button" className="ops-primary" onClick={() => { setCategory("Leave"); setReason(""); setOpen(true); }}>Add new</button></div>
    <div className="time-off-types-list">{types.map(record => <article key={record.id}><GripHorizontal size={20} aria-hidden="true" /><span className="time-off-type-name">{record.name}</span></article>)}</div>
    {!types.length && <p className="staff-policy-empty">No time-off types added. Choose Add new to enter a Leave or Permission reason.</p>}
    {open && <EntryDialog title="New time off type" variant="time-off-type-dialog" initial={{ name: "" }} sections={[]} onClose={() => setOpen(false)} onSave={save}>
      <fieldset className="time-off-category"><legend className="sr-only">Time off category</legend>{(["Leave", "Permission"] as const).map(value => <label key={value}><input type="radio" name="time-off-category" value={value} checked={category === value} onChange={() => setCategory(value)} />{value}</label>)}</fieldset>
      <label className="time-off-reason">Leave reason<span aria-hidden="true">*</span><input name="name" required maxLength={80} placeholder="Enter leave reason" value={reason} onChange={event => setReason(event.target.value)} /></label>
    </EntryDialog>}
    <PolicyNotice text={notice} onClose={() => setNotice("")} />
  </section>;
}
function dateLabel(date?: string) { return date ? scheduleDateLabel(date, { day: "2-digit", month: "short", year: "numeric" }) : "—"; }
export function PolicyNotice({ text, onClose }: { text: string; onClose: () => void }) { return text ? <div className="sale-toast" role="status">{text}<button type="button" aria-label="Dismiss staff message" onClick={onClose}>×</button></div> : null; }
