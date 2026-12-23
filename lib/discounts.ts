import type { ManagedPlan } from "./workspace-data";

export type DiscountForm = { name: string; value: string; type: "Percentage" | "Fixed amount"; minimum: string; validFrom: string; validTill: string };
export function discountPlan(form: DiscountForm, previous?: ManagedPlan | null): Omit<ManagedPlan, "id"> {
  if (!form.name.trim()) throw new Error("Enter a discount name.");
  if (!["Percentage", "Fixed amount"].includes(form.type)) throw new Error("Choose % or ₹ for the discount value.");
  const value = Number(form.value), minimum = Number(form.minimum);
  if (!form.value.trim() || !Number.isFinite(value) || value <= 0) throw new Error("Enter a discount value greater than zero.");
  if (form.type === "Percentage" && value > 100) throw new Error("Discount percentage cannot exceed 100.");
  if (!form.minimum.trim() || !Number.isFinite(minimum) || minimum < 0) throw new Error("Enter a minimum bag value of zero or more.");
  if ([value, minimum].some(amount => Math.abs(amount * 100 - Math.round(amount * 100)) > 0.00001)) throw new Error("Use no more than two decimal places.");
  for (const date of [form.validFrom, form.validTill]) if (date) {
    const parsed = new Date(date + "T00:00:00Z");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) throw new Error("Choose a valid from and to date.");
  }
  if (form.validFrom && form.validTill && form.validTill < form.validFrom) throw new Error("To Date must be on or after From Date.");
  return { name: form.name.trim(), value, type: form.type, minimum, validFrom: form.validFrom, validTill: form.validTill, active: previous?.active ?? true, services: previous?.services ?? "All services", validity: previous?.validity ?? "Custom range" };
}
