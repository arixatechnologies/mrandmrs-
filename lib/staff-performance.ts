import { allocateStaffAmount, staffShares } from "./staff-allocation";
import type { Transaction } from "./transactions";
import { revenueKinds, type PosSettings, type RevenueKind } from "./operational-settings";
import { roundMoney } from "./workspace-data";
export function staffRevenueKind(line: Transaction["lines"][number]): RevenueKind {
  if (line.prepaid) return "prepaid";
  if (line.giftCard || ["gift-cards", "Gift Card"].includes(line.category)) return "giftCard";
  if (line.id.startsWith("product-") || line.category === "Product") return "product";
  if (line.id.startsWith("custom-") || line.category === "Custom Item") return "custom";
  if (line.category === "Package Service") return "packageService";
  if (line.id.startsWith("package-") || ["packages", "Package"].includes(line.category)) return "package";
  if (line.id.startsWith("membership-") || line.category === "memberships") return "membership";
  return "service";
}
export function staffPerformance(records: Transaction[], config: PosSettings) {
  const groups = new Map<string, { name: string; clients: Set<string>; invoices: Set<string>; services: number; revenue: number; tips: number; categories: Record<RevenueKind, number> }>();
  for (const record of records) {
    const lineWeights = record.lines.map(line => line.price * line.quantity), weights = lineWeights.reduce((sum, value) => sum + value, 0);
    let assignedDiscount = 0, cumulative = 0;
    record.lines.forEach((line, index) => {
      const kind = staffRevenueKind(line); cumulative += lineWeights[index];
      const nextDiscount = weights ? Math.round(record.discount * 100 * cumulative / weights) / 100 : 0;
      const discounted = roundMoney(lineWeights[index] - (nextDiscount - assignedDiscount)); assignedDiscount = nextDiscount;
      const shares=staffShares(line,record.staff),amounts=allocateStaffAmount(discounted,shares);
      shares.forEach((share,staffIndex)=>{
        const name=share.staffName;
        const row=groups.get(name)??{name,clients:new Set<string>(),invoices:new Set<string>(),services:0,revenue:0,tips:0,categories:Object.fromEntries(revenueKinds.map(key=>[key,0])) as Record<RevenueKind,number>};
        row.categories[kind]=roundMoney(row.categories[kind]+amounts[staffIndex]);
        if(config.revenue[kind])row.revenue=roundMoney(row.revenue+amounts[staffIndex]);
        row.invoices.add(record.id);row.clients.add(record.customer?.phone??`walkin:${record.id}`);
        if(["service","custom","packageService"].includes(kind))row.services+=line.quantity;
        groups.set(name,row);
      });
    });
    if (record.staffTips !== undefined) {
      for (const tip of record.staffTips) {
        const row = groups.get(tip.staffName) ?? { name:tip.staffName, clients:new Set<string>(), invoices:new Set<string>(), services:0, revenue:0, tips:0, categories:Object.fromEntries(revenueKinds.map(key=>[key,0])) as Record<RevenueKind,number> };
        row.tips = roundMoney(row.tips + tip.amount);
        groups.set(tip.staffName, row);
      }
    } else {
      const tipStaff = record.staff && record.staff !== "—" ? groups.get(record.staff) : null;
      if (tipStaff) tipStaff.tips = roundMoney(tipStaff.tips + record.tips);
    }
  }
  return [...groups.values()].map(row => ({ ...row, clients: row.clients.size, invoices: row.invoices.size, avg: row.invoices.size ? roundMoney(row.revenue / row.invoices.size) : 0 }));
}
