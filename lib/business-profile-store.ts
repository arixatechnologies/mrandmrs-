"use client";

import { useSyncExternalStore } from "react";
import { defaultBusiness } from "./business-profiles";
import { readBusinessProfiles as read } from "./business-settings-store";
export { persistBusinessProfile as saveBusinessProfile } from "./business-settings-store";

const eventName = "arixa-business-profiles-change";
const initial = { profiles: [defaultBusiness], loaded: false, error: "" };
let snapshot = initial;
function subscribe(listener: () => void) {
  const update = () => { try { snapshot = { profiles: read(), loaded: true, error: "" }; } catch (error) { snapshot = { ...snapshot, loaded: true, error: error instanceof Error ? error.message : "Could not load businesses." }; } listener(); };
  window.addEventListener(eventName, update); window.addEventListener("storage", update); queueMicrotask(update);
  return () => { window.removeEventListener(eventName, update); window.removeEventListener("storage", update); };
}
export function useBusinessProfiles() { return useSyncExternalStore(subscribe, () => snapshot, () => initial); }
export function useCurrentBusiness() { const { profiles } = useBusinessProfiles(); return profiles.find(profile => profile.id === defaultBusiness.id) ?? defaultBusiness; }
