"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Award, Download, History, Info, Search, Settings, UsersRound } from "lucide-react";
import { useWorkspaceData } from "@/lib/workspace-store";
import { rewardsSettings } from "@/lib/operational-settings";
import { filterLoyaltyCustomers, filterLoyaltyHistory, loyaltyOverview, type LoyaltyActivityFilter, type LoyaltyBalanceFilter } from "@/lib/loyalty";
import { downloadSpreadsheet } from "@/lib/spreadsheet";
import { displayDate } from "@/lib/date-display";
import { DigitalLoyaltyCards } from './loyalty-stamp-card';

const points = (value: number) => value.toLocaleString("en-IN");

export function LoyaltyWorkspace() {
  const [clients] = useWorkspaceData("clients"), [entries] = useWorkspaceData("reportEntries"), [settings] = useWorkspaceData("operationalSettings");
  const overview = useMemo(() => loyaltyOverview(entries, clients), [entries, clients]);
  const enabled = rewardsSettings(settings).enabled;
  const [tab, setTab] = useState<"customers" | "history">("customers");
  const [query, setQuery] = useState("");
  const [balanceFilter, setBalanceFilter] = useState<LoyaltyBalanceFilter>("all");
  const [activityFilter, setActivityFilter] = useState<LoyaltyActivityFilter>("all");
  const customers = filterLoyaltyCustomers(overview.customers, query, balanceFilter);
  const history = filterLoyaltyHistory(overview.history, query, activityFilter);
  const count = tab === "customers" ? customers.length : history.length;
  function exportRows() {
    if (tab === "customers") downloadSpreadsheet("loyalty-customer-balances.csv", [
      ["Client", "Mobile", "Points credited", "Points redeemed", "Points balance", "Last activity"],
      ...customers.map(row => [row.name, row.phone, row.credited, row.redeemed, row.balance, row.lastActivity]),
    ]);
    else downloadSpreadsheet("loyalty-points-history.csv", [
      ["Date", "Reference", "Client", "Mobile", "Type", "Points", "Notes"],
      ...history.map(row => [row.date, row.reference, row.clientName, row.phone, (row.points ?? 0) > 0 ? "Credit" : "Redemption", row.points, row.notes]),
    ]);
  }
  return <section className="loyalty-page" aria-labelledby="loyalty-heading">
    <header className="loyalty-heading"><div><h1 id="loyalty-heading">Loyalty</h1><p>Digital stamp cards, customer reward points and recorded activity.</p></div><div className="loyalty-actions"><Link href="/settings/rewards"><Settings size={17}/>Reward settings</Link><button type="button" onClick={exportRows}><Download size={17}/>Export Excel</button></div></header>
    <div className="loyalty-content">
      <DigitalLoyaltyCards/>
      <div className="loyalty-summary" aria-label="All-time loyalty summary">
        {[{ label: "Customers with points", value: overview.summary.customersWithPoints, icon: UsersRound }, { label: "Points credited", value: overview.summary.credited, icon: ArrowDownLeft }, { label: "Points redeemed", value: overview.summary.redeemed, icon: ArrowUpRight }, { label: "Recorded balance", value: overview.summary.balance, icon: Award }].map(({ label, value, icon: Icon }) => <article key={label}><span><Icon size={21}/></span><div><p>{label}</p><strong>{points(value)}</strong></div></article>)}
      </div>
      <aside className="loyalty-info"><Info size={19}/><div><p><b>Reward points preference: {enabled ? "On" : "Off"}</b>. Balances come from recorded point history, including credits and redemptions.</p><p>Automatic earning and checkout redemption are not configured. These points do not change prepaid credit or invoice totals.</p></div></aside>
      <div className="loyalty-records">
        <div className="loyalty-tabs" role="tablist" aria-label="Loyalty records" onKeyDown={event => {
          if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
          event.preventDefault();
          const next = event.key === "Home" ? "customers" : event.key === "End" ? "history" : tab === "customers" ? "history" : "customers";
          setTab(next); document.getElementById(`loyalty-${next}-tab`)?.focus();
        }}>
          <button id="loyalty-customers-tab" type="button" role="tab" tabIndex={tab === "customers" ? 0 : -1} aria-selected={tab === "customers"} aria-controls="loyalty-records-panel" onClick={() => setTab("customers")}><UsersRound size={17}/>Customer balances</button>
          <button id="loyalty-history-tab" type="button" role="tab" tabIndex={tab === "history" ? 0 : -1} aria-selected={tab === "history"} aria-controls="loyalty-records-panel" onClick={() => setTab("history")}><History size={17}/>Points history</button>
        </div>
        <div id="loyalty-records-panel" role="tabpanel" aria-labelledby={`loyalty-${tab}-tab`}>
          <div className="loyalty-filters"><label className="loyalty-search"><Search size={18}/><input aria-label="Search loyalty records" type="search" placeholder={tab === "customers" ? "Search client or mobile" : "Search client, mobile or reference"} value={query} onChange={event => setQuery(event.target.value)}/></label>
            {tab === "customers" ? <select aria-label="Filter loyalty balance" value={balanceFilter} onChange={event => setBalanceFilter(event.target.value as LoyaltyBalanceFilter)}><option value="all">All balances</option><option value="positive">With points</option><option value="zero">Zero balance</option><option value="negative">Negative balance</option></select> : <select aria-label="Filter loyalty activity" value={activityFilter} onChange={event => setActivityFilter(event.target.value as LoyaltyActivityFilter)}><option value="all">All activity</option><option value="credit">Credits</option><option value="redemption">Redemptions</option></select>}
            <span role="status">{count} {tab === "customers" ? count === 1 ? "customer" : "customers" : count === 1 ? "entry" : "entries"}</span>
          </div>
          <div className="loyalty-table-scroll" tabIndex={0} role="region" aria-label={tab === "customers" ? "Loyalty customer balances" : "Loyalty points history"}>
            {tab === "customers" ? <table className="loyalty-table"><thead><tr><th scope="col">Client</th><th scope="col">Mobile</th><th scope="col" className="loyalty-number">Credited</th><th scope="col" className="loyalty-number">Redeemed</th><th scope="col" className="loyalty-number">Balance</th><th scope="col">Last activity</th></tr></thead><tbody>{customers.map(row => <tr key={row.phone}><td><span className="loyalty-client-name">{row.name}</span>{row.archived && <small>Historical account</small>}</td><td>{row.phone}</td><td className="loyalty-number">{points(row.credited)}</td><td className="loyalty-number">{points(row.redeemed)}</td><td className={`loyalty-number loyalty-balance${row.balance < 0 ? " negative" : ""}`}>{points(row.balance)}</td><td>{row.lastActivity ? displayDate(row.lastActivity) : "—"}</td></tr>)}{!customers.length && <tr><td colSpan={6} className="loyalty-empty">{query || balanceFilter !== "all" ? "No customers match your filters." : "No loyalty customers yet. Add clients to see their recorded balances here."}</td></tr>}</tbody></table> : <table className="loyalty-table loyalty-history-table"><thead><tr><th scope="col">Date</th><th scope="col">Reference</th><th scope="col">Client</th><th scope="col">Mobile</th><th scope="col">Type</th><th scope="col" className="loyalty-number">Points</th><th scope="col">Notes</th></tr></thead><tbody>{history.map(row => <tr key={row.id}><td>{displayDate(row.date)}</td><td>{row.reference}</td><td>{row.clientName}</td><td>{row.phone}</td><td><span className={`loyalty-activity-type${(row.points ?? 0) < 0 ? " redemption" : ""}`}>{(row.points ?? 0) > 0 ? "Credit" : "Redemption"}</span></td><td className={`loyalty-number${(row.points ?? 0) < 0 ? " negative" : ""}`}>{(row.points ?? 0) > 0 ? "+" : ""}{points(row.points ?? 0)}</td><td className="loyalty-notes">{row.notes || "—"}</td></tr>)}{!history.length && <tr><td colSpan={7} className="loyalty-empty">{query || activityFilter !== "all" ? "No activity matches your filters." : "No recorded point activity yet."}</td></tr>}</tbody></table>}
          </div>
        </div>
      </div>
      <p className="loyalty-help">Summary figures include all recorded point history. To import historical points, open <Link href="/reports/reward-points">Reward Points reports</Link>.</p>
    </div>
  </section>;
}
