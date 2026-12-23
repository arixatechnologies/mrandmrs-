import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyScheduleDays, scheduleDate, scheduleMonday, scheduleTimeLabel, scheduleTotalLabel, staffScheduleForWeek, staffScheduleOnDate, staffTimeOffOnDate, staffWorkingDaysForWeek, validateStaffSchedule, validateStaffTimeOff, type ScheduleDay, type StaffSchedule, type StaffTimeOff } from "./staff-schedule";
import { validateCollection, type StaffSetting } from "./workspace-data";

const hours = (startTime = "08:00", endTime = "22:00"): ScheduleDay[] => emptyScheduleDays().map(() => ({ working: true, startTime, endTime }));
const schedule = (overrides: Partial<StaffSchedule> = {}): StaffSchedule => ({ staffId: 1, weekStart: "2026-11-23", repeat: true, days: hours(), ...overrides });
const record = (id: number, values: StaffSchedule): StaffSetting => ({ id, kind: "Schedule", name: "Staff", value: scheduleTotalLabel(values.days), schedule: values });

test("schedule uses Monday weeks across months, years, Sundays and leap days", () => {
  assert.equal(scheduleMonday("2026-11-26"), "2026-11-23");
  assert.equal(scheduleMonday("2026-11-29"), "2026-11-23");
  assert.equal(scheduleMonday("2027-01-01"), "2026-12-28");
  assert.equal(scheduleDate("2024-02-26", 6), "2024-03-03");
  assert.equal(scheduleDate("2026-11-23", -7), "2026-11-16");
  assert.throws(() => scheduleMonday("2026-02-30"));
});
test("exact screenshot hours and minute totals are calculated, not hard-coded", () => {
  assert.equal(scheduleTotalLabel(hours()), "98 hrs : 0 mins");
  assert.equal(scheduleTotalLabel(hours("09:00", "20:30")), "80 hrs : 30 mins");
  const days = hours("09:00", "17:30"); days[6].working = false;
  assert.equal(scheduleTotalLabel(days), "51 hrs : 0 mins");
  assert.equal(scheduleTimeLabel("08:00"), "8am"); assert.equal(scheduleTimeLabel("20:30"), "8.30pm");
  assert.equal(scheduleTimeLabel("00:05"), "12.05am"); assert.equal(scheduleTimeLabel("12:00"), "12pm");
  assert.equal(scheduleTotalLabel(emptyScheduleDays()), "0 hrs : 0 mins");
});
test("repeating schedules are effective from their week, with exact-week overrides and staff isolation", () => {
  const repeating = record(1, schedule()), exception = record(2, schedule({ repeat: false, days: emptyScheduleDays() }));
  const later = record(3, schedule({ weekStart: "2026-11-30", days: hours("09:00", "17:30") }));
  const other = record(4, schedule({ staffId: 2 }));
  const records = [repeating, exception, later, other];
  assert.equal(staffScheduleForWeek(records, 1, "2026-11-16"), undefined);
  assert.equal(staffScheduleForWeek(records, 1, "2026-11-23"), exception);
  assert.equal(staffScheduleForWeek(records, 1, "2026-12-07"), later);
  assert.equal(staffScheduleForWeek(records, 2, "2026-11-23"), other);
  assert.equal(staffScheduleForWeek(records.filter(entry => entry !== exception), 1, "2026-11-23"), repeating);
});
test("schedule validation rejects malformed, reversed, overnight, duplicate and incomplete records", () => {
  for (const input of [schedule({ staffId: 0 }), schedule({ weekStart: "2026-11-24" }), schedule({ days: [] }), schedule({ days: hours("22:00", "08:00") }), schedule({ days: hours("09:00", "09:00") }), schedule({ days: hours("25:00", "26:00") })]) assert.throws(() => validateStaffSchedule(input));
  const existing = record(1, schedule());
  assert.throws(() => validateStaffSchedule(schedule(), [existing]));
  validateStaffSchedule(schedule(), [existing], 1);
  validateStaffSchedule(schedule({ repeat: false }), [existing]);
  const days = emptyScheduleDays(); days[0].startTime = "old invalid value";
  assert.deepEqual(validateStaffSchedule(schedule({ days })).days, emptyScheduleDays());
});
test("server snapshot validation checks structured schedules and preserves old free-text notes", () => {
  validateCollection("staffSettings", [{ id: 1, kind: "Schedule", name: "Legacy", value: "old notes" }, record(2, schedule())]);
  assert.throws(() => validateCollection("staffSettings", [record(1, schedule({ days: hours("22:00", "08:00") }))]));
  assert.throws(() => validateCollection("staffSettings", [record(1, schedule()), record(2, schedule())]));
  assert.throws(() => validateCollection("staffSettings", [{ ...record(1, schedule()), schedule: null }]));
});

const leave = (overrides: Partial<StaffTimeOff> = {}): StaffTimeOff => ({ staffId: 1, startDate: "2026-11-29", endDate: "2026-11-30", reason: "Holiday", ...overrides });
const leaveRecord = (id: number, values: StaffTimeOff): StaffSetting => ({ id, kind: "Time off", name: "Staff", value: "Time off", timeOff: values });
test("time off spans weeks, excludes hours from totals and preserves the underlying regular shift", () => {
  const recurring = record(1, schedule()), timeOff = leaveRecord(2, leave()), records = [recurring, timeOff];
  assert.equal(scheduleTotalLabel(staffWorkingDaysForWeek(records, 1, "2026-11-23")), "84 hrs : 0 mins");
  assert.equal(scheduleTotalLabel(staffWorkingDaysForWeek(records, 1, "2026-11-30")), "84 hrs : 0 mins");
  assert.equal(scheduleTotalLabel(recurring.schedule!.days), "98 hrs : 0 mins");
  assert.equal(staffTimeOffOnDate(records, 1, "2026-11-30"), timeOff);
  assert.equal(staffTimeOffOnDate(records, 1, "2026-12-01"), undefined);
  assert.equal(staffTimeOffOnDate(records, 2, "2026-11-30"), undefined);
  assert.equal(scheduleTotalLabel(staffWorkingDaysForWeek([recurring], 1, "2026-11-23")), "98 hrs : 0 mins");
});
test("time off rejects invalid dates, reversed ranges and overlapping leave for the same staff", () => {
  for (const input of [leave({ staffId: 0 }), leave({ startDate: "" }), leave({ endDate: "2026-02-30" }), leave({ endDate: "2026-11-28" }), leave({ reason: "x".repeat(501) })]) assert.throws(() => validateStaffTimeOff(input));
  const existing = leaveRecord(1, leave());
  assert.throws(() => validateStaffTimeOff(leave({ startDate: "2026-11-30", endDate: "2026-12-01" }), [existing]), /already exists/);
  validateStaffTimeOff(leave({ staffId: 2 }), [existing]);
  validateStaffTimeOff(leave(), [existing], 1);
  assert.equal(validateStaffTimeOff(leave({ reason: "  Holiday  " })).reason, "Holiday");
});
test("snapshot validation protects structured time off without changing legacy settings", () => {
  validateCollection("staffSettings", [record(1, schedule()), leaveRecord(2, leave())]);
  assert.throws(() => validateCollection("staffSettings", [leaveRecord(1, leave()), leaveRecord(2, leave())]));
  assert.throws(() => validateCollection("staffSettings", [{ ...leaveRecord(1, leave()), timeOff: null }]));
  assert.throws(() => validateCollection("staffSettings", [{ ...leaveRecord(1, leave()), kind: "Schedule" }]));
});

test("regular shifts honor inclusive start/end dates within a week", () => {
  const dated = record(1, schedule({ startDate: "2026-11-26", endDate: "2026-12-01" }));
  validateCollection("staffSettings", [dated]);
  assert.equal(scheduleTotalLabel(staffWorkingDaysForWeek([dated], 1, "2026-11-23")), "56 hrs : 0 mins");
  assert.equal(scheduleTotalLabel(staffWorkingDaysForWeek([dated], 1, "2026-11-30")), "28 hrs : 0 mins");
  assert.equal(staffScheduleOnDate([dated], 1, "2026-11-25"), undefined);
  assert.equal(staffScheduleOnDate([dated], 1, "2026-12-01"), dated);
  assert.equal(staffScheduleOnDate([dated], 1, "2026-12-02"), undefined);
  assert.equal(staffScheduleForWeek([dated], 1, "2026-12-07"), undefined);
});
test("expired later patterns do not resurrect an older recurring shift", () => {
  const older = record(1, schedule()), later = record(2, schedule({ weekStart: "2026-11-30", startDate: "2026-12-02", endDate: "2026-12-03" }));
  assert.equal(staffScheduleOnDate([older, later], 1, "2026-12-01"), older);
  assert.equal(staffScheduleOnDate([older, later], 1, "2026-12-02"), later);
  assert.equal(staffScheduleOnDate([older, later], 1, "2026-12-04"), undefined);
});
test("split shifts sum periods without counting the break and keep legacy single periods readable", () => {
  const days = hours("08:00", "12:00");
  days[0] = { working: true, startTime: "08:00", endTime: "12:00", intervals: [{ startTime: "08:00", endTime: "12:00", shiftId: 1 }, { startTime: "13:00", endTime: "17:30" }] };
  const checked = validateStaffSchedule(schedule({ days }));
  assert.equal(scheduleTotalLabel(checked.days), "32 hrs : 30 mins");
  assert.equal(checked.days[0].intervals?.length, 2);
  validateCollection("staffSettings", [record(1, checked)]);
  assert.equal(scheduleTotalLabel(staffWorkingDaysForWeek([record(1, checked), leaveRecord(2, leave({ startDate: "2026-11-23", endDate: "2026-11-23" }))], 1, "2026-11-23")), "24 hrs : 0 mins");
});
test("server rejects overlapping, overnight and inconsistent split shift periods", () => {
  const invalid = (intervals: { startTime: string; endTime: string }[]) => schedule({ days: [{ working: true, startTime: "08:00", endTime: "12:00", intervals }, ...emptyScheduleDays().slice(1)] });
  for (const intervals of [[], [{ startTime: "08:00", endTime: "12:00" }, { startTime: "11:00", endTime: "14:00" }], [{ startTime: "08:00", endTime: "12:00" }, { startTime: "23:00", endTime: "02:00" }], [{ startTime: "09:00", endTime: "12:00" }]]) assert.throws(() => validateCollection("staffSettings", [record(1, invalid(intervals))]));
  const adjacent = invalid([{ startTime: "08:00", endTime: "12:00" }, { startTime: "12:00", endTime: "14:00" }]);
  validateStaffSchedule(adjacent);
});
test("regular shift dates reject impossible dates and wrong weeks, allowing distinct starts in one week", () => {
  for (const input of [schedule({ startDate: "2026-11-30" }), schedule({ startDate: "2026-02-30" }), schedule({ startDate: "2026-11-26", endDate: "2026-11-25" }), schedule({ endDate: "" })]) assert.throws(() => validateStaffSchedule(input));
  const first = record(1, schedule({ startDate: "2026-11-23" }));
  validateStaffSchedule(schedule({ startDate: "2026-11-26" }), [first]);
  assert.throws(() => validateStaffSchedule(schedule({ startDate: "2026-11-23" }), [first]));
});
