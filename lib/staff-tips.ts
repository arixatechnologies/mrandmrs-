export type StaffTip = { staffId: number; staffName: string; amount: number };

/** `tips` is the complete invoice tip; personal amounts are part of it, not extra. */
export function validateStaffTips(tips: number, staffTips?: StaffTip[]) {
  if (staffTips === undefined) return; // Historical invoices keep their original meaning.
  if (!Number.isFinite(tips) || tips < 0 || !Number.isSafeInteger(Math.round(tips * 100)) || Math.abs(tips * 100 - Math.round(tips * 100)) > .00001 || !Array.isArray(staffTips) || staffTips.length > 100) throw new Error("Enter valid tip amounts with at most two decimal places.");
  const ids = new Set<number>();
  let allocated = 0;
  for (const item of staffTips) {
    if (!item || !Number.isSafeInteger(item.staffId) || item.staffId < 1 || ids.has(item.staffId) || typeof item.staffName !== "string" || !item.staffName.trim() || item.staffName.length > 200 || !Number.isFinite(item.amount) || item.amount <= 0 || !Number.isSafeInteger(Math.round(item.amount * 100)) || Math.abs(item.amount * 100 - Math.round(item.amount * 100)) > .00001) throw new Error("Each personal tip needs a staff member and a positive amount with at most two decimal places.");
    ids.add(item.staffId);
    allocated += Math.round(item.amount * 100);
  }
  if (allocated > Math.round(tips * 100)) throw new Error("Personal staff tips cannot exceed the total tip.");
}

export function overallTip(tips: number, staffTips?: readonly StaffTip[]) {
  return (Math.round(tips * 100) - (staffTips ?? []).reduce((sum, item) => sum + Math.round(item.amount * 100), 0)) / 100;
}
