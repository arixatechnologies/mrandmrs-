import { indiaDate, transactionWindow, type TransactionRange } from "./transactions";
import type { CampaignDraft, Client, WhatsAppTemplate } from "./workspace-data";

export const templateCategories = ["Marketing", "Utility", "Authentication"] as const;
export const notificationTypes = ["Appointment Reminder", "Staff Appointment Scheduled", "Staff Appointment Rescheduled", "Staff Appointment Cancelled", "Service Reminders", "Campaign", "Summary Report", "Monthly Summary Report", "Product Stock Alert", "Gift Card", "Birthday", "Anniversary", "package purchase", "package redemption", "package expiry reminder", "membership expiry reminder", "loyalty points update", "prepaid balance update", "Redemption OTP"] as const;
export const legacyNotificationTypes = ["Invoice", "Appointment", "Reminder", "Greeting"] as const;
export type WhatsAppNotification = typeof notificationTypes[number] | typeof legacyNotificationTypes[number];
export const campaignTemplateVariables = [
  { name: "CUSTOMER_NAME", sample: "Jack" },
  { name: "BUSINESS_NAME", sample: "Aniq Studio Vizag" },
  { name: "CONTACT_NUMBER", sample: "1234567890" },
  { name: "LOCATION_NAME", sample: "Vizag" },
  { name: "TOTAL_DISCOUNT", sample: "Rs 50" },
  { name: "ONLINE_BOOKING_URL", sample: "https://vipsline.com/salon/" },
  { name: "VOUCHER_CODE", sample: "FREDFF" },
] as const;

export function insertTemplateVariable(message:string, name:string, start=message.length, end=start, limit=1024) {
  if (!campaignTemplateVariables.some(row=>row.name===name)) throw new Error("Choose a variable from the list.");
  const from=Math.min(message.length,Math.max(0,start)),to=Math.min(message.length,Math.max(from,end)),token="["+name+"]";
  const text=message.slice(0,from)+token+message.slice(to);
  if(text.length>limit)throw new Error("Keep the message within "+limit+" characters.");
  return {message:text,caret:from+token.length};
}
export const campaignAudiences = ["All clients", "Active clients", "Churn clients", "Inactive clients"] as const;

/** Editor values are always India wall time, regardless of the browser's timezone. */
export function campaignPlannedFields(value?: string) {
  if (!value || !Number.isFinite(Date.parse(value))) return { date: "", time: "" };
  const local = new Date(Date.parse(value) + 330 * 60000).toISOString();
  return { date: local.slice(0, 10), time: local.slice(11, 16) };
}

export function campaignPlannedAt(date: string, time: string, now = Date.now()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error("Choose a planned date and time (India time).");
  const timestamp = Date.parse(date + "T" + time + ":00+05:30");
  if (!Number.isFinite(timestamp) || new Date(timestamp + 330 * 60000).toISOString().slice(0, 16) !== date + "T" + time) throw new Error("Choose a valid planned date and time (India time).");
  if (timestamp <= now) throw new Error("Choose a future planned date and time (India time).");
  return new Date(timestamp).toISOString();
}

export function campaignRecipients(clients: Client[], audience: string) {
  const segment = ({ "Active clients": "active", "Churn clients": "churn", "Inactive clients": "inactive" } as Record<string, string>)[audience];
  // Explicit WhatsApp marketing consent is mandatory; a saved draft sends nothing.
  return clients.filter(client => client.archived !== true && client.importedPhoneUnverified !== true && client.segment !== "lead" && (!segment || client.segment === segment) && client.marketingWhatsAppNotification === true);
}

export function filterWhatsAppCampaigns(records: CampaignDraft[], query: string, range: TransactionRange, anchor: string, end = anchor, plannedOnly = false) {
  const window = transactionWindow(range, anchor, end), search = query.trim().toLowerCase();
  return records.filter(record => {
    if (record.channel !== "WhatsApp" || plannedOnly && !record.plannedAt) return false;
    const date = indiaDate(record.createdAt);
    return (!window || date >= window.from && date <= window.to) && (record.name ?? record.message).toLowerCase().includes(search);
  }).sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id);
}

export function filterWhatsAppTemplates(records: WhatsAppTemplate[], category: string, notification: string, status: string) {
  return records.filter(record => (!category || record.category === category) && (!notification || record.notification === notification) && (!status || record.status === status));
}

export function validIsoTimestamp(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value));
}

/** Local drafts cannot claim delivery, approval or a live provider schedule. */
export function validateWhatsAppDraft(record: Record<string, unknown>, template = false) {
  if (!Number.isSafeInteger(record.id) || Number(record.id) < 1 || typeof record.name !== "string" || !record.name.trim() || record.name.length > (template ? 120 : 200) || typeof record.message !== "string" || !record.message.trim() || record.message.length > 4096 || record.status !== "Draft" || !validIsoTimestamp(record.createdAt)) throw new Error("Enter a name and message for the WhatsApp draft.");
  if (template) {
    if (!templateCategories.includes(record.category as typeof templateCategories[number]) || !([...notificationTypes,...legacyNotificationTypes] as readonly unknown[]).includes(record.notification) || !validIsoTimestamp(record.updatedAt)) throw new Error("Choose valid template details.");
    for (const [key, max] of [["language", 40], ["phone", 30], ["headerText", 60], ["footer", 60]] as const) if (record[key] !== undefined && (typeof record[key] !== "string" || record[key].length > max)) throw new Error("Invalid template " + key + ".");
    if (record.headerType !== undefined && !["None", "Text", "Image", "Video"].includes(String(record.headerType))) throw new Error("Choose a valid header type.");
    if (record.headerMedia !== undefined && (typeof record.headerMedia !== "string" || record.headerMedia.length > 160000 || record.headerMedia && !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(record.headerMedia) && !safeLink(record.headerMedia))) throw new Error("Choose a valid header image or HTTPS media URL.");
    if (record.variables !== undefined) {
      if (!Array.isArray(record.variables) || record.variables.length > 30) throw new Error("Add up to 30 template variables.");
      const names = new Set();
      for (const row of record.variables) { if (!row || typeof row.name !== "string" || !/^[A-Z][A-Z0-9_]{0,39}$/.test(row.name) || names.has(row.name) || typeof row.sample !== "string" || !row.sample.trim() || row.sample.length > 100) throw new Error("Enter unique variable names and examples."); names.add(row.name); }
    }
    if (record.buttons !== undefined) {
      if (!Array.isArray(record.buttons) || record.buttons.length > 3) throw new Error("Add up to three template buttons.");
      const ids = new Set();
      for (const row of record.buttons) { if (!row || typeof row.id !== "string" || !row.id || ids.has(row.id) || !["URL", "Phone", "Quick Reply"].includes(row.type) || typeof row.text !== "string" || !row.text.trim() || row.text.length > 25 || typeof row.value !== "string" || row.value.length > 2000 || row.type === "URL" && !safeLink(row.value) || row.type === "Phone" && !/^\+?\d{10,15}$/.test(row.value)) throw new Error("Enter valid button labels and destinations."); ids.add(row.id); }
    }
  } else {
    if (!campaignAudiences.includes(record.audience as typeof campaignAudiences[number])) throw new Error("Choose a valid target audience.");
    if (record.plannedAt !== undefined && !validIsoTimestamp(record.plannedAt)) throw new Error("Enter a valid planned campaign date.");
    if (record.templateId !== undefined && (!Number.isSafeInteger(record.templateId) || Number(record.templateId) < 1)) throw new Error("Choose a valid template.");
  }
}

function safeLink(value:string) { try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password; } catch { return false; } }
