import assert from "node:assert/strict";
import { test } from "node:test";
import { canEnableMultiLocationBooking, defaultMultiLocationSettings, validateMultiLocationSettings, type MultiLocationSettings } from "./multi-location";
import { saveMultiLocationSettings } from "./multi-location-store";

const settings: MultiLocationSettings = {
  group: { name: " Studio Group ", locations: [{ id: "main", name: " Vizag " }, { id: "second", name: "Downtown" }], masterLocationId: "main" },
  membershipScope: "global", packageScope: "location", onlineBooking: true,
};

test("outlet group saves linked locations, master location and independent loyalty scopes", () => {
  const result = validateMultiLocationSettings(settings);
  assert.equal(result.group?.name, "Studio Group");
  assert.equal(result.group?.locations[0].name, "Vizag");
  assert.equal(result.group?.masterLocationId, "main");
  assert.equal(result.membershipScope, "global");
  assert.equal(result.packageScope, "location");
  assert.equal(canEnableMultiLocationBooking(result), true);
  assert.deepEqual(validateMultiLocationSettings(defaultMultiLocationSettings), defaultMultiLocationSettings);
});

test("shared settings require a group, valid master and two locations for booking", () => {
  assert.equal(canEnableMultiLocationBooking(defaultMultiLocationSettings), false);
  assert.throws(() => validateMultiLocationSettings({ ...defaultMultiLocationSettings, onlineBooking: true }));
  assert.throws(() => validateMultiLocationSettings({ ...defaultMultiLocationSettings, membershipScope: "global" }));
  assert.throws(() => validateMultiLocationSettings({ ...settings, group: { ...settings.group, masterLocationId: "missing" } }));
  assert.throws(() => validateMultiLocationSettings({ ...settings, group: { ...settings.group, locations: [{ id: "main", name: "Vizag" }] } }));
  assert.throws(() => validateMultiLocationSettings({ ...settings, membershipScope: "invalid" }));
});

test("blank and duplicate locations cannot be saved", () => {
  assert.throws(() => validateMultiLocationSettings({ ...settings, group: { ...settings.group, name: " " } }));
  assert.throws(() => validateMultiLocationSettings({ ...settings, group: { ...settings.group, locations: [] } }));
  assert.throws(() => validateMultiLocationSettings({ ...settings, group: { ...settings.group, locations: [{ id: "main", name: "Vizag" }, { id: "second", name: " vizag " }] } }));
  assert.throws(() => validateMultiLocationSettings({ ...settings, group: { ...settings.group, locations: [{ id: "main", name: "Vizag" }, { id: "main", name: "Downtown" }] } }));
});

test("group status persists, defaults legacy groups to active, and disables shared booking", () => {
  assert.equal(canEnableMultiLocationBooking(settings), true);
  const inactive = { ...settings, onlineBooking: false, group: { ...settings.group!, active: false } };
  assert.equal(validateMultiLocationSettings(inactive).group?.active, false);
  assert.equal(canEnableMultiLocationBooking(inactive), false);
  assert.throws(() => validateMultiLocationSettings({ ...inactive, onlineBooking: true }), /Activate/);
  assert.throws(() => validateMultiLocationSettings({ ...inactive, group: { ...inactive.group, active: "yes" } }));
});

test("settings persist as a complete snapshot, with the previous configuration kept on failed saves", () => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const storage = new Map<string, string>();
  let refuseWrites = false;
  Object.defineProperty(globalThis, "window", { configurable: true, value: { localStorage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { if (refuseWrites) throw new Error("Storage full"); storage.set(key, value); } }, dispatchEvent: () => true } });
  try {
    const saved = saveMultiLocationSettings(settings);
    assert.deepEqual(JSON.parse(storage.get("arixa-multi-location-settings")!), saved);
    refuseWrites = true;
    assert.throws(() => saveMultiLocationSettings({ ...saved, packageScope: "global" }));
    assert.equal(JSON.parse(storage.get("arixa-multi-location-settings")!).packageScope, "location");
  } finally { if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow); else Reflect.deleteProperty(globalThis, "window"); }
});
