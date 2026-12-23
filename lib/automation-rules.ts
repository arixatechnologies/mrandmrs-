import type { Automation, InventoryItem, WhatsAppTemplate } from "./workspace-data";

export const greetingTypes = ["Birthday", "Anniversary"] as const;
export const automationSegments = ["All clients", "Active clients", "Inactive clients", "Churn clients"] as const;
export const reminderIntervals = [7, 14, 15, 21, 30, 45, 60, 90, 120, 180, 365];
export type AutomationKind = "Service Reminder" | "Greeting";
export type AutomationInput = {
  kind: AutomationKind; name: string; channel: "WhatsApp" | "SMS"; message: string;
  templateName: string; templateId?: number; serviceIds: number[]; days: number;
  reminderCount: number; greetingType: string; segment: string;
};

export function automationKind(record: Automation): AutomationKind | null {
  return record.kind ?? (record.id === "reminders" ? "Service Reminder" : record.id === "greetings" ? "Greeting" : null);
}

/** Structured rules are drafts, never evidence of a provider or a running job.
 * Historical simple automation records remain readable without migration. */
export function validateAutomation(record: Automation) {
  if (record.kind === undefined) return;
  if (!["Service Reminder", "Greeting"].includes(record.kind) || typeof record.id !== "string" || !record.id || record.id.length > 100) throw new Error("Choose a valid automation type.");
  if (typeof record.name !== "string" || !record.name.trim() || record.name.length > 200) throw new Error("Enter a name within 200 characters.");
  if (!["WhatsApp", "SMS"].includes(record.channel) || typeof record.message !== "string" || !record.message.trim() || record.message.length > 4000) throw new Error("Choose a notification type and message template.");
  if (record.enabled !== false) throw new Error("Delivery is not connected. Automation rules must remain drafts.");
  if (typeof record.templateName !== "string" || !record.templateName.trim() || record.templateName.length > 200 || record.templateId !== undefined && (!Number.isSafeInteger(record.templateId) || record.templateId < 1 || record.channel !== "WhatsApp")) throw new Error("Choose a valid message template.");
  if (!Array.isArray(record.serviceIds) || new Set(record.serviceIds).size !== record.serviceIds.length || record.serviceIds.some(id => !Number.isSafeInteger(id) || id < 1)) throw new Error("Choose valid services without duplicates.");
  if (record.kind === "Service Reminder" && (!record.serviceIds.length || !Number.isSafeInteger(record.days) || record.days < 1 || record.days > 3650 || !Number.isSafeInteger(record.reminderCount) || record.reminderCount! < 1 || record.reminderCount! > 10)) throw new Error("Choose services, a reminder interval and a reminder count from 1 to 10.");
  if (record.kind === "Greeting" && (!greetingTypes.includes(record.greetingType as typeof greetingTypes[number]) || !automationSegments.includes(record.segment as typeof automationSegments[number]) || record.days !== 0 || record.serviceIds.length)) throw new Error("Choose a greeting type and customer segment.");
  for (const field of [record.createdAt, record.updatedAt]) if (field !== undefined && (typeof field !== "string" || !Number.isFinite(Date.parse(field)))) throw new Error("Invalid automation date.");
}

export function buildAutomation(input: AutomationInput, services: InventoryItem[], templates: WhatsAppTemplate[], existing?: Automation, now = new Date().toISOString(), id = crypto.randomUUID()): Automation {
  const record: Automation = { id: existing?.id ?? id, kind: input.kind, name: input.name.trim(), channel: input.channel, message: input.message.trim(), templateName: input.templateName.trim(), ...(input.channel === "WhatsApp" && input.templateId ? { templateId: input.templateId } : {}), serviceIds: input.kind === "Service Reminder" ? input.serviceIds : [], days: input.kind === "Service Reminder" ? input.days : 0, ...(input.kind === "Service Reminder" ? { reminderCount: input.reminderCount } : { greetingType: input.greetingType as "Birthday" | "Anniversary", segment: input.segment }), enabled: false, createdAt: existing?.createdAt ?? now, updatedAt: now };
  validateAutomation(record);
  if (record.kind === "Service Reminder" && record.serviceIds!.some(id => !services.some(service => service.id === id))) throw new Error("A selected service is no longer available. Choose it again.");
  if (record.channel === "WhatsApp") {
    const template = templates.find(template => template.id === record.templateId);
    const expected = record.kind === "Service Reminder" ? ["Service Reminders", "Reminder"] : [record.greetingType, "Greeting"];
    if (!template || !expected.includes(template.notification)) throw new Error("Choose a matching WhatsApp template for this rule.");
    record.message = template.message; record.templateName = template.name;
    validateAutomation(record);
  }
  return record;
}
