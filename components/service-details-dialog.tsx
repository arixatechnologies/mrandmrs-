"use client";

import { useId, useState } from "react";
import { EntryDialog } from "./entry-dialog";
import type { EntryValues } from "@/lib/management-records";
import type { InventoryItem } from "@/lib/workspace-data";
import { serviceEditorValues } from "@/lib/service-details";
import { serviceCategoryKey, type ServiceCategory } from "@/lib/service-categories";

export function ServiceDetailsDialog({ service, categories, initialGroup, codes, onClose, onSave, onDelete }: { service?: InventoryItem; categories: ServiceCategory[]; initialGroup: string; codes: string[]; onClose: () => void; onSave: (values: EntryValues, group: string) => void; onDelete?: () => void }) {
  const [values, setValues] = useState(() => serviceEditorValues(service));
  const [group, setGroup] = useState(initialGroup);
  const codeList = useId();
  const update = (key: string, value: string | boolean) => setValues(current => ({ ...current, [key]: value }));
  const durations = [...new Set([...Array.from({ length: 288 }, (_, index) => (index + 1) * 5), Number(values.duration)])].sort((a, b) => a - b);
  const taxRates = [...new Set([0, 5, 12, 18, 28, Number(values.taxRate)])].sort((a, b) => a - b);
  return <EntryDialog title={service ? "Edit service" : "Add service"} variant="service-details-dialog" sections={[]} initial={{}} onClose={onClose} onSave={() => onSave(values, group)} footerStart={onDelete && <button className="service-dialog-delete" type="button" onClick={onDelete}>Delete</button>}>
    <div className="service-editor-grid">
      <label>Service name <sup>*</sup><input name="name" required value={String(values.name)} placeholder="Enter service name" onChange={event => update("name", event.target.value)} /></label>
      <label>Service duration <sup>*</sup><select name="duration" required value={String(values.duration)} onChange={event => update("duration", event.target.value)}>{durations.map(duration => <option key={duration} value={duration}>{duration} mins</option>)}</select></label>
      <label>Price <sup>*</sup><span className="service-price-field"><span aria-hidden="true">₹</span><input name="price" type="number" min="0" step="0.01" required value={String(values.price)} onChange={event => update("price", event.target.value)} /></span></label>
      <DiscountField label="Enter discount" field="discount" values={values} update={update} />
      <DiscountField label="Enter membership discount" field="membershipDiscount" values={values} update={update} />
      <label>Tax applicable<select name="taxRate" value={String(values.taxRate)} onChange={event => update("taxRate", event.target.value)}>{taxRates.map(rate => <option key={rate} value={rate}>{rate === 0 ? "Not Applicable" : `${rate}%`}</option>)}</select></label>
      <label>HSN / SAC code<input name="hsnCode" inputMode="numeric" maxLength={8} list={codeList} placeholder="Select or enter HSN / SAC code" value={String(values.hsnCode)} onChange={event => update("hsnCode", event.target.value)} /><datalist id={codeList}>{codes.map(code => <option key={code} value={code} />)}</datalist></label>
      <label>Category <sup>*</sup><select name="service-group" required value={group} onChange={event => setGroup(event.target.value)}>{categories.map(category => <option key={serviceCategoryKey(category)} value={serviceCategoryKey(category)}>{category.audience} — {category.name}</option>)}</select></label>
      <label className="service-booking-field service-editor-full"><input name="onlineBooking" type="checkbox" checked={values.onlineBooking === true} onChange={event => update("onlineBooking", event.target.checked)} />Allow online booking for this service</label>
      <label className="service-editor-full"><span className="service-description-label">Service description <span aria-live="polite">{String(values.description).length} / 1000</span></span><textarea name="description" maxLength={1000} value={String(values.description)} placeholder="Add a service description" onChange={event => update("description", event.target.value)} /></label>
      <p className="service-editor-full service-editor-note">Discount applies to new sales. Membership discount is saved for membership benefits; automatic membership redemption is not connected yet.</p>
    </div>
  </EntryDialog>;
}

function DiscountField({ label, field, values, update }: { label: string; field: "discount" | "membershipDiscount"; values: EntryValues; update: (key: string, value: string | boolean) => void }) {
  const key = `${field}Unit`;
  return <div className="service-discount-field"><label htmlFor={`service-${field}`}>{label}</label><div><input id={`service-${field}`} name={field} aria-label={label} type="number" min="0" step="0.01" value={String(values[field])} onChange={event => update(field, event.target.value)} /><div role="group" aria-label={`${label} unit`}>{(["percent", "amount"] as const).map(unit => <button key={unit} type="button" aria-label={`${label} ${unit === "percent" ? "percentage" : "amount"}`} aria-pressed={values[key] === unit} onClick={() => update(key, unit)}>{unit === "percent" ? "%" : "₹"}</button>)}</div></div></div>;
}
