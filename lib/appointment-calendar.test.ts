import assert from "node:assert/strict";
import { test } from "node:test";
import { calendarSlotTimes, appointmentsInSlot } from "./appointment-calendar";
import type { Appointment } from "./workspace-data";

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
