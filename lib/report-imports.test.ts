import assert from "node:assert/strict";
import { test } from "node:test";
import { buildReportImport, reportSections } from "./report-imports";
import { initialCollections, validateCollection } from "./workspace-data";
import { operationalReportRows } from "./report-rows";
import { time12Parts, time24Value } from "./time-12-hour";
import { validateSnapshot } from "./workspace-snapshot";
import { createTransaction } from "./transactions";

const sources = { ...initialCollections, clients: [{ id: 1, name: "Client", phone: "9876543210", segment: "active" as const, lastVisit: "Never" }], staff: [{ id: 1, name: "Staff", mobile: "", email: "", active: true }], staffSettings: [], appointments: [], reportEntries: [] };
test("12-hour controls preserve midnight, noon, minutes and round trips", () => {
  for (const [time, hour, minute, period] of [["00:00", "12", "00", "AM"], ["12:00", "12", "00", "PM"], ["23:59", "11", "59", "PM"], ["09:05", "9", "05", "AM"]]) {
    assert.deepEqual(time12Parts(time), { hour, minute, period }); assert.equal(time24Value(hour, minute, period), time);
  }
  assert.equal(time12Parts("").hour, "");
  for (const [hour, minute, period] of [["0", "00", "AM"], ["13", "00", "PM"], ["1", "60", "AM"], ["1", "00", "invalid"]]) assert.throws(() => time24Value(hour, minute, period));
});
test("all requested report sections exist; feedback/attendance/points import validated source data", () => {
  assert.equal(reportSections.length, 13);
  const feedback = buildReportImport("Feedback", [["reference", "date", "phone", "rating", "notes"], ["fb1", "2026-11-26", "+91 9876543210", "5", "Great"]], sources);
  assert.equal(feedback.length, 1);
  assert.equal(operationalReportRows("Feedback", [], sources.clients, sources.staff, feedback as typeof sources.reportEntries, { query: "Client", gender: "All" })?.rows[0][4], 5);
  const attendance = buildReportImport("Attendance", [["reference", "date", "staffId", "checkIn", "checkOut"], ["at1", "2026-11-26", "1", "09:00", "17:30"]], sources);
  assert.equal(operationalReportRows("Attendance", [], [], sources.staff, attendance as typeof sources.reportEntries, { query: "Staff", gender: "All" })?.rows[0][6], 510);
  const points = buildReportImport("Reward Points", [["reference", "date", "phone", "points"], ["r1", "2026-11-26", "9876543210", "-10"]], sources);
  validateSnapshot({ "arixa-data:reportEntries": points });
});
test("report imports reject invalid dates, unknown references, duplicates and any bad row atomically", () => {
  const header = ["reference", "date", "phone", "rating"];
  for (const row of [["f1", "2026-02-30", "9876543210", "5"], ["f1", "2026-11-26", "9876543219", "5"], ["f1", "2026-11-26", "9876543210", "6"]]) assert.throws(() => buildReportImport("Feedback", [header, ["good", "2026-11-26", "9876543210", "5"], row], sources), /Row 3/);
  assert.equal(sources.reportEntries.length, 0);
  assert.throws(() => buildReportImport("Feedback", [header, ["f1", "2026-11-26", "9876543210", "5"], [" F1 ", "2026-11-26", "9876543210", "4"]], sources), /duplicate/i);
  assert.throws(() => validateCollection("reportEntries", [{ id: 1, kind: "Attendance", reference: "a", date: "2026-11-26", phone: "", staffId: "1", notes: "", checkIn: "17:00", checkOut: "09:00" }]));
});
test("appointment CSV imports use calendar conflicts and business closures", () => {
  const header = ["date", "time", "client", "service", "staffId", "duration"];
  const row = ["2026-11-26", "09:00", "Client", sources.services[0].name, "1", "45"];
  assert.equal(buildReportImport("appointments", [header, row], sources).length, 1);
  assert.throws(() => buildReportImport("appointments", [header, row, row], sources), /overlap/);
  assert.throws(() => buildReportImport("appointments", [header, row], { ...sources, staffSettings: [{ id: 1, name: "Closed", kind: "Business Closed Dates", value: "", closedDates: { startDate: "2026-11-26", endDate: "2026-11-26", description: "Closed" } }] }), /closed/);
});
test("prepaid report uses recorded credit and actual redemption dates; cash report uses payment dates", () => {
  const prepaid = { date: "2026-11-20", source: "Add Prepaid", amount: 100, bonus: 10, credit: 110, description: "" };
  const topup = createTransaction({ idempotencyKey: "top", route: "/catalogue/prepaid", checkoutType: "prepaid", lines: [{ id: "prepaid", name: "Top-up", category: "Prepaid", duration: "", price: 100, original: 100, quantity: 1, prepaid }], customer: { name: "Client", phone: "9876543210" }, discount: 0, tips: 0, charges: 0, tax: 0, subtotal: 100, total: 100, paid: 100, method: "Cash", note: "" }, 1, new Date("2026-11-20T10:00:00Z"));
  const sale = createTransaction({ ...topup, idempotencyKey: "sale", lines: [{ ...topup.lines[0], prepaid: undefined, price: 50 }], subtotal: 50, total: 50, paid: 50, method: "Prepaid" }, 2, new Date("2026-11-26T10:00:00Z"));
  const report = operationalReportRows("Prepaid", [topup, sale], sources.clients, sources.staff, [], { query: "", gender: "All" })!;
  assert.equal(report.rows.length, 2); assert.equal(report.rows[0][7], 110); assert.equal(report.rows[1][8], 50); assert.equal(report.rows[1][9], 60);
  assert.equal(operationalReportRows("Prepaid", [topup, sale], sources.clients, [], [], { query: "", gender: "All", from: "2026-11-26", to: "2026-11-26" })?.rows.length, 1);
  assert.equal(operationalReportRows("Cash Registry", [topup, sale], sources.clients, [], [], { query: "", gender: "All" })?.rows[0][4], 100);
});
