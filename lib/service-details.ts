import type { InventoryItem } from "./workspace-data";
import type { EntryValues } from "./management-records";

export type ServiceDiscountUnit = "amount" | "percent";
export type ServiceDetails = {
  discount?: number;
  discountUnit?: ServiceDiscountUnit;
  membershipDiscount?: number;
  membershipDiscountUnit?: ServiceDiscountUnit;
  hsnCode?: string;
  onlineBooking?: boolean;
  description?: string;
};
const money = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export function validateServiceDetails(service: InventoryItem) {
  for (const [field, unitField, label] of [["discount", "discountUnit", "Discount"], ["membershipDiscount", "membershipDiscountUnit", "Membership discount"]] as const) {
    const value = service[field] ?? 0, unit = service[unitField] ?? "amount";
    if (!["amount", "percent"].includes(unit)) throw new Error(`Choose an amount or percentage for ${label.toLowerCase()}.`);
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || Math.abs(value * 100 - Math.round(value * 100)) > .00001) throw new Error(`${label} must be a non-negative number with at most two decimal places.`);
    if (value > (unit === "percent" ? 100 : service.price)) throw new Error(`${label} cannot exceed ${unit === "percent" ? "100%." : "the service price."}`);
  }
  if (service.onlineBooking !== undefined && typeof service.onlineBooking !== "boolean") throw new Error("Choose whether online booking is allowed.");
  if (service.description !== undefined && (typeof service.description !== "string" || service.description.length > 1000)) throw new Error("Service description must be no more than 1000 characters.");
  if (service.hsnCode !== undefined && (typeof service.hsnCode !== "string" || service.hsnCode !== "" && !/^\d{4,8}$/.test(service.hsnCode))) throw new Error("Enter an HSN / SAC code containing 4 to 8 digits, or leave it blank.");
}

// Prices are snapshotted when an item enters a cart. Never reprice saved drafts/invoices.
export function serviceSalePrice(service: InventoryItem) {
  const reduction = service.discountUnit === "percent" ? service.price * (service.discount ?? 0) / 100 : service.discount ?? 0;
  return money(Math.max(0, service.price - reduction));
}
export const allowsOnlineBooking = (service: InventoryItem) => service.onlineBooking !== false;

export function serviceEditorValues(service?: InventoryItem): EntryValues {
  return { name: service?.name ?? "", price: service ? String(service.price) : "", duration: String(service?.duration ?? 30), taxRate: String(service?.taxRate ?? 0), discount: String(service?.discount ?? 0), discountUnit: service?.discountUnit ?? "amount", membershipDiscount: String(service?.membershipDiscount ?? 0), membershipDiscountUnit: service?.membershipDiscountUnit ?? "amount", hsnCode: service?.hsnCode ?? "", onlineBooking: service?.onlineBooking !== false, description: service?.description ?? "" };
}
export function serviceFromEditor(values: EntryValues, base: InventoryItem): InventoryItem {
  const name = String(values.name ?? "").trim(), price = Number(values.price), duration = Number(values.duration), taxRate = Number(values.taxRate);
  if (!name) throw new Error("Enter a service name.");
  if (!String(values.price ?? "").trim() || !Number.isFinite(price) || price < 0 || Math.abs(price * 100 - Math.round(price * 100)) > .00001) throw new Error("Enter a non-negative price with at most two decimal places.");
  if (!Number.isSafeInteger(duration) || duration < 1 || duration > 1440) throw new Error("Service duration must be between 1 and 1440 minutes.");
  if (!String(values.taxRate ?? "").trim() || !Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) throw new Error("Select a valid tax rate between 0 and 100.");
  const record: InventoryItem = { ...base, name, price, duration, taxRate, discount: Number(values.discount ?? 0), discountUnit: values.discountUnit as ServiceDiscountUnit, membershipDiscount: Number(values.membershipDiscount ?? 0), membershipDiscountUnit: values.membershipDiscountUnit as ServiceDiscountUnit, hsnCode: String(values.hsnCode ?? "").trim(), onlineBooking: values.onlineBooking as boolean, description: String(values.description ?? "") };
  validateServiceDetails(record);
  return record;
}
