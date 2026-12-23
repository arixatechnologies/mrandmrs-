export type LoyaltyScope = "location" | "global";
export type LinkedLocation = { id: string; name: string };
export type OutletGroup = { name: string; locations: LinkedLocation[]; masterLocationId: string; active?: boolean };
export type MultiLocationSettings = { group: OutletGroup | null; membershipScope: LoyaltyScope; packageScope: LoyaltyScope; onlineBooking: boolean };

export const defaultMultiLocationSettings: MultiLocationSettings = { group: null, membershipScope: "location", packageScope: "location", onlineBooking: false };
export const canEnableMultiLocationBooking = (settings: MultiLocationSettings) => Boolean(settings.group && settings.group.active !== false && settings.group.locations.length >= 2);

export function validateMultiLocationSettings(value: unknown): MultiLocationSettings {
  if (!value || typeof value !== "object") throw new Error("Multi-location settings are invalid.");
  const settings = value as MultiLocationSettings;
  if (!["location", "global"].includes(settings.membershipScope) || !["location", "global"].includes(settings.packageScope) || typeof settings.onlineBooking !== "boolean") throw new Error("Choose valid loyalty and booking settings.");
  if (settings.group === null) {
    if (settings.membershipScope !== "location" || settings.packageScope !== "location" || settings.onlineBooking) throw new Error("Create an outlet group before enabling shared programs or booking.");
    return { ...defaultMultiLocationSettings };
  }
  const group = settings.group;
  if (!group || typeof group.name !== "string" || !group.name.trim()) throw new Error("Enter an outlet group name.");
  if (group.active !== undefined && typeof group.active !== "boolean") throw new Error("Choose a valid group status.");
  if (!Array.isArray(group.locations) || !group.locations.length) throw new Error("Add at least one location to the group.");
  const names = new Set<string>();
  const ids = new Set<string>();
  const locations = group.locations.map((location) => {
    if (!location || typeof location.id !== "string" || !location.id || typeof location.name !== "string" || !location.name.trim()) throw new Error("Enter a name for every linked location.");
    const name = location.name.trim();
    if (names.has(name.toLowerCase()) || ids.has(location.id)) throw new Error("Each linked location must have a unique name.");
    names.add(name.toLowerCase()); ids.add(location.id);
    return { id: location.id, name };
  });
  if (!ids.has(group.masterLocationId)) throw new Error("Choose a master location from the linked locations.");
  if (settings.onlineBooking && locations.length < 2) throw new Error("Link at least two locations before enabling multi-location online booking.");
  if (settings.onlineBooking && group.active === false) throw new Error("Activate the outlet group before enabling online booking.");
  return { group: { name: group.name.trim(), locations, masterLocationId: group.masterLocationId, ...(group.active !== undefined ? { active: group.active } : {}) }, membershipScope: settings.membershipScope, packageScope: settings.packageScope, onlineBooking: settings.onlineBooking };
}
