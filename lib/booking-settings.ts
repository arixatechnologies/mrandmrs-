/** Optional fields keep older saved booking settings readable without migration. */
export const bookingDays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
export const socialPlatforms = ["Instagram", "Facebook", "Google", "WhatsApp", "Pinterest", "LinkedIn", "YouTube", "X"] as const;
export type SocialPlatform = typeof socialPlatforms[number];
export type BookingHour = { day: typeof bookingDays[number]; enabled: boolean; start: string; end: string };
export type BookingPhoto = { id: string; url: string; label: string };
export type BookingSocial = { platform: SocialPlatform; value: string; enabled: boolean };
export type BookingEditorSettings = {
  slug?: string; gallery?: BookingPhoto[]; weeklyHours?: BookingHour[]; showStaff?: boolean;
  highlights?: string[]; additionalInfo?: string; socialChannels?: BookingSocial[];
  buttonShape?: "pill" | "rounded" | "rectangle"; theme?: "system" | "light" | "dark";
  embedHeight?: number; publicBookingUrl?: string;
};
type LegacyBooking = { name: string; hours: string; social: string } & BookingEditorSettings;
export function bookingEditorValues(settings: LegacyBooking) {
  const times = settings.hours.match(/\b\d{2}:\d{2}\b/g);
  return {
    slug: settings.slug ?? settings.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60),
    gallery: settings.gallery ?? [],
    weeklyHours: settings.weeklyHours ?? bookingDays.map(day => ({ day, enabled: true, start: times?.[0] ?? "09:00", end: times?.[1] ?? "21:00" })),
    showStaff: settings.showStaff ?? true,
    // Do not invent promises such as instant confirmation or free cancellation.
    highlights: settings.highlights ?? ["", "", ""], additionalInfo: settings.additionalInfo ?? "",
    socialChannels: settings.socialChannels ?? socialPlatforms.map(platform => ({ platform, value: platform === "Instagram" ? settings.social : "", enabled: platform === "Instagram" && !!settings.social })),
    buttonShape: settings.buttonShape ?? "pill", theme: settings.theme ?? "system",
    embedHeight: settings.embedHeight ?? 680, publicBookingUrl: settings.publicBookingUrl ?? "",
  };
}
export function safeBookingUrl(value: string) {
  try { const url = new URL(value); return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? url.href : ""; } catch { return ""; }
}
export function bookingSocialUrl(platform: SocialPlatform, value: string) {
  const text = value.trim(); if (!text) return "";
  if (/^https?:\/\//i.test(text)) return safeBookingUrl(text);
  if (platform === "WhatsApp") { const phone = text.replace(/[^\d]/g, ""); return /^\d{10,15}$/.test(phone) ? "https://wa.me/" + (phone.length === 10 ? "91" : "") + phone : ""; }
  if (platform === "Google") return /^ChI[\w-]+$/.test(text) ? "https://www.google.com/maps/place/?q=place_id:" + encodeURIComponent(text) : "";
  const domains = { Instagram: "instagram.com", Facebook: "facebook.com", Pinterest: "pinterest.com", LinkedIn: "linkedin.com/company", YouTube: "youtube.com", X: "x.com" };
  if (!/^[\w.@/-]+$/.test(text) || text.includes(":")) return "";
  const domain = domains[platform]; return text.startsWith(domain + "/") ? "https://" + text : "https://" + domain + "/" + text.replace(/^@/, platform === "YouTube" ? "@" : "");
}
const clock = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
export function validateBookingEditor(input: Record<string, unknown>) {
  for (const [key, max] of [["slug", 60], ["additionalInfo", 600], ["publicBookingUrl", 2000]] as const) if (input[key] !== undefined && (typeof input[key] !== "string" || input[key].length > max)) throw new Error("Invalid booking " + key + ".");
  if (input.slug && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(input.slug))) throw new Error("Use lowercase letters, numbers and single hyphens for the booking page ID.");
  if (input.publicBookingUrl && !safeBookingUrl(String(input.publicBookingUrl))) throw new Error("Enter a complete http:// or https:// public booking URL without credentials.");
  if (input.showStaff !== undefined && typeof input.showStaff !== "boolean") throw new Error("Invalid staff display setting.");
  if (input.buttonShape !== undefined && !["pill", "rounded", "rectangle"].includes(String(input.buttonShape))) throw new Error("Choose a valid button shape.");
  if (input.theme !== undefined && !["system", "light", "dark"].includes(String(input.theme))) throw new Error("Choose a valid booking theme.");
  if (input.embedHeight !== undefined && (!Number.isSafeInteger(input.embedHeight) || Number(input.embedHeight) < 400 || Number(input.embedHeight) > 1000)) throw new Error("Frame height must be between 400 and 1000 px.");
  if (input.highlights !== undefined && (!Array.isArray(input.highlights) || input.highlights.length !== 3 || input.highlights.some(value => typeof value !== "string" || value.length > 60))) throw new Error("Enter three trust highlights of up to 60 characters each.");
  if (input.weeklyHours !== undefined) {
    if (!Array.isArray(input.weeklyHours) || input.weeklyHours.length !== 7) throw new Error("Enter business hours for all seven days.");
    input.weeklyHours.forEach((row: BookingHour, i: number) => { if (!row || row.day !== bookingDays[i] || typeof row.enabled !== "boolean" || !clock(row.start) || !clock(row.end) || (row.enabled && row.end <= row.start)) throw new Error("Business closing time must be after opening time for " + bookingDays[i] + "."); });
  }
  if (input.socialChannels !== undefined) {
    if (!Array.isArray(input.socialChannels) || input.socialChannels.length !== socialPlatforms.length) throw new Error("Invalid social media settings.");
    input.socialChannels.forEach((row: BookingSocial, i: number) => { if (!row || row.platform !== socialPlatforms[i] || typeof row.enabled !== "boolean" || typeof row.value !== "string" || row.value.length > 2000 || (row.enabled && !bookingSocialUrl(row.platform, row.value))) throw new Error("Enter a valid " + socialPlatforms[i] + " link before enabling it."); });
  }
  if (input.gallery !== undefined) {
    if (!Array.isArray(input.gallery) || input.gallery.length > 10) throw new Error("Add up to ten business photos.");
    const ids = new Set<string>();
    for (const row of input.gallery as BookingPhoto[]) {
      if (!row || typeof row.id !== "string" || !row.id || ids.has(row.id) || typeof row.label !== "string" || row.label.length > 100 || typeof row.url !== "string" || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(row.url) || row.url.length > 160_000) throw new Error("Choose a valid compressed business photo with a unique ID.");
      ids.add(row.id);
    }
  }
}
export function validateBookingHours(date: string, time: string, duration: number, hours: BookingHour[]) {
  const day = new Date(date + "T12:00:00Z").getUTCDay(), row = hours[(day + 6) % 7];
  const minutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
  if (!row?.enabled || minutes(time) < minutes(row.start) || minutes(time) + duration > minutes(row.end)) throw new Error("Choose a time within the saved business hours, including the full service duration.");
}
export function bookingEmbedCode(url: string, name: string, height: number) {
  if (!safeBookingUrl(url)) return "";
  const escape = (value: string) => value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return `<iframe\n  src="${escape(url)}"\n  width="100%"\n  height="${height}"\n  title="Book an appointment at ${escape(name)}"\n  style="border:0"\n  loading="lazy">\n</iframe>`;
}
