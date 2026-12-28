"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CalendarCheck2, CalendarDays, Check, CheckCheck, ChevronLeft, ChevronRight, Clock3, Globe, LayoutGrid, List, Plus, Search, ShieldCheck, SlidersHorizontal, X } from "lucide-react";
import { useToday, useWorkspaceData, writeCollection } from "@/lib/workspace-store";
import { appointmentStatuses, nextId, type Appointment } from "@/lib/workspace-data";
import { shiftDate } from "@/lib/transactions";
import { validateAppointment, validateBusinessBookingDate } from "@/lib/appointments";
import { appointmentBookingSource, appointmentClient, appointmentClock, appointmentEndClock, appointmentNextAction, calendarAppointments, calendarStaff, filterAppointmentCards } from "@/lib/appointment-calendar";
import { displayDate } from "@/lib/date-display";
import { formatINR } from "@/lib/money";
import { resourceSettings } from "@/lib/operational-settings";
import { validateResourceBooking } from "@/lib/resource-booking";
import { staffTimeOffOnDate } from "@/lib/staff-schedule";
import { AppointmentEditor } from "./appointment-editor";
import { AppointmentCard } from "./appointment-card";
import { FormattedDateInput } from "./formatted-date-input";
import { BlockedTimeDialog } from "./blocked-time-dialog";
import { CalendarStaffFilter } from "./calendar-staff-filter";
import { ResourceCalendarView } from "./resource-calendar-view";
import { OverlayPanel } from "./overlay-panel";
import { useWorkspaceConnection } from "./workspace-connection";

export function AppointmentCalendar() {
  const [configuration] = useWorkspaceData("operationalSettings"), resources = resourceSettings(configuration);
  const [allStaff] = useWorkspaceData("staff"), [appointments] = useWorkspaceData("appointments"), [settings] = useWorkspaceData("staffSettings"), [clients] = useWorkspaceData("clients");
  const today = useToday(), connection = useWorkspaceConnection();
  const [date, setDate] = useState(""), selectedDate = date || today;
  const [period, setPeriod] = useState<"Day" | "Week">("Day"), [view, setView] = useState("Agenda");
  const [staffFilter, setStaffFilter] = useState("all"), [status, setStatus] = useState<"all" | Appointment["status"]>("all"), [source, setSource] = useState<"all" | "online" | "salon">("all"), [query, setQuery] = useState("");
  const [editor, setEditor] = useState<Appointment | null>(null), [detailId, setDetailId] = useState<number | null>(null), [cancelId, setCancelId] = useState<number | null>(null);
  const [blockedStaffId, setBlockedStaffId] = useState<string | null>(null), [notice, setNotice] = useState(""), [error, setError] = useState("");
  const staff = calendarStaff(allStaff, appointments), effectiveFilter = staff.some(member => member.id === staffFilter) ? staffFilter : "all";
  const until = selectedDate && period === "Week" ? shiftDate(selectedDate, 6) : selectedDate;
  const scheduled = calendarAppointments(appointments, selectedDate, until, effectiveFilter);
  const shown = filterAppointmentCards(scheduled, clients, staff, { query, status, source });
  const canOpenEditor = !!selectedDate && staff.some(member => member.bookable);
  const detail = appointments.find(record => record.id === detailId), cancelling = appointments.find(record => record.id === cancelId);
  const onlineCount = scheduled.filter(record => appointmentBookingSource(record) === "online").length;
  const pendingCount = scheduled.filter(record => record.status === "Booked").length, completedCount = scheduled.filter(record => record.status === "Completed").length;
  const filterActive = query.trim() !== "" || status !== "all" || source !== "all" || effectiveFilter !== "all";
  const dateGroups = [...new Set(shown.map(record => record.date))];

  useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(""), 4000); return () => clearTimeout(timer); }, [notice]);

  function openAdd() {
    const member = staff.find(member => member.bookable && (effectiveFilter === "all" || member.id === effectiveFilter) && !staffTimeOffOnDate(settings, Number(member.id), selectedDate)) ?? staff.find(member => member.bookable);
    if (!canOpenEditor || !member) { setError("Add an active staff member with calendar bookings enabled first."); return; }
    setError(""); setEditor({ id: 0, date: selectedDate, staffId: member.id, time: "09:00", client: "", service: "", duration: 0, status: "Booked" });
  }
  function save(record: Appointment) {
    writeCollection("appointments", current => {
      if (record.id && !current.some(item => item.id === record.id)) throw new Error("This appointment is no longer available. Close the editor and refresh your diary.");
      const saved = { ...record, id: record.id || nextId(current) }, previous = current.find(item => item.id === saved.id);
      validateAppointment(saved, current); validateBusinessBookingDate(saved, settings, previous); validateResourceBooking(saved, current, resources, previous);
      return [saved, ...current.filter(item => item.id !== saved.id)];
    });
    setEditor(null); setNotice(record.id ? "Appointment updated." : "Appointment booked."); setError("");
  }
  function changeStatus(id: number, expected: Appointment["status"], next: Appointment["status"]) {
    try {
      writeCollection("appointments", current => {
        const previous = current.find(item => item.id === id);
        if (!previous || previous.status !== expected) throw new Error("This appointment has changed. Review the latest details before updating.");
        const allowed = appointmentNextAction(previous.status)?.status;
        if (next !== allowed && !(next === "Cancelled" && ["Booked", "Confirmed", "In Service"].includes(previous.status))) throw new Error("This action is not available for the current appointment status.");
        const saved = { ...previous, status: next };
        validateAppointment(saved, current); validateBusinessBookingDate(saved, settings, previous); validateResourceBooking(saved, current, resources, previous);
        return current.map(record => record.id === id ? saved : record);
      });
      setCancelId(null); setNotice(next === "Completed" ? "Appointment completed. Payments are recorded separately in Checkouts." : next === "In Service" ? "Service started." : next === "Cancelled" ? "Appointment cancelled. Its history is preserved." : "Appointment confirmed."); setError("");
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not update the appointment."); }
  }
  function clearFilters() { setQuery(""); setStaffFilter("all"); setStatus("all"); setSource("all"); }
  const renderCard = (record: Appointment) => <AppointmentCard key={record.id} record={record} client={appointmentClient(record, clients)} staff={staff.find(member => member.id === record.staffId)} onView={() => setDetailId(record.id)} onEdit={() => { setError(""); setEditor(record); }} onAdvance={() => { const next = appointmentNextAction(record.status); if (next) changeStatus(record.id, record.status, next.status); }}/>;

  return <main className="apm-page">
    <header className="apm-heading appointment-workspace-heading"><div><span className="apm-eyebrow">THE STUDIO DIARY</span><h1>Appointment Management</h1><p>Online bookings and salon visits, beautifully organised.</p></div><div className="apm-heading-actions"><button type="button" className="apm-secondary" aria-label="Add blocked time" disabled={!allStaff.length || !selectedDate} onClick={() => setBlockedStaffId(effectiveFilter)}><Clock3 size={16}/>Block time</button><button type="button" className="apm-primary appointment-add" aria-label="Add appointment" disabled={!canOpenEditor} onClick={openAdd}><Plus size={18}/>New appointment</button></div></header>
    <section className="apm-summary appointment-day-summary" aria-label="Appointment summary">
      <button type="button" aria-pressed={status === "all" && source === "all"} onClick={() => { setStatus("all"); setSource("all"); }}><span><CalendarDays size={19}/></span><div><p>{period === "Day" && selectedDate === today ? "Today's appointments" : period === "Day" ? "Appointments on this date" : "Appointments this week"}</p><strong>{scheduled.length}</strong><small>{period === "Day" ? displayDate(selectedDate) : "Selected 7-day period"}</small></div></button>
      <button type="button" aria-pressed={source === "online"} onClick={() => { setSource(source === "online" ? "all" : "online"); setStatus("all"); }}><span className="apm-online-icon"><Globe size={19}/></span><div><p>Online bookings</p><strong>{onlineCount}</strong><small>Customer booking page</small></div></button>
      <button type="button" aria-pressed={status === "Booked"} onClick={() => { setStatus(status === "Booked" ? "all" : "Booked"); setSource("all"); }}><span className="apm-pending-icon"><Clock3 size={19}/></span><div><p>Pending confirmation</p><strong>{pendingCount}</strong><small>Ready for your review</small></div></button>
      <button type="button" aria-pressed={status === "Completed"} onClick={() => { setStatus(status === "Completed" ? "all" : "Completed"); setSource("all"); }}><span className="apm-completed-icon"><CheckCheck size={19}/></span><div><p>Completed</p><strong>{completedCount}</strong><small>Visits completed this period</small></div></button>
    </section>
    {!staff.some(member => member.bookable) && <p className="apm-hint"><Link href="/staff">Add or enable a staff member</Link> to create appointments. Your saved appointment history remains visible.</p>}
    {error && !detail && !cancelling && <div className="apm-error" role="alert">{error}<button type="button" aria-label="Dismiss appointment error" onClick={() => setError("")}><X size={16}/></button></div>}
    <section className="apm-diary" aria-label="Appointment diary">
      <div className="apm-diary-top"><div><h2>Your appointments <span>{shown.length}</span></h2><p>{displayDate(selectedDate)}{period === "Week" ? " – " + displayDate(until) : ""}</p></div><div className="apm-live"><i aria-hidden="true"/>{connection.mode === "server" ? "Website bookings sync every 5 seconds" : "Local preview · connect to sync bookings"}</div></div>
      <div className="apm-controls">
        <div className="apm-date-controls"><div className="apm-segment" aria-label="Calendar period">{(["Day", "Week"] as const).map(value => <button type="button" key={value} aria-pressed={period === value} onClick={() => setPeriod(value)}>{value}</button>)}</div><div className="apm-date-picker"><button type="button" aria-label="Previous appointment period" disabled={!selectedDate} onClick={() => setDate(shiftDate(selectedDate, period === "Day" ? -1 : -7))}><ChevronLeft size={18}/></button><FormattedDateInput aria-label="Appointment date" value={selectedDate} onChange={event => { if (event.target.value) setDate(event.target.value); }}/><button type="button" aria-label="Next appointment period" disabled={!selectedDate} onClick={() => setDate(shiftDate(selectedDate, period === "Day" ? 1 : 7))}><ChevronRight size={18}/></button></div><button type="button" className="apm-today" disabled={!today} onClick={() => setDate(today)}>Today</button></div>
        <div className="apm-segment calendar-toolbar-views" aria-label="Appointment layout">{[{ name: "Agenda", icon: List }, { name: "Board", icon: LayoutGrid }, ...(resources.enabled ? [{ name: "Resources", icon: SlidersHorizontal }] : [])].map(({ name, icon: Icon }) => <button type="button" key={name} aria-pressed={view === name} onClick={() => setView(name)}><Icon size={15}/>{name}</button>)}</div>
      </div>
      <div className="apm-filters"><label className="apm-search"><Search size={17}/><input type="search" aria-label="Search appointments" placeholder="Search client, mobile, service or booking ID" value={query} onChange={event => setQuery(event.target.value)}/></label><CalendarStaffFilter value={effectiveFilter} staff={staff} onChange={setStaffFilter}/><label><span className="sr-only">Appointment status</span><select aria-label="Appointment status filter" value={status} onChange={event => setStatus(event.target.value as typeof status)}><option value="all">All statuses</option>{appointmentStatuses.map(value => <option key={value} value={value}>{value === "Booked" ? "Pending confirmation" : value}</option>)}</select></label><label><span className="sr-only">Booking source</span><select aria-label="Booking source filter" value={source} onChange={event => setSource(event.target.value as typeof source)}><option value="all">All sources</option><option value="online">Online booking</option><option value="salon">Salon booking</option></select></label>{filterActive && <button type="button" className="apm-clear" onClick={clearFilters}><X size={14}/>Clear</button>}</div>
      <div className="apm-results-note" role="status"><span>{shown.length} {shown.length === 1 ? "appointment" : "appointments"}{filterActive ? " match your filters" : " in this period"}</span><span><ShieldCheck size={14}/>Staff and booking conflict checks enabled</span></div>
      {view === "Resources" && resources.enabled ? <ResourceCalendarView config={resources} appointments={shown} onEdit={setEditor}/> : !shown.length ? <div className="apm-empty"><span><CalendarCheck2 size={30}/></span><h3>{filterActive ? "No appointments match" : "A little room in your diary"}</h3><p>{filterActive ? "Try another client, staff member, status or source." : "Create an appointment for a client, or welcome bookings from your connected website."}</p>{filterActive ? <button type="button" className="apm-secondary" onClick={clearFilters}>Clear filters</button> : <button type="button" className="apm-primary" disabled={!canOpenEditor} onClick={openAdd}><Plus size={16}/>Book an appointment</button>}</div> : view === "Board" ? <div className="apm-board" aria-label="Appointment status board">{appointmentStatuses.map(value => <section className="apm-board-column" key={value}><header><h3>{value === "Booked" ? "Pending confirmation" : value}</h3><span>{shown.filter(record => record.status === value).length}</span></header><div>{shown.filter(record => record.status === value).map(renderCard)}{!shown.some(record => record.status === value) && <p className="apm-board-empty">No appointments here</p>}</div></section>)}</div> : <div className="apm-agenda">{dateGroups.map(day => <section key={day} aria-label={"Appointments on " + displayDate(day)}><div className="apm-group-heading"><h3>{day === today ? "Today" : displayDate(day)}</h3><span>{shown.filter(record => record.date === day).length} appointments</span></div><div className="apm-card-grid">{shown.filter(record => record.date === day).map(renderCard)}</div></section>)}</div>}
    </section>
    {editor && <AppointmentEditor key={editor.id + "-" + editor.date + "-" + editor.time} record={editor} onClose={() => setEditor(null)} onSave={save}/>}
    {blockedStaffId !== null && <BlockedTimeDialog date={selectedDate} staffId={blockedStaffId} onClose={() => setBlockedStaffId(null)} onSaved={() => { setBlockedStaffId(null); setNotice("Blocked time saved. New bookings are prevented on these dates."); }}/>}
    {detail && !editor && !cancelling && <OverlayPanel title="Appointment details" className="apm-detail-panel" side onClose={() => { setDetailId(null); setError(""); }}><div className="apm-detail-body"><div className="apm-detail-title"><span className="appointment-status" data-status={detail.status}><i aria-hidden="true"/>{detail.status === "Booked" ? "Pending confirmation" : detail.status}</span><small>#APT-{String(detail.id).padStart(4, "0")}</small><h3>{detail.client}</h3><p>{appointmentClient(detail, clients)?.phone || "Phone not recorded"}</p></div><dl className="apm-detail-facts"><div><dt>Date</dt><dd>{displayDate(detail.date)}</dd></div><div><dt>Time</dt><dd>{appointmentClock(detail.time)} – {appointmentEndClock(detail)}</dd></div><div><dt>Duration</dt><dd>{detail.duration} minutes</dd></div><div><dt>Staff</dt><dd>{staff.find(member => member.id === detail.staffId)?.name || "Staff not available"}</dd></div><div><dt>Booking source</dt><dd>{appointmentBookingSource(detail) === "online" ? "Online booking" : "Salon booking"}</dd></div><div><dt>Payment</dt><dd>{detail.paymentStatus || "Not recorded"}</dd></div></dl><h4>Services</h4><div className="apm-detail-services">{(detail.items || [{ id: "saved", name: detail.service, duration: detail.duration, price: detail.price }]).map(item => <div key={item.id}><span><b>{item.name}</b><small>{item.duration} min</small></span><strong>{item.price === undefined ? "Not recorded" : formatINR(item.price)}</strong></div>)}</div><div className="apm-detail-total"><span>Appointment value</span><strong>{detail.price === undefined ? "Not recorded" : formatINR(detail.price)}</strong></div>{detail.notes && <section className="apm-detail-notes"><h4>Booking notes</h4><p>{detail.notes}</p></section>}<p className="apm-detail-help">Completing a visit does not collect payment. Use Checkouts to record the client&apos;s bill.</p>{error && <p className="apm-error" role="alert">{error}</p>}</div><footer className="apm-detail-actions"><button type="button" className="apm-secondary" onClick={() => { setEditor(detail); setDetailId(null); }}>Edit / Reschedule</button>{appointmentNextAction(detail.status) && <button type="button" className="apm-primary" onClick={() => changeStatus(detail.id, detail.status, appointmentNextAction(detail.status)!.status)}><Check size={16}/>{appointmentNextAction(detail.status)!.label}</button>}{["Booked", "Confirmed", "In Service"].includes(detail.status) && <button type="button" className="apm-cancel" onClick={() => { setError(""); setCancelId(detail.id); }}>Cancel appointment</button>}</footer></OverlayPanel>}
    {cancelling && <OverlayPanel title="Cancel this appointment?" className="apm-cancel-dialog" onClose={() => setCancelId(null)}><p><strong>{cancelling.client}</strong> · {displayDate(cancelling.date)} at {appointmentClock(cancelling.time)}</p><p>The appointment will be marked cancelled and its history will be kept. This does not send a customer notification or refund a payment.</p>{error && <p className="apm-error" role="alert">{error}</p>}<footer><button type="button" className="apm-secondary" onClick={() => setCancelId(null)}>Keep appointment</button><button type="button" className="apm-cancel" onClick={() => changeStatus(cancelling.id, cancelling.status, "Cancelled")}>Cancel appointment</button></footer></OverlayPanel>}
    {notice && !editor && <div className="sale-toast" role="status">{notice}<button type="button" aria-label="Dismiss message" onClick={() => setNotice("")}>×</button></div>}
  </main>;
}
