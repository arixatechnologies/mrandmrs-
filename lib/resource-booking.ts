import type { Appointment } from "./workspace-data";
import { minutes } from "./appointments";
import type { ResourceSettings } from "./operational-settings";

export function resourceSlots(appointment: Appointment) {
  let start = minutes(appointment.time);
  return (appointment.items ?? []).map(item => { const slot = { resourceId: item.resourceId, start, end: start + item.duration }; start = slot.end; return slot; });
}
const cancelled = (record: Appointment) => ["Cancelled", "No show"].includes(record.status);
const bookingKey = (record: Appointment) => JSON.stringify([record.date, record.time, cancelled(record), record.items?.map(item => [item.duration, item.resourceId])]);
/** Current configuration applies to new/rescheduled assignments, not historic bookings. */
export function validateResourceBooking(record: Appointment, records: Appointment[], config: ResourceSettings, previous?: Appointment) {
  if (!config.enabled || cancelled(record) || previous && bookingKey(previous) === bookingKey(record)) return;
  const slots = resourceSlots(record);
  if (config.required && (!slots.length || slots.some(slot => !slot.resourceId))) throw new Error("Select a resource for every appointment service.");
  for (const slot of slots) {
    if (!slot.resourceId) continue;
    const resource = config.resources.find(item => item.id === slot.resourceId && item.active);
    if (!resource) throw new Error("Choose an active resource from Resource Management.");
    if (records.some(other => other.id !== record.id && other.date === record.date && !cancelled(other) && resourceSlots(other).some(existing => existing.resourceId === slot.resourceId && slot.start < existing.end && slot.end > existing.start))) throw new Error(`${resource.name} is already booked at this time. Choose another resource or time.`);
  }
}
/** Public customers need not see private resource names or appointment diaries. */
export function assignOnlineResource(record: Appointment, records: Appointment[], config: ResourceSettings): Appointment {
  if (!config.enabled || !config.required) return record;
  for (const resource of config.resources.filter(item => item.active)) {
    const candidate = { ...record, items: record.items?.map(item => ({ ...item, resourceId: resource.id })) };
    try { validateResourceBooking(candidate, records, config); return candidate; } catch { /* Try the next active resource. */ }
  }
  throw new Error("No resource is available at this time.");
}
