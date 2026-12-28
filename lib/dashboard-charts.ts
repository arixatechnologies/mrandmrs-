import { indiaDate, shiftDate, type Transaction } from "./transactions";
import { transactionRevenue } from "./workspace-selectors";
import { phoneKey, type Appointment } from "./workspace-data";

export type ChartDatum = { id?: string; label: string; value: number };
export const chartColors = ["#1B274A", "#F58C2B", "#82715A", "#387F80", "#B35D40", "#5D708F"];
const money = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

/** Includes zero-sales dates; long histories use monthly buckets instead of
 * creating thousands of SVG points. Credit receipts are never sales revenue. */
export function revenueSeries(records: Transaction[], window?: { from: string; to: string } | null): ChartDatum[] {
  const totals = new Map<string, number>();
  for (const record of records) {
    const date = indiaDate(record.createdAt);
    if (window && (date < window.from || date > window.to)) continue;
    totals.set(date, (totals.get(date) ?? 0) + transactionRevenue(record).gross);
  }
  const dates = [...totals.keys()].sort();
  const from = window?.from ?? dates[0], to = window?.to ?? dates.at(-1);
  if (!from || !to || from > to) return [];
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
  if (days <= 93) return Array.from({ length: days }, (_, index) => {
    const label = shiftDate(from, index);
    return { label, value: money(totals.get(label) ?? 0) };
  });
  const months = new Map<string, number>();
  for (const [date, value] of totals) months.set(date.slice(0, 7), (months.get(date.slice(0, 7)) ?? 0) + value);
  const cursor = new Date(from.slice(0, 7) + "-01T00:00:00Z");
  const result: ChartDatum[] = [];
  while (cursor.toISOString().slice(0, 7) <= to.slice(0, 7)) {
    const label = cursor.toISOString().slice(0, 7);
    result.push({ label, value: money(months.get(label) ?? 0) });
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return result;
}

export function paymentSeries(records: Transaction[], window?: { from: string; to: string } | null): ChartDatum[] {
  const payments = records.flatMap(record => record.payments).filter(payment => {
    const date = indiaDate(payment.recordedAt);
    return !window || date >= window.from && date <= window.to;
  });
  return [...new Set(["Cash", "UPI", "Card", "Bank Transfer", "Prepaid", ...payments.map(payment => payment.method)])].map(label => ({
    id: label,
    label: label.startsWith("custom:") ? label.slice(7) : label,
    value: money(payments.filter(payment => payment.method === label).reduce((sum, payment) => sum + payment.amount, 0)),
  }));
}

/** Item mix is deliberately labelled before invoice discounts and tax. */
export function itemSalesSeries(records: Transaction[]): ChartDatum[] {
  return [["Services", "service-"], ["Products", "product-"], ["Memberships", "membership-"], ["Packages", "package-"]].map(([label, prefix]) => ({
    label,
    value: money(records.flatMap(record => record.lines).filter(line => line.id.startsWith(prefix)).reduce((sum, line) => sum + line.price * line.quantity, 0)),
  }));
}

// Cohorts use the first recorded invoice, not guessed client registration dates.
export function clientAnalytics(allRecords: Transaction[], records: Transaction[]) {
  const firstVisit = new Map<string, string>();
  for (const record of allRecords) if (record.customer) {
    const key = phoneKey(record.customer.phone), date = indiaDate(record.createdAt);
    if (!firstVisit.has(key) || date < firstVisit.get(key)!) firstVisit.set(key, date);
  }
  const groups = ["New Clients", "Returning Clients", "Walk-in"].map(label => ({ label, count: 0, value: 0 }));
  const seen = [new Set<string>(), new Set<string>()];
  const from = records.map(record => indiaDate(record.createdAt)).sort()[0];
  for (const record of records) {
    const key = record.customer ? phoneKey(record.customer.phone) : "";
    const index = !record.customer ? 2 : firstVisit.get(key)! < from ? 1 : 0;
    groups[index].value += transactionRevenue(record).gross;
    if (index === 2) groups[index].count++;
    else seen[index].add(key);
  }
  groups[0].count = seen[0].size; groups[1].count = seen[1].size;
  return groups.map(group => ({ ...group, value: money(group.value) }));
}

function lineKind(line: Transaction["lines"][number]) {
  if (line.prepaid) return "Prepaid";
  if (line.giftCard || ["gift-cards", "Gift Card"].includes(line.category)) return "Gift Card";
  if (line.id.startsWith("product-") || line.category === "Product") return "Product";
  if (line.id.startsWith("membership-")) return "Memberships";
  if (line.id.startsWith("package-") || ["packages", "Package"].includes(line.category)) return "Package";
  if (line.id.startsWith("custom-")) return "Custom Item";
  return "Services";
}
export function netItemSales(records: Transaction[]): ChartDatum[] {
  const totals = new Map(["Services", "Product", "Memberships", "Package", "Prepaid", "Custom Item", "Gift Card"].map(label => [label, 0]));
  for (const record of records) for (const line of record.lines) {
    const kind = lineKind(line);
    if (kind === "Prepaid" || kind === "Gift Card") continue;
    totals.set(kind, totals.get(kind)! + line.price * line.quantity * (record.subtotal ? 1 - record.discount / record.subtotal : 1));
  }
  return [...totals].map(([label, value]) => ({ label, value: money(value) }));
}
export function topItemSales(records: Transaction[], kind: "Services" | "Product") {
  const totals = new Map<string, { id: string; label: string; count: number; value: number }>();
  for (const record of records) for (const line of record.lines) if (lineKind(line) === kind) {
    const item = totals.get(line.id) ?? { id: line.id, label: line.name, count: 0, value: 0 };
    item.count += line.quantity;
    item.value += line.price * line.quantity * (record.subtotal ? 1 - record.discount / record.subtotal : 1);
    totals.set(line.id, item);
  }
  const total = [...totals.values()].reduce((sum, item) => sum + item.value, 0);
  return [...totals.values()].sort((a, b) => b.value - a.value || a.label.localeCompare(b.label)).slice(0, 10).map(item => ({ ...item, value: money(item.value), percentage: total ? money(item.value / total * 100) : 0 }));
}
export function appointmentSeries(records: Appointment[], window: { from: string; to: string }): ChartDatum[] {
  // Reuse the bounded daily/monthly bucketing of sales without financial data.
  const buckets = revenueSeries([], window);
  return buckets.map(bucket => ({ label: bucket.label, value: records.filter(record => record.date >= window.from && record.date <= window.to && record.date.startsWith(bucket.label)).length }));
}
export function monthlyRevenue(records: Transaction[], anchor: string) {
  const date = new Date(anchor + "T00:00:00Z");
  return Array.from({ length: 6 }, (_, index) => {
    const month = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - 5 + index, 1)).toISOString().slice(0, 7);
    const entries = records.filter(record => indiaDate(record.createdAt).startsWith(month));
    return { label: month, value: money(entries.reduce((sum, record) => sum + transactionRevenue(record).gross, 0)), count: entries.length };
  });
}

/** Last three calendar months compared with those same months one year earlier.
 * Preserve invoice-date/gross-sales semantics used throughout the dashboard. */
export function monthlyRevenueComparison(records: Transaction[], anchor: string) {
  const totals = new Map<string, number>();
  for (const record of records) {
    const month = indiaDate(record.createdAt).slice(0, 7);
    totals.set(month, (totals.get(month) ?? 0) + transactionRevenue(record).gross);
  }
  return monthlyRevenue(records, anchor).slice(-3).map(row => {
    const previousMonth = `${Number(row.label.slice(0, 4)) - 1}${row.label.slice(4)}`;
    return { ...row, previousMonth, previousValue: money(totals.get(previousMonth) ?? 0) };
  });
}

/** Compare up to six months within the anchor year with matching dates in a
 * selected earlier year. Each invoice counts once, including unpaid/partial
 * invoices; value is its final bill total, not payments collected. */
export function yearlyBillComparison(records: Transaction[], anchor: string, comparisonYear: number) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(anchor)) return [];
  const date = new Date(`${anchor}T00:00:00Z`), currentYear = Number(anchor.slice(0, 4));
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== anchor || !Number.isInteger(comparisonYear) || comparisonYear < 1 || comparisonYear >= currentYear) return [];
  const lastMonth = date.getUTCMonth() + 1, firstMonth = Math.max(1, lastMonth - 5), lastDay = date.getUTCDate();
  const totals = new Map<string, { value: number; count: number }>();
  for (const record of records) {
    const day = indiaDate(record.createdAt), year = Number(day.slice(0, 4)), month = Number(day.slice(5, 7));
    if ((year !== currentYear && year !== comparisonYear) || month < firstMonth || month > lastMonth || month === lastMonth && Number(day.slice(8, 10)) > lastDay) continue;
    const key = `${year}-${String(month).padStart(2, '0')}`, entry = totals.get(key) ?? { value: 0, count: 0 };
    entry.value += record.total; entry.count++; totals.set(key, entry);
  }
  return Array.from({ length: lastMonth - firstMonth + 1 }, (_, index) => {
    const month = String(firstMonth + index).padStart(2, '0'), label = `${currentYear}-${month}`, previousMonth = `${comparisonYear}-${month}`;
    const current = totals.get(label), previous = totals.get(previousMonth);
    return { label, value: money(current?.value ?? 0), count: current?.count ?? 0, previousMonth, previousValue: money(previous?.value ?? 0), previousCount: previous?.count ?? 0 };
  });
}

export function revenueAmountLabel(value: number) {
  const amount = Math.abs(value), unit = amount >= 1e7 ? [1e7, "Cr"] as const : amount >= 1e5 ? [1e5, "L"] as const : amount >= 1e3 ? [1e3, "K"] as const : [1, ""] as const;
  return `₹${(value / unit[0]).toLocaleString("en-IN", { maximumFractionDigits: 2 })}${unit[1]}`;
}
