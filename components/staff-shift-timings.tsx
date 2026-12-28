"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Pencil, Trash2, X } from "lucide-react";
import { useWorkspaceData } from "@/lib/workspace-store";
import { nextId, type StaffSetting } from "@/lib/workspace-data";
import { formatShiftTime, validateShiftTiming, type ShiftTimingValues } from "@/lib/staff-shifts";

export type ShiftEditor = StaffSetting | "new" | null;
const timeOptions = Array.from({ length: 96 }, (_, index) => `${String(Math.floor(index / 4)).padStart(2, "0")}:${String(index % 4 * 15).padStart(2, "0")}`);

export function StaffShiftTimings({ editor, onEdit }: { editor: ShiftEditor; onEdit: (value: ShiftEditor) => void }) {
  const [records, setRecords] = useWorkspaceData("staffSettings");
  const [notice, setNotice] = useState("");
  const shifts = records.filter(record => record.kind === "Shift Timings");
  function save(input: ShiftTimingValues) {
    const existing = editor && editor !== "new" ? editor : null;
    const values = validateShiftTiming(input, records, existing?.id);
    const record: StaffSetting = { ...existing, ...values, id: existing?.id ?? nextId(records), kind: "Shift Timings", value: `${formatShiftTime(values.startTime)} – ${formatShiftTime(values.endTime)}` };
    if (!setRecords(current => existing ? current.map(entry => entry.id === existing.id ? record : entry) : [...current, record])) throw new Error("Could not save the shift. Your entries are still available; please try again.");
    onEdit(null); setNotice(existing ? "Shift timing updated." : "Shift timing saved.");
  }
  function remove(shift: StaffSetting) {
    if (!window.confirm(`Delete the shift “${shift.name}”? Existing saved schedules will be retained.`)) return;
    if (setRecords(current => current.filter(record => !(record.id === shift.id && record.kind === "Shift Timings")))) {
      onEdit(null); setNotice("Shift timing deleted.");
    }
  }
  return <section className="staff-shift-timings" aria-label="Shift timings">
    <div className="shift-timings-toolbar"><p>Create shift timings for your business</p><button type="button" className="ops-primary" onClick={() => onEdit("new")}>Add Shift</button></div>
    <div className="shift-timings-scroll" role="region" aria-label="Shift timings table" tabIndex={0}><table className="shift-timings-table"><colgroup><col style={{width:"30%"}}/><col style={{width:"20%"}}/><col style={{width:"20%"}}/><col style={{width:"30%"}}/></colgroup><thead><tr><th scope="col">SHIFT NAME</th><th scope="col">START TIME</th><th scope="col">END TIME</th><th scope="col">ACTION</th></tr></thead><tbody>{shifts.length ? shifts.map(shift => <tr key={shift.id}><td>{shift.name}{!shift.startTime && <small>{shift.value} · Edit to set start and end times</small>}</td><td>{formatShiftTime(shift.startTime)}</td><td>{formatShiftTime(shift.endTime)}</td><td><div className="shift-row-actions"><button type="button" aria-label={`Edit shift ${shift.name}`} onClick={() => onEdit(shift)}><Pencil size={16} aria-hidden="true"/> Edit</button><button type="button" className="shift-row-delete" aria-label={`Delete shift ${shift.name}`} onClick={() => remove(shift)}><Trash2 size={16} aria-hidden="true"/> Delete</button></div></td></tr>) : <tr><td colSpan={4} className="shift-timings-empty"><p>No shift timings added yet.</p></td></tr>}</tbody></table></div>
    {editor && <ShiftTimingDialog key={editor === "new" ? "new" : editor.id} shift={editor === "new" ? null : editor} onClose={() => onEdit(null)} onSave={save} onDelete={editor === "new" ? undefined : () => remove(editor)} />}
    {notice && <div className="sale-toast" role="status">{notice}<button type="button" aria-label="Dismiss shift message" onClick={() => setNotice("")}>×</button></div>}
  </section>;
}

function ShiftTimingDialog({ shift, onClose, onSave, onDelete }: { shift: StaffSetting | null; onClose: () => void; onSave: (values: ShiftTimingValues) => void; onDelete?:()=>void }) {
  const [values, setValues] = useState<ShiftTimingValues>({ name: shift?.name ?? "", startTime: shift?.startTime ?? "", endTime: shift?.endTime ?? "" });
  const [error, setError] = useState("");
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    form.current?.querySelector<HTMLInputElement>("input")?.focus();
    return () => { document.body.style.overflow = overflow; if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  }, []);
  const change = (field: keyof ShiftTimingValues, value: string) => { setValues(current => ({ ...current, [field]: value })); setError(""); };
  return <div className="shift-timing-overlay" onClick={onClose}><form ref={form} className="shift-timing-dialog" role="dialog" aria-modal="true" aria-labelledby="shift-timing-title" noValidate onClick={event => event.stopPropagation()} onKeyDown={event => {
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onClose(); }
    if (event.key !== "Tab") return;
    const controls = Array.from(form.current?.querySelectorAll<HTMLElement>("button:not(:disabled),input:not(:disabled),select:not(:disabled)") ?? []);
    if (event.shiftKey && document.activeElement === controls[0]) { event.preventDefault(); controls.at(-1)?.focus(); }
    else if (!event.shiftKey && document.activeElement === controls.at(-1)) { event.preventDefault(); controls[0]?.focus(); }
  }} onSubmit={event => { event.preventDefault(); try { onSave(values); } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not save the shift."); } }}>
    <header><h2 id="shift-timing-title">{shift ? "Edit shift timings" : "Add shift timings"}</h2><button type="button" aria-label="Close shift timings" onClick={onClose}><X size={23} strokeWidth={1.7} /></button></header>
    <div className="shift-timing-fields"><label className="shift-timing-name" htmlFor="shift-name">Shift name<sup>*</sup><input id="shift-name" name="shift-name" placeholder="Enter shift name" maxLength={100} required value={values.name} onChange={event => change("name", event.target.value)} aria-describedby={error ? "shift-timing-error" : undefined} /></label>
      <div className="shift-timing-time-row">{(["startTime", "endTime"] as const).map(field => <label key={field} htmlFor={`shift-${field}`}>{field === "startTime" ? "Start time" : "End time"}<sup>*</sup><span className="shift-timing-select"><select id={`shift-${field}`} name={field} required data-empty={!values[field]} value={values[field]} onChange={event => change(field, event.target.value)} aria-describedby={error ? "shift-timing-error" : undefined}><option value="">{field === "startTime" ? "Select time" : "Select endtime"}</option>{Array.from(new Set([...timeOptions, ...(values[field] ? [values[field]] : [])])).sort().map(time => <option key={time} value={time}>{formatShiftTime(time)}</option>)}</select><ChevronDown size={17} aria-hidden="true" /></span></label>)}</div>
      {error && <p className="shift-timing-error" id="shift-timing-error" role="alert">{error}</p>}
    </div>
    <footer>{onDelete&&<button type="button" className="shift-timing-delete" onClick={onDelete}>Delete</button>}<button type="button" onClick={onClose}>Cancel</button><button type="submit">Save</button></footer>
  </form></div>;
}
