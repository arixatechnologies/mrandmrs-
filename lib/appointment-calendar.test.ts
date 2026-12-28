import assert from "node:assert/strict";
import { test } from "node:test";
import { calendarSlotTimes, appointmentsInSlot, appointmentBookingSource, appointmentClient, appointmentEndClock, appointmentNextAction, calendarAppointments, calendarStaff, filterAppointmentCards } from "./appointment-calendar";
import type { Appointment, Client } from "./workspace-data";
import { appointmentCalendarDays, appointmentTimeLabel, parseAppointmentDate, parseAppointmentTime, shiftAppointmentMonth } from "./appointment-date-time";

test("appointment time entry accepts 12/24-hour time without changing exact minutes", () => {
  for (const [entry, expected] of [["10:45 AM", "10:45"], ["2:07 pm", "14:07"], ["12:00 AM", "00:00"], ["12:00 PM", "12:00"], ["23:59", "23:59"], [" 9:05 ", "09:05"]]) {
    assert.equal(parseAppointmentTime(entry), expected);
    assert.equal(parseAppointmentTime(appointmentTimeLabel(expected)), expected);
  }
  for (const entry of ["", "25:70", "24:00", "10:60", "00:30 AM", "13:00 PM", "10:3", "noon", "10:30:15"]) assert.equal(parseAppointmentTime(entry), null);
  assert.equal(appointmentTimeLabel("invalid"), "");
});
test("appointment dates accept readable and ISO formats but reject invalid calendar dates", () => {
  for (const entry of ["2026-12-29", "29 Dec 2026", "29/12/2026", "29-12-2026", " 29 dec 2026 "]) assert.equal(parseAppointmentDate(entry), "2026-12-29");
  assert.equal(parseAppointmentDate("29 Feb 2028"), "2028-02-29");
  for (const entry of ["", "2026-02-29", "31/02/2026", "31 Apr 2026", "29 Unknown 2026", "0000-12-29", "12/29/2026", "2026-13-01"]) assert.equal(parseAppointmentDate(entry), null);
});
test("appointment calendar uses a stable Monday-first six-week grid across year boundaries", () => {
  const days = appointmentCalendarDays("2026-12-29");
  assert.equal(days.length, 42); assert.equal(days[0], "2026-11-30"); assert.equal(days.at(-1), "2027-01-10");
  assert.equal(new Set(days).size, 42); assert.deepEqual(appointmentCalendarDays("invalid"), []);
  assert.equal(shiftAppointmentMonth("2026-12-29", 1), "2027-01-01");
  assert.equal(shiftAppointmentMonth("2027-01-31", -1), "2026-12-01");
  assert.equal(shiftAppointmentMonth("invalid", 1), "invalid");
});

test("calendar interval subdivisions are exact and stop at midnight", () => {
  assert.deepEqual(calendarSlotTimes("09:00", 5), ["09:00", "09:05", "09:10", "09:15", "09:20", "09:25"]);
  assert.deepEqual(calendarSlotTimes("09:00", 10), ["09:00", "09:10", "09:20"]);
  assert.deepEqual(calendarSlotTimes("09:00", 15), ["09:00", "09:15"]);
  assert.deepEqual(calendarSlotTimes("23:30", 15), ["23:30", "23:45"]);
  assert.throws(() => calendarSlotTimes("09:00", 7 as never));
});
test("off-interval saved appointment times remain in their original half-hour row", () => {
  const record: Appointment = { id: 1, date: "2026-12-02", time: "09:05", client: "QA", staffId: "1", service: "Cut", duration: 17, status: "Booked" };
  for (const interval of [5, 10, 15] as const) { calendarSlotTimes("09:00", interval); assert.deepEqual(appointmentsInSlot([record], "1", "09:00"), [record]); }
  assert.equal(record.time, "09:05"); assert.equal(record.duration, 17);
});

const client: Client = { id: 7, name: "Test Client", phone: "+91 98765 43210", source: "Online booking", segment: "active", lastVisit: "Never" };
const pending: Appointment = { id: 15, clientId: 7, client: "Test Client", service: "Haircut", date: "2026-12-28", time: "09:00", duration: 30, staffId: "1", status: "Booked", notes: "Booked through the customer booking page.\nCustomer note: Please call." };
const salon: Appointment = { ...pending, id: 16, time: "11:00", status: "Confirmed", notes: "Salon booking" };
const staff = calendarStaff([{ id: 1, name: "Test Stylist", active: true, email: "", mobile: "" }], [pending, salon]);

test("appointment source belongs to each visit, not the client's acquisition channel", () => {
  assert.equal(appointmentBookingSource(pending), "online");
  assert.equal(appointmentBookingSource(salon), "salon");
  assert.equal(appointmentBookingSource({ ...pending, notes: undefined }), "salon");
  assert.equal(filterAppointmentCards([pending, salon], [client], staff, { query: "", status: "all", source: "online" }).length, 1);
});
test("card filters combine status, source, names, staff, service, mobile and reference", () => {
  const rows = [pending, salon], filters = { status: "all" as const, source: "all" as const };
  for (const query of [" test client ", "TEST STYLIST", "haircut", "9876543210", "+91 98765", "APT-0015"]) {
    const found = filterAppointmentCards(rows, [client], staff, { ...filters, query });
    assert.equal(found.length, query === "APT-0015" ? 1 : 2, query);
  }
  assert.deepEqual(filterAppointmentCards(rows, [client], staff, { query: "", status: "Confirmed", source: "online" }), []);
  assert.deepEqual(filterAppointmentCards(rows, [client], staff, { query: "no match", ...filters }), []);
  assert.deepEqual(filterAppointmentCards(rows, [client], staff, { query: "", status: "Booked", source: "online" }), [pending]);
  assert.deepEqual(rows, [pending, salon], "Filtering never edits saved bookings");
});
test("card client details do not leak another client's phone after a deletion or duplicate name", () => {
  assert.equal(appointmentClient(pending, [client]), client);
  assert.equal(appointmentClient(pending, [{ ...client, id: 8 }]), undefined);
  const legacy = { ...pending, clientId: undefined };
  assert.equal(appointmentClient(legacy, [client]), client);
  assert.equal(appointmentClient(legacy, [client, { ...client, id: 8 }]), undefined);
});
test("cards retain exact service time and handle appointments ending at midnight", () => {
  assert.equal(appointmentEndClock({ ...pending, time: "09:05", duration: 17 }), "9:22 AM");
  assert.equal(appointmentEndClock({ ...pending, time: "23:30", duration: 30 }), "12:00 AM (+1 day)");
});
test("one-click visit actions progress without inventing a payment", () => {
  assert.deepEqual(appointmentNextAction("Booked"), { label: "Confirm", status: "Confirmed" });
  assert.deepEqual(appointmentNextAction("Confirmed"), { label: "Start service", status: "In Service" });
  assert.deepEqual(appointmentNextAction("In Service"), { label: "Complete", status: "Completed" });
  for (const status of ["Completed", "Cancelled", "No show"] as const) assert.equal(appointmentNextAction(status), null);
  assert.equal(pending.status, "Booked");
});
test("date grouping keeps archived-staff bookings and uses a chronological day/week selection", () => {
  const nextDay = { ...salon, id: 17, date: "2026-12-29", staffId: "99" };
  const members = calendarStaff([], [pending, salon, nextDay]);
  assert.equal(members.length, 2); assert.ok(members.every(member => !member.bookable));
  assert.deepEqual(calendarAppointments([nextDay, salon, pending], "2026-12-28"), [pending, salon]);
  assert.deepEqual(calendarAppointments([nextDay, salon, pending], "2026-12-28", "2027-01-03", "99"), [nextDay]);
});
