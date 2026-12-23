"use client";

import { useState } from "react";
import { Info, Pencil, Trash2 } from "lucide-react";
import { EntryDialog } from "./entry-dialog";
import { PolicyNotice } from "./staff-policy-pages";
import { useWorkspaceData } from "@/lib/workspace-store";
import { nextId, type StaffSetting } from "@/lib/workspace-data";
import { commissionItemAmount, commissionItemBase, validateCommissionProfile, validateCommissionValue, type CommissionProfile, type CommissionRate, type CommissionTarget } from "@/lib/staff-policies";
import { formatINR } from "@/lib/money";

export function CommissionProfiles() {
  const [records, setRecords] = useWorkspaceData("staffSettings");
  const [editor, setEditor] = useState<StaffSetting | "new" | null>(null);
  const [notice, setNotice] = useState("");
  const profiles = records.filter(record => record.kind === "Commission Profile");
  const existing = editor && editor !== "new" ? editor : undefined;
  function save(input: CommissionProfile) {
    const details = validateCommissionProfile(input, records, existing?.id);
    if (!setRecords(entries => {
      validateCommissionProfile(details, entries, existing?.id);
      const record: StaffSetting = { id: existing?.id ?? nextId(entries), kind: "Commission Profile", name: details.name, value: details.mode === "item" ? "Commission by item" : "Commission by target", commissionProfile: details };
      return existing ? entries.map(entry => entry.id === existing.id ? record : entry) : [...entries, record];
    })) throw new Error("Commission profile could not be saved. Your entries are still available.");
    setEditor(null); setNotice("Commission profile saved.");
  }
  return <section className="staff-policy-page" aria-label="Commission profiles">
    <div className="staff-policy-toolbar"><span /><button type="button" className="ops-primary" onClick={() => setEditor("new")}>Add commission profile</button></div>
    <div className="staff-policy-scroll"><table className="staff-policy-table"><thead><tr><th>PROFILE NAME</th><th>COMMISSION TYPE</th><th>CALCULATION</th><th>RULES / TARGET</th><th>ACTIONS</th></tr></thead><tbody>{profiles.length ? profiles.map(record => <tr key={record.id}><td>{record.name}</td><td>{record.commissionProfile?.mode === "target" ? "Commission by target" : record.commissionProfile ? "Commission by item" : "Legacy setting"}</td><td>{record.commissionProfile ? record.commissionProfile.includingTax ? "Including tax" : "Excluding tax" : "—"}</td><td>{record.commissionProfile?.mode === "target" ? formatINR(record.commissionProfile.target!.amount) : record.commissionProfile ? `${record.commissionProfile.rates.length} item rules` : record.value}</td><td><button type="button" aria-label={`Edit commission profile ${record.name}`} onClick={() => setEditor(record)}><Pencil size={17} /></button><button type="button" aria-label={`Delete commission profile ${record.name}`} onClick={() => { if (window.confirm(`Delete commission profile “${record.name}”?`) && setRecords(entries => entries.filter(entry => entry.id !== record.id))) setNotice("Commission profile deleted."); }}><Trash2 size={17} /></button></td></tr>) : <tr><td colSpan={5} className="staff-policy-empty">No commission profiles added.</td></tr>}</tbody></table></div>
    <p className="schedule-help">Profiles configure commission rules and item previews. Staff payroll and automatic commission payouts are not connected.</p>
    {editor && <CommissionDialog key={editor === "new" ? "new" : editor.id} record={existing} onClose={() => setEditor(null)} onSave={save} />}
    <PolicyNotice text={notice} onClose={() => setNotice("")} />
  </section>;
}

function CommissionDialog({ record, onClose, onSave }: { record?: StaffSetting; onClose: () => void; onSave: (values: CommissionProfile) => void }) {
  const [services] = useWorkspaceData("services"), [products] = useWorkspaceData("products");
  const profile = record?.commissionProfile;
  const [name, setName] = useState(profile?.name ?? record?.name ?? "");
  const [mode, setMode] = useState<CommissionProfile["mode"]>(profile?.mode ?? "item");
  const [includingTax, setIncludingTax] = useState(profile?.includingTax ?? false);
  const [category, setCategory] = useState<CommissionRate["category"]>("services");
  const [rates, setRates] = useState<CommissionRate[]>(profile?.rates ?? []);
  const [rateType, setRateType] = useState<CommissionRate["type"]>(profile?.rates.find(rate => rate.category === "services")?.type ?? "percent");
  const [bulk, setBulk] = useState("");
  const [error, setError] = useState("");
  const [target, setTarget] = useState<CommissionTarget>(profile?.target ?? { amount: 0, category: "all", type: "percent", value: 0 });
  const inventory = category === "services" ? services : products;
  function rule(itemId: number): CommissionRate { return rates.find(rate => rate.itemId === itemId && rate.category === category) ?? { itemId, category, type: rateType, value: 0 }; }
  function changeRate(itemId: number, value: number) { setRates(entries => [...entries.filter(rate => !(rate.itemId === itemId && rate.category === category)), { ...rule(itemId), value }]); setError(""); }
  function changeCategory(value: CommissionRate["category"]) { setCategory(value); setRateType(rates.find(rate => rate.category === value)?.type ?? "percent"); setBulk(""); setError(""); }
  function changeRateType(type: CommissionRate["type"]) {
    setRateType(type); setBulk(""); setRates(entries => [...entries.filter(rate => rate.category !== category), ...inventory.map(item => ({ itemId: item.id, category, type, value: 0 }))]); setError("");
  }
  function applyAll() {
    try {
      if (!bulk.trim()) throw new Error("Enter the commission to apply.");
      validateCommissionValue(rateType, Number(bulk));
      setRates(entries => [...entries.filter(rate => rate.category !== category), ...inventory.map(item => ({ itemId: item.id, category, type: rateType, value: Number(bulk) }))]); setError("");
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Enter a valid commission."); }
  }
  function save() {
    const currentRates: CommissionRate[] = [...services.map(item => ({ category: "services" as const, item })), ...products.map(item => ({ category: "products" as const, item }))].map(({ category: itemCategory, item }) => rates.find(rate => rate.category === itemCategory && rate.itemId === item.id) ?? { category: itemCategory, itemId: item.id, type: "percent", value: 0 });
    onSave({ name, mode, includingTax, rates: mode === "item" ? currentRates : [], ...(mode === "target" ? { target } : {}) });
  }
  return <EntryDialog title={record ? "Edit Commission Profile" : "Add Commission Profile"} variant="commission-dialog" submitLabel={record ? "Save" : "Create"} initial={{}} sections={[]} onClose={onClose} onSave={save}>
    <div className="commission-modes">{(["item", "target"] as const).map(value => <label key={value}><input type="radio" name="commission-mode" value={value} checked={mode === value} onChange={() => { setMode(value); setError(""); }} />Commission by {value}<Info size={16} aria-label={value === "item" ? "Configure a rate for each catalogue item" : "Configure a sales threshold and commission rule"} /></label>)}</div>
    <label className="commission-profile-name">Profile name<input name="commission-name" placeholder="Enter profile name" maxLength={100} required value={name} onChange={event => setName(event.target.value)} /></label>
    <label className="commission-tax"><input type="checkbox" name="commission-including-tax" checked={includingTax} onChange={event => setIncludingTax(event.target.checked)} />Calculate by item sale price including tax</label>
    {mode === "item" ? <><div className="commission-table-scroll"><table className="commission-items-table"><colgroup><col className="commission-item-column" /><col className="commission-price-column" /><col /><col className="commission-total-column" /></colgroup><thead><tr><th><select name="commission-category" aria-label="Commission item category" value={category} onChange={event => changeCategory(event.target.value as CommissionRate["category"])}><option value="services">Services</option><option value="products">Products</option></select></th><th><span>Price</span><select name="commission-rate-type" aria-label="Commission calculation type" value={rateType} onChange={event => changeRateType(event.target.value as CommissionRate["type"])}><option value="percent">by percent</option><option value="fixed">fixed amount</option></select></th><th><div className="commission-bulk"><span className="commission-value"><input name="commission-apply-value" aria-label="Commission to apply to all" type="number" min="0" step="0.01" value={bulk} onChange={event => { setBulk(event.target.value); setError(""); }} /><span>{rateType === "percent" ? "%" : "₹"}</span></span><button type="button" onClick={applyAll}>Apply all</button></div></th><th>Commission</th></tr></thead><tbody>{inventory.length ? inventory.map(item => {
      const rate = rule(item.id); let amount = "—";
      try { amount = formatINR(commissionItemAmount(item, rate, includingTax)); } catch { /* Invalid draft rates are validated before saving. */ }
      return <tr key={item.id}><td><span className="commission-item"><small>{item.category}</small>{item.name}</span></td><td><b>{formatINR(commissionItemBase(item, includingTax))}</b></td><td><span className="commission-value"><input name={`commission-rate-${category}-${item.id}`} aria-label={`Commission for ${item.name}`} type="number" min="0" max={rate.type === "percent" ? 100 : 1000000} step="0.01" value={rate.value} onChange={event => changeRate(item.id, Number(event.target.value))} /><span>{rate.type === "percent" ? "%" : "₹"}</span></span></td><td><b>{amount}</b></td></tr>;
    }) : <tr><td colSpan={4} className="staff-policy-empty">No {category} in your catalogue. Add items to configure their commission.</td></tr>}</tbody></table></div><p className="schedule-help">Apply all affects only the selected category. Changing percent/fixed mode clears that category’s draft values. Previews use current catalogue prices, before checkout discounts; these are not payroll payouts.</p></> : <section className="commission-target"><h3>Sales target</h3><div className="entry-grid"><label>Target applies to<select name="commission-target-category" value={target.category} onChange={event => setTarget(current => ({ ...current, category: event.target.value as CommissionTarget["category"] }))}><option value="all">Services and products</option><option value="services">Services</option><option value="products">Products</option></select></label><label>Target amount (₹)<input name="commission-target-amount" type="number" min="0.01" step="0.01" value={target.amount} onChange={event => setTarget(current => ({ ...current, amount: Number(event.target.value) }))} /></label><label>Commission type<select name="commission-target-type" value={target.type} onChange={event => setTarget(current => ({ ...current, type: event.target.value as CommissionTarget["type"], value: 0 }))}><option value="percent">by percent</option><option value="fixed">fixed amount</option></select></label><label>Commission ({target.type === "percent" ? "%" : "₹"})<input name="commission-target-value" type="number" min="0" step="0.01" value={target.value} onChange={event => setTarget(current => ({ ...current, value: Number(event.target.value) }))} /></label></div><p className="schedule-help">This saves a target-based rule. Target tracking, staff assignment and payroll settlement are not automated.</p></section>}
    {error && <p className="entry-error" role="alert">{error}</p>}
  </EntryDialog>;
}
