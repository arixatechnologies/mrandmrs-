"use client";

import { useMemo, useState } from "react";
import { Filter, Plus, Search, SlidersHorizontal } from "lucide-react";
import { useToday, useWorkspaceData } from "@/lib/workspace-store";
import { nextId, type Lead } from "@/lib/workspace-data";
import { importColumns, importRecords, leadRecord, recordExportRows, type EntryValues } from "@/lib/management-records";
import { emptyLeadFilters, filterLeads, leadStatusInfo, type LeadFilters } from "@/lib/lead-filters";
import { LeadDetailsDialog } from "./management-dialogs";
import { DataOptions } from "./data-options";
import { LeadFilterPanel, LeadStatusPanel } from "./lead-panels";
import { displayDate } from "@/lib/date-display";

export function LeadManagement() {
  const [leads, setLeads] = useWorkspaceData("leads"), [staff] = useWorkspaceData("staff"), [campaigns] = useWorkspaceData("campaigns");
  const today = useToday();
  const [editor, setEditor] = useState<Lead | "new" | null>(null), [query, setQuery] = useState("");
  const [filters, setFilters] = useState<LeadFilters>({ ...emptyLeadFilters }), [filterOpen, setFilterOpen] = useState(false), [infoOpen, setInfoOpen] = useState(false), [notice, setNotice] = useState("");
  const filtered = useMemo(() => filterLeads(leads, filters, query, today), [leads, filters, query, today]);
  const activeFilters = [filters.owner, filters.date, filters.status, filters.followUp, filters.source, filters.campaign, filters.gender].filter(Boolean).length;
  function save(values: EntryValues) {
    const old = editor && editor !== "new" ? editor : null, record = leadRecord(values, old?.id ?? nextId(leads));
    if (!setLeads(current => old ? current.map(lead => lead.id === old.id ? record : lead) : [record, ...current])) throw new Error("Lead could not be saved. Check your entries and try again.");
    setEditor(null); setNotice(old ? "Lead updated." : "Lead created successfully.");
  }
  return <main className="marketing-page lead-page"><header className="marketing-heading"><h1>Lead Management</h1><div>
    <DataOptions label="leads" filename="leads.csv" rows={() => recordExportRows("leads", filtered)} importHelp={importColumns.leads} onImport={rows => { if (!setLeads(importRecords("leads", rows, leads))) throw new Error("Import failed. No leads were changed."); }}/>
    <button className="marketing-primary" onClick={() => setEditor("new")}><Plus size={17}/>Create Lead</button><button className="lead-status-button" onClick={() => setInfoOpen(true)}>Lead Status<SlidersHorizontal size={15}/></button>
  </div></header><div className="lead-tools"><label><Search size={17}/><input aria-label="Search leads" placeholder="Search by name email or mobile number..." value={query} onChange={event => setQuery(event.target.value)}/></label><button aria-label="Filter leads" aria-haspopup="dialog" onClick={() => setFilterOpen(true)}><Filter size={16}/>Filter by{activeFilters > 0 && <b className="lead-filter-count">{activeFilters}</b>}</button></div>
    <p className="lead-count">☰ Lead Count : {filtered.length}</p><section className="lead-table"><header><span>LEAD NAME</span><span>CONTACT</span><span>EMAIL</span><span>LEAD SOURCE</span><span>LEAD STATUS</span><span>ACTION</span><span>FOLLOW UP</span><span>LEAD OWNER</span><span>LEAD DATE</span></header>{filtered.length ? filtered.map(lead => <article key={lead.id}><button className="lead-name-edit" onClick={() => setEditor(lead)}>{lead.name}</button><span>{lead.contact}</span><span>{lead.email || "—"}</span><span>{lead.source || "—"}</span><em className={`lead-status-tag ${leadStatusInfo.find(status => status.label.toLowerCase() === lead.status.toLowerCase())?.tone ?? "unqualified"}`}>{lead.status}</em><button onClick={() => setEditor(lead)}>Follow up</button><span>{lead.followUp.replace("T", " ")}</span><span>{lead.owner || "Unassigned"}</span><span>{lead.leadDate?displayDate(lead.leadDate):"—"}</span></article>) : <p>{leads.length ? "No leads match these filters" : "No leads added"}</p>}</section>
    {infoOpen && <LeadStatusPanel onClose={() => setInfoOpen(false)}/>}
    {filterOpen && <LeadFilterPanel initial={filters} owners={[...staff.map(member => member.name), ...leads.map(lead => lead.owner)]} campaigns={[...campaigns.map(campaign => `${campaign.channel} #${campaign.id}`), ...leads.map(lead => lead.campaign ?? "")]} savedStatuses={leads.map(lead => lead.status)} savedSources={leads.map(lead => lead.source)} onClose={() => setFilterOpen(false)} onApply={next => { setFilters(next); setFilterOpen(false); }}/>}
    {editor && <LeadDetailsDialog lead={editor === "new" ? undefined : editor} owners={staff.filter(member => member.active).map(member => member.name)} campaigns={campaigns.map(campaign => `${campaign.channel} #${campaign.id}`)} onClose={() => setEditor(null)} onSave={save}/>}
    {notice && <div className="sale-toast" role="status">{notice}<button aria-label="Dismiss message" onClick={() => setNotice("")}>×</button></div>}
  </main>;
}
