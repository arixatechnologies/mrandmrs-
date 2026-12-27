import { catalogueColumns, importCatalogue, importColumns, importRecords } from "./management-records";
import { nextId, phoneKey, validateCollection, type Appointment, type WorkspaceCollections } from "./workspace-data";
import { validateAppointment, validateBusinessBookingDate } from "./appointments";
import { appointmentStatuses } from "./workspace-data";
import { validateReportEntry, type ReportEntry } from "./report-entries";

export const reportSections = ["Sales", "Appointments", "Cash Registry", "Tax report", "Staffs", "Product", "Notifications", "Membership", "Clients", "Reward Points", "Prepaid", "Feedback", "Attendance"] as const;
export const reportSlug = (name: string) => name.toLowerCase().replaceAll(" ", "-");
export const reportImportKinds = ["clients", "staff", "products", "services", "appointments", "Feedback", "Attendance", "Reward Points"] as const;
export type ReportImportKind = typeof reportImportKinds[number];
export const reportImportColumns: Record<ReportImportKind, string[]> = {
  clients: importColumns.clients, staff: importColumns.staff, products: catalogueColumns, services: catalogueColumns,
  appointments: ["date", "time", "client", "service", "staffId", "duration", "status", "location"],
  Feedback: ["reference", "date", "phone", "rating", "notes"],
  Attendance: ["reference", "date", "staffId", "checkIn", "checkOut", "notes"],
  "Reward Points": ["reference", "date", "phone", "points", "notes"],
};
export function reportImportTarget(kind: ReportImportKind) { return ["Feedback", "Attendance", "Reward Points"].includes(kind) ? "reportEntries" : kind as "clients" | "staff" | "products" | "services" | "appointments"; }

export function buildReportImport(kind: ReportImportKind, rows: string[][], collections: Pick<WorkspaceCollections, "clients" | "staff" | "products" | "services" | "appointments" | "staffSettings" | "reportEntries">) {
  if (kind === "clients") return importRecords(kind, rows, collections.clients);
  if (kind === "staff") return importRecords(kind, rows, collections.staff);
  if (kind === "products" || kind === "services") return importCatalogue(kind, rows, collections[kind]);
  if (rows.length < 2 || rows.length > 5001) throw new Error("Choose a workbook with headers and between 1 and 5000 records.");
  const headers = rows[0].map(value => value.trim().toLowerCase());
  if (new Set(headers).size !== headers.length) throw new Error("Workbook headers must be unique.");
  const required = reportImportColumns[kind].filter(field => !["notes", "location", "status"].includes(field));
  if (required.some(field => !headers.includes(field.toLowerCase()))) throw new Error("Use the import template. Required columns: " + required.join(", "));
  let id = nextId(kind === "appointments" ? collections.appointments : collections.reportEntries);
  const added = rows.slice(1).map((row, index) => {
    const get = (key: string) => row[headers.indexOf(key.toLowerCase())]?.trim() ?? "";
    try {
      if (kind === "appointments") {
        const record: Appointment = { id: id++, date: get("date"), time: get("time"), client: get("client"), service: get("service"), staffId: get("staffId"), duration: Number(get("duration")), status: (get("status") || "Booked") as Appointment["status"], ...(get("location") ? { location: get("location") } : {}) };
        if (!appointmentStatuses.includes(record.status)) throw new Error("Choose a valid appointment status.");
        if (!collections.clients.some(client => client.name === record.client) || !collections.services.some(service => service.name === record.service) || !collections.staff.some(staff => String(staff.id) === record.staffId)) throw new Error("Import or create the client, service and staff first; use their exact names and staff ID.");
        validateBusinessBookingDate(record, collections.staffSettings);
        return record;
      }
      const record: ReportEntry = { id: id++, kind, reference: get("reference"), date: get("date"), phone: phoneKey(get("phone")), staffId: get("staffId"), notes: get("notes"), ...(kind === "Feedback" ? { rating: Number(get("rating")) } : kind === "Attendance" ? { checkIn: get("checkIn"), checkOut: get("checkOut") } : { points: Number(get("points")) }) };
      validateReportEntry(record);
      if (kind === "Attendance" ? !collections.staff.some(staff => String(staff.id) === record.staffId) : !collections.clients.some(client => phoneKey(client.phone) === record.phone)) throw new Error(kind === "Attendance" ? "Staff ID was not found." : "Client mobile number was not found.");
      return record;
    } catch (error) { throw new Error(`Row ${index + 2}: ${error instanceof Error ? error.message : "Invalid record."}`); }
  });
  if (kind === "appointments") {
    const next = [...collections.appointments, ...added as Appointment[]];
    validateCollection(kind, next); next.forEach(record => validateAppointment(record, next)); return next;
  }
  const next = [...collections.reportEntries, ...added as ReportEntry[]];
  validateCollection("reportEntries", next); return next;
}
