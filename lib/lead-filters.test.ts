import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyLeadFilters, filterLeads, leadStatusInfo, validateLeadFilters } from "./lead-filters";
import { leadStatuses } from "./management-records";
import { validateCollection, type Lead } from "./workspace-data";
import { validateSnapshot } from "./workspace-snapshot";

const lead: Lead = { id: 1, name: "Lead One", contact: "9876543210", email: "one@example.invalid", owner: "Chandu", source: "Referral", status: "Follow up", followUp: "2026-12-01T10:00", leadDate: "2026-11-25", followUpDate: "2026-12-01", followUpTime: "10:00", gender: "Male", campaign: "SMS #1" };
const leads = [lead, { ...lead, id: 2, name: "Lead Two", owner: "Mari", source: "Other", status: "Converted", leadDate: "2026-12-01", followUp: "2026-11-30T10:00", followUpDate: "2026-11-30", gender: "Other", campaign: "" }, { ...lead, id: 3, status: "Contacted", leadDate: "", followUpDate: undefined, followUp: "Not scheduled" }];
test("lead filters combine all seven fields and preserve source records and legacy statuses", () => {
  const before = structuredClone(leads);
  const filters = { ...emptyLeadFilters, owner: "Chandu", status: "Follow up", date: "last-7", followUp: "today", source: "Referral", campaign: "SMS #1", gender: "Male" };
  assert.deepEqual(filterLeads(leads, filters, "one@", "2026-12-01").map(row => row.id), [1]);
  assert.deepEqual(filterLeads(leads, { ...emptyLeadFilters, gender: "Others", source: "Others" }, "", "2026-12-01").map(row => row.id), [2]);
  assert.deepEqual(filterLeads(leads, { ...emptyLeadFilters, status: "Contacted" }, "", "2026-12-01").map(row => row.id), [3]);
  assert.equal(filterLeads(leads, { ...filters, owner: "Yamini" }, "", "2026-12-01").length, 0);
  assert.deepEqual(leads, before);
});
test("lead date and follow-up ranges are inclusive and never invent dates for undated legacy leads", () => {
  const match = (changes: Partial<typeof emptyLeadFilters>) => filterLeads(leads, { ...emptyLeadFilters, ...changes }, "", "2026-12-01").map(row => row.id);
  assert.deepEqual(match({ date: "today" }), [2]); assert.deepEqual(match({ date: "yesterday" }), []);
  assert.deepEqual(match({ date: "last-7" }), [1, 2]); assert.deepEqual(match({ date: "last-30" }), [1, 2]);
  assert.deepEqual(match({ date: "this-month" }), [2]); assert.deepEqual(match({ followUp: "overdue" }), [2]);
  assert.deepEqual(match({ date: "custom", dateFrom: "2026-11-25", dateTo: "2026-11-25" }), [1]);
  assert.deepEqual(match({ followUp: "custom", followFrom: "2026-12-01", followTo: "2026-12-01" }), [1]);
  assert.throws(() => validateLeadFilters({ ...emptyLeadFilters, date: "custom" }), /valid start/);
  assert.throws(() => validateLeadFilters({ ...emptyLeadFilters, date: "custom", dateFrom: "2026-12-02", dateTo: "2026-12-01" }), /on or after/);
  assert.throws(() => validateLeadFilters({ ...emptyLeadFilters, followUp: "custom", followFrom: "2026-02-30", followTo: "2026-03-01" }), /valid start/);
});
test("requested lead statuses have matching help entries without rewriting historical pipeline labels", () => {
  assert.deepEqual(leadStatuses, ["New", "Follow up", "Converted", "Not interested", "Prospective", "Sales opportunity", "Unqualified"]);
  assert.equal(leadStatusInfo.length, 7); assert.ok(leadStatuses.every(label => leadStatusInfo.some(row => row.label === label)));
  validateCollection("leads", leads); assert.equal(leads[2].status, "Contacted");
});
test("WhatsApp inactive preferences validate and sync as scoped settings, never provider credentials or fake activation", () => {
  const legacy = { "arixa-data:leads": [] };
  assert.doesNotThrow(() => validateSnapshot({ ...legacy, "arixa-data:channelSettings": [{ id: "whatsapp", inactive: true }] }, legacy));
  assert.doesNotThrow(() => validateCollection("channelSettings", [{ id: "whatsapp", inactive: false }]));
  assert.throws(() => validateCollection("channelSettings", [{ id: "whatsapp", inactive: "true" }]));
  assert.throws(() => validateCollection("channelSettings", [{ id: "whatsapp", inactive: false, connected: true }]));
  assert.throws(() => validateCollection("channelSettings", [{ id: "unknown", inactive: true }]));
});
