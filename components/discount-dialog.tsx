"use client";

import { useState } from "react";
import type { ManagedPlan } from "@/lib/workspace-data";
import { discountPlan, type DiscountForm } from "@/lib/discounts";
import { indiaDate } from "@/lib/transactions";
import { EntryDialog } from "./entry-dialog";
import { FormattedDateInput } from "./formatted-date-input";

export function DiscountDialog({ plan, onClose, onSave }: { plan: ManagedPlan | null; onClose: () => void; onSave: (plan: Omit<ManagedPlan, "id">) => void }) {
  const [form, setForm] = useState<DiscountForm>(() => {
    const today = indiaDate(new Date().toISOString());
    return { name: plan?.name ?? "", value: plan ? String(plan.value) : "", type: plan?.type === "Fixed amount" ? "Fixed amount" : "Percentage", minimum: plan ? String(plan.minimum ?? 0) : "", validFrom: plan ? plan.validFrom ?? "" : today, validTill: plan ? plan.validTill ?? "" : today };
  });
  const update = <K extends keyof DiscountForm>(field: K, value: DiscountForm[K]) => setForm(current => ({ ...current, [field]: value }));
  return <EntryDialog title={plan ? "Edit Discount" : "Add Discount"} variant="discount-dialog" sections={[]} initial={{}} onClose={onClose} onSave={() => onSave(discountPlan(form, plan))}>
    <div className="discount-form-fields">
      <label htmlFor="discount-name">Discount name <sup>*</sup><input id="discount-name" name="discount-name" required value={form.name} placeholder="Enter Discount name" onChange={event => update("name", event.target.value)} /></label>
      <div className="discount-value-field"><label htmlFor="discount-value">Discount value <sup>*</sup></label><div className="discount-value-controls"><div role="group" aria-label="Discount value type"><button type="button" aria-label="Discount percentage" aria-pressed={form.type === "Percentage"} onClick={() => update("type", "Percentage")}>%</button><button type="button" aria-label="Discount amount in rupees" aria-pressed={form.type === "Fixed amount"} onClick={() => update("type", "Fixed amount")}>₹</button></div><input id="discount-value" name="discount-value" type="number" inputMode="decimal" required min="0.01" step="0.01" max={form.type === "Percentage" ? 100 : undefined} value={form.value} placeholder="Enter value in price or percentage" onChange={event => update("value", event.target.value)} /></div></div>
      <label htmlFor="discount-minimum">Minimum Bag Value <sup>*</sup><input id="discount-minimum" name="discount-minimum" type="number" inputMode="decimal" required min="0" step="0.01" value={form.minimum} placeholder="Enter Minimum Bag Value" onChange={event => update("minimum", event.target.value)} /></label>
      <div className="discount-date-fields"><label htmlFor="discount-from">From Date<FormattedDateInput id="discount-from" name="discount-from" value={form.validFrom} onChange={event => update("validFrom", event.target.value)} /></label><label htmlFor="discount-till">To Date<FormattedDateInput id="discount-till" name="discount-till" min={form.validFrom || undefined} value={form.validTill} onChange={event => update("validTill", event.target.value)} /></label></div>
    </div>
  </EntryDialog>;
}
