"use client";

import { time12Parts, time24Value } from "@/lib/time-12-hour";

export function Time12Hour({ name, label, value, disabled, onChange }: { name: string; label: string; value: string; disabled: boolean; onChange: (value: string) => void }) {
  const parts = time12Parts(value);
  const update = (patch: Partial<typeof parts>) => {
    const next = { ...parts, ...patch };
    onChange(next.hour ? time24Value(next.hour, next.minute, next.period) : "");
  };
  return <div className="time-12-hour" role="group" aria-label={label}>
    <input type="hidden" name={name} value={value} />
    <select name={`${name}-hour`} aria-label={`${label} hour`} value={parts.hour} disabled={disabled} onChange={event => update({ hour: event.target.value })}><option value="">HH</option>{Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>{String(i + 1).padStart(2, "0")}</option>)}</select>
    <span aria-hidden="true">:</span>
    <select name={`${name}-minute`} aria-label={`${label} minute`} value={parts.minute} disabled={disabled || !parts.hour} onChange={event => update({ minute: event.target.value })}>{Array.from({ length: 60 }, (_, i) => <option key={i} value={String(i).padStart(2, "0")}>{String(i).padStart(2, "0")}</option>)}</select>
    <select name={`${name}-period`} aria-label={`${label} AM or PM`} value={parts.period} disabled={disabled || !parts.hour} onChange={event => update({ period: event.target.value as "AM" | "PM" })}><option>AM</option><option>PM</option></select>
  </div>;
}
