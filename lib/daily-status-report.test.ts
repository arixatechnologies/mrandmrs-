import assert from "node:assert/strict";
import { test } from "node:test";
import { dailyStatusReport } from "./daily-status-report";
import { applyTransactionPayment, createTransaction, type TransactionInput } from "./transactions";

const staff = [{ id: 1, name: "Staff One", mobile: "", email: "", active: true }, { id: 2, name: "Staff Two", mobile: "", email: "", active: true }];
const input: TransactionInput = { idempotencyKey: "dsr", route: "/sales/quick-sale", checkoutType: "sale", customer: { name: "Client", phone: "9876543210" }, lines: [{ id: "service-1", name: "Service", price: 100, original: 100, quantity: 1, category: "Service", duration: "15 mins" }], subtotal: 100, discount: 0, tips: 0, charges: 0, note: "", tax: 0, total: 100, paid: 100, method: "Cash", staff: "Staff One" };
const sale = (id: string, date: string, changes: Partial<TransactionInput> = {}) => createTransaction({ ...input, idempotencyKey: id, ...changes }, 1, new Date(date + "T10:00:00+05:30"));

test("DSR uses the selected India date, last seven days, month-to-date and actual customer cohorts", () => {
  const records = [sale("old", "2026-11-30"), sale("today", "2026-12-01"), sale("new", "2026-12-01", { customer: { name: "New Client", phone: "9876543211" } }), sale("walk", "2026-12-01", { customer: null }), sale("future", "2026-12-02")];
  const report = dailyStatusReport(records, "2026-12-01", staff);
  assert.deepEqual(report.today, { bills: 3, total: 300, average: 100, net: 300 });
  assert.deepEqual(report.customers, { total: 3, newClients: 1, returning: 1, walkIns: 1 });
  assert.deepEqual(report.month, report.today);
  assert.equal(report.weekFrom, "2026-11-25");
  assert.equal(report.weekStaff[0].total, 400);
  assert.equal(dailyStatusReport([], "2026-12-01", staff).today.average, 0);
});

test("DSR splits line-assigned staff, discounts, retail and custom without attributing all sales to invoice staff", () => {
  const record = sale("mixed", "2026-12-01", { lines: [
    { ...input.lines[0], staffName: "Staff One", staffId: 1 },
    { ...input.lines[0], id: "product-1", category: "Product", staffName: "Staff Two", staffId: 2, price: 200, original: 200 },
    { ...input.lines[0], id: "custom-1", price: 50, original: 50 },
  ], subtotal: 350, discount: 35, tips: 20, charges: 10, tax: 5, total: 350, paid: 350 });
  const report = dailyStatusReport([record], "2026-12-01", staff);
  assert.equal(report.today.total, 330);
  assert.equal(report.today.net, 325);
  assert.equal(report.items.reduce((sum, row) => sum + row.value, 0), 315);
  const one = report.todayStaff.find(row => row.name === "Staff One")!, two = report.todayStaff.find(row => row.name === "Staff Two")!;
  assert.equal(one.service, 90); assert.equal(one.custom, 45); assert.equal(one.total, 135); assert.equal(two.retail, 180);
  assert.equal(one.customers.total, 1); assert.equal(two.customers.total, 1);
  assert.equal(report.payments[1].value, 330);
});

test("DSR excludes credit-only receipts and separates payment dates from billed sales", () => {
  const credit = sale("credit", "2026-12-01", { lines: [{ ...input.lines[0], id: "gift-card-1", category: "Gift Card" }] });
  const prior = sale("partial", "2026-11-30", { paid: 0 });
  const paidToday = applyTransactionPayment(prior, { method: "UPI", paid: 100 }, new Date("2026-12-01T10:00:00+05:30"));
  const prepaidSale = sale("redeemed", "2026-12-01", { method: "Prepaid" });
  const report = dailyStatusReport([credit, paidToday, prepaidSale], "2026-12-01", staff);
  assert.equal(report.today.bills, 1); assert.equal(report.today.total, 100);
  assert.deepEqual(report.payments, [{ label: "Digital", value: 100 }, { label: "Cash", value: 0 }, { label: "Prepaid redemption", value: 100 }]);
});
