import type { DraftLine } from "./checkout-drafts";
import type { InventoryItem, ManagedPlan } from "./workspace-data";
import type { CartItemAdjustments } from "./cart-items";

/** Quick Sale display only; keep amounts and invoice precision unchanged. */
export { formatCompactINR as formatQuickSalePrice } from "./money";

export type QuickSaleItem = {
  id: string;
  name: string;
  kind: "Service" | "Product" | "Package";
  duration: string;
  price: number;
  original?: number;
  hsnCode?: string;
  tax: number;
  quantity?:number;
} & CartItemAdjustments;

// The owner's explicit Quick Sale menu. Display aliases/prices apply only here;
// catalogue records and previously captured draft/invoice prices are untouched.
const menu = [
  { key: "oil-massage", name: "Oil Massage", duration: "15 mins", price: 149, audience: "Men", category: "Oil Massage", source: "Oil Massage" },
  { key: "hair-wash", name: "Hair Wash", duration: "10 mins", price: 99, audience: "Men", category: "Grooming", source: "Hair Wash" },
  { key: "child-haircut", name: "Child Hair Cut", duration: "30 mins", price: 149, audience: "Kids", category: "Grooming", source: "Child Hair Cut" },
  { key: "haircut-beard", name: "Haircut Plus Beard Package", duration: "1 month", price: 218, offer: 18 },
  { key: "shaving-trimming", name: "Shaving / Trimming", duration: "15 mins", price: 99, audience: "Men", category: "Grooming", source: "Shaving / Trimming" },
  { key: "normal-haircut", name: "Stylish / Normal Haircut", duration: "30 mins", price: 199, audience: "Men", category: "Grooming", source: "Stylish / Normal Hair Cut" },
  { key: "gel", name: "Gel", duration: "15 mins", price: 149, audience: "Men", category: "Beard Coloring", source: "Gel" },
  { key: "head-wash", name: "Head Wash", duration: "15 mins", price: 199, audience: "Women", category: "Grooming", source: "Head Wash" },
] as const;

/** Reference-card offer only: the displayed Quick Sale price is already final.
 * Never deduct it again or rewrite saved cart/draft/invoice prices. */
export function quickSaleCardOffer(item: Pick<QuickSaleItem, "name" | "kind">): number {
  if (item.kind !== "Package") return 0;
  const entry = menu.find(row => row.name === item.name);
  return entry && "offer" in entry ? entry.offer : 0;
}

export function quickSaleCatalogue(services: readonly InventoryItem[], packages: readonly ManagedPlan[]): QuickSaleItem[] {
  return menu.map(item => {
    if (!("source" in item)) {
      const source = packages.find(plan => ["Haircut Plus Beard Package", "Haircut + Beard (Package)", item.name].includes(plan.name));
      return { id: source ? `package-${source.id}` : `quick-package-${item.key}`, name: item.name, kind: "Package", duration: item.duration, price: item.price, original: item.price, tax: 0 };
    }
    const source = services.find(service => service.audience === item.audience && service.category === item.category && service.name === item.source);
    return { id: source ? `service-${source.id}` : `quick-service-${item.key}`, name: item.name, kind: "Service", duration: item.duration, price: item.price, original: item.price, tax: source?.taxRate ?? 0, hsnCode: source?.hsnCode };
  });
}

export function quickSaleLines(cart: readonly QuickSaleItem[]): DraftLine[] {
  return cart.map(item => ({ id: item.id, name: item.name, category: item.kind === "Package" ? "packages" : item.kind, duration: item.duration, price: item.price, original: item.original ?? item.price, hsnCode: item.hsnCode, quantity: item.quantity??1, taxRate: item.tax,unitPrice:item.unitPrice,lineDiscount:item.lineDiscount,lineDiscountUnit:item.lineDiscountUnit,staffId:item.staffId,staffName:item.staffName,staffAllocations:item.staffAllocations,...(item.membershipBenefit?{membershipBenefit:item.membershipBenefit}:{}) }));
}

export function restoreQuickSaleLines(lines: readonly DraftLine[]): QuickSaleItem[] {
  return lines.map(line => ({ id: line.id, name: line.name, kind: line.category === "packages" || line.category === "Package" ? "Package" as const : line.category === "Product" ? "Product" as const : "Service" as const, duration: line.duration || "", price: line.price, original: line.original, hsnCode: line.hsnCode, tax: line.taxRate ?? 0,...(line.quantity>1?{quantity:line.quantity}:{}),unitPrice:line.unitPrice,lineDiscount:line.lineDiscount,lineDiscountUnit:line.lineDiscountUnit,staffId:line.staffId,staffName:line.staffName,staffAllocations:line.staffAllocations,...(line.membershipBenefit?{membershipBenefit:line.membershipBenefit}:{}) }));
}
