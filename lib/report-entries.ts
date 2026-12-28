import { validatePolicyDate } from "./staff-policies";

// Imported operational history is separate from immutable invoices and wallet credit.
export type AttendanceStatus = "Present" | "Absent" | "Leave";
export type ReportEntry = { id: number; kind: "Feedback" | "Attendance" | "Reward Points"; date: string; reference: string; phone: string; staffId: string; notes: string; rating?: number; points?: number; checkIn?: string; checkOut?: string; manualAttendance?: boolean; attendanceStatus?: AttendanceStatus };
export function validateReportEntry(record: ReportEntry) {
  if (!record || !Number.isSafeInteger(record.id) || record.id < 1 || !["Feedback", "Attendance", "Reward Points"].includes(record.kind)) throw new Error("Invalid report entry.");
  validatePolicyDate(record.date);
  if (![record.reference, record.phone, record.staffId, record.notes].every(value => typeof value === "string") || !record.reference.trim() || record.reference.length > 100 || record.notes.length > 2000) throw new Error("Enter a unique reference and notes within 2000 characters.");
  if (record.kind !== "Attendance" && !/^\d{10}$/.test(record.phone)) throw new Error("Enter a 10-digit client mobile number.");
  if (record.kind === "Feedback" && (!Number.isInteger(record.rating) || record.rating! < 1 || record.rating! > 5)) throw new Error("Feedback rating must be an integer from 1 to 5.");
  if (record.kind === "Reward Points" && (!Number.isSafeInteger(record.points) || record.points === 0)) throw new Error("Points must be a non-zero whole number (negative for redemption).");
  if (record.kind === "Attendance") {
    const clock = /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;
    const statusOnly = record.manualAttendance === true && record.attendanceStatus !== undefined && !record.checkIn && !record.checkOut;
    if (!record.staffId || (record.manualAttendance !== undefined && record.manualAttendance !== true) || (record.attendanceStatus !== undefined && !["Present", "Absent", "Leave"].includes(record.attendanceStatus)) || (record.attendanceStatus !== undefined && !statusOnly) || (!statusOnly && (!clock.test(record.checkIn ?? "") || (record.checkOut ? !clock.test(record.checkOut) || attendanceTimeSeconds(record.checkOut) < attendanceTimeSeconds(record.checkIn!) || (record.manualAttendance !== true && attendanceTimeSeconds(record.checkOut) === attendanceTimeSeconds(record.checkIn!)) : record.manualAttendance !== true)))) throw new Error("Choose a staff member and valid same-day check-in and check-out times.");
  }
}
export function attendanceTimeSeconds(value: string) { const [hours, minutes, seconds = "0"] = value.split(":"); return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds); }
export function attendanceMinutes(record: ReportEntry) { return record.checkIn && record.checkOut ? Math.floor((attendanceTimeSeconds(record.checkOut) - attendanceTimeSeconds(record.checkIn)) / 60) : 0; }
