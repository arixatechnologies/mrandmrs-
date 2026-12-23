import { bookingEditorValues, validateBookingHours } from "./booking-settings";
import { buildAppointment, serviceAppointmentItem } from "./appointment-editor";
import { allowsOnlineBooking, serviceSalePrice } from "./service-details";
import { nextId, phoneKey, validPhone, type Appointment, type Client, type WorkspaceCollections } from "./workspace-data";
import type { WorkspaceSnapshotData } from "./workspace-snapshot";
import { resourceSettings, type OperationalSetting } from "./operational-settings";
import { assignOnlineResource } from "./resource-booking";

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
    services: services.filter(allowsOnlineBooking).map(row => ({ id: row.id, name: row.name, duration: row.duration ?? 45, price: serviceSalePrice(row) })),
    staff: editor.showStaff ? staff.filter(row => row.active && row.allowCalendarBookings !== false).map(row => ({ id: row.id, name: row.name })) : [] };
}
export type PublicBookingPage = NonNullable<ReturnType<typeof publicBookingPage>>;

export function createPublicBooking(data: WorkspaceSnapshotData, input: Record<string, unknown>, now = new Date()) {
  const { booking, services, staff, clients, appointments, staffSettings } = bookingCollections(data);
  if (!booking?.enabled) throw new Error("Online booking is currently unavailable.");
  const name = typeof input.name === "string" ? input.name.trim() : "", phone = typeof input.phone === "string" ? phoneKey(input.phone) : "";
  if (!name || name.length > 100 || !validPhone(phone)) throw new Error("Enter your name and a valid 10-digit mobile number.");
  if (typeof input.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(input.date) || typeof input.time !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time)) throw new Error("Choose a valid date and time.");
  const start = Date.parse(input.date + "T" + input.time + ":00+05:30");
  if (!Number.isFinite(start) || start <= now.getTime() || start > now.getTime() + 366 * 86400000) throw new Error("Choose a future appointment within the next year.");
  if (input.acceptPolicy !== true) throw new Error("Accept the booking policy before continuing.");
  const service = services.find(row => row.id === Number(input.serviceId) && allowsOnlineBooking(row));
  if (!service) throw new Error("Choose an available service.");
  const editor = bookingEditorValues(booking);
  validateBookingHours(input.date, input.time, service.duration ?? 45, editor.weeklyHours);
  const found = clients.find(row => phoneKey(row.phone) === phone);
  const client: Client = found ?? { id: nextId(clients), name, firstName: name, phone, segment: "active", lastVisit: "Never", source: "Online booking", marketingWhatsAppNotification: false, marketingEmailNotification: false, marketingNotification: false };
  const candidates = staff.filter(row => row.active && row.allowCalendarBookings !== false && (!editor.showStaff || !input.staffId || String(row.id) === String(input.staffId)));
  let appointment: Appointment | undefined;
  for (const member of candidates) {
    try {
      const candidate = buildAppointment({ id: 0, date: input.date, time: input.time, staffId: String(member.id), client: "", service: "", duration: 0, status: "Booked" }, { date: input.date, time: input.time, staffId: String(member.id), client, items: [serviceAppointmentItem(service, "online-service")], notes: "Booked through the customer booking page.", status: "Booked" }, appointments, staff, staffSettings, now);
      appointment = assignOnlineResource(candidate, appointments, resourceSettings((data["arixa-data:operationalSettings"] ?? []) as OperationalSetting[]));
      break;
    } catch { /* Do not disclose other clients' bookings or private staff leave details. */ }
  }
  if (!appointment) throw new Error("This time is unavailable. Choose another time or staff member.");
  const record = { ...appointment, id: nextId(appointments) };
  return { data: { ...data, "arixa-data:clients": found ? clients : [client, ...clients], "arixa-data:appointments": [record, ...appointments] }, record };
}
