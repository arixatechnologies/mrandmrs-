import type { Consumption, InventoryItem, InventorySetting, Supplier } from "./workspace-data";

export const measurementUnits = ["units", "g", "ml"] as const;
export type MeasurementUnit = typeof measurementUnits[number];
export function autoConsumptionEnabled(settings: InventorySetting[]) {
  return settings.find(setting => setting.id === "auto-consumption")?.enabled ?? true;
}
export function supplierProductCount(supplier: Supplier, products: InventoryItem[]) {
  return products.filter(product => product.supplier?.trim().toLowerCase() === supplier.name.trim().toLowerCase()).length;
}
/** Convert measured contents into stock units (bottles/tubes). Legacy rules use units. */
export function consumptionStockQuantity(rule: Consumption, product: InventoryItem) {
  if (!rule.unit || rule.unit === "units") return rule.quantity;
  if (product.volumeUnit !== rule.unit || !product.volume || product.volume <= 0) {
    throw new Error(`Set ${product.name}'s volume per stock unit in ${rule.unit} before using this consumption rule.`);
  }
  return rule.quantity / product.volume;
}
export function serviceConsumption(serviceLineId: string, rules: Consumption[], products: InventoryItem[], enabled = true) {
  if (!enabled) return [];
  return rules.filter(rule => serviceLineId === "service-" + rule.serviceId).map(rule => {
    const product = products.find(product => product.id === rule.productId);
    if (!product) throw new Error("An auto-consumption product is no longer in the catalogue. Update the rule before checkout.");
    return { productId: rule.productId, quantity: consumptionStockQuantity(rule, product) };
  });
}
export function supplierCreatedDate(value?: string) {
  if (!value || !Number.isFinite(new Date(value).getTime())) return "—";
  const date = new Date(value);
  return date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) + " " + date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });
}
