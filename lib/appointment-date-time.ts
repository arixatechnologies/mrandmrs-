/** UI parsing only. Stored appointment dates/times remain ISO and HH:mm. */
export function parseAppointmentTime(text: string): string | null {
  const match = /^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i.exec(text.trim());
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2]), period = match[3]?.toUpperCase();
  if (minute > 59 || (period ? hour < 1 || hour > 12 : hour > 23)) return null;
  if (period) hour = hour % 12 + (period === "PM" ? 12 : 0);
  return String(hour).padStart(2, "0") + ":" + String(minute).padStart(2, "0");
}

export function appointmentTimeLabel(value: string) {
  const parsed = parseAppointmentTime(value);
  if (!parsed) return "";
  const [hour, minute] = parsed.split(":").map(Number);
  return `${String(hour % 12 || 12).padStart(2, "0")}:${String(minute).padStart(2, "0")} ${hour >= 12 ? "PM" : "AM"}`;
}

const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
export function parseAppointmentDate(text: string): string | null {
  const source = text.trim();
  let year: number, month: number, day: number;
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(source);
  const numeric = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(source);
  const named = /^(\d{1,2})\s+([a-z]{3})\s+(\d{4})$/i.exec(source);
  if (iso) { year = Number(iso[1]); month = Number(iso[2]); day = Number(iso[3]); }
  else if (numeric) { year = Number(numeric[3]); month = Number(numeric[2]); day = Number(numeric[1]); }
  else if (named) { year = Number(named[3]); month = months.indexOf(named[2].toLowerCase()) + 1; day = Number(named[1]); }
  else return null;
  if (year < 1 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const value = String(year).padStart(4, "0") + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0");
  const date = new Date(value + "T12:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null;
}

export function appointmentCalendarDays(month: string) {
  const valid = parseAppointmentDate(month);
  if (!valid) return [];
  const first = new Date(valid.slice(0, 7) + "-01T12:00:00Z");
  first.setUTCDate(first.getUTCDate() - (first.getUTCDay() + 6) % 7);
  return Array.from({ length: 42 }, (_, index) => {
    const day = new Date(first); day.setUTCDate(day.getUTCDate() + index);
    return day.toISOString().slice(0, 10);
  });
}

export function shiftAppointmentMonth(month: string, offset: number) {
  const valid = parseAppointmentDate(month);
  if (!valid) return month;
  const date = new Date(valid.slice(0, 7) + "-01T12:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + offset);
  const value = date.toISOString().slice(0, 10);
  return parseAppointmentDate(value) ? value : month;
}
