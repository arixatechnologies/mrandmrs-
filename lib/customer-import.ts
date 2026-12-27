import { importRecords } from "./management-records";
import { phoneKey, validateCollection, type Client } from "./workspace-data";

export const customerImportColumns = ["CLIENTS", "MOBILE", "EMAIL", "TOTAL SALES", "TOTAL VISITS", "LAST VISIT", "LOYAL CLIENT"];
const normalize = (value: string) => value.replace(/[\s_-]/g, "").toLowerCase();

function visitDate(value: string) {
  const input = value.trim();
  if (!input || /^(never|not added|[-—])$/i.test(input)) return "Never";
  let result = input;
  const numeric = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(input);
  const named = /^(\d{1,2})\s+([a-z]{3})\s+(\d{4})$/i.exec(input);
  if (numeric) result = `${numeric[3]}-${numeric[2].padStart(2,"0")}-${numeric[1].padStart(2,"0")}`;
  if (named) {
    const month = ["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"].indexOf(named[2].toLowerCase()) + 1;
    result = `${named[3]}-${String(month).padStart(2,"0")}-${named[1].padStart(2,"0")}`;
  }
  const date = new Date(`${result}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(result) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0,10) !== result) throw new Error("Use a valid last visit date, such as 2025-02-03, or leave it blank.");
  return result;
}

/** Import only the customer-list columns; historical summaries never create invoices. */
export function importCustomerSheet(rows: string[][], existing: Client[]): Client[] {
  if (rows.length < 2) throw new Error("Add at least one customer below the seven column headings.");
  const headers = rows[0].map(normalize), expected = customerImportColumns.map(normalize);
  if (headers.length !== expected.length || new Set(headers).size !== expected.length || expected.some(header => !headers.includes(header))) throw new Error("Use the customer import template with exactly the seven listed columns.");
  const metadata = new Map<string, { lastVisit: string; historicalSales: number; historicalVisits: number }>();
  const mapped = rows.slice(1).map((row,index) => {
    try {
      const get = (header: string) => (row[headers.indexOf(normalize(header))] ?? "").trim();
      const name = get("CLIENTS").replace(/\s+/g," "), phone = get("MOBILE");
      const salesText = get("TOTAL SALES").replace(/^₹\s*/, ""), visitsText = get("TOTAL VISITS"), loyalty = get("LOYAL CLIENT").toLowerCase();
      if (salesText && !/^(?:\d+|\d{1,3}(?:,\d{2,3})+)(?:\.\d{1,2})?$/.test(salesText)) throw new Error("Total sales must be a non-negative amount with at most two decimal places.");
      if (visitsText && !/^\d+$/.test(visitsText)) throw new Error("Total visits must be a non-negative whole number.");
      if (loyalty && !["yes","no","true","false","1","0","y","n"].includes(loyalty)) throw new Error("Loyal client must be Yes or No.");
      const historicalSales = Number(salesText.replaceAll(",","") || 0), historicalVisits = Number(visitsText || 0);
      if (!Number.isSafeInteger(Math.round(historicalSales*100)) || !Number.isSafeInteger(historicalVisits)) throw new Error("Total sales or visits is too large.");
      metadata.set(phoneKey(phone), { lastVisit: visitDate(get("LAST VISIT")), historicalSales, historicalVisits });
      const [firstName,...lastName] = name.split(" ");
      return [firstName, lastName.join(" "), phone, get("EMAIL"), String(["yes","true","1","y"].includes(loyalty))];
    } catch (error) { throw new Error(`Row ${index+2}: ${error instanceof Error ? error.message : "Invalid customer."}`); }
  });
  const originalActive = new Set(existing.filter(client => !client.archived).map(client => phoneKey(client.phone)));
  const imported = importRecords("clients", [["firstName","lastName","phone","email","loyal"], ...mapped], existing, {allowUnverifiedPhones:true}).map(client => {
    const key = phoneKey(client.phone), details = metadata.get(key), archived = existing.find(record => record.archived && phoneKey(record.phone) === key);
    if (!details || originalActive.has(key)) return client;
    return archived ? { ...archived, firstName: client.firstName, lastName: client.lastName, name: client.name, phone: client.phone, importedPhoneUnverified:client.importedPhoneUnverified??false, email: client.email, loyal: client.loyal, ...details, archived: false } : { ...client, ...details };
  });
  validateCollection("clients", imported);
  return imported;
}
