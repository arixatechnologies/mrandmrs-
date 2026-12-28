"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Pencil, Plus, Trash2, X } from "lucide-react";
import { attendancePeriods, dayEntries, daySeconds, dayStatus, indiaTime, makeAttendance, saveAttendance, setDayStatus, type AttendanceSelection } from "@/lib/manual-attendance";
import type { ReportEntry } from "@/lib/report-entries";
import { indiaDate, shiftDate } from "@/lib/transactions";
import { useToday, useWorkspaceData } from "@/lib/workspace-store";
import type { StaffMember } from "@/lib/workspace-data";

const formattedDate = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const timeLabel = (time?: string) => time ? new Date(`2000-01-01T${time.length === 5 ? `${time}:00` : time}Z`).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true, timeZone: "UTC" }) : "—";
const duration = (seconds: number) => `${String(Math.floor(seconds / 3600)).padStart(2, "0")}:${String(Math.floor(seconds % 3600 / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;

export function ManualAttendanceDialog({ onClose }: { onClose: () => void }) {
  const [staff] = useWorkspaceData("staff"), [records, setRecords] = useWorkspaceData("reportEntries"), today = useToday();
  const [selectedDate, setSelectedDate] = useState(""), [editing, setEditing] = useState<StaffMember | null>(null), [entry, setEntry] = useState<ReportEntry | "new" | null>(null);
  const [checkIn, setCheckIn] = useState(""), [checkOut, setCheckOut] = useState(""), [notes, setNotes] = useState(""), [error, setError] = useState("");
  const [tick, setTick] = useState<number | null>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const date = selectedDate || today;
  useEffect(() => { const previous = document.activeElement, overflow = document.body.style.overflow; document.body.style.overflow = "hidden"; closeButton.current?.focus(); return () => { document.body.style.overflow = overflow; if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); }; }, []);
  useEffect(() => { if (editing) document.querySelector<HTMLSelectElement>(".attendance-status-field select")?.focus(); else closeButton.current?.focus(); }, [editing]);
  useEffect(() => { const timer = window.setInterval(() => setTick(Date.now()), 1000); return () => window.clearInterval(timer); }, []);
  const update = (operation: (current: ReportEntry[]) => ReportEntry[]) => {
    try { operation(records); if (!setRecords(operation)) throw new Error("Could not save attendance. Please try again."); setError(""); return true; }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Could not save attendance."); return false; }
  };
  const startEdit = (row: ReportEntry | "new") => { setEntry(row); setCheckIn(row === "new" ? "" : row.checkIn ?? ""); setCheckOut(row === "new" ? "" : row.checkOut ?? ""); setNotes(row === "new" ? "" : row.notes); setError(""); };
  const mark = (member: StaffMember) => {
    const now = new Date(), currentDate = indiaDate(now.toISOString()), time = indiaTime(now);
    if (date !== currentDate) { setError("Quick check-in and check-out are available for today only. Use Edit to enter historical times."); return; }
    const open = records.find(row => row.kind === "Attendance" && row.staffId === String(member.id) && row.checkIn && !row.checkOut);
    if (open && open.date !== date) { setError(`${member.name} has an open check-in on ${formattedDate(open.date)}. Edit that day before checking in again.`); return; }
    update(current => {
      const active = current.find(row => row.kind === "Attendance" && row.staffId === String(member.id) && row.checkIn && !row.checkOut);
      if (active && active.date !== currentDate) throw new Error("This staff member has an earlier open check-in. Edit that day first.");
      if (active) return saveAttendance(current, makeAttendance(current, member.id, date, active.checkIn!, time, active.notes, active));
      return saveAttendance(current, makeAttendance(current, member.id, date, time));
    });
  };
  const activeStaff = staff.filter(member => member.active || dayEntries(records, member.id, date).length);
  const selected = editing ? dayEntries(records, editing.id, date) : [], periods = attendancePeriods(selected);
  const liveTime = tick !== null && indiaDate(new Date(tick).toISOString()) === date ? indiaTime(new Date(tick)) : undefined;
  return <div className="attendance-overlay" onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); if (entry) setEntry(null); else if (editing) { setEditing(null); setError(""); } else onClose(); } else if (event.key === "Tab") { const dialog = event.currentTarget.querySelector(editing ? ".attendance-edit" : ".attendance-modal"); const controls = Array.from(dialog?.querySelectorAll<HTMLElement>('button:not([disabled]),input:not([disabled]),select:not([disabled])') ?? []).filter(item => item.getClientRects().length); if (event.shiftKey && document.activeElement === controls[0]) { event.preventDefault(); controls.at(-1)?.focus(); } else if (!event.shiftKey && document.activeElement === controls.at(-1)) { event.preventDefault(); controls[0]?.focus(); } } }}>
    <section className="attendance-modal" role="dialog" aria-modal="true" aria-labelledby="attendance-title">
      <header><div><h2 id="attendance-title">Staff Attendance</h2><p>Manual attendance · No biometric device required</p></div><button ref={closeButton} type="button" aria-label="Close attendance" onClick={onClose}><X size={20}/></button></header>
      <div className="attendance-body"><div className="attendance-date"><button type="button" aria-label="Previous day" onClick={() => { setSelectedDate(shiftDate(date, -1)); setError(""); }}><ChevronLeft size={18}/></button><label><span className="sr-only">Attendance date</span><input type="date" aria-label="Attendance date" max={today} value={date} onChange={event => { if (event.target.value && event.target.value <= today) setSelectedDate(event.target.value); setError(""); }}/><strong>{date && formattedDate(date)}</strong></label><button type="button" aria-label="Next day" disabled={!date || date >= today} onClick={() => { setSelectedDate(shiftDate(date, 1)); setError(""); }}><ChevronRight size={18}/></button><button className="attendance-today" type="button" onClick={() => { setSelectedDate(""); setError(""); }}>Today</button></div>
      {error && !editing && <p className="attendance-error" role="alert">{error}</p>}
      <div className="attendance-table-wrap"><table className="attendance-table"><thead><tr><th>Staff name</th><th>Check-in time</th><th>Check-out time</th><th>Status</th><th>Duration</th><th>Action</th></tr></thead><tbody>{activeStaff.map(member => { const day = dayEntries(records, member.id, date), logs = attendancePeriods(day), open = logs.some(row => !row.checkOut), status = dayStatus(day); return <tr key={member.id}><th scope="row"><span className="attendance-avatar">{member.name.slice(0, 1).toUpperCase()}</span>{member.name}{!member.active && <small> (inactive)</small>}</th><td>{logs.length ? logs.map(row => <div className="attendance-in" key={row.id}>{timeLabel(row.checkIn)}</div>) : "—"}</td><td>{logs.length ? logs.map(row => <div className="attendance-out" key={row.id}>{timeLabel(row.checkOut)}</div>) : "—"}</td><td><span className={`attendance-status status-${status.toLowerCase().replace(" ", "-")}`}>{status}</span></td><td><span className="attendance-duration">{duration(daySeconds(day, liveTime))}</span>{open && liveTime && <small className="attendance-live">Running</small>}</td><td><div className="attendance-actions"><button type="button" className={open ? "attendance-checkout" : "attendance-checkin"} disabled={date !== today} onClick={() => mark(member)}>{open ? "Check-Out" : "Check-In"}</button><button type="button" aria-label={`Edit attendance for ${member.name}`} title="Edit attendance" onClick={() => { setEditing(member); setEntry(null); setError(""); }}><Pencil size={17}/></button></div></td></tr>; })}</tbody></table>{!activeStaff.length && <p className="attendance-empty">No active staff found. Add staff to record attendance.</p>}</div></div>
    </section>
    {editing && <div className="attendance-edit-overlay"><section className="attendance-edit" role="dialog" aria-modal="true" aria-labelledby="attendance-edit-title"><header><h2 id="attendance-edit-title">{editing.name} · {formattedDate(date)}</h2><button type="button" aria-label="Close attendance editor" onClick={() => { setEditing(null); setEntry(null); setError(""); }}><X size={20}/></button></header><div className="attendance-edit-body">
      <label className="attendance-status-field">Attendance status<select value={dayStatus(selected)} onChange={event => update(current => setDayStatus(current, editing.id, date, event.target.value as AttendanceSelection))}><option>Not Set</option><option>Present</option><option>Absent</option><option>Leave</option></select></label>
      {periods.map(row => <div className="attendance-entry" key={row.id}><div><b className="attendance-in">{timeLabel(row.checkIn)}</b><span> → </span><b className="attendance-out">{timeLabel(row.checkOut)}</b>{row.notes && <small>{row.notes}</small>}</div><button type="button" aria-label={`Edit entry ${timeLabel(row.checkIn)}`} onClick={() => startEdit(row)}><Pencil size={17}/></button><button type="button" aria-label={`Delete entry ${timeLabel(row.checkIn)}`} onClick={() => { if (window.confirm("Delete this attendance entry?")) { if (update(current => current.filter(item => item.id !== row.id))) setEntry(null); } }}><Trash2 size={17}/></button></div>)}
      {entry && <form className="attendance-entry-form" onSubmit={event => { event.preventDefault(); if (update(current => saveAttendance(current, makeAttendance(current, editing.id, date, checkIn, checkOut, notes, entry === "new" ? undefined : entry)))) setEntry(null); }}><div><label>Check-in time<input type="time" step="1" required value={checkIn} onChange={event => setCheckIn(event.target.value)}/></label><label>Check-out time <small>(optional if still working)</small><input type="time" step="1" value={checkOut} onChange={event => setCheckOut(event.target.value)}/></label></div><label>Comments<input type="text" maxLength={2000} placeholder="Enter comments" value={notes} onChange={event => setNotes(event.target.value)}/></label><footer><button type="button" onClick={() => { setEntry(null); setError(""); }}>Cancel</button><button type="submit">Save entry</button></footer></form>}
      {error && <p className="attendance-error" role="alert">{error}</p>}<button className="attendance-add" type="button" disabled={!!entry} onClick={() => startEdit("new")}><Plus size={16}/> Add entry</button>
      <div className="attendance-summary"><div><span>First check-in</span><b>{timeLabel(periods[0]?.checkIn)}</b></div><div><span>Last check-out</span><b>{timeLabel(periods.flatMap(row => row.checkOut ? [row.checkOut] : []).sort().at(-1))}</b></div><div><span>Total hours</span><b>{duration(daySeconds(selected, liveTime))}</b></div></div><p className="attendance-footnote">Changes sync with the attendance report.</p>
    </div></section></div>}
  </div>;
}
