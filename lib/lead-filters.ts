import type { Lead } from "./workspace-data";
import { shiftDate, transactionWindow } from "./transactions";

export const leadStatusInfo = [
  { label: "New", tone: "new", description: "The lead has never been contacted." },
  { label: "Follow up", tone: "follow-up", description: "Lead outreach is in progress." },
  { label: "Prospective", tone: "prospective", description: "A prospect is a contact who has been qualified as an ideal customer who would consider buying." },
  { label: "Sales opportunity", tone: "opportunity", description: "A prospect has booked a time or is planning to make a purchase." },
  { label: "Converted", tone: "converted", description: "Converted to a customer. An opportunity was closed — deal won." },
  { label: "Not interested", tone: "not-interested", description: "The lead is a suitable fit, but has expressed that they are not interested." },
  { label: "Unqualified", tone: "unqualified", description: "An unqualified lead, determined as not a fit." },
] as const;
export const leadFilterOwners = ["Chandu", "Mari", "Kasib", "Naheem", "Yamini"];
export const leadSources = ["Walk-in", "Referral", "Facebook", "Website", "Phone enquiry", "Google", "Others", "Instagram"];
export type LeadFilters = { owner: string; date: string; dateFrom: string; dateTo: string; status: string; followUp: string; followFrom: string; followTo: string; source: string; campaign: string; gender: string };
export const emptyLeadFilters: LeadFilters = { owner: "", date: "", dateFrom: "", dateTo: "", status: "", followUp: "", followFrom: "", followTo: "", source: "", campaign: "", gender: "" };
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value + "T00:00:00Z")) && new Date(value + "T00:00:00Z").toISOString().slice(0, 10) === value;
export function validateLeadFilters(filters: LeadFilters) {
  for (const [enabled, from, to, label] of [[filters.date === "custom", filters.dateFrom, filters.dateTo, "lead date"], [filters.followUp === "custom", filters.followFrom, filters.followTo, "follow-up date"]] as const) if (enabled) {
    if (!validDate(from) || !validDate(to)) throw new Error(`Choose valid start and end dates for ${label}.`);
    if (from > to) throw new Error(`The ${label} end date must be on or after its start date.`);
  }
  return filters;
}
export function filterLeads(leads: readonly Lead[], filters: LeadFilters, query: string, today: string) {
  const needle = query.trim().toLowerCase();
  const dateRange = filters.date === "custom" ? { from: filters.dateFrom, to: filters.dateTo } : filters.date === "today" ? { from: today, to: today } : filters.date === "yesterday" ? { from: shiftDate(today, -1), to: shiftDate(today, -1) } : filters.date === "last-7" || filters.date === "last-30" || filters.date === "this-month" ? transactionWindow(filters.date, today) : null;
  return leads.filter(lead => {
    const followDate = lead.followUpDate || (/^\d{4}-\d{2}-\d{2}T/.test(lead.followUp) ? lead.followUp.slice(0, 10) : "");
    return (!needle || `${lead.name} ${lead.contact} ${lead.email}`.toLowerCase().includes(needle))
      && (!filters.owner || same(lead.owner, filters.owner)) && (!filters.status || same(lead.status, filters.status))
      && (!filters.source || same(lead.source, filters.source) || filters.source === "Others" && same(lead.source, "Other"))
      && (!filters.campaign || same(lead.campaign ?? "", filters.campaign))
      && (!filters.gender || same(lead.gender ?? "", filters.gender) || filters.gender === "Others" && same(lead.gender ?? "", "Other"))
      && (!dateRange || validDate(lead.leadDate ?? "") && lead.leadDate! >= dateRange.from && lead.leadDate! <= dateRange.to)
      && (!filters.followUp || validDate(followDate) && (filters.followUp === "today" ? followDate === today : filters.followUp === "overdue" ? followDate < today : followDate >= filters.followFrom && followDate <= filters.followTo));
  });
}
