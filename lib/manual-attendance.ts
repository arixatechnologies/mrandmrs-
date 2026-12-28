import { attendanceTimeSeconds, type AttendanceStatus, type ReportEntry, validateReportEntry } from "./report-entries";

export type AttendanceSelection = AttendanceStatus | "Not Set";
function manualReference(records: ReportEntry[], id: number) {
  let reference = `MANUAL-${id}`, suffix = 1;
  while (records.some(row => row.kind === "Attendance" && row.reference.toLowerCase() === reference.toLowerCase())) reference = `MANUAL-${id}-${suffix++}`;
  return reference;
}
export const dayEntries = (records: ReportEntry[], staffId: number, date: string) => records.filter(row => row.kind === "Attendance" && row.staffId === String(staffId) && row.date === date);
export const attendancePeriods = (records: ReportEntry[]) => records.filter(row => !!row.checkIn).sort((a, b) => a.checkIn!.localeCompare(b.checkIn!));
export const dayStatus = (records: ReportEntry[]): AttendanceSelection => attendancePeriods(records).length ? "Present" : records.find(row => row.attendanceStatus)?.attendanceStatus ?? "Not Set";
export function daySeconds(records: ReportEntry[], now?: string) {
  let end = -1, total = 0;
  for (const row of attendancePeriods(records).filter(item => item.checkOut || now)) {
    const start = attendanceTimeSeconds(row.checkIn!);
    const finish = Math.max(start, attendanceTimeSeconds(row.checkOut || now!));
    total += Math.max(0, finish - Math.max(start, end)); end = Math.max(end, finish);
  }
  return total;
}
export function dayMinutes(records: ReportEntry[]) { return Math.floor(daySeconds(records) / 60); }
export function indiaTime(now = new Date()) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).format(now);
}
export function makeAttendance(records: ReportEntry[], staffId: number, date: string, checkIn: string, checkOut = "", notes = "", existing?: ReportEntry): ReportEntry {
  const id = existing?.id ?? records.reduce((max, row) => Math.max(max, row.id), 0) + 1;
  const entry: ReportEntry = { id, kind: "Attendance", reference: existing?.reference ?? manualReference(records, id), date, staffId: String(staffId), phone: "", notes: notes.trim(), checkIn, checkOut, manualAttendance: true };
  validateReportEntry(entry);
  if (!checkOut && records.some(row => row.kind === "Attendance" && row.staffId === String(staffId) && row.id !== id && row.checkIn && !row.checkOut)) throw new Error("This staff member already has an open check-in. Check out or edit it first.");
  const others = dayEntries(records, staffId, date).filter(row => row.id !== id && row.checkIn);
  if (others.some(row => attendanceTimeSeconds(checkIn) < (row.checkOut ? attendanceTimeSeconds(row.checkOut) : 86400) && attendanceTimeSeconds(row.checkIn!) < (checkOut ? attendanceTimeSeconds(checkOut) : 86400))) throw new Error("This time overlaps another attendance entry.");
  return entry;
}
export function saveAttendance(records: ReportEntry[], entry: ReportEntry) {
  const checked = makeAttendance(records, Number(entry.staffId), entry.date, entry.checkIn!, entry.checkOut ?? "", entry.notes, entry);
  return [...records.filter(row => row.id !== checked.id && !(row.kind === "Attendance" && row.staffId === checked.staffId && row.date === checked.date && row.attendanceStatus)), checked];
}
export function setDayStatus(records: ReportEntry[], staffId: number, date: string, status: AttendanceSelection) {
  const day = dayEntries(records, staffId, date);
  if (attendancePeriods(day).length && status !== "Present") throw new Error("Remove attendance entries before changing this status.");
  const without = records.filter(row => !day.some(item => item.id === row.id && item.attendanceStatus));
  if (status === "Not Set" || (status === "Present" && attendancePeriods(day).length)) return without;
  const id = records.reduce((max, row) => Math.max(max, row.id), 0) + 1;
  const marker: ReportEntry = { id, kind: "Attendance", reference: manualReference(records, id), date, staffId: String(staffId), phone: "", notes: "", manualAttendance: true, attendanceStatus: status };
  validateReportEntry(marker); return [...without, marker];
}
