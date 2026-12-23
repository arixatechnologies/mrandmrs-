export type BillLine = { quantity: number; unitPrice: number; discount?: number; taxRate?: number };

export function calculateBill(lines: BillLine[]) {
  const subtotal = lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0);
  const discountTotal = lines.reduce((sum, line) => sum + Math.min(line.discount ?? 0, line.quantity * line.unitPrice), 0);
  const taxable = subtotal - discountTotal;
  const taxTotal = lines.reduce((sum, line) => {
    const net = line.quantity * line.unitPrice - Math.min(line.discount ?? 0, line.quantity * line.unitPrice);
    return sum + net * ((line.taxRate ?? 0) / 100);
  }, 0);
  const grandTotal = Math.round((taxable + taxTotal) * 100) / 100;
  return { subtotal, discountTotal, taxTotal, grandTotal };
}

export const formatINR = (value: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(value);

/** Compact catalogue/checkout display; real paise and stored values are retained. */
export const formatCompactINR = (value: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(value);
