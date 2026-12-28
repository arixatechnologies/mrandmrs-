import type { Appointment, Client, StaffMember } from "./workspace-data";
import { minutes } from "./appointments";

export type CalendarStaff = { id: string; name: string; role: string; bookable: boolean; availability: string };

// Visibility is independent from permission to accept NEW bookings. Historical
// bookings remain visible after their staff member is disabled or removed.
export function calendarStaff(staff: readonly StaffMember[], appointments: readonly Appointment[]): CalendarStaff[] {
  const rows = staff.map(member => ({ id: String(member.id), name: member.name, role: member.role || "Staff", bookable: member.active && member.allowCalendarBookings !== false, availability: !member.active ? "Inactive" : member.allowCalendarBookings === false ? "Bookings disabled" : "" }));
  const known = new Set(rows.map(row => row.id));
  for (const appointment of appointments) if (!known.has(appointment.staffId)) {
    known.add(appointment.staffId);
    rows.push({ id: appointment.staffId, name: "Unassigned staff (" + appointment.staffId + ")", role: "Saved appointments", bookable: false, availability: "Staff no longer available" });
  }
  return rows;
}

export function calendarAppointments(appointments: readonly Appointment[], from: string, to = from, staffId = "all") {
  return appointments.filter(record => record.date >= from && record.date <= to && (staffId === "all" || record.staffId === staffId)).sort((a, b) => a.date.localeCompare(b.date) || minutes(a.time) - minutes(b.time) || a.id - b.id);
}

export function calendarTimes(appointments: readonly Appointment[]) {
  const first = Math.min(8 * 60, ...appointments.map(record => Math.floor(minutes(record.time) / 30) * 30));
  const last = Math.max(22 * 60, ...appointments.map(record => Math.min(23 * 60 + 30, Math.ceil((minutes(record.time) + record.duration) / 30) * 30)));
  return Array.from({ length: (last - first) / 30 + 1 }, (_, index) => {
    const value = first + index * 30;
    return String(Math.floor(value / 60)).padStart(2, "0") + ":" + String(value % 60).padStart(2, "0");
  });
}

export function appointmentsInSlot(appointments: readonly Appointment[], staffId: string, time: string) {
  const start = minutes(time);
  return appointments.filter(record => record.staffId === staffId && minutes(record.time) >= start && minutes(record.time) < start + 30);
}

export const calendarIntervals = [5, 10, 15] as const;
export type CalendarInterval = typeof calendarIntervals[number];
/** Subdivide each half-hour row without rounding or changing saved bookings. */
export function calendarSlotTimes(time: string, interval: CalendarInterval) {
  if (!calendarIntervals.includes(interval)) throw new Error("Choose a 5, 10 or 15 minute interval.");
  const start = minutes(time);
  return Array.from({ length: 30 / interval }, (_, index) => start + index * interval).filter(value => value < 1440).map(value => String(Math.floor(value / 60)).padStart(2, "0") + ":" + String(value % 60).padStart(2, "0"));
}

export function appointmentClock(time: string) {
  const value = minutes(time);
  return `${Math.floor(value / 60) % 12 || 12}:${String(value % 60).padStart(2, "0")} ${value >= 12 * 60 ? "PM" : "AM"}`;
}

/** Online bookings already carry this marker. A client's acquisition source
 * cannot identify the source of each later appointment, so never use it here. */
export function appointmentBookingSource(record: Appointment): "online" | "salon" {
  return record.bookingSource ?? (record.notes?.startsWith("Booked through the customer booking page.") ? "online" : "salon");
}

export function appointmentClient(record: Appointment, clients: readonly Client[]) {
  if (record.clientId !== undefined) return clients.find(client => client.id === record.clientId);
  const matches = clients.filter(client => client.name.trim().toLowerCase() === record.client.trim().toLowerCase());
  return matches.length === 1 ? matches[0] : undefined;
}

export function appointmentEndClock(record: Appointment) {
  const end = minutes(record.time) + record.duration;
  return end === 1440 ? "12:00 AM (+1 day)" : appointmentClock(String(Math.floor(end / 60)).padStart(2, "0") + ":" + String(end % 60).padStart(2, "0"));
}

export function appointmentNextAction(status: Appointment["status"]) {
  if (status === "Booked") return { label: "Confirm", status: "Confirmed" as const };
  if (status === "Confirmed") return { label: "Start service", status: "In Service" as const };
  if (status === "In Service") return { label: "Complete", status: "Completed" as const };
  return null;
}

export function filterAppointmentCards(records: readonly Appointment[], clients: readonly Client[], staff: readonly CalendarStaff[], filters: { query: string; status: "all" | Appointment["status"]; source: "all" | "online" | "salon" }) {
  const query = filters.query.trim().toLowerCase(), phoneQuery = query.replace(/\D/g, "");
  return records.filter(record => {
    if (filters.status !== "all" && record.status !== filters.status || filters.source !== "all" && appointmentBookingSource(record) !== filters.source) return false;
    if (!query) return true;
    const client = appointmentClient(record, clients), member = staff.find(member => member.id === record.staffId);
    return [record.client, record.service, member?.name, client?.phone, "APT-" + String(record.id).padStart(4, "0")].some(value => value?.toLowerCase().includes(query)) || !!phoneQuery && /^[\d\s+().-]+$/.test(query) && !!client?.phone.replace(/\D/g, "").includes(phoneQuery);
  });
}
