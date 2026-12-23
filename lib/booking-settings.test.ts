import assert from "node:assert/strict";
import { test } from "node:test";
import { bookingDays, bookingEditorValues, bookingEmbedCode, bookingSocialUrl, safeBookingUrl, validateBookingHours } from "./booking-settings";
import { initialBooking, validateCollection } from "./workspace-data";
import { validateSnapshot } from "./workspace-snapshot";
import { createPublicBooking, publicBookingPage } from "./public-booking";
import type { ResourceSettings } from "./operational-settings";
import type { StaffSetting } from "./workspace-data";

const bookingFixture = () => ({
  "arixa-data:booking": { ...initialBooking, enabled: true },
  "arixa-data:services": [{ id: 1, name: "Haircut", price: 100, duration: 30, category: "Hair" }],
  "arixa-data:staff": [{ id: 1, name: "Stylist", email: "private@example.invalid", mobile: "9999999999", active: true }],
  "arixa-data:clients": [{ id: 1, name: "Private Client", phone: "9876543210", email: "private-client@example.invalid", segment: "active", lastVisit: "Never" }],
  "arixa-data:appointments": [], "arixa-data:staffSettings": [] as StaffSetting[],
});
const bookingInput = { name: "New Customer", phone: "9876543211", date: "2026-12-03", time: "10:00", serviceId: 1, staffId: "1", acceptPolicy: true };
const bookingNow = new Date("2026-12-02T04:00:00Z");
test("public booking projection is an allowlist with no client or staff contact leaks", () => {
  const fixture = bookingFixture(), page = publicBookingPage(fixture)!;
  const json = JSON.stringify(page);
  for (const secret of ["private@example.invalid", "9999999999", "Private Client", "private-client@example.invalid", "appointments", "clients"]) assert.ok(!json.includes(secret));
  if (!page.enabled) throw new Error("Expected booking page");
  assert.deepEqual(page.staff, [{ id: 1, name: "Stylist" }]);
  fixture["arixa-data:booking"].enabled = false;
  assert.deepEqual(publicBookingPage(fixture), { enabled: false, name: initialBooking.name });
});
test("customer booking captures server catalogue price, preserves existing clients and never opts into marketing", () => {
  const fixture = bookingFixture();
  const saved = createPublicBooking(fixture, { ...bookingInput, price: 0, duration: 1, status: "Completed" }, bookingNow);
  assert.equal(saved.record.price, 100); assert.equal(saved.record.duration, 30); assert.equal(saved.record.status, "Booked"); assert.equal(saved.record.paymentStatus, "Unpaid");
  const clients = saved.data["arixa-data:clients"];
  assert.equal(clients.length, 2); assert.equal(clients[0].marketingWhatsAppNotification, false); assert.equal(fixture["arixa-data:clients"].length, 1);
  const existing = createPublicBooking(fixture, { ...bookingInput, phone: "9876543210", name: "Do not overwrite" }, bookingNow);
  assert.equal(existing.record.client, "Private Client"); assert.deepEqual(existing.data["arixa-data:clients"], fixture["arixa-data:clients"]);
  validateSnapshot(saved.data, fixture);
});
test("online booking automatically allocates mandatory resources and never exposes their private names", () => {
  const resources: ResourceSettings = { id: "resources", enabled: true, required: true, resources: [{ id: "room-1", name: "Private Room", type: "Room", active: true }] };
  const fixture = { ...bookingFixture(), "arixa-data:operationalSettings": [resources] };
  assert.ok(!JSON.stringify(publicBookingPage(fixture)).includes("Private Room"));
  const saved = createPublicBooking(fixture, bookingInput, bookingNow);
  assert.equal(saved.record.items![0].resourceId, "room-1"); validateSnapshot(saved.data, fixture);
  const withOtherStaff = { ...saved.data, "arixa-data:staff": [{ id: 2, name: "Other Stylist", email: "", mobile: "", active: true }] };
  assert.throws(() => createPublicBooking(withOtherStaff, { ...bookingInput, phone: "9876543212", staffId: "2" }, bookingNow), /unavailable/);
  assert.equal(saved.data["arixa-data:appointments"].length, 1);
});
test("customer booking rejects disabled, past, unconsented, conflicting, blocked and closed-hour requests", () => {
  for (const patch of [{ acceptPolicy: false }, { phone: "bad" }, { serviceId: 999 }, { staffId: "999" }, { date: "2026-12-01" }, { date: "2026-02-30" }, { time: "20:45" }, { time: "00:00" }]) assert.throws(() => createPublicBooking(bookingFixture(), { ...bookingInput, ...patch }, bookingNow));
  const disabled = bookingFixture(); disabled["arixa-data:booking"].enabled = false; assert.throws(() => createPublicBooking(disabled, bookingInput, bookingNow));
  const saved = createPublicBooking(bookingFixture(), bookingInput, bookingNow); assert.throws(() => createPublicBooking(saved.data, bookingInput, bookingNow), /unavailable/);
  const blocked = bookingFixture(); blocked["arixa-data:staffSettings"] = [{ id: 1, kind: "Time off", name: "Private leave", value: "", timeOff: { staffId: 1, startDate: bookingInput.date, endDate: bookingInput.date, reason: "Private" } }];
  assert.throws(() => createPublicBooking(blocked, bookingInput, bookingNow), /unavailable/);
});

test("legacy booking settings remain readable and no customer promises or public URLs are invented", () => {
  const legacy = { ...initialBooking, hours: "10:00–20:00", name: "Mr & Mrs", social: "https://instagram.com/studio" };
  validateCollection("booking", legacy);
  const values = bookingEditorValues(legacy);
  assert.deepEqual(values.weeklyHours.map(row => [row.day, row.enabled, row.start, row.end]), bookingDays.map(day => [day, true, "10:00", "20:00"]));
  assert.equal(values.slug, "mr-mrs"); assert.equal(values.publicBookingUrl, "");
  assert.deepEqual(values.highlights, ["", "", ""]); assert.deepEqual(values.gallery, []);
  assert.equal(values.socialChannels[0].value, legacy.social);
});
test("all structured booking fields survive snapshot validation without changing legacy settings", () => {
  const values = bookingEditorValues(initialBooking), photo = { id: "one", url: "data:image/jpeg;base64,AA==", label: "Reception" };
  const booking = { ...initialBooking, ...values, gallery: [photo], additionalInfo: "Parking available", publicBookingUrl: "https://example.com/book", buttonShape: "rounded", theme: "dark", embedHeight: 780 };
  const before = structuredClone(booking); validateSnapshot({ "arixa-data:booking": booking }); assert.deepEqual(booking, before);
});
test("server booking validation rejects invalid hours, gallery payloads and unsafe links", () => {
  const booking = { ...initialBooking, ...bookingEditorValues(initialBooking) };
  for (const patch of [
    { weeklyHours: [] }, { weeklyHours: booking.weeklyHours.map(row => ({ ...row, end: row.start })) },
    { gallery: [{ id: "one", url: "data:image/svg+xml;base64,AA==", label: "" }] },
    { gallery: Array.from({ length: 11 }, (_, i) => ({ id: String(i), url: "data:image/png;base64,AA==", label: "" })) },
    { gallery: [1, 2].map(() => ({ id: "duplicate", url: "data:image/png;base64,AA==", label: "" })) },
    { publicBookingUrl: "javascript:alert(1)" }, { publicBookingUrl: "https://user:secret@example.com" },
    { highlights: ["a".repeat(61), "", ""] }, { highlights: ["only one"] }, { additionalInfo: "x".repeat(601) },
    { socialChannels: booking.socialChannels.map(row => ({ ...row, enabled: true, value: "javascript:alert(1)" })) },
    { showStaff: "yes" }, { theme: "invalid" }, { buttonShape: "circle" }, { embedHeight: 399 }, { slug: "bad path" },
  ]) assert.throws(() => validateSnapshot({ "arixa-data:booking": { ...booking, ...patch } }));
});
test("public and social links only accept safe destinations", () => {
  assert.equal(safeBookingUrl("https://example.com/book"), "https://example.com/book");
  assert.equal(safeBookingUrl("data:text/html,test"), ""); assert.equal(safeBookingUrl("//example.com"), "");
  assert.equal(bookingSocialUrl("Instagram", "@studio"), "https://instagram.com/studio");
  assert.equal(bookingSocialUrl("Facebook", "facebook.com/studio"), "https://facebook.com/studio");
  assert.equal(bookingSocialUrl("WhatsApp", "+91 98765 43210"), "https://wa.me/919876543210");
  assert.equal(bookingSocialUrl("WhatsApp", "9876543210"), "https://wa.me/919876543210");
  assert.equal(bookingSocialUrl("Google", "ChITest"), "https://www.google.com/maps/place/?q=place_id:ChITest");
  assert.equal(bookingSocialUrl("Instagram", "javascript:alert(1)"), "");
});
test("internal preview appointments respect closed days and full service duration", () => {
  const hours = bookingEditorValues(initialBooking).weeklyHours;
  validateBookingHours("2026-12-02", "09:00", 30, hours); validateBookingHours("2026-12-02", "20:30", 30, hours);
  assert.throws(() => validateBookingHours("2026-12-02", "08:55", 30, hours));
  assert.throws(() => validateBookingHours("2026-12-02", "20:45", 30, hours));
  assert.throws(() => validateBookingHours("2026-12-02", "12:00", 30, hours.map(row => ({ ...row, enabled: row.day !== "Wednesday" }))));
});
test("embed code is unavailable before a destination exists and escapes attribute values", () => {
  assert.equal(bookingEmbedCode("", "Salon", 680), "");
  assert.equal(bookingEmbedCode("javascript:alert(1)", "Salon", 680), "");
  const code = bookingEmbedCode("https://example.com/book?a=1&b=2", 'Mr & Mrs "Salon" <test>', 780);
  assert.ok(code.includes('height="780"')); assert.ok(code.includes("a=1&amp;b=2")); assert.ok(code.includes("Mr &amp; Mrs &quot;Salon&quot; &lt;test&gt;"));
});
