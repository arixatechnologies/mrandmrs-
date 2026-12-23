import type { InventoryItem, StaffSetting } from "./workspace-data";

export type ClosedDates = { startDate: string; endDate: string; description: string };
export type TimeOffType = { name: string; category?: "Leave" | "Permission" };
export type CommissionRate = { itemId: number; category: "services" | "products"; type: "percent" | "fixed"; value: number };
export type CommissionTarget = { amount: number; category: "all" | "services" | "products"; type: "percent" | "fixed"; value: number };
export type CommissionProfile = { name: string; mode: "item" | "target"; includingTax: boolean; rates: CommissionRate[]; target?: CommissionTarget };

export function validatePolicyDate(date: string) {
  const value = new Date(`${date}T00:00:00Z`);
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(value.getTime()) || value.toISOString().slice(0, 10) !== date) throw new Error("Choose valid start and end dates.");
}
export function validateClosedDates(input: ClosedDates, records: readonly StaffSetting[] = [], editingId?: number): ClosedDates {
  if (!input) throw new Error("Enter closed-date details.");
  validatePolicyDate(input.startDate); validatePolicyDate(input.endDate);
  if (input.endDate < input.startDate) throw new Error("End date must be on or after the start date.");
  if (typeof input.description !== "string" || !input.description.trim() || input.description.trim().length > 500) throw new Error("Enter a description within 500 characters.");
  if (records.some(record => record.id !== editingId && record.kind === "Business Closed Dates" && record.closedDates && record.closedDates.startDate <= input.endDate && record.closedDates.endDate >= input.startDate)) throw new Error("Business closed dates already overlap this range.");
  return { startDate: input.startDate, endDate: input.endDate, description: input.description.trim() };
}
export function businessClosureOnDate(records: readonly StaffSetting[], date: string) {
  return records.find(record => record.kind === "Business Closed Dates" && record.closedDates && record.closedDates.startDate <= date && record.closedDates.endDate >= date);
}
export function validateTimeOffType(input: TimeOffType, records: readonly StaffSetting[] = [], editingId?: number): TimeOffType {
  if (!input || typeof input.name !== "string" || !input.name.trim() || input.name.trim().length > 80) throw new Error("Enter a time-off type name within 80 characters.");
  const name = input.name.trim();
  if (input.category !== undefined && !["Leave", "Permission"].includes(input.category)) throw new Error("Choose Leave or Permission.");
  if (records.some(record => record.id !== editingId && record.kind === "Time off type" && record.name.trim().toLowerCase() === name.toLowerCase())) throw new Error("This time-off type already exists.");
  return { name, ...(input.category ? { category: input.category } : {}) };
}
export function reorderTimeOffTypes(records: readonly StaffSetting[], fromId: number, toId: number): StaffSetting[] {
  const types = records.filter(record => record.kind === "Time off type"), from = types.findIndex(record => record.id === fromId), to = types.findIndex(record => record.id === toId);
  if (from < 0 || to < 0 || from === to) return [...records];
  types.splice(to, 0, types.splice(from, 1)[0]);
  let index = 0;
  return records.map(record => record.kind === "Time off type" ? types[index++] : record);
}
export function validateCommissionValue(type: string, value: number) {
  if (!["percent", "fixed"].includes(type) || !Number.isFinite(value) || value < 0 || value > (type === "percent" ? 100 : 1_000_000) || Math.abs(value * 100 - Math.round(value * 100)) > 0.00001) throw new Error(type === "percent" ? "Enter a percentage from 0 to 100 with at most two decimals." : "Enter a fixed amount from 0 to 1000000 with at most two decimals.");
}
export function validateCommissionProfile(input: CommissionProfile, records: readonly StaffSetting[] = [], editingId?: number): CommissionProfile {
  if (!input || typeof input.name !== "string" || !input.name.trim() || input.name.trim().length > 100) throw new Error("Enter a profile name within 100 characters.");
  const name = input.name.trim();
  if (records.some(record => record.id !== editingId && record.kind === "Commission Profile" && record.name.trim().toLowerCase() === name.toLowerCase())) throw new Error("A commission profile with this name already exists.");
  if (!["item", "target"].includes(input.mode) || typeof input.includingTax !== "boolean" || !Array.isArray(input.rates) || input.rates.length > 5000) throw new Error("Enter valid commission profile details.");
  const keys = new Set<string>();
  const rates = input.rates.map(rate => {
    if (!rate || !["services", "products"].includes(rate.category) || !Number.isSafeInteger(rate.itemId) || rate.itemId < 1) throw new Error("Select a valid commission item.");
    validateCommissionValue(rate.type, rate.value);
    const key = `${rate.category}:${rate.itemId}`;
    if (keys.has(key)) throw new Error("An item can only have one commission rule.");
    keys.add(key); return { itemId: rate.itemId, category: rate.category, type: rate.type, value: rate.value };
  });
  if (input.mode === "target") {
    const target = input.target;
    if (!target || !["all", "services", "products"].includes(target.category) || !Number.isFinite(target.amount) || target.amount <= 0 || target.amount > 1_000_000_000 || Math.abs(target.amount * 100 - Math.round(target.amount * 100)) > 0.00001) throw new Error("Enter a positive sales target with at most two decimals.");
    validateCommissionValue(target.type, target.value);
    return { name, mode: input.mode, includingTax: input.includingTax, rates, target: { amount: target.amount, category: target.category, type: target.type, value: target.value } };
  }
  return { name, mode: input.mode, includingTax: input.includingTax, rates };
}
export function commissionItemBase(item: InventoryItem, includingTax: boolean) {
  return Math.round((item.price * (includingTax ? 1 + (item.taxRate ?? 0) / 100 : 1) + Number.EPSILON) * 100) / 100;
}
export function commissionItemAmount(item: InventoryItem, rate: CommissionRate, includingTax: boolean) {
  validateCommissionValue(rate.type, rate.value);
  return Math.round(((rate.type === "percent" ? commissionItemBase(item, includingTax) * rate.value / 100 : rate.value) + Number.EPSILON) * 100) / 100;
}
