import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultClientSettings, defaultExpenseSettings, defaultPosSettings, invoiceRounding, checkoutTaxRate, configuredSources, validateOperationalSettings, type OperationalSetting } from "./operational-settings";
import { validateCheckoutPolicy, validateExpensePolicy, validateSettingsPolicies } from "./operational-policies";
import { segmentedClients } from "./client-segmentation";
import { createTransaction, type TransactionInput } from "./transactions";
import { staffPerformance } from "./staff-performance";
import { validateSnapshot } from "./workspace-snapshot";
import { checkoutProjection, mergeCheckoutChanges } from "./staff-access";
import { validateCollection, type Client } from "./workspace-data";
import { validatePrepaid } from "./prepaid";
import { transactionRevenue } from "./workspace-selectors";
import { sessionIdleDeadline } from "./session-timeout";
import { assignOnlineResource, resourceSlots, validateResourceBooking } from "./resource-booking";
import { resourceSettings, rewardsSettings, codeSettings, type ResourceSettings } from "./operational-settings";
import type { Appointment } from "./workspace-data";

const resourceConfig: ResourceSettings = { id: "resources", enabled: true, required: true, resources: [{ id: "chair-a", name: "Chair A", type: "Chair", active: true }, { id: "room-a", name: "Room A", type: "Room", active: true }] };
const resourceAppointment: Appointment = { id: 1, date: "2026-12-04", time: "09:00", staffId: "1", client: "QA", service: "Cut, Wash", duration: 60, status: "Booked", items: [{ id: "cut", name: "Cut", duration: 30, resourceId: "chair-a" }, { id: "wash", name: "Wash", duration: 30, resourceId: "room-a" }] };

test("reference code/resource/reward defaults are empty and disabled, and private settings remain owner-only", () => {
  assert.equal(resourceSettings([]).enabled, false); assert.equal(rewardsSettings([]).enabled, false); assert.deepEqual(codeSettings([]).codes, []);
  const rows = [resourceConfig, { id: "rewards", enabled: true }, { id: "codes", codes: [{ id: "qa", code: "001234", type: "SAC", description: "QA manual code", updatedAt: "2026-12-04T00:00:00Z" }] }];
  validateOperationalSettings(rows); assert.deepEqual(checkoutProjection({ "arixa-data:operationalSettings": rows })["arixa-data:operationalSettings"], []);
  for (const patch of [{ enabled: "true" }, { resources: [...resourceConfig.resources, resourceConfig.resources[0]] }, { resources: [{ ...resourceConfig.resources[0], name: "" }] }, { resources: [{ ...resourceConfig.resources[0], type: "Unknown" }] }, { resources: resourceConfig.resources.map(item => ({ ...item, active: false })) }]) assert.throws(() => validateOperationalSettings([{ ...resourceConfig, ...patch }]));
  for (const code of ["abc", "1", "123456789", " 1234"]) assert.throws(() => validateOperationalSettings([{ id: "codes", codes: [{ id: "qa", code, type: "SAC", description: "", updatedAt: "2026-12-04T00:00:00Z" }] }]));
  const code = { id: "qa", code: "001234", type: "SAC", description: "", updatedAt: "2026-12-04T00:00:00Z" };
  assert.throws(() => validateOperationalSettings([{ id: "codes", codes: [code, { ...code, id: "qa2" }] }]));
  assert.throws(() => validateOperationalSettings([{ id: "codes", codes: [{ ...code, type: "wrong" }] }]));
});

test("resource conflicts use service offsets, including different staff and adjacent slots", () => {
  assert.deepEqual(resourceSlots(resourceAppointment), [{ resourceId: "chair-a", start: 540, end: 570 }, { resourceId: "room-a", start: 570, end: 600 }]);
  const other = { ...resourceAppointment, id: 2, staffId: "2", time: "09:15" };
  assert.throws(() => validateResourceBooking(other, [resourceAppointment], resourceConfig), /already booked/);
  validateResourceBooking({ ...other, time: "10:00" }, [resourceAppointment], resourceConfig);
  validateResourceBooking({ ...other, status: "Cancelled" }, [resourceAppointment], resourceConfig);
  validateResourceBooking(other, [{ ...resourceAppointment, status: "No show" }], resourceConfig);
  assert.throws(() => validateResourceBooking({ ...other, items: other.items?.map(item => ({ ...item, resourceId: undefined })) }, [], resourceConfig), /every appointment service/);
  assert.throws(() => validateResourceBooking(other, [], { ...resourceConfig, resources: [] }), /active resource/);
});

test("disabled/required resource changes do not invalidate history, but rescheduling enforces them", () => {
  const historical = { ...resourceAppointment, items: resourceAppointment.items?.map(item => ({ ...item, resourceId: undefined })) };
  validateResourceBooking(historical, [historical], resourceConfig, historical);
  validateResourceBooking(historical, [], { ...resourceConfig, enabled: false });
  assert.throws(() => validateResourceBooking({ ...historical, time: "10:00" }, [], resourceConfig, historical), /every appointment service/);
  const previous = { "arixa-data:operationalSettings": [], "arixa-data:appointments": [historical] };
  validateSnapshot({ ...previous, "arixa-data:operationalSettings": [resourceConfig] }, previous);
  assert.throws(() => validateSnapshot({ ...previous, "arixa-data:operationalSettings": [resourceConfig], "arixa-data:appointments": [{ ...historical, time: "10:00" }] }, previous));
});

test("public booking assigns an available resource, never overlapping another booking or exposing private data", () => {
  const candidate = { ...resourceAppointment, id: 0, staffId: "2", items: [resourceAppointment.items![0]], duration: 30, service: "Cut" };
  const assigned = assignOnlineResource(candidate, [resourceAppointment], resourceConfig); assert.equal(assigned.items![0].resourceId, "room-a");
  assert.throws(() => assignOnlineResource(candidate, [resourceAppointment, { ...resourceAppointment, id: 3, items: resourceAppointment.items?.map(item => ({ ...item, resourceId: "room-a" })) }], resourceConfig), /No resource/);
  assert.equal(assignOnlineResource(candidate, [], { ...resourceConfig, required: false }), candidate);
});

test("denominations and idle timeout reject invalid and duplicate business settings", () => {
  validateOperationalSettings([{ id: "cashRegistry", denominations: [1, 2, 5.5, 100, 500] }, { id: "security", idleMinutes: 15 }, defaultPosSettings, defaultClientSettings, defaultExpenseSettings]);
  for (const denominations of [[0], [-1], [NaN], [Infinity], [1.001], [1_000_001], [100, 100], ["500"]]) assert.throws(() => validateOperationalSettings([{ id: "cashRegistry", denominations }]));
  for (const idleMinutes of [0, 1, -15, 16, 1000, "15", null]) assert.throws(() => validateOperationalSettings([{ id: "security", idleMinutes }]));
  assert.throws(() => validateOperationalSettings([{ id: "security", idleMinutes: 15, disabled: true }]));
  assert.throws(() => validateOperationalSettings([{ id: "cashRegistry", denominations: [] }, { id: "cashRegistry", denominations: [] }]));
});

test("idle deadline is based on last foreground activity and never extends absolute expiry", () => {
  const activity = new Date("2026-12-03T08:00:00Z"), expiry = new Date("2026-12-03T16:00:00Z");
  assert.equal(sessionIdleDeadline(activity, expiry, 15).toISOString(), "2026-12-03T08:15:00.000Z");
  assert.equal(sessionIdleDeadline(new Date("2026-12-03T15:55:00Z"), expiry, 15).getTime(), expiry.getTime());
  assert.equal(sessionIdleDeadline(activity, expiry, 480).getTime(), expiry.getTime());
});

test("cash and security configuration stay owner-only in the staff payload", () => {
  const configuration = [{ id: "security", idleMinutes: 15 }, { id: "cashRegistry", denominations: [100, 500] }, defaultPosSettings];
  const data = { "arixa-data:operationalSettings": configuration };
  validateSnapshot(data);
  assert.deepEqual(checkoutProjection(data)["arixa-data:operationalSettings"], [defaultPosSettings]);
});

const input: TransactionInput = { idempotencyKey: "policy-invoice", route: "/catalogue/services", checkoutType: "service", customer: { name: "QA", phone: "9876543210" }, lines: [{ id: "service-1", name: "QA service", category: "Service", duration: "30 mins", price: 100.4, original: 100.4, quantity: 1, staffId: 1, staffName: "QA Staff" }], subtotal: 100.4, tax: 0, tips: 0, charges: 0, discount: 0, total: 100.4, paid: 100.4, method: "Cash", note: "", saleDate: "2026-12-03" };
const staff = [{ id: 1, name: "QA Staff", mobile: "", email: "", active: true }];

test("settings validate unique categories/channels, thresholds, defaults and enabled cashier choices", () => {
  validateCollection("operationalSettings", [defaultExpenseSettings, defaultClientSettings, defaultPosSettings]);
  for (const patch of [{ methods: [] }, { defaultMethod: "Prepaid" }, { cashierEnabled: true }, { gstRegistered: true }, { revenue: { ...defaultPosSettings.revenue, service: false } }, { secret: "unsupported" }]) assert.throws(() => validateOperationalSettings([{ ...defaultPosSettings, ...patch }]));
  for (const method of ["custom:Prepaid", "custom:Rewards", "custom:Gift Card", "custom:Cash", "custom:Digital"]) assert.throws(()=>validateOperationalSettings([{...defaultPosSettings,methods:["Cash",method]}]));
  for (const patch of [{ visits: 0 }, { activeDays: 0 }, { churnDays: 60 }, { customize: "yes" }, { clientChannels: [defaultClientSettings.clientChannels[0], defaultClientSettings.clientChannels[0]] }]) assert.throws(() => validateOperationalSettings([{ ...defaultClientSettings, ...patch }]));
  assert.throws(() => validateOperationalSettings([{ ...defaultExpenseSettings, categories: [...defaultExpenseSettings.categories, { id: "duplicate", name: "daily expenses", types: [] }] }]));
  validateOperationalSettings([{ ...defaultPosSettings, gstRegistered: true, gstNumber: "22AAAAA0000A1Z5", cashierEnabled: true, cashierIds: [1], methods: ["custom:QA wallet"], defaultMethod: "custom:QA wallet" }]);
});

test("round-off totals, custom manual methods and invoice metadata are cent-exact and immutable", () => {
  const config = { ...defaultPosSettings, roundOff: true };
  assert.equal(invoiceRounding(100.4, config), -.4); assert.equal(invoiceRounding(100.5, config), .5); assert.equal(checkoutTaxRate(18, { ...config, gstRegistered: false }), 0); assert.equal(checkoutTaxRate(18, config), 18);
  const sale = createTransaction({ ...input, total: 100, paid: 100, roundOff: -.4, invoiceFooter: ["QA terms", "Thank you"], cashierId: 1, cashierName: "QA Staff", method: "custom:QA wallet" }, 1, new Date("2026-12-03T08:00:00Z"));
  assert.equal(sale.total, 100); assert.equal(sale.outstanding, 0);
  assert.throws(() => createTransaction({ ...input, roundOff: .1, total: 100.5 }, 1));
  const snapshot = { "arixa-checkout-transactions": [sale] };
  validateSnapshot(snapshot);
  for (const patch of [{ invoiceFooter: ["tampered"] }, { cashierName: "Changed" }, { roundOff: 0 }]) assert.throws(() => validateSnapshot({ "arixa-checkout-transactions": [{ ...sale, ...patch }] }, snapshot));
});

test("checkout settings enforce enabled payments, past dates, cashier eligibility and multiple staff", () => {
  const config = { ...defaultPosSettings, allowPast: false, cashierEnabled: true, cashierIds: [1], multipleStaff: false };
  const valid = { ...input, cashierId: 1, cashierName: "QA Staff" };
  validateCheckoutPolicy(valid, [config], staff, "2026-12-03");
  assert.throws(() => validateCheckoutPolicy({ ...valid, saleDate: "2026-12-02" }, [config], staff, "2026-12-03"));
  assert.throws(() => validateCheckoutPolicy({ ...valid, method: "custom:Unconfigured" }, [config], staff, "2026-12-03"));
  assert.throws(() => validateCheckoutPolicy({ ...valid, cashierId: undefined }, [config], staff, "2026-12-03"));
  assert.throws(() => validateCheckoutPolicy(valid, [config], [{ ...staff[0], active: false }], "2026-12-03"));
  assert.throws(() => validateCheckoutPolicy({ ...valid, lines: [...valid.lines, { ...valid.lines[0], staffName: "Other", staffId: 2 }] }, [config], staff, "2026-12-03"));
  assert.throws(() => validateCheckoutPolicy({ ...valid, tax: 18 }, [{ ...config, gstRegistered: false }], staff, "2026-12-03"));
});

test("rounding a prepaid top-up reconciles cash receipts without inventing retail revenue", () => {
  const credit = validatePrepaid({ date: "2026-12-03", source: "Add Prepaid", amount: "100.4", bonus: "0", description: "QA credit" }).details;
  assert.ok(credit);
  const sale = createTransaction({ ...input, lines: [{ ...input.lines[0], id: "prepaid-qa", category: "prepaid", prepaid: credit }], roundOff: -.4, total: 100, paid: 100 }, 1, new Date("2026-12-03T08:00:00Z"));
  assert.deepEqual(transactionRevenue(sale), { net: 0, gross: 0, creditReceipts: 100, cashCollected: 100 });
});

test("expense policies bind category/type pairs, block backdating and preserve historical invoices/expenses", () => {
  const config = { ...defaultExpenseSettings, allowBackdated: false };
  validateExpensePolicy({ date: "2026-12-03", category: "Products", type: "Purchase" }, [config], "2026-12-03");
  assert.throws(() => validateExpensePolicy({ date: "2026-12-02", category: "Products", type: "Purchase" }, [config], "2026-12-03"));
  assert.throws(() => validateExpensePolicy({ date: "2026-12-03", category: "Daily Expenses", type: "Purchase" }, [config], "2026-12-03"));
  const old = { "arixa-data:expenses": [{ id: 1, date: "2020-01-01", category: "Archived", type: "Archived", reference: "Old expense", payment: "Cash", amount: 20 }], "arixa-checkout-transactions": [createTransaction(input, 1, new Date("2026-12-03T08:00:00Z"))] };
  const next = { ...old, "arixa-data:operationalSettings": [config, { ...defaultPosSettings, allowPast: false, gstRegistered: false }] };
  validateSnapshot(next, old);
  assert.deepEqual(next["arixa-checkout-transactions"], old["arixa-checkout-transactions"]);
  assert.throws(() => validateSettingsPolicies({ ...next, "arixa-data:expenses": [...old["arixa-data:expenses"], { ...old["arixa-data:expenses"][0], id: 2 }] }, old));
});

test("client segmentation derives boundaries without rewriting manual groups, undated history or leads", () => {
  const rows: Client[] = [
    { id: 1, name: "Active", phone: "9876543210", segment: "inactive", lastVisit: "2026-12-01" },
    { id: 2, name: "Churn", phone: "9876543211", segment: "active", lastVisit: "2026-10-20" },
    { id: 3, name: "Inactive", phone: "9876543212", segment: "active", lastVisit: "2026-08-01" },
    { id: 4, name: "No history", phone: "9876543213", segment: "active", lastVisit: "Never" },
    { id: 5, name: "Lead", phone: "9876543214", segment: "lead", lastVisit: "2026-12-01" },
  ];
  const original = structuredClone(rows), settings = { ...defaultClientSettings, customize: true, activeDays: 30, churnDays: 60 };
  assert.deepEqual(segmentedClients(rows, [], [], "2026-12-03"), rows);
  assert.deepEqual(segmentedClients(rows, [], [settings], "2026-12-03").map(row => row.segment), ["active", "churn", "inactive", "active", "lead"]);
  assert.deepEqual(rows, original);
  const config = { ...settings, clientChannels: [{ id: "qa", name: "QA source", enabled: false }] };
  assert.deepEqual(configuredSources([config], "clientChannels", [], "Archived source"), ["Archived source"]);
});

test("staff performance switches exclude chosen sales without changing sales/tax snapshots", () => {
  const sale = createTransaction({ ...input, lines: [input.lines[0], { ...input.lines[0], id: "product-1", category: "Product", price: 50, original: 50 }], subtotal: 150.4, total: 150.4, paid: 150.4 }, 1, new Date("2026-12-03T08:00:00Z"));
  const before = structuredClone(sale), all = staffPerformance([sale], defaultPosSettings), selected = staffPerformance([sale], { ...defaultPosSettings, revenue: { ...defaultPosSettings.revenue, product: false } });
  assert.equal(all[0].revenue, 150.4); assert.equal(selected[0].revenue, 100.4); assert.equal(selected[0].categories.product, 50); assert.deepEqual(sale, before);
});

test("staff can read checkout POS configuration but cannot read private settings or change it", () => {
  const settings: OperationalSetting[] = [defaultExpenseSettings, defaultClientSettings, defaultPosSettings];
  const original = { "arixa-data:operationalSettings": settings, "arixa-data:clients": [] }, projected = checkoutProjection(original);
  assert.deepEqual(projected["arixa-data:operationalSettings"], [defaultPosSettings]);
  assert.deepEqual(mergeCheckoutChanges(projected, original)["arixa-data:operationalSettings"], settings);
  assert.throws(() => mergeCheckoutChanges({ ...projected, "arixa-data:operationalSettings": [{ ...defaultPosSettings, allowPast: false }] }, original));
});
