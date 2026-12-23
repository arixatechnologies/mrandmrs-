import type { ReportEntry } from "./report-entries";
import { phoneKey, type Client } from "./workspace-data";

export type LoyaltyBalance = {
  phone: string; name: string; archived: boolean;
  credited: number; redeemed: number; balance: number; lastActivity: string;
};
export type LoyaltyActivity = ReportEntry & { clientName: string; archived: boolean };

/** Read-only recorded points, never inferred from spending or prepaid credit. */
export function loyaltyOverview(entries: readonly ReportEntry[], clients: readonly Client[]) {
  const byPhone = new Map(clients.map(client => [phoneKey(client.phone), client]));
  const balances = new Map<string, LoyaltyBalance>();
  for (const [phone, client] of byPhone) balances.set(phone, {
    phone, name: client.name, archived: false, credited: 0, redeemed: 0, balance: 0, lastActivity: "",
  });
  const history: LoyaltyActivity[] = [];
  for (const entry of entries) {
    if (entry.kind !== "Reward Points") continue;
    const phone = phoneKey(entry.phone), client = byPhone.get(phone), points = entry.points ?? 0;
    const row = balances.get(phone) ?? {
      phone, name: "Archived client", archived: true, credited: 0, redeemed: 0, balance: 0, lastActivity: "",
    };
    if (points > 0) row.credited += points;
    else row.redeemed -= points;
    row.balance += points;
    if (entry.date > row.lastActivity) row.lastActivity = entry.date;
    balances.set(phone, row);
    history.push({ ...entry, clientName: client?.name ?? "Archived client", archived: !client });
  }
  const customers = [...balances.values()].sort((a, b) => b.balance - a.balance || a.name.localeCompare(b.name) || a.phone.localeCompare(b.phone));
  history.sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  return {
    customers, history,
    summary: {
      customersWithPoints: customers.filter(row => row.balance > 0).length,
      credited: customers.reduce((total, row) => total + row.credited, 0),
      redeemed: customers.reduce((total, row) => total + row.redeemed, 0),
      balance: customers.reduce((total, row) => total + row.balance, 0),
    },
  };
}

export type LoyaltyBalanceFilter = "all" | "positive" | "zero" | "negative";
export type LoyaltyActivityFilter = "all" | "credit" | "redemption";
const matches = (query: string, values: string[]) => values.join(" ").toLowerCase().includes(query.trim().toLowerCase());
export function filterLoyaltyCustomers(rows: readonly LoyaltyBalance[], query: string, filter: LoyaltyBalanceFilter) {
  return rows.filter(row => matches(query, [row.name, row.phone]) &&
    (filter === "all" || filter === "positive" && row.balance > 0 || filter === "zero" && row.balance === 0 || filter === "negative" && row.balance < 0));
}
export function filterLoyaltyHistory(rows: readonly LoyaltyActivity[], query: string, filter: LoyaltyActivityFilter) {
  return rows.filter(row => matches(query, [row.clientName, row.phone, row.reference, row.notes]) &&
    (filter === "all" || filter === "credit" && (row.points ?? 0) > 0 || filter === "redemption" && (row.points ?? 0) < 0));
}
