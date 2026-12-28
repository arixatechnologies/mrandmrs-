import { bookingEditorValues, validateBookingHours } from "./booking-settings";
import { buildAppointment, serviceAppointmentItem } from "./appointment-editor";
import { allowsOnlineBooking, serviceSalePrice } from "./service-details";
import { nextId, phoneKey, validPhone, type Appointment, type Client, type WorkspaceCollections } from "./workspace-data";
import type { WorkspaceSnapshotData } from "./workspace-snapshot";
import { resourceSettings, type OperationalSetting } from "./operational-settings";
import { assignOnlineResource } from "./resource-booking";
import { staffScheduleOnDate, scheduleIntervals } from "./staff-schedule";
import { minutes } from "./appointments";
import { indiaDate } from "./transactions";

export function bookingCollections(data: WorkspaceSnapshotData) {
  const collection = <K extends keyof WorkspaceCollections>(key: K) => data["arixa-data:" + key] as WorkspaceCollections[K];
  return { booking: collection("booking"), services: collection("services") ?? [], staff: collection("staff") ?? [], clients: collection("clients") ?? [], appointments: collection("appointments") ?? [], staffSettings: collection("staffSettings") ?? [] };
}
/** Deliberate allowlist: never send the workspace, client records or appointment diary publicly. */
export function publicBookingPage(data: WorkspaceSnapshotData) {
  const { booking, services, staff } = bookingCollections(data);
  if (!booking) return null;
  if (!booking.enabled) return { enabled: false as const, name: booking.name };
  const editor = bookingEditorValues(booking);
  return { enabled: true as const, name: booking.name, phone: booking.phone, address: booking.address, about: booking.about, image: booking.image, policies: booking.policies, appearance: booking.appearance, website: booking.website,
    gallery: editor.gallery, weeklyHours: editor.weeklyHours, showStaff: editor.showStaff, highlights: editor.highlights, additionalInfo: editor.additionalInfo, socialChannels: editor.socialChannels, buttonShape: editor.buttonShape, theme: editor.theme,
    services: services.filter(allowsOnlineBooking).map(row => ({ id: row.id, name: row.name, duration: row.duration ?? 45, price: serviceSalePrice(row), category: row.category, audience: row.audience ?? "General", description: row.description ?? "" })),
    staff: editor.showStaff ? staff.filter(row => row.active && row.allowCalendarBookings !== false).map(row => ({ id: row.id, name: row.name })) : [] };
}
export type PublicBookingPage = NonNullable<ReturnType<typeof publicBookingPage>>;

function bookingSelection(data: WorkspaceSnapshotData, input: Record<string, unknown>, now: Date) {
  const collections = bookingCollections(data);
  if (!collections.booking?.enabled) throw new Error("Online booking is currently unavailable.");
  const ids = input.serviceIds === undefined ? [Number(input.serviceId)] : input.serviceIds;
  if (!Array.isArray(ids) || !ids.length || ids.length > 10 || ids.some(id => !Number.isSafeInteger(id) || id < 1) || new Set(ids).size !== ids.length) throw new Error("Choose between one and ten different services.");
  const selected = ids.map(id => collections.services.find(row => row.id === id && allowsOnlineBooking(row)));
  if (selected.some(row => !row)) throw new Error("A selected service is no longer available. Refresh the service list.");
  const services = selected as WorkspaceCollections["services"];
  const duration = services.reduce((sum, row) => sum + (row.duration ?? 45), 0);
  if (duration > 1440) throw new Error("Choose fewer services for one appointment.");
  if (typeof input.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(input.date) || Number.isNaN(Date.parse(input.date + "T12:00:00Z")) || new Date(input.date + "T12:00:00Z").toISOString().slice(0, 10) !== input.date || input.date < indiaDate(now.toISOString()) || Date.parse(input.date + "T00:00:00+05:30") > now.getTime() + 366 * 86400000) throw new Error("Choose a valid appointment date within the next year.");
  const editor = bookingEditorValues(collections.booking);
  const candidates = collections.staff.filter(row => row.active && row.allowCalendarBookings !== false && (!editor.showStaff || !input.staffId || String(row.id) === String(input.staffId)));
  if (!candidates.length) throw new Error("No staff member is available for this selection.");
  return { ...collections, editor, services, duration, candidates, date: input.date };
}

function onlineCandidate(selection: ReturnType<typeof bookingSelection>, time: string, now: Date, client?: Client, notes = "") {
  validateBookingHours(selection.date, time, selection.duration, selection.editor.weeklyHours);
  for (const member of selection.candidates) {
    try {
      const schedule = staffScheduleOnDate(selection.staffSettings, member.id, selection.date)?.schedule;
      const day = schedule?.days[(new Date(selection.date + "T12:00:00Z").getUTCDay() + 6) % 7];
      if (day && (!day.working || !scheduleIntervals(day).some(interval => minutes(time) >= minutes(interval.startTime) && minutes(time) + selection.duration <= minutes(interval.endTime)))) continue;
      return buildAppointment({ id: 0, date: selection.date, time, staffId: String(member.id), client: client?.name ?? "Online visitor", service: "", duration: 0, status: "Booked", bookingSource: "online" }, { date: selection.date, time, staffId: String(member.id), client, items: selection.services.map(service => serviceAppointmentItem(service, "online-service-" + service.id)), notes: "Booked through the customer booking page." + (notes ? "\nCustomer note: " + notes : ""), status: "Booked" }, selection.appointments, selection.staff, selection.staffSettings, now);
    } catch { /* Do not disclose customer bookings, private staff leave or schedules. */ }
  }
  throw new Error("This time is unavailable. Choose another time or staff member.");
}

/** Only available clock times leave the server; no diary entries or client details. */
export function publicBookingAvailability(data: WorkspaceSnapshotData, input: Record<string, unknown>, now = new Date()) {
  const selection = bookingSelection(data, input, now);
  const hours = selection.editor.weeklyHours[(new Date(selection.date + "T12:00:00Z").getUTCDay() + 6) % 7];
  const slots: string[] = [];
  if (hours?.enabled) for (let value = Math.ceil(minutes(hours.start) / 15) * 15; value + selection.duration <= minutes(hours.end); value += 15) {
    const time = String(Math.floor(value / 60)).padStart(2, "0") + ":" + String(value % 60).padStart(2, "0");
    if (Date.parse(selection.date + "T" + time + ":00+05:30") <= now.getTime()) continue;
    try { assignOnlineResource(onlineCandidate(selection, time, now), selection.appointments, resourceSettings((data["arixa-data:operationalSettings"] ?? []) as OperationalSetting[])); slots.push(time); } catch { /* Unavailable slots are omitted. */ }
  }
  return { date: selection.date, duration: selection.duration, slots, timezone: "Asia/Kolkata" };
}

export function createPublicBooking(data: WorkspaceSnapshotData, input: Record<string, unknown>, now = new Date()) {
  const selection = bookingSelection(data, input, now);
  const { clients, appointments } = selection;
  const name = typeof input.name === "string" ? input.name.trim() : "", phone = typeof input.phone === "string" ? phoneKey(input.phone) : "";
  if (!name || name.length > 100 || !validPhone(phone)) throw new Error("Enter your name and a valid 10-digit mobile number.");
  if (typeof input.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(input.date) || typeof input.time !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time)) throw new Error("Choose a valid date and time.");
  const start = Date.parse(input.date + "T" + input.time + ":00+05:30");
  if (!Number.isFinite(start) || start <= now.getTime() || start > now.getTime() + 366 * 86400000) throw new Error("Choose a future appointment within the next year.");
  if (input.acceptPolicy !== true) throw new Error("Accept the booking policy before continuing.");
  if (input.notes !== undefined && (typeof input.notes !== "string" || input.notes.trim().length > 500)) throw new Error("Keep appointment notes within 500 characters.");
  const found = clients.find(row => phoneKey(row.phone) === phone);
  const client: Client = found ?? { id: nextId(clients), name, firstName: name, phone, segment: "active", lastVisit: "Never", source: "Online booking", marketingWhatsAppNotification: false, marketingEmailNotification: false, marketingNotification: false };
  let appointment: Appointment;
  try { appointment = assignOnlineResource(onlineCandidate(selection, input.time, now, client, typeof input.notes === "string" ? input.notes.trim() : ""), appointments, resourceSettings((data["arixa-data:operationalSettings"] ?? []) as OperationalSetting[])); }
  catch { throw new Error("This time is unavailable. Choose another time or staff member."); }
  const record = { ...appointment, id: nextId(appointments) };
  return { data: { ...data, "arixa-data:clients": found ? clients : [client, ...clients], "arixa-data:appointments": [record, ...appointments] }, record };
}
