import type { StaffSetting } from "./workspace-data";
import { shiftTimeMinutes } from "./staff-shifts";
import { businessClosureOnDate } from "./staff-policies";

export type ScheduleInterval = { startTime: string; endTime: string; shiftId?: number };
export type ScheduleDay = { working: boolean; startTime: string; endTime: string; intervals?: ScheduleInterval[] };
export type StaffSchedule = { staffId: number; weekStart: string; repeat: boolean; days: ScheduleDay[]; startDate?: string; endDate?: string };
export type StaffTimeOff = { staffId: number; startDate: string; endDate: string; reason: string; typeId?: number; typeName?: string; category?: "Leave" | "Permission" };
export const scheduleDayNames = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

function dateValue(date: string) {
  const value = new Date(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(value.getTime()) || value.toISOString().slice(0, 10) !== date) throw new Error("Choose a valid schedule date.");
  return value;
}
export function scheduleDate(date: string, offset: number) {
  const value = dateValue(date);
  value.setUTCDate(value.getUTCDate() + offset);
  return value.toISOString().slice(0, 10);
}
export function scheduleMonday(date: string) {
  return scheduleDate(date, -((dateValue(date).getUTCDay() + 6) % 7));
}
export function emptyScheduleDays(): ScheduleDay[] {
  return scheduleDayNames.map(() => ({ working: false, startTime: "", endTime: "" }));
}
export function scheduleIntervals(day: ScheduleDay): ScheduleInterval[] {
  return !day.working ? [] : day.intervals ?? [{ startTime: day.startTime, endTime: day.endTime }];
}
export function scheduleEffectiveStart(schedule: StaffSchedule) { return schedule.startDate ?? schedule.weekStart; }
export function sameScheduleKey(a: StaffSchedule, b: StaffSchedule) {
  return a.staffId === b.staffId && a.repeat === b.repeat && (a.repeat ? scheduleEffectiveStart(a) === scheduleEffectiveStart(b) : a.weekStart === b.weekStart);
}
export function validateStaffSchedule(input: StaffSchedule, records: readonly StaffSetting[] = [], editingId?: number): StaffSchedule {
  if (!input || !Number.isSafeInteger(input.staffId) || input.staffId < 1) throw new Error("Select a valid staff member.");
  if (typeof input.weekStart !== "string" || scheduleMonday(input.weekStart) !== input.weekStart) throw new Error("The schedule week must start on Monday.");
  if (typeof input.repeat !== "boolean" || !Array.isArray(input.days) || input.days.length !== 7) throw new Error("Enter a complete Monday to Sunday schedule.");
  if (input.startDate !== undefined) {
    if (typeof input.startDate !== "string") throw new Error("Choose a valid start date.");
    dateValue(input.startDate);
    if (scheduleMonday(input.startDate) !== input.weekStart) throw new Error("The schedule week must contain the start date.");
  }
  if (input.endDate !== undefined) {
    if (typeof input.endDate !== "string") throw new Error("Choose a valid end date.");
    dateValue(input.endDate);
    if (input.endDate < scheduleEffectiveStart(input)) throw new Error("End date must be on or after the start date.");
  }
  const days = input.days.map((day, index) => {
    if (!day || typeof day.working !== "boolean" || typeof day.startTime !== "string" || typeof day.endTime !== "string") throw new Error(`Enter valid hours for ${scheduleDayNames[index]}.`);
    if (!day.working) return { working: false, startTime: "", endTime: "" };
    if (day.intervals !== undefined && (!Array.isArray(day.intervals) || !day.intervals.length || day.intervals.length > 8)) throw new Error(`${scheduleDayNames[index]}: use between 1 and 8 shift periods.`);
    const intervals = scheduleIntervals(day).map(interval => {
      try {
        if (!interval || typeof interval.startTime !== "string" || typeof interval.endTime !== "string" || shiftTimeMinutes(interval.endTime) <= shiftTimeMinutes(interval.startTime)) throw new Error();
      } catch { throw new Error(`${scheduleDayNames[index]}: select an end time later than the start time on the same day.`); }
      if (interval.shiftId !== undefined && (!Number.isSafeInteger(interval.shiftId) || interval.shiftId < 1)) throw new Error("Select a valid shift.");
      return { startTime: interval.startTime, endTime: interval.endTime, ...(interval.shiftId === undefined ? {} : { shiftId: interval.shiftId }) };
    }).sort((a, b) => a.startTime.localeCompare(b.startTime));
    if (intervals.some((interval, i) => i > 0 && interval.startTime < intervals[i - 1].endTime)) throw new Error(`${scheduleDayNames[index]}: shift periods must not overlap.`);
    if (day.intervals && (day.startTime !== intervals[0].startTime || day.endTime !== intervals[0].endTime)) throw new Error(`${scheduleDayNames[index]}: the first shift times do not match.`);
    return { working: true, startTime: intervals[0].startTime, endTime: intervals[0].endTime, ...(day.intervals ? { intervals } : {}) };
  });
  if (records.some(record => record.id !== editingId && record.kind === "Schedule" && record.schedule && sameScheduleKey(record.schedule, input))) throw new Error("A schedule for this staff member and start date already exists.");
  return { staffId: input.staffId, weekStart: input.weekStart, repeat: input.repeat, days, ...(input.startDate === undefined ? {} : { startDate: input.startDate }), ...(input.endDate === undefined ? {} : { endDate: input.endDate }) };
}
// An exact week's exception overrides the latest regular pattern starting in/before it.
// Patterns remain separate until explicitly edited; legacy free-text notes are ignored.
export function staffScheduleForWeek(records: readonly StaffSetting[], staffId: number, weekStart: string) {
  const matches = records.filter(record => record.kind === "Schedule" && record.schedule?.staffId === staffId && (record.schedule.repeat ? scheduleEffectiveStart(record.schedule) <= scheduleDate(weekStart, 6) : record.schedule.weekStart === weekStart));
  const result = matches.find(record => !record.schedule!.repeat) ?? matches.sort((a, b) => scheduleEffectiveStart(b.schedule!).localeCompare(scheduleEffectiveStart(a.schedule!)))[0];
  return result?.schedule?.endDate && result.schedule.endDate < weekStart ? undefined : result;
}
export function staffScheduleOnDate(records: readonly StaffSetting[], staffId: number, date: string) {
  const matches = records.filter(record => record.kind === "Schedule" && record.schedule?.staffId === staffId && (record.schedule.repeat ? scheduleEffectiveStart(record.schedule) <= date : record.schedule.weekStart === scheduleMonday(date)));
  const result = matches.find(record => !record.schedule!.repeat) ?? matches.sort((a, b) => scheduleEffectiveStart(b.schedule!).localeCompare(scheduleEffectiveStart(a.schedule!)))[0];
  return result?.schedule && (!result.schedule.endDate || result.schedule.endDate >= date) && scheduleEffectiveStart(result.schedule) <= date ? result : undefined;
}
export function scheduleMinutes(days: readonly ScheduleDay[]) {
  return days.reduce((total, day) => total + scheduleIntervals(day).reduce((minutes, interval) => minutes + shiftTimeMinutes(interval.endTime) - shiftTimeMinutes(interval.startTime), 0), 0);
}
export function scheduleTotalLabel(days: readonly ScheduleDay[]) {
  const minutes = scheduleMinutes(days);
  return `${Math.floor(minutes / 60)} hrs : ${minutes % 60} mins`;
}
export function scheduleTimeLabel(time: string) {
  const minutes = shiftTimeMinutes(time), hour = Math.floor(minutes / 60);
  return `${hour % 12 || 12}${minutes % 60 ? `.${String(minutes % 60).padStart(2, "0")}` : ""}${hour < 12 ? "am" : "pm"}`;
}
export function scheduleDateLabel(date: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" }).format(dateValue(date));
}

export function validateStaffTimeOff(input: StaffTimeOff, records: readonly StaffSetting[] = [], editingId?: number): StaffTimeOff {
  if (!input || !Number.isSafeInteger(input.staffId) || input.staffId < 1) throw new Error("Select a valid staff member.");
  if (typeof input.startDate !== "string" || typeof input.endDate !== "string") throw new Error("Choose start and end dates.");
  dateValue(input.startDate); dateValue(input.endDate);
  if (input.endDate < input.startDate) throw new Error("End date must be on or after the start date.");
  if (typeof input.reason !== "string" || input.reason.trim().length > 500) throw new Error("Keep the reason within 500 characters.");
  if (input.category !== undefined && !["Leave", "Permission"].includes(input.category)) throw new Error("Choose Leave or Permission.");
  if (input.typeId !== undefined && (!Number.isSafeInteger(input.typeId) || input.typeId < 1 || typeof input.typeName !== "string" || !input.typeName.trim() || !records.some(record => record.id === input.typeId && record.kind === "Time off type"))) throw new Error("Choose an available time-off type.");
  if (records.some(record => record.id !== editingId && record.kind === "Time off" && record.timeOff?.staffId === input.staffId && record.timeOff.startDate <= input.endDate && record.timeOff.endDate >= input.startDate)) throw new Error("Time off already exists for this staff member within these dates.");
  return { staffId: input.staffId, startDate: input.startDate, endDate: input.endDate, reason: input.reason.trim(), ...(input.category ? { category: input.category } : {}), ...(input.typeId === undefined ? {} : { typeId: input.typeId, typeName: input.typeName!.trim() }) };
}
export function staffTimeOffOnDate(records: readonly StaffSetting[], staffId: number, date: string) {
  return records.find(record => record.kind === "Time off" && record.timeOff?.staffId === staffId && record.timeOff.startDate <= date && record.timeOff.endDate >= date);
}
export function staffScheduledDaysForWeek(records: readonly StaffSetting[], staffId: number, weekStart: string) {
  return scheduleDayNames.map((_, index) => {
    const date = scheduleDate(weekStart, index), day = staffScheduleOnDate(records, staffId, date)?.schedule?.days[index];
    return !day ? { working: false, startTime: "", endTime: "" } : { ...day, ...(day.intervals ? { intervals: day.intervals.map(interval => ({ ...interval })) } : {}) };
  });
}
export function staffWorkingDaysForWeek(records: readonly StaffSetting[], staffId: number, weekStart: string) {
  return staffScheduledDaysForWeek(records, staffId, weekStart).map((day, index) => staffTimeOffOnDate(records, staffId, scheduleDate(weekStart, index)) || businessClosureOnDate(records, scheduleDate(weekStart, index)) ? { working: false, startTime: "", endTime: "" } : day);
}
