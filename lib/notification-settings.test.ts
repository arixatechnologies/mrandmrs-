import assert from "node:assert/strict";
import { test } from "node:test";
import { notificationGroups, notificationChannels, notificationTopics, notificationPreferenceId, validateNotificationSettings, type NotificationSetting } from "./notification-settings";
import { validateCollection } from "./workspace-data";
import { checkoutProjection, mergeCheckoutChanges } from "./staff-access";

test("all screenshot notification topics support independent saved channels and start without preferences", () => {
  assert.equal(notificationTopics.client.length, 10);
  assert.equal(notificationTopics.staff.length, 5);
  assert.equal(notificationTopics.report.length, 2);
  const records: NotificationSetting[] = notificationGroups.flatMap(group => notificationChannels.flatMap(channel => notificationTopics[group].map(topic => ({ id: notificationPreferenceId(group, channel, topic.id), kind: "preference" as const, group, channel, topic: topic.id, enabled: true }))));
  validateCollection("notificationSettings", records);
  validateCollection("notificationSettings", []);
  assert.equal(new Set(records.map(row => row.id)).size, records.length);
});

test("notification settings reject unknown topics/channels, mismatched IDs and untrusted fields", () => {
  const row = { id: "client:SMS:invoice", kind: "preference", group: "client", channel: "SMS", topic: "invoice", enabled: true };
  for (const invalid of [{ channel: "Push" }, { topic: "unknown" }, { group: "unknown" }, { id: "staff:SMS:new" }, { enabled: "true" }, { kind: "sending" }, { providerToken: "not-stored-here" }]) assert.throws(() => validateNotificationSettings([{ ...row, ...invalid }]));
  assert.throws(() => validateNotificationSettings([row, row]));
});

test("reminder schedules require valid India clock times and unique day/time per category", () => {
  const reminder = { id: "one", kind: "reminder", group: "appointment", days: 1, time: "11:00" };
  validateNotificationSettings([reminder, { ...reminder, id: "two", group: "membership" }]);
  for (const invalid of [{ days: 0 }, { days: 366 }, { days: 1.5 }, { time: "24:00" }, { time: "9:00" }, { group: "client" }]) assert.throws(() => validateNotificationSettings([{ ...reminder, ...invalid }]));
  assert.throws(() => validateNotificationSettings([reminder, { ...reminder, id: "two" }]));
  assert.throws(() => validateNotificationSettings([{ id: "manager-contacts", kind: "contacts", phones: ["123"] }]));
  validateNotificationSettings([{ id: "manager-contacts", kind: "contacts", phones: ["+919876543210"] }]);
});

test("staff checkout projection hides private notification contacts and rejects settings changes", () => {
  const notifications = [{ id: "manager-contacts", kind: "contacts", phones: ["+919876543210"] }];
  const original = { "arixa-data:notificationSettings": notifications, "arixa-data:clients": [] };
  const projected = checkoutProjection(original);
  assert.deepEqual(projected["arixa-data:notificationSettings"], []);
  assert.deepEqual(mergeCheckoutChanges(projected, original)["arixa-data:notificationSettings"], notifications);
  assert.throws(() => mergeCheckoutChanges({ ...projected, "arixa-data:notificationSettings": notifications }, original));
});
