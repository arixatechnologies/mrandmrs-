"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDownUp, ChevronLeft, ChevronRight, ListFilter, RotateCcw, Search, Star, UserRound, UserRoundCheck, UsersRound } from "lucide-react";
import { useToday, useWorkspaceData } from "@/lib/workspace-store";
import { nextId, phoneKey, type Client } from "@/lib/workspace-data";
import { useTransactions } from "@/lib/transaction-store";
import { formatINR } from "@/lib/money";
import { clientRecord, recordExportRows, type EntryValues } from "@/lib/management-records";
import { customerImportColumns, importCustomerSheet } from "@/lib/customer-import";
import { clientLastVisitLabel, clientListRows, clientMobileLabel, filterClientList, type ClientSort } from "@/lib/client-list";
import { ClientDetailsDialog } from "./management-dialogs";
import { segmentedClients } from "@/lib/client-segmentation";
import { upcomingClientWishes, type WishDuration, type WishType } from "@/lib/client-wishes";
import { displayDate } from "@/lib/date-display";
import { DataOptions } from "./data-options";
import { archiveClientProfiles } from "@/lib/client-profile";

const cards = [
  { key: "all", label: "Total clients", icon: UsersRound, tint: "green", description: "Total number of clients added to your business" },
  { key: "active", label: "Active clients", icon: UserRoundCheck, tint: "peach", description: "Clients marked active in your business" },
  { key: "churn", label: "Churn clients", icon: UserRound, tint: "mustard", description: "Clients marked churn in your business" },
  { key: "inactive", label: "Inactive clients", icon: UserRound, tint: "gray", description: "Clients marked inactive in your business" },
  { key: "lead", label: "All Leads", icon: UsersRound, tint: "teal", description: "Saved client leads and enquiries" },
];
const emptyFilters = { advanced: "all", from: "", to: "" };

export function ClientList() {
  const router = useRouter(), [savedClients, setClients] = useWorkspaceData("clients"), [leads] = useWorkspaceData("leads"), [configuration] = useWorkspaceData("operationalSettings");
  const transactions = useTransactions(), today = useToday();
  const clients = useMemo(() => segmentedClients(savedClients, transactions, configuration, today), [savedClients, transactions, configuration, today]);
  const [tab, setTab] = useState("segments"), [segment, setSegment] = useState("all"), [selectedCard, setSelectedCard] = useState("");
  const [query, setQuery] = useState(""), [filters, setFilters] = useState(emptyFilters), [applied, setApplied] = useState(emptyFilters);
  const [sort, setSort] = useState<ClientSort | null>(null);
  const [page, setPage] = useState(1), [pageSize, setPageSize] = useState(20), [selected, setSelected] = useState<Set<number>>(() => new Set());
  const [editor, setEditor] = useState<Client | "new" | null>(null), [notice, setNotice] = useState("");
  const [wishType,setWishType]=useState<WishType>("birthday"),[wishDuration,setWishDuration]=useState<WishDuration|"">(""),[wishSearch,setWishSearch]=useState<{type:WishType;duration:WishDuration}|null>(null);
  const wishes=useMemo(()=>today&&wishSearch?upcomingClientWishes(clients,today,wishSearch.type,wishSearch.duration):[],[clients,today,wishSearch]);
  const leadRows = useMemo<Client[]>(() => {
    const existing = clients.filter(client => client.segment === "lead");
    return [...existing, ...leads.filter(lead => !existing.some(client => phoneKey(client.phone) === phoneKey(lead.contact))).map(lead => ({ id: -lead.id, name: lead.name, phone: lead.contact, email: lead.email, segment: "lead" as const, lastVisit: "Never", location: lead.location, source: lead.source }))];
  }, [clients, leads]);
  const rows = useMemo(() => clientListRows(segment === "lead" ? leadRows : clients, transactions), [segment, leadRows, clients, transactions]);
  const filtered = useMemo(() => filterClientList(rows, { segment, query, ...applied }, sort), [rows, segment, query, applied, sort]);
  const total = tab === "wishes" ? wishes.length : filtered.length, pageCount = Math.max(1, Math.ceil(total / pageSize)), currentPage = Math.min(page, pageCount), start = (currentPage - 1) * pageSize;
  const visibleClients = filtered.slice(start, start + pageSize), visibleWishes = wishes.slice(start, start + pageSize), selectable = visibleClients.filter(client=>client.id>0).map(client=>client.id);
  const allSelected = selectable.length>0 && selectable.every(id=>selected.has(id));
  function resetSelection() { setPage(1); setSelected(new Set()); }
  function togglePage(checked:boolean) { setSelected(current=>{const next=new Set(current);for(const id of selectable)if(checked)next.add(id);else next.delete(id);return next;}); }
  function deleteSelected() {
    const ids=[...selected];if(!ids.length)return;
    if(!window.confirm(`Remove ${ids.length} selected customer${ids.length===1?"":"s"} from the active list? Existing bills and appointments will be kept. Notifications will be disabled.`))return;
    if(!setClients(current=>archiveClientProfiles(current,ids))){setNotice("Could not remove the selected customers. Refresh and try again.");return;}
    setSelected(new Set());setNotice(`${ids.length} customer${ids.length===1?"":"s"} removed from the active list. Wait for sync to finish.`);
  }
  const pagination = <div className="client-pagination" aria-label="Customer pagination"><label>Items per page <select aria-label="Customers per page" value={pageSize} onChange={event=>{setPageSize(Number(event.target.value));setPage(1);}}><option value={20}>20</option><option value={50}>50</option><option value={100}>100</option></select></label><span aria-live="polite">{total ? `${start+1}–${Math.min(start+pageSize,total)}` : "0–0"} of {total}</span><button type="button" aria-label="Previous customer page" disabled={currentPage<=1} onClick={()=>setPage(currentPage-1)}><ChevronLeft size={20}/></button><button type="button" aria-label="Next customer page" disabled={currentPage>=pageCount} onClick={()=>setPage(currentPage+1)}><ChevronRight size={20}/></button></div>;
  const currentCard = cards.find(card => card.key === segment)!;
  function save(values: EntryValues) {
    if (!editor) throw new Error("Select a client to edit.");
    const original = editor === "new" ? undefined : savedClients.find(client => client.id === editor.id);
    const updated = clientRecord({...values,createdAt:original?.createdAt??(editor==="new"?new Date().toISOString():"")}, original?.id ?? nextId(clients), original?.lastVisit ?? "Never", {allowUnverifiedPhone:original?.importedPhoneUnverified===true&&String(values.phone??"").trim()===original.phone});
    const record = { ...original, ...updated, ...(original?.importedPhoneUnverified ? {importedPhoneUnverified:updated.importedPhoneUnverified===true} : {}) };
    if (clients.some(client => client.id !== original?.id && phoneKey(client.phone) === phoneKey(record.phone))) throw new Error("A client with this mobile number already exists. Open their details from the client list.");
    if (!setClients(current => { const archived=!original?current.find(client=>client.archived===true&&phoneKey(client.phone)===phoneKey(record.phone)):undefined;if(archived)return current.map(client=>client.id===archived.id?{...record,id:archived.id}:client); if (current.some(client => client.id !== original?.id && phoneKey(client.phone) === phoneKey(record.phone))) throw new Error("A client with this mobile number already exists."); return original ? current.map(client => client.id === original.id ? record : client) : [{ ...record, id: nextId(current) }, ...current]; })) throw new Error("Client could not be saved. Check the fields and try again.");
    setEditor(null); setNotice(original ? "Client updated." : "Client added successfully.");
  }
  const openClient = (client: Client) => client.id < 0 ? router.push("/leads") : setEditor(savedClients.find(item => item.id === client.id) ?? client);
  const sortColumn = (key: ClientSort["key"]) => { setPage(1); setSort(current => ({ key, direction: current?.key === key && current.direction === "asc" ? "desc" : "asc" })); };
  const sortableHeading = (key: ClientSort["key"], label: string) => <th scope="col" aria-sort={sort?.key === key ? sort.direction === "asc" ? "ascending" : "descending" : "none"}><button type="button" onClick={() => sortColumn(key)} aria-label={`Sort by ${label.toLowerCase()}`}>{label}<ArrowDownUp size={18} aria-hidden="true"/></button></th>;
  const exportClients=()=>{
    const records=(tab==="wishes"?wishes.map(row=>row.client):filtered).flatMap(row=>{const saved=savedClients.find(client=>client.id===row.id);return saved?[saved]:[];});
    const csv=recordExportRows("clients",records);
    return tab==="wishes"?csv.map((row,index)=>[...row,...(index===0?["wishType","wishDate"]:[wishes[index-1].type,wishes[index-1].date])]):csv;
  };
  return <main className="clients-page client-reference-list">
    <header className="clients-heading"><div className="clients-heading-content"><h1>Client list</h1><div className="clients-heading-actions"><DataOptions triggerLabel="Option" label="clients" filename={tab==="wishes"?"upcoming-wishes.csv":"clients.csv"} rows={exportClients} importHelp={customerImportColumns} onImport={rows=>{importCustomerSheet(rows,savedClients);if(!setClients(current=>importCustomerSheet(rows,current)))throw new Error("Import failed. No clients were changed.");}}/><button className="clients-add" onClick={() => setEditor("new")}>Add Client</button></div></div></header>
    <nav className="client-tabs" aria-label="Client views"><button className={tab === "segments" ? "selected" : ""} aria-pressed={tab === "segments"} onClick={() => {setTab("segments");resetSelection();}}>Client segment</button><button className={tab === "wishes" ? "selected" : ""} aria-pressed={tab === "wishes"} onClick={() => {setTab("wishes");resetSelection();}}>Upcoming wishes</button></nav>
    {tab === "segments" ? <>
      <section className="client-segment-cards" aria-label="Client statistics">{cards.map(card => <button key={card.key} aria-pressed={selectedCard === card.key} className={`client-segment-card ${card.tint} ${selectedCard === card.key ? "selected" : ""}`} onClick={() => { resetSelection(); setSelectedCard(card.key); setSegment(card.key); setFilters(current => ({ ...current, advanced: "all" })); setApplied(current => ({ ...current, advanced: "all" })); }}><span><card.icon size={28}/></span><b>{card.label}</b><small>{card.key === "all" ? clients.length : card.key === "lead" ? leadRows.length : clients.filter(client => client.segment === card.key).length}</small></button>)}</section>
      <p className="client-segment-description">{currentCard.label} - {currentCard.description}</p>
      <form className="client-filters" onSubmit={event => { event.preventDefault(); if (filters.from && filters.to && filters.to < filters.from) { setNotice("Choose an end date on or after the start date."); return; } resetSelection(); setApplied({ ...filters }); }}>
        <label className="client-search"><Search size={24} aria-hidden="true"/><input aria-label="Search clients" placeholder="Search by name email or mobile number..." value={query} onChange={event => {resetSelection();setQuery(event.target.value);}}/></label>
        <label className="client-advanced-filter">Advanced filters<select aria-label="Advanced client filters" value={filters.advanced} onChange={event => setFilters(current => ({ ...current, advanced: event.target.value }))}><option value="all">Choose filters</option><option value="active">Active clients</option><option value="churn">Churn clients</option><option value="inactive">Inactive clients</option><option value="lead">Leads</option></select></label>
        <div className="client-visit-filter"><span>Last visited date</span><div className="client-date-range"><input type="date" aria-label="Last visited from" value={filters.from} onChange={event => setFilters(current => ({ ...current, from: event.target.value }))}/><i>TO</i><input type="date" aria-label="Last visited to" value={filters.to} min={filters.from} onChange={event => setFilters(current => ({ ...current, to: event.target.value }))}/></div></div>
        <div className="client-filter-actions"><button type="submit" className="client-filter-button">Filter</button><button type="button" className="client-reset" aria-label="Reset filters" onClick={() => { resetSelection(); setSelectedCard(""); setSegment("all"); setFilters(emptyFilters); setApplied(emptyFilters); setQuery(""); setSort(null); }}><RotateCcw size={23}/></button></div>
      </form>
      <section className="client-results"><div className="client-results-head"><ListFilter size={24}/><span>{segment === "lead" ? "Lead" : "Client"} Count : {filtered.length}</span>{selected.size>0&&<button type="button" className="client-delete-selected" onClick={deleteSelected}>Delete selected ({selected.size})</button>}</div>
        <div className="client-table" tabIndex={0} role="region" aria-label="Client records"><table className="client-records-table"><thead><tr><th scope="col" className="client-select-column"><input type="checkbox" aria-label="Select customers on this page" disabled={!selectable.length} checked={allSelected} ref={node=>{if(node)node.indeterminate=!allSelected&&selectable.some(id=>selected.has(id));}} onChange={event=>togglePage(event.target.checked)}/></th>{sortableHeading("name", "Clients")}<th scope="col">Mobile</th><th scope="col">Email</th>{sortableHeading("totalSales", "Total Sales")}{sortableHeading("totalVisits", "Total Visits")}<th scope="col">Last Visit</th></tr></thead><tbody>{filtered.length ? visibleClients.map(client => <tr key={client.id} data-client-id={client.id} onClick={() => openClient(client)}>
          <td className="client-select-column" onClick={event=>event.stopPropagation()}><input type="checkbox" aria-label={`Select customer ${client.name}`} disabled={client.id<=0} checked={selected.has(client.id)} onChange={event=>{const checked=event.target.checked;setSelected(current=>{const next=new Set(current);if(checked)next.add(client.id);else next.delete(client.id);return next;});}}/></td><td><button type="button" className="client-name-button" aria-label={`${client.id < 0 ? "View lead" : "Edit client"} ${client.name}`} title={client.id < 0 ? "View lead details" : `Prepaid balance: ${formatINR(client.prepaidCredit)}`} onClick={event => { event.stopPropagation(); openClient(client); }}>{client.name}{client.loyal && <Star size={14} aria-label="Loyal customer"/>}</button></td><td>{clientMobileLabel(client.phone)}{client.importedPhoneUnverified && <small> (Check number)</small>}</td><td>{client.email || "—"}</td><td>{formatINR(client.totalSales)}</td><td>{client.totalVisits}</td><td><time dateTime={/^\d{4}-\d{2}-\d{2}$/.test(client.lastVisit) ? client.lastVisit : undefined}>{clientLastVisitLabel(client.lastVisit)}</time></td>
        </tr>) : <tr><td colSpan={7} className="client-table-empty">{clients.length ? "No clients match these filters." : "No clients yet. Use Option → Import to upload your Excel workbook, or Add Client to create one."}</td></tr>}</tbody></table></div>{pagination}
      </section>
    </> : <section className="wishes-panel">
      <form className="wish-filters" onSubmit={event=>{event.preventDefault();if(!wishDuration){setNotice("Select a duration to search upcoming wishes.");return;}setPage(1);setWishSearch({type:wishType,duration:wishDuration});}}>
        <label>Wish type<select aria-label="Wish type" value={wishType} onChange={event=>setWishType(event.target.value as WishType)}><option value="birthday">Birthday</option><option value="anniversary">Anniversary</option></select></label>
        <label>Duration<select aria-label="Wish duration" value={wishDuration} onChange={event=>setWishDuration(event.target.value as WishDuration|"")}><option value="">Select Duration</option><option value="today">Today</option><option value="tomorrow">Tomorrow</option><option value="7">Next 7 days</option><option value="30">Next 30 days</option><option value="month">This month</option></select></label><button type="submit">Search</button>
      </form>
      <div className="client-results-head"><ListFilter size={24} aria-hidden="true"/><span>Client Count : {wishes.length}</span></div>
      <div className="wish-table" tabIndex={0} role="region" aria-label="Upcoming wishes"><table><thead><tr>{["Clients","Mobile","Email","Gender","Date"].map(label=><th scope="col" key={label}>{label}</th>)}</tr></thead><tbody>{wishes.length?visibleWishes.map(({client,date})=><tr key={client.id}><td><button type="button" className="client-name-button" onClick={()=>openClient(client)}>{client.name}</button></td><td>{clientMobileLabel(client.phone)}</td><td>{client.email||"—"}</td><td>{client.gender||"—"}</td><td><time dateTime={date}>{displayDate(date)}</time></td></tr>):<tr><td colSpan={5}>No data found!</td></tr>}</tbody></table></div>{pagination}
    </section>}
    {editor && <ClientDetailsDialog client={editor === "new" ? undefined : editor} onClose={() => setEditor(null)} onSave={save}/>}
    {notice && <div className="sale-toast" role="status">{notice}<button aria-label="Dismiss message" onClick={() => setNotice("")}>×</button></div>}
  </main>;
}
