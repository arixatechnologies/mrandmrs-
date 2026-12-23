import type { Transaction } from "./transactions";
import { indiaDate } from "./transactions";

const money = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
export type TaxReportRow = {
  date: string; invoice: string; client: string; phone: string;
  serviceValue: number; serviceTax: number; productValue: number; productTax: number;
};
export const taxReportHeadings = ["Date", "Invoice no", "Client name", "Contact no", "Service value", "Service tax", "Products value", "Products tax"];

/** Read-only projection of billed snapshots, never today's catalogue or payments.
 * Non-retail sales (including packages/memberships/custom items) and extra charges
 * belong to Services. Credit receipts and staff tips are not sales value.
 * Invoice discounts are allocated proportionally; the saved tax is split using
 * saved line tax weights. Legacy invoices without rates use billed-value weights.
 * Each invoice's rounding remainder stays in Services to preserve its saved tax.
 */
export function taxReportSummary(records: readonly Transaction[]) {
  const rows: TaxReportRow[] = [];
  for (const record of records) {
    const sales = record.lines.filter(line => !line.prepaid && !line.giftCard && !["gift-cards", "Gift Card"].includes(line.category));
    if (!sales.length && !record.charges) continue;
    const product = (line: Transaction["lines"][number]) => line.id.startsWith("product-") || line.category === "Product";
    const factor = record.subtotal ? 1 - record.discount / record.subtotal : 1;
    const net = money(sales.reduce((sum, line) => sum + line.price * line.quantity, 0) * factor + record.charges);
    const productValue = money(sales.filter(product).reduce((sum, line) => sum + line.price * line.quantity, 0) * factor);
    const serviceValue = money(net - productValue);
    const taxWeight = sales.reduce((sum, line) => sum + line.price * line.quantity * (line.taxRate ?? 0), 0);
    const productWeight = sales.filter(product).reduce((sum, line) => sum + line.price * line.quantity * (line.taxRate ?? 0), 0);
    const productTax = money(record.tax * (taxWeight ? productWeight / taxWeight : net ? productValue / net : 0));
    rows.push({date:indiaDate(record.createdAt),invoice:record.invoice,client:record.customer?.name??"Walk-in",phone:record.customer?.phone??"—",serviceValue,serviceTax:money(record.tax-productTax),productValue,productTax});
  }
  return {
    rows,
    totalBills: rows.length,
    totalValue: money(rows.reduce((sum, row) => sum + row.serviceValue + row.productValue + row.serviceTax + row.productTax, 0)),
    totalTax: money(rows.reduce((sum, row) => sum + row.serviceTax + row.productTax, 0)),
    csv: [taxReportHeadings, ...rows.map(row => [row.date,row.invoice,row.client,row.phone,row.serviceValue,row.serviceTax,row.productValue,row.productTax])],
  };
}
