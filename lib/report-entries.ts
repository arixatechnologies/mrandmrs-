import { validatePolicyDate } from "./staff-policies";

// Imported operational history is separate from immutable invoices and wallet credit.
export type ReportEntry = { id: number; kind: "Feedback" | "Attendance" | "Reward Points"; date: string; reference: string; phone: string; staffId: string; notes: string; rating?: number; points?: number; checkIn?: string; checkOut?: string };
export function validateReportEntry(record: ReportEntry) {
  if (!record || !Number.isSafeInteger(record.id) || record.id < 1 || !["Feedback", "Attendance", "Reward Points"].includes(record.kind)) throw new Error("Invalid report entry.");
  validatePolicyDate(record.date);
  if (![record.reference, record.phone, record.staffId, record.notes].every(value => typeof value === "string") || !record.reference.trim() || record.reference.length > 100 || record.notes.length > 2000) throw new Error("Enter a unique reference and notes within 2000 characters.");
  if (record.kind !== "Attendance" && !/^\d{10}$/.test(record.phone)) throw new Error("Enter a 10-digit client mobile number.");
  if (record.kind === "Feedback" && (!Number.isInteger(record.rating) || record.rating! < 1 || record.rating! > 5)) throw new Error("Feedback rating must be an integer from 1 to 5.");
  if (record.kind === "Reward Points" && (!Number.isSafeInteger(record.points) || record.points === 0)) throw new Error("Points must be a non-zero whole number (negative for redemption).");
  if (record.kind === "Attendance" && (!record.staffId || !/^([01]\d|2[0-3]):[0-5]\d$/.test(record.checkIn ?? "") || !/^([01]\d|2[0-3]):[0-5]\d$/.test(record.checkOut ?? "") || record.checkOut! <= record.checkIn!)) throw new Error("Choose a staff member and same-day check-in/check-out in HH:mm (24-hour) format.");
}
export function attendanceMinutes(record: ReportEntry) {
  const minutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
  return minutes(record.checkOut!) - minutes(record.checkIn!);
}
