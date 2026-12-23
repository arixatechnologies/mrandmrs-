import { Prisma, PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { mergeReferenceServices, reconcileMenCareServices, referenceServiceCategories, referenceWomenCombosServices, referenceMenKidsGeneralServices, referenceWomenCareServices, referenceWomenStylingServices, referenceWomenGroomingServices, serviceCategoryKey, type ServiceCategory } from "../lib/service-categories";
import { validateSnapshot, type WorkspaceSnapshotData } from "../lib/workspace-snapshot";
import type { InventoryItem } from "../lib/workspace-data";
import { decemberRequestedServices, decemberCareRequestedServices, decemberWomenFinishServices, reconcileDecemberRequestedServices, referencedServiceIds } from "../lib/service-categories";

async function main() {
  const target = new URL(process.env.DATABASE_URL ?? "");
  if (!["127.0.0.1", "localhost"].includes(target.hostname) || target.port !== "5433" || target.pathname !== "/arixa_salon_local") throw new Error("This import only targets the exact project-local PostgreSQL database.");
  const arg = (name: string) => process.argv[process.argv.indexOf(name) + 1];
  const businessId = process.argv.includes("--business-id") ? arg("--business-id") : "";
  const revision = Number(process.argv.includes("--expected-revision") ? arg("--expected-revision") : NaN);
  if (!businessId || !Number.isSafeInteger(revision) || revision < 0) throw new Error("Specify --business-id and --expected-revision. Omit --apply for a dry run.");
  const batch = process.argv.includes("--batch") ? arg("--batch") : "all";
  if (!["all", "women-combos", "men-kids-general", "men-care", "women-care", "women-styling", "women-grooming", "december-request", "december-care-request", "december-women-finish"].includes(batch)) throw new Error("Choose a supported reference batch: december-request (68 services), december-care-request (105 services), december-women-finish (26 services), or an earlier reference batch.");
  const requestedServices = batch === "december-women-finish" ? decemberWomenFinishServices : batch === "december-care-request" ? decemberCareRequestedServices : batch === "december-request" ? decemberRequestedServices : null;
  const source = batch === "december-women-finish" ? "26 exact owner-requested Women Pedicure, Oil Massage, Hair Coloring, Grooming and Make-Up services, 22 Dec 2026" : batch === "december-care-request" ? "105 exact owner-requested services across 14 Men/Women care groups, 22 Dec 2026; Women Pedicure omitted because no rows were provided" : batch === "december-request" ? "68 exact owner-requested services across nine Women/Men/Kids/General groups, 22 Dec 2026; Men Combo 7 uses Papaya" : batch === "women-combos" ? "Nine Women Combos rows supplied by the user, 27 Nov 2026" : batch === "men-kids-general" ? "40 user-supplied Men Combo, Kids Grooming, General Additional Services, General Gun shot, Men Hair Treatment and Men Grooming rows, 27 Nov 2026" : batch === "men-care" ? "53 exact Men De-Tan, Beard Coloring, Hair Coloring, Oil Massage, Hair SPA, Pedicure, Manicure and Facial rows; latest explicit Men Hair Coloring list supersedes initial audience assumption, 27 Nov 2026" : batch === "women-care" ? "56 exact Women Waxing, De-Tan, Facial, Manicure, Threading and Hair SPA rows supplied by the user, 27 Nov 2026" : batch === "women-styling" ? "27 exact Women Hair Treatment, Pedicure, Oil Massage, Hair Coloring and Make-Up screenshot rows; no Grooming rows provided, 27 Nov 2026" : batch === "women-grooming" ? "Five exact Women Grooming services from the subsequently supplied screenshot, 27 Nov 2026" : "User-supplied 28 categories and 199 current reference service rows";
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });
  try {
    const result = await db.$transaction(async tx => {
      const business = await tx.business.findUniqueOrThrow({ where: { id: businessId }, select: { name: true } });
      const snapshot = await tx.workspaceSnapshot.findUniqueOrThrow({ where: { businessId } });
      if (snapshot.revision !== revision) throw new Error("The workspace revision changed. Inspect it again; nothing was imported.");
      const previous = snapshot.data as WorkspaceSnapshotData;
      const services = (previous["arixa-data:services"] ?? []) as InventoryItem[];
      const categories = [...(previous["arixa-data:serviceCategories"] ?? []) as ServiceCategory[]];
      let nextId = categories.reduce((max, category) => Math.max(max, category.id), 0) + 1;
      const requestedCategories = requestedServices ? referenceServiceCategories.filter(category => requestedServices.some(service => service.audience === category.audience && service.category === category.name)) : referenceServiceCategories;
      const addedCategories = requestedCategories.filter(category => !categories.some(existing => serviceCategoryKey(existing).toLowerCase() === serviceCategoryKey(category).toLowerCase())).map(category => ({ ...category, id: nextId++ }));
      const marketing = requestedServices ? await tx.marketingSettings.findUnique({ where: { businessId }, select: { config: true } }) : null;
      const merged = requestedServices ? reconcileDecemberRequestedServices(services, referencedServiceIds({ previous, marketing }), requestedServices) : batch === "men-care" ? reconcileMenCareServices(services) : { ...mergeReferenceServices(services, batch === "women-combos" ? referenceWomenCombosServices : batch === "men-kids-general" ? referenceMenKidsGeneralServices : batch === "women-care" ? referenceWomenCareServices : batch === "women-styling" ? referenceWomenStylingServices : batch === "women-grooming" ? referenceWomenGroomingServices : undefined), updated: 0, removed: 0 };
      const data = { ...previous, "arixa-data:services": merged.services, "arixa-data:serviceCategories": [...categories, ...addedCategories] };
      validateSnapshot(data, previous);
      if (process.argv.includes("--apply") && (merged.added || merged.updated || merged.removed || addedCategories.length)) {
        const updated = await tx.workspaceSnapshot.updateMany({ where: { businessId, revision }, data: { revision: revision + 1, data: data as Prisma.InputJsonValue } });
        if (updated.count !== 1) throw new Error("Concurrent save detected. No import was applied.");
        await tx.auditLog.create({ data: { businessId, action: "REFERENCE_SERVICES_IMPORTED", entityType: "WorkspaceSnapshot", entityId: businessId, metadata: { source, batch, assumedAudience: "Audiences as specified by the user; initial Hair Coloring assumption superseded by latest Men list", previousRevision: revision, revision: revision + 1, addedCategories: addedCategories.length, addedServices: merged.added, updatedServices: merged.updated, removedServices: merged.removed, previousServices: services as unknown as Prisma.InputJsonValue, previousCategories: (previous["arixa-data:serviceCategories"] ?? null) as Prisma.InputJsonValue } } });
      }
      return { business: business.name, batch, applied: process.argv.includes("--apply"), addedCategories: addedCategories.length, addedServices: merged.added, updatedServices: merged.updated, removedServices: merged.removed, totalServices: merged.services.length };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    console.log(JSON.stringify(result));
  } finally { await db.$disconnect(); }
}
void main().catch(error => { console.error(error instanceof Error && !error.message.includes("prisma.") ? error.message : "Reference import failed; no partial import was saved."); process.exitCode = 1; });
