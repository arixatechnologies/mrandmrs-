import { allocateStaffAmount, staffShares } from "./staff-allocation";
import { indiaDate, shiftDate, transactionWindow, type Transaction } from "./transactions";
import { netItemSales } from "./dashboard-charts";
import { phoneKey, roundMoney, type StaffMember } from "./workspace-data";
import { transactionRevenue } from "./workspace-selectors";

const creditLine = (line: Transaction["lines"][number]) => !!line.prepaid || !!line.giftCard || ["gift-cards", "Gift Card"].includes(line.category);
const salesOnly = (records: Transaction[]) => records.filter(record => record.lines.some(line => !creditLine(line)));

export function dailyStatusReport(allRecords: Transaction[], date: string, staff: StaffMember[]) {
  const sales = salesOnly(allRecords);
  const select = (from: string, to: string) => sales.filter(record => { const day = indiaDate(record.createdAt); return day >= from && day <= to; });
  const today = select(date, date), weekFrom = shiftDate(date, -6), week = select(weekFrom, date);
  const month = select(transactionWindow("this-month", date)!.from, date);
  const first = new Map<string, string>();
  for (const record of sales) if (record.customer) {
    const phone = phoneKey(record.customer.phone), day = indiaDate(record.createdAt);
    if (!first.has(phone) || day < first.get(phone)!) first.set(phone, day);
  }
  const customers = (records: Transaction[], from: string) => {
    const known = new Set(records.flatMap(record => record.customer ? [phoneKey(record.customer.phone)] : []));
    const newClients = [...known].filter(phone => first.get(phone)! >= from).length;
    const walkIns = records.filter(record => !record.customer).length;
    return { total: known.size + walkIns, newClients, returning: known.size - newClients, walkIns };
  };
  const summary = (records: Transaction[]) => {
    const total = roundMoney(records.reduce((sum, record) => sum + transactionRevenue(record).gross, 0));
    const net = roundMoney(records.reduce((sum, record) => sum + transactionRevenue(record).net, 0));
    return { bills: records.length, total, average: records.length ? roundMoney(total / records.length) : 0, net };
  };
  const performance = (records: Transaction[], from: string) => {
    const rows = new Map<string, { name: string; service: number; retail: number; custom: number; invoices: Transaction[] }>();
    for (const member of staff) rows.set(member.name, { name: member.name, service: 0, retail: 0, custom: 0, invoices: [] });
    for (const record of records) for (const line of record.lines.filter(line => !creditLine(line))) {
      const shares=staffShares(line,record.staff),amounts=allocateStaffAmount(line.price*line.quantity*(record.subtotal?1-record.discount/record.subtotal:1),shares);
      const kind=line.id.startsWith("product-")||line.category==="Product"?"retail":line.id.startsWith("custom-")?"custom":"service";
      shares.forEach((share,index)=>{
        const name=share.staffName,row=rows.get(name)??{name,service:0,retail:0,custom:0,invoices:[]};
        row[kind]+=amounts[index];if(!row.invoices.some(invoice=>invoice.id===record.id))row.invoices.push(record);rows.set(name,row);
      });
    }
    return [...rows.values()].map(row => ({ ...row, service: roundMoney(row.service), retail: roundMoney(row.retail), custom: roundMoney(row.custom), total: roundMoney(row.service + row.retail + row.custom), customers: customers(row.invoices, from) })).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  };
  // Actual tender receipts recorded on the report date, not backdated to the
  // invoice date. Credit top-ups and prepaid redemption are not cash receipts.
  const payments = allRecords.filter(record => record.lines.some(line => !creditLine(line))).flatMap(record => {
    const creditSubtotal = record.lines.filter(creditLine).reduce((sum, line) => sum + line.price * line.quantity, 0);
    const share = record.total ? Math.max(0, record.total - creditSubtotal * (record.subtotal ? 1 - record.discount / record.subtotal : 1) - record.tips) / record.total : 0;
    return record.payments.filter(payment => indiaDate(payment.recordedAt) === date).map(payment => ({ method: payment.method, amount: payment.amount * share }));
  });
  const paymentRows = ["Digital", "Cash", "Prepaid redemption"].map(label => ({ label, value: roundMoney(payments.filter(payment => label === "Cash" ? payment.method === "Cash" : label === "Prepaid redemption" ? payment.method === "Prepaid" : payment.method !== "Cash" && payment.method !== "Prepaid").reduce((sum, payment) => sum + payment.amount, 0)) }));
  return { date, weekFrom, today: summary(today), month: summary(month), customers: customers(today, date), items: netItemSales(today), payments: paymentRows, todayStaff: performance(today, date), weekStaff: performance(week, weekFrom) };
}
