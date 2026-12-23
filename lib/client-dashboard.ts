import { indiaDate, type Transaction } from "./transactions";
import { phoneKey, type Client } from "./workspace-data";
import { transactionRevenue } from "./workspace-selectors";
import type { ChartDatum } from "./dashboard-charts";

const money = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const hasSale = (record: Transaction) => { const sale = transactionRevenue(record); return sale.gross > 0 || sale.creditReceipts === 0; };
export type ClientChartSeries = { label: string; color: string; values: number[] };
export type ClientChartDatum = ChartDatum & { color: string };

export function clientGenderCharts(clients: Client[], records: Transaction[]) {
  const profiles = new Map(clients.map(client => [phoneKey(client.phone), client]));
  const revenue = ["Male", "Female", "Other", "No Data"].map((label, index) => ({ label, value: 0, color: ["#6b4cf3", "#1bb47c", "#3694ff", "#ec56a9"][index] }));
  const customers = revenue.map(row => ({ ...row }));
  const seen = new Set<string>();
  for (const record of records.filter(hasSale)) {
    const phone = record.customer ? phoneKey(record.customer.phone) : "";
    const index = ["male", "female", "other"].indexOf((profiles.get(phone)?.gender ?? "").trim().toLowerCase());
    const bucket = index < 0 ? 3 : index;
    revenue[bucket].value += transactionRevenue(record).gross;
    const key = phone || `walk-in:${record.id}`;
    if (!seen.has(key)) { customers[bucket].value++; seen.add(key); }
  }
  return { revenue: revenue.map(row => ({ ...row, value: money(row.value) })), customers };
}

/** Anonymous walk-ins have no gender field. Do not attribute saved-client
 * genders to those invoices or count registered-client sales as walk-ins. */
export function walkInGenderChart(records: Transaction[]) {
  return clientGenderCharts([], records.filter(record => !record.customer)).customers;
}

/** Registration dates and historical segment snapshots are not recorded.
 * These series use first invoices and current saved segments, explicitly. */
export function clientMonthlyCharts(allRecords: Transaction[], records: Transaction[], clients: Client[], anchor: string, window?: { from: string; to: string } | null) {
  const months: string[] = [];
  if (/^\d{4}-\d{2}-\d{2}$/.test(anchor)) {
    const end = (window?.to ?? anchor).slice(0, 7);
    const cursor = new Date((window?.from ?? anchor).slice(0, 7) + "-01T00:00:00Z");
    if (!window) cursor.setUTCMonth(cursor.getUTCMonth() - 11);
    while (Number.isFinite(cursor.getTime()) && cursor.toISOString().slice(0, 7) <= end) { months.push(cursor.toISOString().slice(0, 7)); cursor.setUTCMonth(cursor.getUTCMonth() + 1); }
  }
  const profiles = new Map(clients.map(client => [phoneKey(client.phone), client]));
  const first = new Map<string, string>();
  for (const record of allRecords.filter(hasSale)) if (record.customer) {
    const key = phoneKey(record.customer.phone), date = indiaDate(record.createdAt);
    if (!first.has(key) || date < first.get(key)!) first.set(key, date);
  }
  const revenue: ClientChartSeries[] = ["Total Revenue", "New Clients Revenue", "Existing Clients Revenue", "Walk-in Revenue"].map((label, index) => ({ label, color: ["#2196ff", "#00d79a", "#ffb324", "#ff4e79"][index], values: months.map(() => 0) }));
  const segment: ClientChartSeries[] = ["Total customer", "New customer", "Active customer", "Churn customer", "Defected customer", "Lead / No Data"].map((label, index) => ({ label, color: ["#2196ff", "#00d79a", "#ffb324", "#ff4e79", "#8063d8", "#8b96a7"][index], values: months.map(() => 0) }));
  const seen = months.map(() => new Set<string>());
  for (const record of records.filter(hasSale)) {
    const date = indiaDate(record.createdAt), month = date.slice(0, 7), index = months.indexOf(month);
    if (index < 0 || window && (date < window.from || date > window.to)) continue;
    const key = record.customer ? phoneKey(record.customer.phone) : "", value = transactionRevenue(record).gross;
    revenue[0].values[index] += value;
    revenue[!key ? 3 : first.get(key)?.startsWith(month) ? 1 : 2].values[index] += value;
    if (key && !seen[index].has(key)) {
      seen[index].add(key); segment[0].values[index]++;
      if (first.get(key)?.startsWith(month)) segment[1].values[index]++;
      const status = profiles.get(key)?.segment;
      segment[status === "active" ? 2 : status === "churn" ? 3 : status === "inactive" ? 4 : 5].values[index]++;
    }
  }
  const sourceCounts = new Map<string, number[]>();
  for (const [phone, date] of first) {
    const index = months.indexOf(date.slice(0, 7));
    if (index < 0 || window && (date < window.from || date > window.to)) continue;
    const source = profiles.get(phone)?.source?.trim() || "No Data", values = sourceCounts.get(source) ?? months.map(() => 0);
    values[index]++; sourceCounts.set(source, values);
  }
  const sources = [...sourceCounts].sort((a, b) => b[1].reduce((sum, value) => sum + value, 0) - a[1].reduce((sum, value) => sum + value, 0) || a[0].localeCompare(b[0]));
  const source: ClientChartSeries[] = sources.slice(0, 5).map(([label, values], index) => ({ label, values, color: ["#1497ff", "#00c992", "#ffb324", "#8063d8", "#ec56a9"][index] }));
  if (sources.length > 5) source.push({ label: "Other sources", color: "#8b96a7", values: months.map((_, index) => sources.slice(5).reduce((sum, row) => sum + row[1][index], 0)) });
  return { months, revenue: revenue.map(row => ({ ...row, values: row.values.map(money) })), segment: segment.filter((row, index) => index < 5 || row.values.some(Boolean)), source };
}

/** Allocate paid sales to tenders; top-ups, tips and outstanding are not sales
 * redemptions. Rounding preserves the total paid sales allocation. */
export function prepaidSalesMix(records: Transaction[]): ClientChartDatum[] {
  let prepaid = 0, paidSales = 0;
  for (const record of records) {
    const gross = transactionRevenue(record).gross;
    if (record.total <= 0 || gross <= 0) continue;
    const paid = Math.min(record.total, record.payments.reduce((sum, payment) => sum + payment.amount, 0));
    const credit = Math.min(paid, record.payments.filter(payment => payment.method === "Prepaid").reduce((sum, payment) => sum + payment.amount, 0));
    prepaid += money(gross * credit / record.total); paidSales += money(gross * paid / record.total);
  }
  return [{ label: "Prepaid Redemption", value: money(prepaid), color: "#b44ade" }, { label: "Non-Prepaid Value", value: money(paidSales - prepaid), color: "#387dff" }];
}
