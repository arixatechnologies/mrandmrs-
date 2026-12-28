"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, Check, ChevronLeft, ChevronRight, Clock3 } from "lucide-react";
import { appointmentCalendarDays, appointmentTimeLabel, parseAppointmentDate, parseAppointmentTime, shiftAppointmentMonth } from "@/lib/appointment-date-time";
import { displayDate } from "@/lib/date-display";
import { useToday } from "@/lib/workspace-store";
import { shiftDate } from "@/lib/transactions";

type Props = { kind: "date" | "time"; name: string; label: string; value: string; onChange: (value: string) => void };

export function AppointmentDateTimePicker({ kind, name, label, value, onChange }: Props) {
  const isDate = kind === "date", today = useToday(), id = useId();
  const format = (value: string) => isDate ? parseAppointmentDate(value) ? displayDate(value) : "" : appointmentTimeLabel(value);
  const parse = isDate ? parseAppointmentDate : parseAppointmentTime;
  const [draft, setDraft] = useState({ source: value, text: format(value) }), [error, setError] = useState("");
  const [open, setOpen] = useState(false), [month, setMonth] = useState(""), [pendingTime, setPendingTime] = useState("09:00");
  const [container, setContainer] = useState<Element | null>(null);
  const field = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null), popup = useRef<HTMLDivElement>(null), focusOnOpen = useRef(false);
  const text = draft.source === value ? draft.text : format(value);
  const Icon = isDate ? CalendarDays : Clock3;
  const validation = isDate ? "Enter a real date, for example 29 Dec 2026 or 29/12/2026." : "Enter a valid time, for example 10:45 AM or 14:45.";
  const calendar = appointmentCalendarDays(month), hour = Number(pendingTime.slice(0, 2)), minute = Number(pendingTime.slice(3));
  const period = hour >= 12 ? "PM" : "AM", selectedHour = hour % 12 || 12;
  const minuteOptions = [...new Set([...Array.from({ length: 12 }, (_, index) => index * 5), minute])].sort((a, b) => a - b);

  function commit(next: string) {
    onChange(next); setDraft({ source: next, text: format(next) }); setError(""); input.current?.setCustomValidity("");
  }
  function close(restoreFocus = false) { setOpen(false); if (restoreFocus) input.current?.focus(); }
  function show(focus = false) {
    focusOnOpen.current = focus;
    setContainer(field.current?.closest('[role="dialog"]') || null);
    setMonth((parseAppointmentDate(value) || today || "2000-01-01").slice(0, 7) + "-01");
    setPendingTime(parseAppointmentTime(value) || "09:00"); setOpen(true);
  }
  function setClock(nextHour?: number, nextMinute?: number, nextPeriod?: string) {
    setPendingTime(current => {
      const hour = Number(current.slice(0, 2)), minute = Number(current.slice(3));
      return String((nextHour ?? (hour % 12 || 12)) % 12 + ((nextPeriod ?? (hour >= 12 ? "PM" : "AM")) === "PM" ? 12 : 0)).padStart(2, "0") + ":" + String(nextMinute ?? minute).padStart(2, "0");
    });
  }

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: Event) => {
      if (event.target instanceof Node && !field.current?.contains(event.target) && !popup.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss); document.addEventListener("focusin", dismiss); document.addEventListener("click", dismiss, true);
    return () => { document.removeEventListener("pointerdown", dismiss); document.removeEventListener("focusin", dismiss); document.removeEventListener("click", dismiss, true); };
  }, [open]);
  useLayoutEffect(() => {
    if (!open) return;
    const position = () => {
      if (!field.current || !popup.current) return;
      const anchor = field.current.getBoundingClientRect(), panel = field.current.closest('[role="dialog"]')?.getBoundingClientRect();
      const minLeft = Math.max(12, (panel?.left || 0) + 12), maxRight = Math.min(innerWidth - 12, (panel?.right || innerWidth) - 12);
      const width = Math.min(308, maxRight - minLeft), element = popup.current;
      element.style.width = width + "px"; element.style.maxHeight = innerHeight - 24 + "px";
      const height = Math.min(element.offsetHeight, innerHeight - 24);
      element.style.left = Math.max(minLeft, Math.min(anchor.left, maxRight - width)) + "px";
      const top = anchor.bottom + height + 8 <= innerHeight - 12 ? anchor.bottom + 8 : anchor.top - height - 8 >= 12 ? anchor.top - height - 8 : Math.max(12, innerHeight - height - 12);
      element.style.top = top + "px";
    };
    position(); window.addEventListener("resize", position); window.addEventListener("scroll", position, true);
    if (focusOnOpen.current) { (popup.current?.querySelector<HTMLElement>('[data-selected="true"]') || popup.current?.querySelector<HTMLElement>('button'))?.focus(); focusOnOpen.current = false; }
    return () => { window.removeEventListener("resize", position); window.removeEventListener("scroll", position, true); };
  }, [open, month, pendingTime]);

  function popupKeys(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(true); }
    if (event.key === "Tab") {
      event.preventDefault(); event.stopPropagation();
      const controls = [...(popup.current?.querySelectorAll<HTMLElement>('button:not(:disabled):not([tabindex="-1"])') || [])].filter(element => element.getClientRects().length);
      const index = controls.indexOf(document.activeElement as HTMLElement), next = (index + (event.shiftKey ? -1 : 1) + controls.length) % controls.length;
      controls[next]?.focus();
    }
  }
  function calendarKeys(event: KeyboardEvent<HTMLButtonElement>, day: string) {
    const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    let next = "";
    if (event.key in offsets) next = shiftDate(day, offsets[event.key]);
    if (event.key === "Home" || event.key === "End") {
      const offset = (new Date(day + "T12:00:00Z").getUTCDay() + 6) % 7;
      next = shiftDate(day, event.key === "Home" ? -offset : 6 - offset);
    }
    if (event.key === "PageUp" || event.key === "PageDown") next = shiftAppointmentMonth(day, event.key === "PageUp" ? -1 : 1);
    if (!next || !parseAppointmentDate(next)) return;
    event.preventDefault(); event.stopPropagation(); setMonth(next.slice(0, 7) + "-01");
    requestAnimationFrame(() => popup.current?.querySelector<HTMLButtonElement>('[data-date="' + next + '"]')?.focus());
  }

  const panel = open && container;
  return <div className="appointment-picker-control"><span>{isDate ? "Date" : "Time"}</span><div className="appointment-picker-field" ref={field} data-invalid={!!error}>
    <input ref={input} type="text" role="combobox" aria-autocomplete="none" aria-label={label} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined} aria-invalid={error ? true : undefined} aria-describedby={error ? id + "-error" : id + "-help"} autoComplete="off" spellCheck={false} required maxLength={isDate ? 20 : 12} placeholder={isDate ? "DD MMM YYYY" : "HH:MM AM/PM"} value={text} onClick={() => { if (!open) show(); }} onChange={event => {
      const raw = event.target.value, next = parse(raw); event.target.setCustomValidity(next ? "" : validation);
      setDraft({ source: next || "", text: raw }); onChange(next || ""); setError("");
    }} onBlur={event => {
      const next = parse(event.target.value); if (next) commit(next); else if (event.target.value) { event.target.setCustomValidity(validation); setError(validation); }
    }} onInvalid={() => setError(validation)} onKeyDown={event => {
      if (event.key === "Escape" && open) { event.preventDefault(); event.stopPropagation(); close(); }
      if ((event.key === "ArrowDown" && event.altKey) || event.key === "F4") { event.preventDefault(); show(true); }
      if (event.key === "Enter" && open) { event.preventDefault(); const next = parse(text); if (next) { commit(next); close(); } else setError(validation); }
    }}/>
    <input type="hidden" name={name} value={value}/>
    <button type="button" className="appointment-picker-trigger" aria-label={"Choose booking " + kind} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => open ? close(true) : show(true)}><Icon size={17}/></button>
  </div><span className="sr-only" id={id + "-help"}>{validation} Press Alt and Down Arrow to open the picker.</span>{error && <small className="appointment-picker-error" id={id + "-error"}>{error}</small>}
    {panel && createPortal(<div ref={popup} id={id} role="dialog" aria-label={isDate ? "Choose appointment date" : "Choose appointment time"} className="appointment-picker-popover" onClick={event => event.stopPropagation()} onKeyDown={popupKeys}>
      {isDate ? <>
        <header className="appointment-picker-calendar-header">
          <button type="button" aria-label="Previous booking month" onClick={() => setMonth(shiftAppointmentMonth(month, -1))}><ChevronLeft size={17}/></button>
          <strong>{new Date(month + "T12:00:00Z").toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })}</strong>
          <button type="button" aria-label="Next booking month" onClick={() => setMonth(shiftAppointmentMonth(month, 1))}><ChevronRight size={17}/></button>
        </header>
        <div className="appointment-picker-calendar" role="grid" aria-label="Booking calendar">
          <div role="row" className="appointment-picker-weekdays">{["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map(day => <span role="columnheader" key={day}>{day}</span>)}</div>
          {Array.from({ length: 6 }, (_, week) => <div role="row" key={week}>{calendar.slice(week * 7, week * 7 + 7).map(day =>
            <button type="button" role="gridcell" key={day} data-date={day} data-selected={day === value} data-outside={day.slice(0, 7) !== month.slice(0, 7)} aria-selected={day === value} aria-current={day === today ? "date" : undefined} aria-label={displayDate(day)} tabIndex={day === (parseAppointmentDate(value) || today) ? 0 : -1} disabled={!parseAppointmentDate(day)} onKeyDown={event => calendarKeys(event, day)} onClick={() => { commit(day); close(true); }}>{Number(day.slice(-2))}</button>
          )}</div>)}
        </div>
        <footer><button type="button" className="appointment-picker-link" disabled={!today} onClick={() => { commit(today); close(true); }}>Today</button><button type="button" onClick={() => close(true)}>Cancel</button></footer>
      </> : <>
        <header className="appointment-picker-time-header">
          <div><span>Choose time</span><strong>{appointmentTimeLabel(pendingTime)}</strong></div>
          <div className="appointment-picker-period" aria-label="Time period">{["AM", "PM"].map(value => <button type="button" key={value} aria-pressed={period === value} onClick={() => setClock(undefined, undefined, value)}>{value}</button>)}</div>
        </header>
        <div className="appointment-picker-time-columns">
          <section aria-label="Choose hour"><h3>Hour</h3><div>{Array.from({ length: 12 }, (_, index) => index + 1).map(value =>
            <button type="button" key={value} aria-label={"Hour " + value} aria-pressed={value === selectedHour} data-selected={value === selectedHour} onClick={() => setClock(value)}>{String(value).padStart(2, "0")}</button>
          )}</div></section>
          <section aria-label="Choose minute"><h3>Minute</h3><div>{minuteOptions.map(value =>
            <button type="button" key={value} aria-label={"Minute " + String(value).padStart(2, "0")} aria-pressed={value === minute} onClick={() => setClock(undefined, value)}>{String(value).padStart(2, "0")}</button>
          )}</div></section>
        </div>
        <footer><button type="button" onClick={() => close(true)}>Cancel</button><button type="button" className="appointment-picker-apply" onClick={() => { commit(pendingTime); close(true); }}><Check size={15}/>Apply time</button></footer>
      </>}
    </div>, panel)}
  </div>;
}
