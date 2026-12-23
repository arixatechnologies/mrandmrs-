"use client";

import { storageKey } from "./storage-scope";

import { useSyncExternalStore } from "react";
import { defaultMultiLocationSettings, validateMultiLocationSettings, type MultiLocationSettings } from "./multi-location";

const key = "arixa-multi-location-settings";
const changeEvent = "arixa-multi-location-change";
const initial = { settings: defaultMultiLocationSettings, loaded: false, error: "" };
let snapshot = initial;

function read() {
  const stored = window.localStorage.getItem(storageKey(key));
  return stored ? validateMultiLocationSettings(JSON.parse(stored)) : { ...defaultMultiLocationSettings };
}
export function saveMultiLocationSettings(settings: MultiLocationSettings) {
  const next = validateMultiLocationSettings(settings);
  window.localStorage.setItem(storageKey(key), JSON.stringify(next));
  snapshot = { settings: next, loaded: true, error: "" };
  window.dispatchEvent(new Event(changeEvent));
  return next;
}
function subscribe(listener: () => void) {
  const update = () => {
    try { snapshot = { settings: read(), loaded: true, error: "" }; }
    catch (error) { snapshot = { ...snapshot, loaded: true, error: error instanceof Error ? error.message : "Could not load multi-location settings." }; }
    listener();
  };
  window.addEventListener(changeEvent, update);
  window.addEventListener("storage", update);
  queueMicrotask(update);
  return () => { window.removeEventListener(changeEvent, update); window.removeEventListener("storage", update); };
}
export function useMultiLocationSettings() { return useSyncExternalStore(subscribe, () => snapshot, () => initial); }
