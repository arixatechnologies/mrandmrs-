import type { Client, Expense, StaffMember } from "./workspace-data";
import { staffShares, validateStaffAllocation } from "./staff-allocation";
import { requirePaymentClient } from "./payment-client";
import { validateStaffTips } from "./staff-tips";
import type { TransactionInput, Transaction } from "./transactions";
import { expenseSettings, posSettings, type OperationalSetting } from "./operational-settings";
import { indiaDate } from "./transactions";
import type { Appointment } from "./workspace-data";
import { resourceSettings } from "./operational-settings";
import { validateResourceBooking } from "./resource-booking";

export function validateExpensePolicy(expense: Pick<Expense, "date" | "category" | "type">, rows: OperationalSetting[], today = indiaDate(new Date().toISOString())) {
  const config = rows.find(row => row.id === "expenses");
  if (!config || config.id !== "expenses") return;
  if (!expenseSettings(rows).allowBackdated && expense.date < today) throw new Error("Backdated expense entry is disabled in Settings → Expense management.");
  const category = config.categories.find(item => item.name === expense.category);
  if (!category || !category.types.includes(expense.type)) throw new Error("Choose a configured expense category and a type belonging to that category.");
}
export function validateCheckoutPolicy(input: TransactionInput, rows: OperationalSetting[], staff: StaffMember[], today = indiaDate(new Date().toISOString())) {
  validateStaffTips(input.tips, input.staffTips);
  if (input.staffTips?.some(tip => !staff.some(member => member.id === tip.staffId && member.active && member.name === tip.staffName))) throw new Error("Choose an active staff member for each personal tip.");
  for(const line of input.lines){validateStaffAllocation(line);if(line.staffAllocations?.some(item=>!staff.some(member=>member.id===item.staffId&&member.active&&member.name===item.staffName)))throw new Error("Choose an active staff member for each work allocation.");}
  if (!rows.some(row => row.id === "pos")) return;
  const config = posSettings(rows);
  if (!config.methods.includes(input.method)) throw new Error("This payment method is disabled in Point of sale settings.");
  const day = input.saleDate || today;
  if (!config.allowPast && day < today) throw new Error("Invoices for past dates are disabled in Point of sale settings.");
  if (config.cashierEnabled && (!input.cashierId || !config.cashierIds.includes(input.cashierId) || !staff.some(member => member.id === input.cashierId && member.active && member.name === input.cashierName))) throw new Error("Select an enabled, active cashier before recording payment.");
  if (!config.multipleStaff && new Set(input.lines.flatMap(line => staffShares(line,input.staff)).filter(item=>item.staffName!=="Unassigned").map(item=>item.staffId??staff.find(member=>member.name===item.staffName)?.id??item.staffName)).size > 1) throw new Error("Multiple Staff is disabled. Assign the same staff member to all items, or enable Multiple Staff in Settings.");
  if (config.gstRegistered === false && input.tax !== 0) throw new Error("GST is disabled for new checkouts. Refresh the cart tax before paying.");
  if (!config.roundOff && input.roundOff) throw new Error("Round-off is disabled for new invoices.");
  if (config.roundOff && input.total !== Math.round(input.total)) throw new Error("Round this invoice to the nearest whole rupee before recording payment.");
}
export function validateSettingsPolicies(data: Record<string, unknown>, previous: Record<string, unknown>) {
  const rows = (data["arixa-data:operationalSettings"] ?? []) as OperationalSetting[];
  const appointments = (data["arixa-data:appointments"] ?? []) as Appointment[], oldAppointments = (previous["arixa-data:appointments"] ?? []) as Appointment[];
  for (const appointment of appointments) validateResourceBooking(appointment, appointments, resourceSettings(rows), oldAppointments.find(old => old.id === appointment.id));
  const oldExpenses = (previous["arixa-data:expenses"] ?? []) as Expense[];
  for (const expense of (data["arixa-data:expenses"] ?? []) as Expense[]) if (JSON.stringify(expense) !== JSON.stringify(oldExpenses.find(item => item.id === expense.id))) validateExpensePolicy(expense, rows);
  const oldSales = (previous["arixa-checkout-transactions"] ?? []) as Transaction[];
  for (const sale of (data["arixa-checkout-transactions"] ?? []) as Transaction[]) {
    const old = oldSales.find(item => item.id === sale.id);
    if(!old||sale.paid>old.paid)requirePaymentClient(sale.customer,(data["arixa-data:clients"]??[]) as Client[]);
    if (!old) validateCheckoutPolicy(sale, rows, (data["arixa-data:staff"] ?? []) as StaffMember[]);
    else if (rows.some(row => row.id === "pos") && sale.payments.slice(old.payments.length).some(payment => !posSettings(rows).methods.includes(payment.method))) throw new Error("A new payment uses a disabled payment method.");
  }
}
