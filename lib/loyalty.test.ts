import test from "node:test";
import assert from "node:assert/strict";
import { filterLoyaltyCustomers, filterLoyaltyHistory, loyaltyOverview } from "./loyalty";
import { rewardBalanceRows } from "./client-operational-reports";
import type { ReportEntry } from "./report-entries";
import type { Client } from "./workspace-data";

const client: Client = { id: 1, name: "QA Client", phone: "+91 9876543210", segment: "active", lastVisit: "Never" };
const entry: ReportEntry = { id: 1, kind: "Reward Points", date: "2026-12-01", reference: "POINT-1", phone: "9876543210", staffId: "", notes: "Opening credit", points: 100 };

test("Loyalty empty states are zero and clients without point history have no invented balance", () => {
  assert.deepEqual(loyaltyOverview([], []), { customers: [], history: [], summary: { customersWithPoints: 0, credited: 0, redeemed: 0, balance: 0 } });
  const view = loyaltyOverview([], [client]);
  assert.equal(view.customers.length, 1); assert.equal(view.customers[0].balance, 0);
  assert.equal(view.customers[0].lastActivity, ""); assert.equal(view.history.length, 0);
});

test("Loyalty credits/redemptions reconcile with Reward Points reports and preserve negative archived accounts", () => {
  const records: ReportEntry[] = [entry, { ...entry, id: 2, reference: "POINT-2", points: -25, date: "2026-12-02" }, { ...entry, id: 3, reference: "OLD-1", phone: "9876543219", points: -10 }, { ...entry, id: 4, kind: "Feedback", reference: "FEED-1", rating: 5, points: undefined }];
  const view = loyaltyOverview(records, [client]);
  assert.deepEqual(view.summary, { customersWithPoints: 1, credited: 100, redeemed: 35, balance: 65 });
  assert.deepEqual(view.customers.map(row => ({ phone: row.phone, name: row.name, points: row.balance })), rewardBalanceRows(records, [client]));
  assert.equal(view.customers[0].lastActivity, "2026-12-02");
  assert.equal(view.customers[1].archived, true); assert.equal(view.customers[1].balance, -10);
  assert.equal(view.history.length, 3);
});

test("Loyalty sorting and normalized phone joins do not rewrite customers or recorded history", () => {
  const records = [{ ...entry, id: 3, reference: "POINT-3", date: "2026-12-02" }, entry, { ...entry, id: 2, reference: "POINT-2", date: "2026-12-02", points: -50 }];
  const customers = [client, { ...client, id: 2, phone: "9876543211", name: "Zero customer" }];
  const original = JSON.stringify([records, customers]);
  const view = loyaltyOverview(records, customers);
  assert.deepEqual(view.history.map(row => row.id), [3, 2, 1]);
  assert.equal(view.customers.length, 2); assert.equal(view.customers[0].balance, 150);
  assert.equal(view.history[0].clientName, "QA Client");
  view.history[0].notes = "Only the view changed";
  assert.equal(JSON.stringify([records, customers]), original);
});

test("Loyalty search and balance/activity filters combine without mutating records", () => {
  const view = loyaltyOverview([entry, { ...entry, id: 2, reference: "REDEEM-2", notes: "Historic visit", points: -100 }, { ...entry, id: 3, phone: "9876543219", reference: "OLD", points: -5 }], [client]);
  assert.equal(filterLoyaltyCustomers(view.customers, " qa ", "zero").length, 1);
  assert.equal(filterLoyaltyCustomers(view.customers, "3219", "negative").length, 1);
  assert.equal(filterLoyaltyCustomers(view.customers, "", "positive").length, 0);
  assert.equal(filterLoyaltyHistory(view.history, "redeem-2", "redemption").length, 1);
  assert.equal(filterLoyaltyHistory(view.history, "historic", "credit").length, 0);
  assert.equal(filterLoyaltyHistory(view.history, "QA CLIENT", "credit").length, 1);
  assert.equal(view.customers.length, 2); assert.equal(view.history.length, 3);
});
