import assert from "node:assert/strict";
import { test } from "node:test";
import { clientLastVisitLabel, clientListRows, clientMobileLabel, filterClientList } from "./client-list";
import { createTransaction, type TransactionInput } from "./transactions";
import type { Client } from "./workspace-data";
import { upcomingClientWishes } from "./client-wishes";

const clients: Client[] = [{ id: 1, name: "Zeta", phone: "9876543210", email: "zeta@example.invalid", segment: "active", lastVisit: "Never" }, { id: 2, name: "Alpha", phone: "9876543211", segment: "inactive", lastVisit: "2025-08-04" }, { id: 3, name: "No visits", phone: "9876543212", segment: "churn", lastVisit: "Never" }];
const input: TransactionInput = { idempotencyKey: "sale", route: "/catalogue/services", checkoutType: "service", customer: { name: "Previous saved name", phone: "+91 9876543210" }, lines: [{ id: "service-1", name: "Service", category: "Service", duration: "30 mins", price: 100, original: 100, quantity: 1 }], subtotal: 100, discount: 10, tax: 9, tips: 5, charges: 0, note: "", total: 104, method: "Cash", paid: 104 };
test("client table calculates real sales, visits, India dates and wallet balances without altering clients", () => {
  const snapshot = structuredClone(clients);
  const sale = createTransaction(input, 1, new Date("2026-11-30T21:00:00Z"));
  const prepaid = createTransaction({ ...input, idempotencyKey: "topup", lines: [{ ...input.lines[0], id: "prepaid-1", category: "Prepaid", prepaid: { date: "2026-12-02", amount: 100, bonus: 10, credit: 110, description: "", source: "Add Prepaid" } }], discount: 0, tax: 0, tips: 0, total: 100, paid: 100 }, 2, new Date("2026-12-02T10:00:00Z"));
  const redemption = createTransaction({ ...input, idempotencyKey: "redeem", method: "Prepaid" }, 3, new Date("2026-12-01T10:00:00Z"));
  const rows = clientListRows(clients, [sale, prepaid, redemption]);
  assert.equal(rows[0].totalSales, 198); assert.equal(rows[0].totalVisits, 2); assert.equal(rows[0].lastVisit, "2026-12-01"); assert.equal(rows[0].prepaidCredit, 6);
  assert.equal(rows[1].totalSales, 0); assert.equal(rows[1].totalVisits, 0); assert.equal(rows[1].lastVisit, "2025-08-04");
  assert.deepEqual(clients, snapshot);
  const free = createTransaction({ ...input, idempotencyKey: "free", lines: [{ ...input.lines[0], price: 0 }], discount: 0, tax: 0, tips: 0, subtotal: 0, total: 0, paid: 0 }, 4);
  assert.equal(clientListRows(clients, [free])[0].totalVisits, 1);
});
test("client filtering combines segment, search and inclusive dates; sorts do not mutate stored order", () => {
  const rows = clientListRows(clients, [createTransaction(input, 1, new Date("2026-12-01T10:00:00Z"))]);
  const all = { segment: "all", query: "", advanced: "all", from: "", to: "" };
  assert.deepEqual(filterClientList(rows, all, { key: "name", direction: "asc" }).map(row => row.id), [2, 3, 1]);
  assert.deepEqual(filterClientList(rows, all, { key: "totalSales", direction: "desc" }).map(row => row.id), [1, 2, 3]);
  assert.equal(filterClientList(rows, { ...all, query: "ZETA@" }, null)[0].id, 1);
  assert.equal(filterClientList(rows, { ...all, query: "98765 43211" }, null)[0].id, 2);
  assert.deepEqual(filterClientList(rows, { ...all, from: "2026-12-01", to: "2026-12-01" }, null).map(row => row.id), [1]);
  assert.equal(filterClientList(rows, { ...all, segment: "inactive", advanced: "active" }, null).length, 0);
  assert.deepEqual(rows.map(row => row.id), [1, 2, 3]);
});
test("client display formatting preserves saved names/data and never invents a visit date", () => {
  assert.equal(clientLastVisitLabel("2025-08-04"), "04 Aug 2025"); assert.equal(clientLastVisitLabel("Never"), "Never");
  assert.equal(clientLastVisitLabel("Not available"), "Not available");
  assert.equal(clientMobileLabel("09876543210"), "+91 9876543210"); assert.equal(clientMobileLabel("+91 98765 43210"), "+91 9876543210");
});
test("Upcoming wishes separate birthday/anniversary and preserve client records",()=>{
  const people:Client[]=[{...clients[0],birthday:"2000-12-08",anniversary:"2018-12-09"},{...clients[1],birthday:"1999-12-09",anniversary:"2010-12-08"}],before=structuredClone(people);
  assert.deepEqual(upcomingClientWishes(people,"2026-12-08","birthday","today").map(row=>[row.client.id,row.date]),[[1,"2026-12-08"]]);
  assert.deepEqual(upcomingClientWishes(people,"2026-12-08","anniversary","today").map(row=>row.client.id),[2]);
  assert.deepEqual(upcomingClientWishes(people,"2026-12-08","birthday","tomorrow").map(row=>[row.client.id,row.date]),[[2,"2026-12-09"]]);assert.deepEqual(people,before);
});
test("Upcoming wish durations span year-end and respect exact end dates",()=>{
  const people:Client[]=[{...clients[0],birthday:"2000-01-03"},{...clients[1],birthday:"2000-01-04"},{...clients[2],birthday:"2000-01-26"}];
  assert.deepEqual(upcomingClientWishes(people,"2026-12-28","birthday","7").map(row=>row.date),["2027-01-03"]);
  assert.equal(upcomingClientWishes(people,"2026-12-28","birthday","30").length,3);assert.equal(upcomingClientWishes(people,"2026-12-15","birthday","month").length,0);
  assert.equal(upcomingClientWishes([{...clients[0],birthday:"2000-12-31"}],"2026-12-15","birthday","month")[0].date,"2026-12-31");
});
test("Upcoming wishes handle leap days and omit missing, invalid and not-yet-born dates",()=>{
  const people=[{...clients[0],birthday:"2000-02-29"},{...clients[1],birthday:"2000-02-30"},{...clients[2],birthday:"2030-03-01"}];
  assert.equal(upcomingClientWishes(people,"2027-02-28","birthday","7").length,0);assert.equal(upcomingClientWishes(people,"2028-02-28","birthday","7")[0].date,"2028-02-29");
  assert.equal(upcomingClientWishes(clients,"2026-12-08","birthday","30").length,0);assert.throws(()=>upcomingClientWishes(clients,"2026-02-30","birthday","today"),/valid current date/);
  assert.throws(()=>upcomingClientWishes(clients,"2026-12-08","birthday","invalid" as never),/duration/);
});
