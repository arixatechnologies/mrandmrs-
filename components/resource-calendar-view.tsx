"use client";
import { resourceSlots } from "@/lib/resource-booking";
import type { ResourceSettings } from "@/lib/operational-settings";
import type { Appointment } from "@/lib/workspace-data";
import { displayDate } from "@/lib/date-display";
const clock = (value: number) => `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
export function ResourceCalendarView({ config, appointments, onEdit }: { config: ResourceSettings; appointments: Appointment[]; onEdit: (appointment: Appointment) => void }) {
  return <section className="resource-calendar-view"><h2>Resource availability</h2><div className="resource-calendar-grid">{config.resources.map(resource => { const bookings = appointments.flatMap(appointment => resourceSlots(appointment).filter(slot => slot.resourceId === resource.id && !["Cancelled", "No show"].includes(appointment.status)).map(slot => ({ appointment, slot }))).sort((a, b) => a.appointment.date.localeCompare(b.appointment.date) || a.slot.start - b.slot.start); return <article className="resource-calendar-column" key={resource.id}><h3>{resource.name}</h3><small>{resource.type} · {resource.active ? "Active" : "Inactive"}</small>{bookings.map(({ appointment, slot }, i) => <button key={`${appointment.id}-${i}`} onClick={() => onEdit(appointment)}><b>{displayDate(appointment.date)} · {clock(slot.start)}–{clock(slot.end)}</b><span>{appointment.client}</span><small>{appointment.service} · {appointment.status}</small></button>)}{!bookings.length && <p>No bookings in this date range.</p>}</article>; })}</div>{!config.resources.length && <p>Add resources in Settings → Resource Management.</p>}</section>;
}
