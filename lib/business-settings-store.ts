"use client";

import { storageKey } from "./storage-scope";
import { defaultBusiness, validateBusinessProfile, type BusinessProfile, type BusinessProfileInput } from "./business-profiles";
import { initialBooking, validateCollection, type BookingSettings } from "./workspace-data";
import { validateMultiLocationSettings } from "./multi-location";

export function readBusinessProfiles(): BusinessProfile[] {
  const raw = window.localStorage.getItem(storageKey("arixa-business-profiles"));
  if (!raw) return [defaultBusiness];
  const records: unknown = JSON.parse(raw);
  if (!Array.isArray(records) || !records.length || !records.some(entry => entry?.id === defaultBusiness.id)) throw new Error("The saved business list could not be loaded.");
  const ids = new Set<string>();
  return records.map(entry => {
    if (!entry || typeof entry.id !== "string" || ids.has(entry.id) || typeof entry.verified !== "boolean" || ![entry.name, entry.city, entry.address, entry.email, entry.phone, entry.image].every(value => typeof value === "string")) throw new Error("The saved business list contains invalid records.");
    ids.add(entry.id);
    return { ...validateBusinessProfile(entry), id: entry.id, verified: entry.verified };
  });
}

function readBooking() {
  const raw = window.localStorage.getItem(storageKey("arixa-data:booking"));
  const booking: BookingSettings = raw ? JSON.parse(raw) : { ...initialBooking };
  validateCollection("booking", booking);
  return booking;
}

function linkedLocationUpdate(profile: BusinessProfile): [string, unknown][] {
  const raw = window.localStorage.getItem(storageKey("arixa-multi-location-settings"));
  if (!raw) return [];
  const settings = validateMultiLocationSettings(JSON.parse(raw));
  if (!settings.group?.locations.some(location => location.id === profile.id)) return [];
  return [["arixa-multi-location-settings", validateMultiLocationSettings({ ...settings, group: { ...settings.group, locations: settings.group.locations.map(location => location.id === profile.id ? { ...location, name: profile.name } : location) } })]];
}

// Write every related value before notifying subscribers or scheduling DB sync.
// A failed browser-storage write rolls back earlier values in this batch.
function commit(entries: [string, unknown][]) {
  const staged = entries.map(([key, value]) => ({ key: storageKey(key), raw: JSON.stringify(value), previous: window.localStorage.getItem(storageKey(key)) }));
  const written: typeof staged = [];
  try { for (const entry of staged) { window.localStorage.setItem(entry.key, entry.raw); written.push(entry); } }
  catch (error) {
    for (const entry of written.reverse()) {
      if (entry.previous === null) window.localStorage.removeItem(entry.key);
      else window.localStorage.setItem(entry.key, entry.previous);
    }
    throw error;
  }
  for (const event of ["arixa-business-profiles-change", "arixa-workspace-change", "arixa-multi-location-change"]) window.dispatchEvent(new Event(event));
}

export function persistBusinessProfile(input: BusinessProfileInput, id?: string) {
  const profiles = readBusinessProfiles();
  const data = validateBusinessProfile(input);
  const existing = id ? profiles.find(profile => profile.id === id) : null;
  if (id && !existing) throw new Error("This business profile could not be found.");
  if (profiles.some(profile => profile.id !== id && profile.name.toLowerCase() === data.name.toLowerCase() && profile.city.toLowerCase() === data.city.toLowerCase())) throw new Error("A business with that name and city already exists.");
  const next: BusinessProfile = { ...data, id: existing?.id ?? crypto.randomUUID(), verified: existing?.verified ?? false };
  const entries: [string, unknown][] = [["arixa-business-profiles", existing ? profiles.map(profile => profile.id === next.id ? next : profile) : [...profiles, next]]];
  if (next.id === defaultBusiness.id) entries.push(["arixa-data:booking", { ...readBooking(), name: next.name, phone: next.phone, address: next.address, image: next.image }]);
  entries.push(...linkedLocationUpdate(next));
  commit(entries);
  return next;
}

export function saveBookingSettings(input: BookingSettings) {
  validateCollection("booking", input);
  if (!/^#[0-9a-f]{6}$/i.test(input.appearance)) throw new Error("Choose a valid booking accent color.");
  for (const value of [input.social, input.website]) if (value.trim()) {
    let url: URL; try { url = new URL(value); } catch { throw new Error("Enter a complete http:// or https:// website/social URL."); }
    if (!["http:", "https:"].includes(url.protocol)) throw new Error("Use http:// or https:// for website/social links.");
  }
  const profiles = readBusinessProfiles();
  const existing = profiles.find(profile => profile.id === defaultBusiness.id)!;
  const shared = validateBusinessProfile({ ...existing, name: input.name, phone: input.phone, address: input.address, image: input.image });
  if (!shared.phone) throw new Error("Enter the business contact number.");
  if (profiles.some(profile => profile.id !== existing.id && profile.name.toLowerCase() === shared.name.toLowerCase() && profile.city.toLowerCase() === shared.city.toLowerCase())) throw new Error("A business with that name and city already exists.");
  const next = { ...existing, ...shared };
  const booking = { ...input, name: shared.name, phone: shared.phone, address: shared.address, image: shared.image };
  commit([["arixa-business-profiles", profiles.map(profile => profile.id === next.id ? next : profile)], ["arixa-data:booking", booking], ...linkedLocationUpdate(next)]);
  return booking;
}
