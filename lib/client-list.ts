import { indiaDate, type Transaction } from "./transactions";
import { phoneKey, roundMoney, type Client } from "./workspace-data";
import { transactionRevenue } from "./workspace-selectors";

export type ClientListRow = Client & { totalSales: number; totalVisits: number; prepaidCredit: number };
export type ClientSort = { key: "name" | "totalSales" | "totalVisits"; direction: "asc" | "desc" };
export function clientListRows(clients: readonly Client[], transactions: Transaction[]): ClientListRow[] {
  const sales = new Map<string, { total: number; visits: number; lastVisit: string }>();
  const balances = new Map<string, number>();
  for (const record of transactions) {
    if (!record.customer) continue;
    const key = phoneKey(record.customer.phone), day = indiaDate(record.createdAt);
    const credit = record.paymentStatus === "Paid" ? record.lines.reduce((sum, line) => sum + (line.prepaid?.credit ?? 0) * line.quantity, 0) : 0;
    balances.set(key, (balances.get(key) ?? 0) + credit - record.payments.filter(payment => payment.method === "Prepaid").reduce((sum, payment) => sum + payment.amount, 0));
    if (!record.lines.some(line => !line.prepaid && !line.giftCard && !["gift-cards", "Gift Card"].includes(line.category))) continue;
    const summary = sales.get(key) ?? { total: 0, visits: 0, lastVisit: "" };
    summary.total += transactionRevenue(record).gross; summary.visits++;
    if (day > summary.lastVisit) summary.lastVisit = day;
    sales.set(key, summary);
  }
  return clients.map(client => {
    const summary = sales.get(phoneKey(client.phone));
    const lastVisit = [client.lastVisit, summary?.lastVisit].filter((date): date is string => !!date && /^\d{4}-\d{2}-\d{2}$/.test(date)).sort().at(-1) ?? client.lastVisit;
    return { ...client, totalSales: roundMoney((client.historicalSales ?? 0) + (summary?.total ?? 0)), totalVisits: (client.historicalVisits ?? 0) + (summary?.visits ?? 0), lastVisit, prepaidCredit: roundMoney(balances.get(phoneKey(client.phone)) ?? 0) };
  });
}
export function filterClientList(rows: ClientListRow[], filters: { segment: string; query: string; advanced: string; from: string; to: string }, sort: ClientSort | null) {
  const needle = filters.query.trim().toLowerCase(), digits = needle.replace(/\D/g, "");
  const result = rows.filter(client => (filters.segment === "all" || client.segment === filters.segment)
    && (filters.advanced === "all" || client.segment === filters.advanced)
    && ((!needle || `${client.name} ${client.email ?? ""} ${client.phone}`.toLowerCase().includes(needle)) || digits.length >= 3 && !/[a-z]/i.test(needle) && phoneKey(client.phone).includes(digits))
    && (!filters.from || /^\d{4}-\d{2}-\d{2}$/.test(client.lastVisit) && client.lastVisit >= filters.from)
    && (!filters.to || /^\d{4}-\d{2}-\d{2}$/.test(client.lastVisit) && client.lastVisit <= filters.to));
  return sort ? result.sort((a, b) => {
    const comparison = sort.key === "name" ? a.name.localeCompare(b.name, "en", { sensitivity: "base", numeric: true }) : a[sort.key] - b[sort.key];
    return comparison * (sort.direction === "asc" ? 1 : -1) || a.id - b.id;
  }) : result;
}
export function clientLastVisitLabel(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date + "T00:00:00Z"))) return date || "Never";
  return new Date(date + "T00:00:00Z").toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}
export function clientMobileLabel(phone: string) { const key = phoneKey(phone); return /^\d{10}$/.test(key) ? `+91 ${key}` : phone; }
