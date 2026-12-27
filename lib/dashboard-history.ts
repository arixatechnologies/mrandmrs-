import type { Client } from "./workspace-data";
import { roundMoney } from "./workspace-data";

/** Imported customer lifetime totals have no transaction dates or bill breakdown. */
export function importedCustomerHistory(clients: readonly Client[]) {
  return clients.reduce((total, client) => ({
    sales: roundMoney(total.sales + (client.historicalSales ?? 0)),
    visits: total.visits + (client.historicalVisits ?? 0),
  }), { sales: 0, visits: 0 });
}
