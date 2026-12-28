"use client";

import { useEffect, useRef, useState } from "react";
import type { StaffMember } from "@/lib/workspace-data";
import { formatINR } from "@/lib/money";
import { overallTip, validateStaffTips, type StaffTip } from "@/lib/staff-tips";

export function CheckoutTipsDialog({ tips, staffTips, staff, onClose, onSave }: { tips: number; staffTips?: StaffTip[]; staff: StaffMember[]; onClose: () => void; onSave: (tips: number, staffTips: StaffTip[]) => void }) {
  const [general, setGeneral] = useState(String(overallTip(tips, staffTips)));
  const [amounts, setAmounts] = useState<Record<number, string>>(() => Object.fromEntries((staffTips ?? []).map(item => [item.staffId, String(item.amount)])));
  const [error, setError] = useState("");
  const form = useRef<HTMLFormElement>(null);
  // Keep a saved recipient visible if their staff account was subsequently disabled.
  const recipients = [...staff.filter(item => item.active), ...(staffTips ?? []).filter(item => !staff.some(member => member.active && member.id === item.staffId)).map(item => ({ id: item.staffId, name: item.staffName, active: false }))];
  useEffect(() => { const previous = document.activeElement as HTMLElement | null; form.current?.querySelector<HTMLInputElement>("input")?.focus(); return () => previous?.focus(); }, []);
  const total = Math.round((Number(general) + Object.values(amounts).reduce((sum, value) => sum + Number(value), 0)) * 100) / 100;
  const save = () => {
    try {
      const parse = (value: string) => { const amount = value.trim() ? Number(value) : 0; if (!Number.isFinite(amount) || amount < 0 || Math.abs(amount * 100 - Math.round(amount * 100)) > .00001) throw new Error("Enter a non-negative amount with at most two decimal places."); return amount; };
      const personal = recipients.map(item => ({ staffId: item.id, staffName: item.name, amount: parse(amounts[item.id] ?? "") })).filter(item => item.amount > 0);
      if (personal.some(item => !staff.some(member => member.id === item.staffId && member.active))) throw new Error("Remove the tip for inactive staff before saving.");
      const amount = Math.round((parse(general) + personal.reduce((sum, item) => sum + item.amount, 0)) * 100) / 100;
      validateStaffTips(amount, personal);
      onSave(amount, personal);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save tips."); }
  };
  return <div className="sale-overlay" role="presentation" onClick={onClose}><form ref={form} className="sale-dialog adjustment-dialog checkout-tips-dialog" role="dialog" aria-modal="true" aria-labelledby="checkout-tips-title" onClick={event => event.stopPropagation()} onSubmit={event => { event.preventDefault(); save(); }} onKeyDown={event => {
    if (event.key === "Escape") { event.preventDefault(); onClose(); }
    if (event.key !== "Tab") return;
    const controls = form.current?.querySelectorAll<HTMLElement>('input:not(:disabled), button:not(:disabled)');
    if (!controls?.length) return;
    const first = controls[0], last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }}>
    <header className="adjustment-header"><h2 id="checkout-tips-title">Tips</h2><button type="button" aria-label="Close tips" onClick={onClose}>×</button></header>
    <div className="adjustment-content">
      <label className="adjustment-field">Overall tip<span className="amount-input"><b>₹</b><input aria-label="Overall tip" type="number" min="0" step="0.01" inputMode="decimal" value={general} onChange={event => { setGeneral(event.target.value); setError(""); }} /></span></label>
      <p className="staff-tip-help">Overall tips are unassigned. Add personal tips below for one or more staff members; these are added to the overall tip.</p>
      <h3>Personal staff tips</h3>
      <div className="staff-tip-list">{recipients.map(member => <label className="staff-tip-row" key={member.id}><span>{member.name}{!member.active && <small>Inactive — clear this amount</small>}</span><span className="amount-input"><b>₹</b><input aria-label={`Tip for ${member.name}`} type="number" min="0" step="0.01" inputMode="decimal" placeholder="0" value={amounts[member.id] ?? ""} onChange={event => { setAmounts(current => ({ ...current, [member.id]: event.target.value })); setError(""); }} /></span></label>)}{!recipients.length && <p>No active staff. Add a staff member on the Staff page to record a personal tip.</p>}</div>
      <div className="staff-tip-total"><span>Total tips</span><strong>{formatINR(Number.isFinite(total) ? total : 0)}</strong></div>
      {error && <p className="prepaid-error" role="alert">{error}</p>}
    </div>
    <footer className="adjustment-actions"><button type="button" className="clear-adjustment" onClick={() => { setGeneral("0"); setAmounts({}); setError(""); }}>Clear tips</button><span /><button type="button" onClick={onClose}>Cancel</button><button type="submit" className="button">Save tips</button></footer>
  </form></div>;
}
