"use client";

import { useState } from "react";
import { leadStatuses } from "@/lib/management-records";
import { emptyLeadFilters, leadFilterOwners, leadSources, leadStatusInfo, validateLeadFilters, type LeadFilters } from "@/lib/lead-filters";
import { OverlayPanel } from "./overlay-panel";

export function LeadStatusPanel({ onClose }: { onClose: () => void }) {
  return <OverlayPanel title="Lead status Info" className="lead-status-panel" side onClose={onClose}><div className="lead-status-info">{leadStatusInfo.map(status => <article key={status.label}><span className={`lead-status-tag ${status.tone}`}>{status.label}</span><p>{status.description}</p></article>)}</div></OverlayPanel>;
}

export function LeadFilterPanel({ initial, owners, campaigns, savedStatuses, savedSources, onClose, onApply }: { initial: LeadFilters; owners: string[]; campaigns: string[]; savedStatuses: string[]; savedSources: string[]; onClose: () => void; onApply: (filters: LeadFilters) => void }) {
  const [draft, setDraft] = useState({ ...initial }), [error, setError] = useState("");
  const change = (key: keyof LeadFilters, value: string) => { setDraft(current => ({ ...current, [key]: value })); setError(""); };
  const options = (items: readonly string[]) => [...new Set(items.filter(Boolean))];
  const select = (key: keyof LeadFilters, label: string, items: { value: string; label: string }[], placeholder = "Choose filters") => <label>{label}<select name={`lead-filter-${key}`} value={draft[key]} onChange={event => change(key, event.target.value)}><option value="">{placeholder}</option>{items.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>;
  const simple = (key: keyof LeadFilters, label: string, items: string[], placeholder?: string) => select(key, label, items.map(value => ({ value, label: value })), placeholder);
  const dates = (prefix: "date" | "follow") => <div className="lead-custom-dates"><label>From<input type="date" aria-label={`${prefix === "date" ? "Lead date" : "Lead follow-up date"} from`} value={draft[prefix === "date" ? "dateFrom" : "followFrom"]} onChange={event => change(prefix === "date" ? "dateFrom" : "followFrom", event.target.value)}/></label><label>To<input type="date" aria-label={`${prefix === "date" ? "Lead date" : "Lead follow-up date"} to`} value={draft[prefix === "date" ? "dateTo" : "followTo"]} onChange={event => change(prefix === "date" ? "dateTo" : "followTo", event.target.value)}/></label></div>;
  return <OverlayPanel title="Filter leads" className="lead-filter-panel" onClose={onClose}><form noValidate onSubmit={event => { event.preventDefault(); try { onApply({ ...validateLeadFilters(draft) }); } catch (error) { setError(error instanceof Error ? error.message : "Check your filter selections."); } }}>
    <div className="lead-filter-fields">
      {simple("owner", "Lead owner", options([...leadFilterOwners, ...owners]))}
      <div>{select("date", "Lead date", [{ value: "today", label: "Today" }, { value: "yesterday", label: "Yesterday" }, { value: "last-7", label: "Last 7 days" }, { value: "last-30", label: "Last 30 days" }, { value: "this-month", label: "Month" }, { value: "custom", label: "Custom Range" }])}{draft.date === "custom" && dates("date")}</div>
      {simple("status", "Lead status", options([...leadStatuses, ...savedStatuses]))}
      <div>{select("followUp", "Lead follow-up date", [{ value: "today", label: "Today" }, { value: "overdue", label: "Overdue" }, { value: "custom", label: "Custom Range" }])}{draft.followUp === "custom" && dates("follow")}</div>
      {simple("source", "Lead source", options([...leadSources, ...savedSources]))}
      {simple("campaign", "Campaign", options(campaigns), "Select Campaign Source")}
      {simple("gender", "Gender", ["Male", "Female", "Others"])}
      {error && <p className="lead-filter-error" role="alert">{error}</p>}
    </div><footer><button type="button" className="lead-clear-filters" onClick={() => { setDraft({ ...emptyLeadFilters }); setError(""); }}>Clear</button><button type="button" onClick={onClose}>Cancel</button><button type="submit" className="marketing-primary">Apply filters</button></footer>
  </form></OverlayPanel>;
}
