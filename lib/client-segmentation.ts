import type { Client } from "./workspace-data";
import type { Transaction } from "./transactions";
import { clientSettings, type OperationalSetting } from "./operational-settings";
import { indiaDate } from "./transactions";
const dayNumber = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date + "T00:00:00Z")) ? Date.parse(date + "T00:00:00Z") / 86400000 : NaN;
/** Derived grouping never rewrites manually saved client data or invoice history. */
export function segmentedClients(clients: Client[], transactions: Transaction[], rows: OperationalSetting[], today: string): Client[] {
  clients = clients.filter(client => client.archived !== true);
  if (!rows.some(row => row.id === "clients") || !Number.isFinite(dayNumber(today))) return clients;
  const settings = clientSettings(rows), activeDays = settings.customize ? settings.activeDays : 60, churnDays = settings.customize ? settings.churnDays : 90, minimum = settings.customize ? settings.visits : 1;
  const normalize = (value: string) => value.replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");
  return clients.map(client => {
    if (client.segment === "lead") return client;
    const visits = transactions.filter(record => record.customer && normalize(record.customer.phone) === normalize(client.phone) && record.lines.some(line => !line.prepaid && !line.giftCard && !["gift-cards", "Gift Card"].includes(line.category))).map(record => indiaDate(record.createdAt)).filter(date => date <= today);
    const last = [...visits, client.lastVisit].filter(date => Number.isFinite(dayNumber(date)) && date <= today).sort().at(-1);
    if (!last) return client;
    const days = dayNumber(today) - dayNumber(last), recentVisits = visits.filter(date => dayNumber(today) - dayNumber(date) <= activeDays).length;
    const segment = days <= activeDays && Math.max(recentVisits, 1) >= minimum ? "active" : days <= churnDays ? "churn" : "inactive";
    return { ...client, segment };
  });
}
