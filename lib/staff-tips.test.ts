import assert from "node:assert/strict";
import { test } from "node:test";
import { overallTip, validateStaffTips, type StaffTip } from "./staff-tips";
import { createTransaction, applyTransactionPayment, type TransactionInput } from "./transactions";
import { staffAssignment } from "./staff-allocation";
import { staffPerformance } from "./staff-performance";
import { defaultPosSettings } from "./operational-settings";
import { validateCheckoutPolicy } from "./operational-policies";
import { validateSnapshot } from "./workspace-snapshot";
import { getCheckoutDraft, saveCheckoutDraft } from "./checkout-drafts";
import { receiptDocument, receiptTotals } from "./invoice-receipts";

const people = [{ id: 1, name: "One", mobile: "", email: "", active: true }, { id: 2, name: "Two", mobile: "", email: "", active: true }, { id: 3, name: "Three", mobile: "", email: "", active: true }];
const personal: StaffTip[] = [{ staffId: 1, staffName: "One", amount: 10.1 }, { staffId: 2, staffName: "Two", amount: 20.2 }];
const input: TransactionInput = { idempotencyKey: "staff-tips-test", route: "/sales/quick-sale", checkoutType: "service", customer: { name: "QA", phone: "9876543210" }, lines: [{ id: "service-1", name: "Haircut", category: "Service", duration: "30 mins", price: 100, original: 100, quantity: 1, ...staffAssignment([{ staffId: 1, staffName: "One", percentage: 50 }, { staffId: 2, staffName: "Two", percentage: 50 }]) }], subtotal: 100, discount: 0, tips: 35.3, staffTips: personal, charges: 0, tax: 0, total: 135.3, paid: 100, method: "Cash", note: "", staff: "One" };
const sale = (patch: Partial<TransactionInput> = {}) => createTransaction({ ...input, ...patch }, 1, new Date("2026-12-27T06:00:00Z"));

test("overall and personal tips are combined once and remain cent-exact", () => {
  validateStaffTips(35.3, personal);
  assert.equal(overallTip(35.3, personal), 5);
  assert.equal(overallTip(.3, [{ ...personal[0], amount: .1 }, { ...personal[1], amount: .2 }]), 0);
  assert.equal(sale().total, 135.3);
  assert.equal(sale().outstanding, 35.3);
  assert.deepEqual(sale().staffTips, personal);
  assert.throws(() => sale({ total: 165.6 }), /does not match/);
});

test("invalid or duplicate staff tips and over-allocation are rejected", () => {
  for (const amount of [-1, 0, NaN, Infinity, .001, Number.MAX_SAFE_INTEGER]) assert.throws(() => validateStaffTips(35.3, [{ ...personal[0], amount }]));
  for (const staffId of [0, -1, 1.5, NaN]) assert.throws(() => validateStaffTips(35.3, [{ ...personal[0], staffId }]));
  for (const staffName of ["", "  ", "x".repeat(201)]) assert.throws(() => validateStaffTips(35.3, [{ ...personal[0], staffName }]));
  assert.throws(() => validateStaffTips(35.3, [personal[0], personal[0]]));
  assert.throws(() => validateStaffTips(30.29, personal), /cannot exceed/);
  assert.throws(() => validateStaffTips(.001, []));
  assert.throws(() => validateStaffTips(10, null as unknown as StaffTip[]));
  assert.throws(() => sale({ staffTips: [{ ...personal[0], amount: 99 }] }));
});

test("new personal tips require an active matching staff identity; history still loads", () => {
  validateCheckoutPolicy(input, [defaultPosSettings], people, "2026-12-27");
  assert.throws(() => validateCheckoutPolicy(input, [], people.filter(item => item.id !== 2)), /active staff/);
  assert.throws(() => validateCheckoutPolicy(input, [], people.map(item => item.id === 2 ? { ...item, active: false } : item)), /active staff/);
  assert.throws(() => validateCheckoutPolicy({ ...input, staffTips: [{ ...personal[0], staffName: "Wrong" }] }, [], people), /active staff/);
  validateSnapshot({ "arixa-checkout-transactions": [sale()] });
});

test("staff performance credits personal amounts exactly, independent of work percentages", () => {
  const record = sale(), before = structuredClone(record);
  const rows = staffPerformance([record], defaultPosSettings);
  assert.deepEqual(rows.map(row => [row.name, row.revenue, row.tips]), [["One", 50, 10.1], ["Two", 50, 20.2]]);
  assert.equal(Math.round(rows.reduce((sum, row) => sum + row.tips, 0) * 100) / 100, 30.3);
  assert.deepEqual(record, before);
  const unassigned = staffPerformance([sale({ staffTips: [] })], defaultPosSettings);
  assert.deepEqual(unassigned.map(row => row.tips), [0, 0]);
});

test("a tip-only staff member appears without invented revenue, visits or invoices", () => {
  const rows = staffPerformance([sale({ staffTips: [{ staffId: 3, staffName: "Three", amount: 30 }] })], defaultPosSettings);
  const row = rows.find(item => item.name === "Three")!;
  assert.deepEqual([row.revenue, row.tips, row.clients, row.services, row.invoices, row.avg], [0, 30, 0, 0, 0, 0]);
});

test("legacy invoices keep their original staff tip attribution", () => {
  const record = sale({ staffTips: undefined });
  assert.deepEqual(staffPerformance([record], defaultPosSettings).map(row => row.tips), [35.3, 0]);
  validateSnapshot({ "arixa-checkout-transactions": [record] });
});

test("recipient amounts are immutable but partial payment can be completed safely", () => {
  const record = sale(), snapshot = { "arixa-checkout-transactions": [record] };
  for (const staffTips of [[], undefined, [{ ...personal[0], amount: 11 }, personal[1]], [{ ...personal[0], staffName: "Changed" }, personal[1]]]) assert.throws(() => validateSnapshot({ "arixa-checkout-transactions": [{ ...record, staffTips }] }, snapshot), /Finalised/);
  const paid = applyTransactionPayment(record, { method: "UPI", paid: 35.3 });
  assert.deepEqual(paid.staffTips, personal);
  validateSnapshot({ "arixa-checkout-transactions": [paid] }, snapshot, false);
  assert.equal(paid.paymentStatus, "Paid");
  const receipt = receiptDocument(paid, {}, "QA Salon");
  assert.equal(receipt.total, 135.3);
  assert.deepEqual(receiptTotals(receipt).filter(([label]) => label === "Tips"), [["Tips", 35.3]]);
});

test("draft saving and restoring retains personal tips, and clearing removes allocations", () => {
  const values = new Map<string, string>(), previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { configurable: true, value: { localStorage: { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) }, dispatchEvent: () => true } });
  try {
    const draft = saveCheckoutDraft(input);
    assert.deepEqual(getCheckoutDraft(draft.id)?.staffTips, personal);
    assert.equal(overallTip(getCheckoutDraft(draft.id)!.tips, getCheckoutDraft(draft.id)!.staffTips), 5);
    validateSnapshot({ "arixa-checkout-drafts": [getCheckoutDraft(draft.id)] });
    assert.throws(() => saveCheckoutDraft({ ...input, tips: 1 }, draft.id), /cannot exceed/);
    const cleared = saveCheckoutDraft({ ...input, tips: 0, staffTips: [], total: 100 }, draft.id);
    assert.deepEqual(getCheckoutDraft(cleared.id)?.staffTips, []);
    assert.equal(getCheckoutDraft(cleared.id)?.tips, 0);
  } finally { if (previous) Object.defineProperty(globalThis, "window", previous); else Reflect.deleteProperty(globalThis, "window"); }
});
