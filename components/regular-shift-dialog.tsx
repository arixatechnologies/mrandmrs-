"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CirclePlus, Trash2, X } from "lucide-react";
import { Time12Hour } from "./time-12-hour";
import { FormattedDateInput } from "./formatted-date-input";
import type { StaffMember, StaffSetting } from "@/lib/workspace-data";
import { emptyScheduleDays, scheduleDate, scheduleDayNames, scheduleIntervals, scheduleMonday, type ScheduleDay, type ScheduleInterval, type StaffSchedule } from "@/lib/staff-schedule";

const sundayFirst = [6, 0, 1, 2, 3, 4, 5];
const blankInterval = (): ScheduleInterval => ({ startTime: "", endTime: "" });
type EditorDay = { working: boolean; intervals: ScheduleInterval[] };

export function RegularShiftDialog({ member, weekStart, record, initialDays, regular, shifts, onClose, onSave, onReset }: { member: StaffMember; weekStart: string; record?: StaffSetting; initialDays?: ScheduleDay[]; regular: boolean; shifts: StaffSetting[]; onClose: () => void; onSave: (values: StaffSchedule, editingId?: number) => void; onReset?: () => void }) {
  const [days, setDays] = useState<EditorDay[]>(() => (initialDays ?? record?.schedule?.days ?? emptyScheduleDays()).map(day => ({ working: day.working, intervals: day.working ? scheduleIntervals(day).map(interval => ({ ...interval })) : [blankInterval()] })));
  const [startDate, setStartDate] = useState(regular ? record?.schedule?.startDate ?? record?.schedule?.weekStart ?? weekStart : weekStart);
  const [endDate, setEndDate] = useState(regular ? record?.schedule?.endDate ?? "" : scheduleDate(weekStart, 6));
  const [endMode, setEndMode] = useState(regular && !record?.schedule?.endDate ? "never" : "date");
  const [error, setError] = useState("");
  const form = useRef<HTMLFormElement>(null), uid = useId();
  useEffect(() => {
    const previous = document.activeElement, overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden"; form.current?.querySelector<HTMLSelectElement>("select:not(:disabled)")?.focus();
    return () => { document.body.style.overflow = overflow; if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  }, []);
  function updateDay(index: number, change: (day: EditorDay) => EditorDay) {
    setDays(current => current.map((day, i) => i === index ? change(day) : day)); setError("");
  }
  function updateInterval(index: number, slot: number, patch: Partial<ScheduleInterval>) {
    updateDay(index, day => ({ ...day, intervals: day.intervals.map((interval, i) => i === slot ? { ...interval, ...patch } : interval) }));
  }
  function submit() {
    if (!startDate) throw new Error("Choose a start date.");
    if (endMode === "date" && !endDate) throw new Error("Choose an end date or select Never.");
    const values: ScheduleDay[] = days.map(day => {
      if (!day.working) return { working: false, startTime: "", endTime: "" };
      const intervals = [...day.intervals].sort((a, b) => a.startTime.localeCompare(b.startTime));
      return { working: true, startTime: intervals[0].startTime, endTime: intervals[0].endTime, intervals };
    });
    onSave({ staffId: member.id, weekStart: regular ? scheduleMonday(startDate) : weekStart, repeat: regular, startDate, ...(endMode === "date" ? { endDate } : {}), days: values }, record && (regular || !record.schedule?.repeat) ? record.id : undefined);
  }
  return <div className="entry-overlay" onClick={onClose}><form ref={form} className="entry-dialog schedule-dialog regular-shift-dialog" role="dialog" aria-modal="true" aria-labelledby={uid} noValidate onClick={event => event.stopPropagation()} onSubmit={event => { event.preventDefault(); try { submit(); } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not save the schedule."); } }} onKeyDown={event => {
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onClose(); }
    if (event.key !== "Tab") return;
    const controls = Array.from(form.current?.querySelectorAll<HTMLElement>("button:not(:disabled),input:not(:disabled),select:not(:disabled)") ?? []);
    if (event.shiftKey && document.activeElement === controls[0]) { event.preventDefault(); controls.at(-1)?.focus(); }
    else if (!event.shiftKey && document.activeElement === controls.at(-1)) { event.preventDefault(); controls[0]?.focus(); }
  }}>
    <header><h2 id={uid}>{regular ? "Set regular shifts" : "Working hours"} - {member.name}</h2><button type="button" aria-label="Close working hours" onClick={onClose}><X size={23} /></button></header>
    <div className="entry-body regular-shift-body">
      <div className="regular-shift-settings">
        <label>Schedule type<select name="schedule-type" value="weekly" onChange={() => {}}><option value="weekly">Weekly</option></select></label>
        <label>Start date<FormattedDateInput name="schedule-start-date" required disabled={!regular} value={startDate} onChange={event => { setStartDate(event.target.value); setError(""); }} /></label>
        <label>Ends<span className="regular-shift-end"><select name="schedule-end-mode" disabled={!regular} aria-label="Schedule end type" value={endMode} onChange={event => { setEndMode(event.target.value); setError(""); }}><option value="never">Never</option><option value="date">On date</option></select>{endMode === "date" && <FormattedDateInput name="schedule-end-date" aria-label="Schedule end date" required disabled={!regular} min={startDate} value={endDate} onChange={event => { setEndDate(event.target.value); setError(""); }} />}</span></label>
      </div>
      <p className="regular-shift-week">Week 1 of 1</p>
      <div className="regular-shift-table-scroll" tabIndex={0} role="region" aria-label="Weekly shift editor"><table className="regular-shift-table"><colgroup><col className="regular-day-column" /><col className="regular-select-column" /><col /><col /><col className="regular-action-column" /></colgroup><thead><tr><th scope="col">Day</th><th scope="col">Select Shift</th><th scope="col">Start time</th><th scope="col">End time</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead><tbody>{sundayFirst.map(index => {
        const day = days[index];
        return day.intervals.map((interval, slot) => {
          const selected = shifts.find(shift => shift.startTime === interval.startTime && shift.endTime === interval.endTime && (!interval.shiftId || shift.id === interval.shiftId));
          const controlName = (field: string) => slot ? `${field}-${index}-${slot}` : `${field}-${index}`;
          return <tr key={`${index}-${slot}`} className={slot ? "regular-extra-period" : ""}>
            {slot === 0 && <th scope="rowgroup" rowSpan={day.intervals.length}><label><input type="checkbox" name={`working-${index}`} checked={day.working} onChange={event => updateDay(index, current => ({ ...current, working: event.target.checked }))} />{scheduleDayNames[index]}</label></th>}
            <td><select name={controlName("shift")} aria-label={`${scheduleDayNames[index]} shift ${slot + 1}`} value={selected ? String(selected.id) : "custom"} disabled={!day.working} onChange={event => {
              const shift = shifts.find(entry => String(entry.id) === event.target.value);
              updateInterval(index, slot, shift ? { startTime: shift.startTime!, endTime: shift.endTime!, shiftId: shift.id } : { shiftId: undefined });
            }}><option value="custom">{interval.startTime || interval.endTime ? "Custom hours" : "Select Shift"}</option>{shifts.map(shift => <option key={shift.id} value={shift.id}>{shift.name}</option>)}</select></td>
            <td><Time12Hour name={controlName("start")} label={`${scheduleDayNames[index]} start time ${slot + 1}`} value={interval.startTime} disabled={!day.working} onChange={value => updateInterval(index, slot, { startTime: value, shiftId: undefined })} /></td>
            <td><Time12Hour name={controlName("end")} label={`${scheduleDayNames[index]} end time ${slot + 1}`} value={interval.endTime} disabled={!day.working} onChange={value => updateInterval(index, slot, { endTime: value, shiftId: undefined })} /></td>
            <td><div className="regular-shift-actions"><button type="button" aria-label={`Add shift period for ${scheduleDayNames[index]}`} disabled={day.intervals.length >= 8} onClick={() => updateDay(index, current => ({ working: true, intervals: current.working ? [...current.intervals, blankInterval()] : [blankInterval()] }))}><CirclePlus size={24} strokeWidth={1.7} /></button><button type="button" aria-label={`Remove ${scheduleDayNames[index]} shift ${slot + 1}`} onClick={() => updateDay(index, current => current.intervals.length > 1 ? { ...current, intervals: current.intervals.filter((_, i) => i !== slot) } : { working: false, intervals: [blankInterval()] })}><Trash2 size={20} strokeWidth={1.6} /></button></div></td>
          </tr>;
        });
      })}</tbody></table></div>
      <p className="schedule-help">Select a saved shift or enter custom hours. Use + for another period; unchecked days are days off. Periods must not overlap or continue overnight. {regular ? "Dates are inclusive. Time off and week-only exceptions still take priority." : "These hours apply to this week only."} Existing appointments are not moved or cancelled.</p>
      {onReset && <button type="button" className="schedule-reset" onClick={onReset}>Remove this week’s exception</button>}
      {error && <p className="entry-error" role="alert">{error}</p>}
    </div>
    <footer><button type="button" onClick={onClose}>Cancel</button><button type="submit">Save</button></footer>
  </form></div>;
}
