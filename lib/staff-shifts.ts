import type { StaffSetting } from "./workspace-data";

export type ShiftTimingValues = { name: string; startTime: string; endTime: string };
export function shiftTimeMinutes(time: string) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error("Select valid start and end times.");
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}
export function formatShiftTime(time?: string) {
  if (!time) return "—";
  const minutes = shiftTimeMinutes(time), hours = Math.floor(minutes / 60);
  return `${String(hours % 12 || 12).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")} ${hours < 12 ? "AM" : "PM"}`;
}
export function validateShiftTiming(input: ShiftTimingValues, records: readonly StaffSetting[] = [], editingId?: number): ShiftTimingValues {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name) throw new Error("Enter a shift name.");
  if (name.length > 100) throw new Error("Keep the shift name within 100 characters.");
  if (typeof input.startTime !== "string" || typeof input.endTime !== "string" || !input.startTime || !input.endTime) throw new Error("Select both start and end times.");
  if (shiftTimeMinutes(input.endTime) <= shiftTimeMinutes(input.startTime)) throw new Error("End time must be later than start time on the same day.");
  if (records.some(record => record.kind === "Shift Timings" && record.id !== editingId && record.name.trim().toLowerCase() === name.toLowerCase())) throw new Error("A shift with this name already exists.");
  return { name, startTime: input.startTime, endTime: input.endTime };
}
