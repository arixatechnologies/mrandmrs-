"use client";

import { ArrowUpRight, Clock3, Globe, Scissors, Store, UserRound } from "lucide-react";
import type { Appointment, Client } from "@/lib/workspace-data";
import { appointmentBookingSource, appointmentClock, appointmentEndClock, appointmentNextAction, type CalendarStaff } from "@/lib/appointment-calendar";
import { formatINR } from "@/lib/money";

export function AppointmentCard({ record, client, staff, onView, onEdit, onAdvance }: {
  record: Appointment; client?: Client; staff?: CalendarStaff;
  onView: () => void; onEdit: () => void; onAdvance: () => void;
}) {
  const online = appointmentBookingSource(record) === "online", next = appointmentNextAction(record.status);
  const initials = record.client.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase();
  return <article className="appointment-booking-card" data-appointment-id={record.id} data-status={record.status} aria-label={`Appointment ${record.id} for ${record.client}`}>
    <header className="appointment-card-top"><span className="appointment-reference">#APT-{String(record.id).padStart(4, "0")}</span><span className="appointment-status" data-status={record.status}><i aria-hidden="true"/>{record.status === "Booked" ? "Pending confirmation" : record.status}</span></header>
    <div className="appointment-card-client"><span className="appointment-client-avatar" aria-hidden="true">{initials}</span><div><h3><button type="button" onClick={onView}>{record.client}</button></h3><p>{client?.phone || "Phone not recorded"}</p></div><button type="button" className="appointment-icon-button" aria-label={`View appointment for ${record.client}`} onClick={onView}><ArrowUpRight size={18}/></button></div>
    <div className="appointment-card-time"><Clock3 size={17} aria-hidden="true"/><strong>{appointmentClock(record.time)} <span>–</span> {appointmentEndClock(record)}</strong><small>{record.duration} min</small></div>
    <div className="appointment-card-service"><Scissors size={17} aria-hidden="true"/><p title={record.service}>{record.service}</p><strong>{record.price === undefined ? "Price not recorded" : formatINR(record.price)}</strong></div>
    <div className="appointment-card-meta"><span title={staff?.availability || staff?.role}><UserRound size={15} aria-hidden="true"/>{staff?.name || "Staff not available"}</span><span className={online ? "appointment-source online" : "appointment-source"}>{online ? <Globe size={14} aria-hidden="true"/> : <Store size={14} aria-hidden="true"/>}{online ? "Online booking" : "Salon booking"}</span></div>
    <footer><button type="button" className="appointment-card-secondary" onClick={onEdit}>{next ? "Reschedule / Edit" : "View / Edit"}</button>{next && <button type="button" className="appointment-card-primary" onClick={onAdvance}>{next.label}</button>}</footer>
  </article>;
}
