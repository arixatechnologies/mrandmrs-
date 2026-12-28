/** Aniq Studio + YYMMDD + a daily sequence (at least two digits). */
function invoicePrefix(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day + "T00:00:00Z")) || new Date(day + "T00:00:00Z").toISOString().slice(0, 10) !== day) throw new Error("Choose a valid invoice date.");
  return "AS" + day.slice(2).replaceAll("-", "");
}

export function formatInvoiceNumber(day: string, sequence: number) {
  if (!Number.isSafeInteger(sequence) || sequence < 1) throw new Error("Invalid invoice sequence.");
  return invoicePrefix(day) + String(sequence).padStart(2, "0");
}

/** Never count payments or drafts; fill after the highest issued number, not a gap.
 * Old invoice formats remain untouched and do not affect the new AS series.
 */
export function nextInvoiceSequence(records: readonly { invoice: string }[], day: string) {
  const prefix = invoicePrefix(day);
  let highest = 0;
  for (const record of records) {
    if (!record.invoice.startsWith(prefix)) continue;
    const suffix = record.invoice.slice(prefix.length);
    if (!/^\d{2,}$/.test(suffix)) continue;
    const sequence = Number(suffix);
    if (!Number.isSafeInteger(sequence)) throw new Error("The saved invoice sequence is invalid. Reload before recording payment.");
    highest = Math.max(highest, sequence);
  }
  if (!Number.isSafeInteger(highest + 1)) throw new Error("The invoice sequence is exhausted.");
  return highest + 1;
}
