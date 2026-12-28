import type { WorkspaceCollections } from "./workspace-data";
import { phoneKey } from "./workspace-data";
import { indiaDate, type Transaction } from "./transactions";
import { prepaidBalance } from "./workspace-selectors";
import { attendanceMinutes } from "./report-entries";

export function operationalReportRows(section: string, records: Transaction[], clients: WorkspaceCollections["clients"], staff: WorkspaceCollections["staff"], entries: WorkspaceCollections["reportEntries"], filters: { query: string; gender: string; from?: string; to?: string }) {
  const inRange = (date: string) => (!filters.from || date >= filters.from) && (!filters.to || date <= filters.to);
  const clientFor = (phone: string) => clients.find(client => phoneKey(client.phone) === phoneKey(phone));
  const genderMatches = (phone: string) => filters.gender === "All" || clientFor(phone)?.gender === filters.gender;
  const matches = (data: unknown) => JSON.stringify(data).toLowerCase().includes(filters.query.trim().toLowerCase());
  if (section === "Cash Registry") return {
    headings: ["Date", "Invoice", "Client", "Mobile", "Cash amount"],
    rows: records.filter(record => genderMatches(record.customer?.phone ?? "") && matches([record.invoice, record.customer])).flatMap(record => record.payments.filter(payment => payment.method === "Cash" && inRange(indiaDate(payment.recordedAt))).map(payment => [indiaDate(payment.recordedAt), record.invoice, record.customer?.name ?? "Walk-in", record.customer?.phone ?? "", payment.amount])),
    hint: "Actual cash receipts by payment date, including later settlements. Opening balances and expense outflows are not included in this receipts report.",
  };
  if (section === "Prepaid") return {
    headings: ["Date", "Invoice", "Client", "Mobile", "Type", "Principal", "Bonus", "Credit added", "Redeemed", "Current balance", "Status"],
    rows: records.filter(record => genderMatches(record.customer?.phone ?? "") && matches([record.invoice, record.customer])).flatMap(record => {
      const customer = [record.invoice, record.customer?.name ?? "Walk-in", record.customer?.phone ?? ""];
      const balance = record.customer ? prepaidBalance(record.customer.phone, records) : 0;
      return [...record.lines.filter(line => line.prepaid && inRange(indiaDate(record.createdAt))).map(line => [indiaDate(record.createdAt), ...customer, "Top-up", line.prepaid!.amount * line.quantity, line.prepaid!.bonus * line.quantity, record.paymentStatus === "Paid" ? line.prepaid!.credit * line.quantity : 0, 0, balance, record.paymentStatus === "Paid" ? "Credited" : "Awaiting full payment"]), ...record.payments.filter(payment => payment.method === "Prepaid" && inRange(indiaDate(payment.recordedAt))).map(payment => [indiaDate(payment.recordedAt), ...customer, "Redemption", 0, 0, 0, payment.amount, balance, "Recorded"])];
    }),
    hint: "Principal plus bonus is credited only after full payment. Redemptions use payment dates. Current balance is the all-time paid-up wallet balance, not a historical closing balance.",
  };
  const selected = entries.filter(entry => entry.kind === section && inRange(entry.date) && (section === "Attendance" ? filters.gender === "All" : genderMatches(entry.phone))).filter(entry => matches([entry, clientFor(entry.phone)?.name, staff.find(member => String(member.id) === entry.staffId)?.name]));
  if (section === "Feedback") return {
    headings: ["Date", "Reference", "Client", "Mobile", "Rating", "Notes"],
    rows: selected.map(entry => [entry.date, entry.reference, clientFor(entry.phone)?.name ?? "Archived client", entry.phone, entry.rating!, entry.notes]),
    hint: "Imported client feedback, rated from 1 to 5. Use Options > Import and the Feedback template to add recorded feedback.",
  };
  if (section === "Attendance") return {
    headings: ["Date", "Reference", "Staff", "Staff ID", "Check in", "Check out", "Minutes worked", "Notes"],
    rows: selected.map(entry => [entry.date, entry.reference, staff.find(member => String(member.id) === entry.staffId)?.name ?? "Archived staff", entry.staffId, entry.checkIn ?? "", entry.checkOut ?? "", attendanceMinutes(entry), entry.notes]),
    hint: "Manual and imported same-day attendance, separate from planned staff schedules. Open entries count hours after check-out. Biometric tracking is not connected.",
  };
  if (section === "Reward Points") return {
    headings: ["Date", "Reference", "Client", "Mobile", "Points", "Notes"],
    rows: selected.map(entry => [entry.date, entry.reference, clientFor(entry.phone)?.name ?? "Archived client", entry.phone, entry.points!, entry.notes]),
    hint: "Imported historical points: positive credits and negative redemptions. Automatic earning and checkout redemption are not configured. Entries do not change prepaid balances.",
  };
  return null;
}
