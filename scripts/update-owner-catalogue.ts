import {Prisma,PrismaClient} from "@prisma/client";
import {PrismaPg} from "@prisma/adapter-pg";
import {isDeepStrictEqual} from "node:util";
import {reconcileReferenceCatalogue,referencePackages,referenceProducts} from "../lib/reference-catalogue";
import {validateSnapshot,type WorkspaceSnapshotData} from "../lib/workspace-snapshot";
import type {InventoryItem,ManagedPlan} from "../lib/workspace-data";
import type {CheckoutDraft} from "../lib/checkout-drafts";

async function main(){
 const target=new URL(process.env.DATABASE_URL??"");
 if(!["127.0.0.1","localhost"].includes(target.hostname)||target.port!=="5433"||target.pathname!=="/arixa_salon_local")throw new Error("Only the exact project-local database is supported.");
 const argument=(key:string)=>process.argv[process.argv.indexOf(key)+1];
 const businessId=process.argv.includes("--business-id")?argument("--business-id"):"",revision=Number(process.argv.includes("--expected-revision")?argument("--expected-revision"):NaN);
 if(!businessId||!Number.isSafeInteger(revision)||revision<0)throw new Error("Specify --business-id and --expected-revision. Omit --apply for a read-only preview.");
 const db=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.DATABASE_URL!})});
 try{const result=await db.$transaction(async tx=>{
  const snapshot=await tx.workspaceSnapshot.findUniqueOrThrow({where:{businessId}});
  if(snapshot.revision!==revision)throw new Error("Workspace changed. Inspect the new revision before applying.");
  const previous=snapshot.data as WorkspaceSnapshotData;
  const lines=[...previous["arixa-checkout-transactions"] as CheckoutDraft[],...previous["arixa-checkout-drafts"] as CheckoutDraft[]].flatMap(record=>record.lines);
  const reserved=(prefix:string)=>lines.filter(line=>line.id.startsWith(prefix)).map(line=>Number(line.id.slice(prefix.length))).filter(Number.isSafeInteger);
  const products=reconcileReferenceCatalogue(previous["arixa-data:products"] as InventoryItem[],referenceProducts,[...reserved("product-"),...(previous["arixa-data:consumption"] as {productId:number}[]??[]).map(rule=>rule.productId)]);
  const packages=reconcileReferenceCatalogue(previous["arixa-data:packages"] as ManagedPlan[],referencePackages,reserved("package-"),plan=>plan.name+"|"+plan.validity);
  const services=(previous["arixa-data:services"] as InventoryItem[]).filter(service=>service.name.trim().toLowerCase()!=="nail art");
  const data={...previous,"arixa-data:services":services,"arixa-data:products":products,"arixa-data:packages":packages};
  validateSnapshot(data,previous);
  const changed=!isDeepStrictEqual(data,previous);
  if(process.argv.includes("--apply")&&changed){
   const saved=await tx.workspaceSnapshot.updateMany({where:{businessId,revision},data:{revision:revision+1,data:data as Prisma.InputJsonValue}});if(saved.count!==1)throw new Error("Concurrent save; no catalogue update applied.");
   await tx.auditLog.create({data:{businessId,action:"OWNER_CATALOGUE_UPDATED",entityType:"WorkspaceSnapshot",entityId:businessId,metadata:{source:"28 exact products, 17 packages and explicit Nail Art removal supplied by owner, 28 Nov 2026",previousRevision:revision,revision:revision+1,previousProducts:previous["arixa-data:products"] as Prisma.InputJsonValue,previousPackages:previous["arixa-data:packages"] as Prisma.InputJsonValue,removedServices:(previous["arixa-data:services"] as InventoryItem[]).filter(service=>service.name.trim().toLowerCase()==="nail art") as unknown as Prisma.InputJsonValue}}});
  }
  return {applied:process.argv.includes("--apply")&&changed,changed,revision:revision+(process.argv.includes("--apply")&&changed?1:0),products:products.length,packages:packages.length,services:services.length,removedNailArt:(previous["arixa-data:services"] as InventoryItem[]).length-services.length};
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});console.log(JSON.stringify(result));}finally{await db.$disconnect();}
}
void main().catch(error=>{console.error(error instanceof Error?error.message:"Catalogue update failed.");process.exitCode=1;});
