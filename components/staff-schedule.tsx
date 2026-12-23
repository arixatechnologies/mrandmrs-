"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useToday, useWorkspaceData } from "@/lib/workspace-store";
import { nextId, type StaffMember, type StaffSetting } from "@/lib/workspace-data";
import { sameScheduleKey, scheduleDate, scheduleDateLabel, scheduleDayNames, scheduleIntervals, scheduleMonday, scheduleTimeLabel, scheduleTotalLabel, staffScheduleForWeek, staffScheduleOnDate, staffScheduledDaysForWeek, staffTimeOffOnDate, staffWorkingDaysForWeek, validateStaffSchedule, validateStaffTimeOff, type StaffSchedule as ScheduleValues } from "@/lib/staff-schedule";
import { ScheduleEditMenu } from "./schedule-edit-menu";
import { EntryDialog } from "./entry-dialog";
import { RegularShiftDialog } from "./regular-shift-dialog";
import type { EntryValues } from "@/lib/management-records";
import { businessClosureOnDate } from "@/lib/staff-policies";

export function StaffSchedule() {
  const today = useToday();
  const [staff] = useWorkspaceData("staff");
  const [records, setRecords] = useWorkspaceData("staffSettings");
  const [selectedWeek, setSelectedWeek] = useState("");
  const [editing, setEditing] = useState<StaffMember | null>(null);
  const [editorMode, setEditorMode] = useState<"hours" | "regular" | "time-off">("hours");
  const [notice, setNotice] = useState("");
  const weekStart = selectedWeek || (today ? scheduleMonday(today) : "");
  const dates = weekStart ? scheduleDayNames.map((_, index) => scheduleDate(weekStart, index)) : [];
  const members = staff.filter(member => member.active).sort((a,b)=>a.name.localeCompare(b.name));
  const legacy = records.filter(record => record.kind === "Schedule" && !record.schedule);
  const current = editing ? staffScheduleForWeek(editorMode === "regular" ? records.filter(record => record.schedule?.repeat) : records, editing.id, weekStart) : undefined;
  function openEditor(member: StaffMember, mode: typeof editorMode) { setEditorMode(mode); setEditing(member); }
  function saveTimeOff(values: EntryValues) {
    if (!editing || !staff.some(member => member.id === editing.id && member.active)) throw new Error("This staff member is no longer active.");
    const selectedType = records.find(record => record.kind === "Time off type" && record.name === values.typeName);
    if (values.typeName && !selectedType) throw new Error("The selected time-off type is no longer available.");
    const timeOff = validateStaffTimeOff({ staffId: editing.id, startDate: String(values.startDate ?? ""), endDate: String(values.endDate ?? ""), reason: String(values.reason ?? ""), ...(selectedType ? { typeId: selectedType.id, typeName: selectedType.name } : {}) }, records);
    if (!setRecords(entries => {
      validateStaffTimeOff(timeOff, entries);
      return [...entries, { id: nextId(entries), kind: "Time off", name: editing.name, value: `${timeOff.startDate} - ${timeOff.endDate}`, timeOff }];
    })) throw new Error("Time off could not be saved. Check for overlapping dates and try again.");
    setEditing(null); setNotice("Time off saved.");
  }
  function save(input: ScheduleValues, editingId?: number) {
    if (!staff.some(member => member.id === input.staffId && member.active)) throw new Error("This staff member is no longer active. Refresh the staff list.");
    const values = validateStaffSchedule(input);
    if (!setRecords(entries => {
      const existing = entries.find(record => record.kind === "Schedule" && record.schedule && (editingId === undefined ? sameScheduleKey(record.schedule, values) : record.id === editingId));
      validateStaffSchedule(values, entries, existing?.id);
      const record: StaffSetting = { id: existing?.id ?? nextId(entries), kind: "Schedule", name: editing!.name, value: scheduleTotalLabel(values.days), schedule: values };
      return existing ? entries.map(entry => entry.id === existing.id ? record : entry) : [...entries, record];
    })) throw new Error("The schedule could not be saved. Your entries are still available; please try again.");
    setEditing(null); setNotice("Working hours saved.");
  }
  function resetWeek() {
    if (!editing || !window.confirm("Remove this week's exception and use the repeating working hours instead?")) return;
    if (setRecords(entries => entries.filter(record => !(record.kind === "Schedule" && record.schedule?.staffId === editing.id && record.schedule.weekStart === weekStart && !record.schedule.repeat)))) {
      setEditing(null); setNotice("This week's exception removed.");
    }
  }
  return <section className="staff-schedule" aria-label="Staff working schedule">
    <div className="schedule-toolbar flex flex-wrap items-center justify-between gap-4">
      <div className="schedule-legend flex items-center gap-3"><span aria-hidden="true" />Daily working hours</div>
      <div className="schedule-week-control" aria-label="Schedule week navigation">
        <button type="button" aria-label="Previous week" disabled={!weekStart} onClick={() => setSelectedWeek(scheduleDate(weekStart, -7))}><ChevronLeft size={21} /></button>
        <button type="button" className="schedule-this-week" disabled={!today} onClick={() => setSelectedWeek("")}>This week</button>
        <span aria-live="polite" data-week-start={weekStart}>{weekStart ? `${scheduleDateLabel(weekStart, { day: "2-digit", month: "short", year: "numeric" })} - ${scheduleDateLabel(dates[6], { day: "2-digit", month: "short", year: "numeric" })}` : "Loading week…"}</span>
        <button type="button" aria-label="Next week" disabled={!weekStart} onClick={() => setSelectedWeek(scheduleDate(weekStart, 7))}><ChevronRight size={21} /></button>
      </div>
    </div>
    <div className="schedule-table-scroll" role="region" aria-label="Weekly working hours" tabIndex={0}>
      <table className="schedule-table"><caption className="sr-only">Staff working hours, Monday to Sunday. Use the edit button to set each staff member’s working hours.</caption>
        <colgroup><col className="schedule-name-column" /><col className="schedule-edit-column" />{scheduleDayNames.map(day => <col key={day} />)}</colgroup>
        <thead><tr><th scope="col" colSpan={2}>Staff Member</th>{dates.map(date => <th key={date} scope="col" aria-current={date === today ? "date" : undefined}>{scheduleDateLabel(date, { weekday: "short" })}, {scheduleDateLabel(date, { day: "2-digit", month: "short" })}</th>)}</tr></thead>
        <tbody>{members.length && weekStart ? members.map(member => {
          const days = staffWorkingDaysForWeek(records, member.id, weekStart);
          return <tr key={member.id} data-staff-id={member.id}><th scope="row"><b>{member.name}</b><small>{scheduleTotalLabel(days)}</small></th><td className="schedule-edit-cell"><ScheduleEditMenu name={member.name} onRegularShift={() => openEditor(member, "regular")} onTimeOff={() => openEditor(member, "time-off")} /></td>{days.map((day, index) => {
            const timeOff = staffTimeOffOnDate(records, member.id, dates[index]);
            const closed = businessClosureOnDate(records, dates[index]);
            const periods = scheduleIntervals(day).map(interval => scheduleTimeLabel(interval.startTime) + " - " + scheduleTimeLabel(interval.endTime));
            const label = closed ? "Business closed" : timeOff ? "Time off" : day.working ? periods.join(", ") : staffScheduleOnDate(records, member.id, dates[index]) ? "Day off" : "Not scheduled";
            return <td key={index}><button type="button" className={"schedule-hours " + (closed || timeOff ? "time-off" : day.working ? "working" : "off")} aria-label={member.name + ", " + scheduleDayNames[index] + ": " + label + ". Edit working hours"} title={closed?.closedDates?.description || timeOff?.timeOff?.reason || timeOff?.timeOff?.typeName || undefined} onClick={() => openEditor(member, timeOff && !closed ? "time-off" : "hours")}>{day.working ? periods.map((period, slot) => <span key={slot}>{period}</span>) : label}</button></td>;
          })}</tr>;
        }) : <tr><td colSpan={9} className="schedule-empty">{!weekStart ? "Loading working hours…" : <>No active staff members. <Link href="/staff">Add or activate staff</Link> to set their working hours.</>}</td></tr>}</tbody>
      </table>
    </div>
    {members.length > 0 && <p className="sr-only">Use the pencil for Set regular shift or Add Time off. Select a day to edit that week. Unconfigured staff are marked “Not scheduled”.</p>}
    {legacy.length > 0 && <details className="schedule-legacy"><summary>Previously saved schedule notes ({legacy.length})</summary>{legacy.map(record => <p key={record.id}><b>{record.name}:</b> {record.value}</p>)}</details>}
    {editing && editorMode !== "time-off" && <RegularShiftDialog key={editing.id + ":" + weekStart + ":" + editorMode} member={editing} weekStart={weekStart} record={current} initialDays={editorMode === "hours" ? staffScheduledDaysForWeek(records, editing.id, weekStart) : undefined} regular={editorMode === "regular"} shifts={records.filter(record => record.kind === "Shift Timings" && record.startTime && record.endTime)} onClose={() => setEditing(null)} onSave={save} onReset={current?.schedule && !current.schedule.repeat ? resetWeek : undefined} />}
    {editing && editorMode === "time-off" && <EntryDialog title={"Add Time off - " + editing.name} variant="schedule-time-off-dialog" initial={{ startDate: weekStart, endDate: weekStart, reason: "" }} onClose={() => setEditing(null)} onSave={saveTimeOff} sections={[{ fields: [{ key: "startDate", label: "Start date", type: "date", required: true }, { key: "endDate", label: "End date", type: "date", required: true }, { key: "typeName", label: "Time off type", full: true, options: records.filter(record => record.kind === "Time off type").map(record => record.name), helper: "Configure reasons under Staff > Time off type." }, { key: "reason", label: "Reason", placeholder: "Optional reason for time off", type: "textarea", full: true }] }]}>
      <p className="schedule-help">Time off applies to the full day, including both selected dates. Regular shifts are preserved and weekly totals exclude these days. Existing appointments are not cancelled.</p>
      <section className="schedule-time-off-list" aria-label="Saved time off"><h3>Saved time off</h3>{records.filter(record => record.kind === "Time off" && record.timeOff?.staffId === editing.id).sort((a, b) => a.timeOff!.startDate.localeCompare(b.timeOff!.startDate)).map(record => <article key={record.id}><div><b>{record.timeOff!.startDate} - {record.timeOff!.endDate}</b><small>{[record.timeOff!.typeName, record.timeOff!.reason].filter(Boolean).join(" - ") || "Time off"}</small></div><button type="button" aria-label={"Remove time off " + record.timeOff!.startDate + " to " + record.timeOff!.endDate} onClick={() => { if (window.confirm("Remove this time off and restore the underlying scheduled hours?") && setRecords(entries => entries.filter(entry => entry.id !== record.id))) setNotice("Time off removed."); }}>Remove</button></article>)}{!records.some(record => record.kind === "Time off" && record.timeOff?.staffId === editing.id) && <p>No time off recorded.</p>}</section>
    </EntryDialog>}
    {notice && <div className="sale-toast" role="status">{notice}<button type="button" aria-label="Dismiss schedule message" onClick={() => setNotice("")}>×</button></div>}
  </section>;
}
