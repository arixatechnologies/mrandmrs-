import test from "node:test";
import assert from "node:assert/strict";
import { attendanceReport } from "./client-operational-reports";
import { attendancePeriods, dayEntries, dayMinutes, daySeconds, dayStatus, makeAttendance, saveAttendance, setDayStatus } from "./manual-attendance";
import { validateCollection, type StaffMember } from "./workspace-data";
import type { ReportEntry } from "./report-entries";

test("manual check-in, checkout, breaks and attendance reports share records", () => {
  let records: ReportEntry[] = [];
  records = saveAttendance(records, makeAttendance(records, 1, "2026-12-28", "09:00"));
  validateCollection("reportEntries", records);
  assert.throws(() => makeAttendance(records, 1, "2026-12-29", "09:00"), /already has an open check-in/);
  assert.equal(dayStatus(records), "Present"); assert.equal(dayMinutes(records), 0);
  const staff: StaffMember = { id: 1, name: "Test", mobile: "", email: "", active: true };
  assert.equal(attendanceReport(records, [], staff, 2026, 12).rows[27].checkIn, "09:00");
  records = saveAttendance(records, makeAttendance(records, 1, "2026-12-28", "09:00", "12:00", "", records[0]));
  records = saveAttendance(records, makeAttendance(records, 1, "2026-12-28", "13:00", "17:00"));
  assert.equal(dayMinutes(records), 420); assert.equal(attendanceReport(records, [], staff, 2026, 12).rows[27].minutes, 420);
  assert.throws(() => makeAttendance(records, 1, "2026-12-28", "11:30", "13:30"), /overlaps/);
  assert.throws(() => makeAttendance(records, 1, "2026-12-28", "18:00", "17:00"), /valid same-day/);
  assert.equal(attendancePeriods(dayEntries(records, 1, "2026-12-28")).length, 2);
  assert.throws(() => setDayStatus(records, 1, "2026-12-28", "Absent"), /Remove attendance/);
});

test("manual statuses persist, clear, and appear in reports without invented hours", () => {
  let records = setDayStatus([], 1, "2026-12-28", "Absent");
  validateCollection("reportEntries", records); assert.equal(dayStatus(records), "Absent");
  const staff: StaffMember = { id: 1, name: "Test", mobile: "", email: "", active: true };
  assert.equal(attendanceReport(records, [], staff, 2026, 12).rows[27].status, "Absent");
  records = setDayStatus(records, 1, "2026-12-28", "Leave");
  assert.equal(dayStatus(records), "Leave"); assert.equal(dayMinutes(records), 0);
  records = saveAttendance(records, makeAttendance(records, 1, "2026-12-28", "09:00"));
  assert.equal(dayStatus(records), "Present"); assert.equal(records.length, 1);
});

test("imported entries remain valid and overlapping historical records count once", () => {
  const records: ReportEntry[] = [
    { id: 1, kind: "Attendance", reference: "existing", date: "2026-12-28", staffId: "1", phone: "", notes: "", checkIn: "09:00", checkOut: "12:00" },
    { id: 2, kind: "Attendance", reference: "existing2", date: "2026-12-28", staffId: "1", phone: "", notes: "", checkIn: "10:00", checkOut: "13:00" },
  ];
  validateCollection("reportEntries", records); assert.equal(dayMinutes(records), 240);
  assert.throws(() => validateCollection("reportEntries", [{ ...records[0], checkOut: "" }]));
});

test("live timer counts seconds and immediate checkout works even within the same second", () => {
  let records: ReportEntry[] = [];
  records = saveAttendance(records, makeAttendance(records, 1, "2026-12-28", "09:00:10"));
  assert.equal(daySeconds(records, "09:00:25"), 15);
  const open = records[0];
  records = saveAttendance(records, makeAttendance(records, 1, "2026-12-28", open.checkIn!, "09:00:25", "", open));
  validateCollection("reportEntries", records);
  assert.equal(daySeconds(records, "10:00:00"), 15);
  records = saveAttendance(records, makeAttendance(records, 1, "2026-12-28", "09:01:00"));
  const second = records.at(-1)!;
  records = saveAttendance(records, makeAttendance(records, 1, "2026-12-28", second.checkIn!, "09:01:00", "", second));
  validateCollection("reportEntries", records); assert.equal(daySeconds(records), 15);
  assert.throws(() => makeAttendance(records, 1, "2026-12-28", "09:02:10", "09:02:09"), /valid same-day/);
  const staff: StaffMember = { id: 1, name: "Test", mobile: "", email: "", active: true };
  assert.equal(attendanceReport(records, [], staff, 2026, 12).rows[27].minutes, 0);
  records = saveAttendance(records, makeAttendance(records, 1, "2026-12-28", "09:02:00", "09:02:45"));
  assert.equal(daySeconds(records), 60);
  assert.equal(attendanceReport(records, [], staff, 2026, 12).rows[27].minutes, 1);
});
