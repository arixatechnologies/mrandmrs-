import assert from "node:assert/strict";
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { validateSnapshot, type WorkspaceSnapshotData } from "../lib/workspace-snapshot";

// Explicitly scoped maintenance only. Without --apply this performs a read-only preview.
// Every applied removal stores a complete, recoverable services backup in the same
// database transaction; unrelated collections and historical snapshots are preserved.
const argument=(name:string)=>{const index=process.argv.indexOf(name);return index>=0?process.argv[index+1]:undefined;};
async function main() {
  const connection=new URL(process.env.DATABASE_URL??"http://unconfigured");
  assert.ok(["localhost","127.0.0.1"].includes(connection.hostname)&&connection.port==="5433"&&connection.pathname==="/arixa_salon_local","This script only targets the project-local database.");
  const businessId=argument("--business-id"),ownerEmail=argument("--owner-email");
  assert.ok(businessId&&ownerEmail,"Supply the exact --business-id and --owner-email.");
  const owner=await prisma.user.findUniqueOrThrow({where:{email:ownerEmail},select:{id:true}});
  const membership=await prisma.businessUser.findUniqueOrThrow({where:{businessId_userId:{businessId,userId:owner.id}}});
  assert.equal(membership.role,"OWNER","The supplied owner must own the exact target business.");
  const business=await prisma.business.findUniqueOrThrow({where:{id:businessId},select:{name:true}});
  if(!process.argv.includes("--apply")) {
    const snapshot=await prisma.workspaceSnapshot.findUniqueOrThrow({where:{businessId}}),data=snapshot.data as WorkspaceSnapshotData;
    console.log(JSON.stringify({business:business.name,businessId,revision:snapshot.revision,services:(data["arixa-data:services"] as unknown[]).length,applied:false}));
    return;
  }
  const expectedCount=Number(argument("--expected-count")),expectedRevision=Number(argument("--expected-revision"));
  assert.ok(Number.isSafeInteger(expectedCount)&&expectedCount>0&&Number.isSafeInteger(expectedRevision)&&expectedRevision>=0,"Applying requires an explicit positive --expected-count and --expected-revision.");
  const result=await prisma.$transaction(async tx=>{
    const snapshot=await tx.workspaceSnapshot.findUniqueOrThrow({where:{businessId}}),before=snapshot.data as WorkspaceSnapshotData;
    assert.equal(snapshot.revision,expectedRevision,"The business changed after preview. Review its latest data before proceeding.");
    const services=before["arixa-data:services"];
    assert.ok(Array.isArray(services));assert.equal(services.length,expectedCount,"The catalogue count changed after preview.");
    const after=validateSnapshot({...before,"arixa-data:services":[]},before);
    for(const key of Object.keys(before))if(key!=="arixa-data:services")assert.deepEqual(after[key],before[key],"Only catalogue services may change.");
    const backup=await tx.auditLog.create({data:{businessId,actorId:owner.id,action:"SERVICE_CATALOGUE_BACKUP",entityType:"WorkspaceSnapshot",entityId:businessId,metadata:{previousRevision:snapshot.revision,nextRevision:snapshot.revision+1,removedCount:services.length,services} as Prisma.InputJsonValue}});
    const saved=await tx.workspaceSnapshot.updateMany({where:{businessId,revision:snapshot.revision},data:{data:after as Prisma.InputJsonValue,revision:snapshot.revision+1}});
    assert.equal(saved.count,1,"Concurrent save detected. Nothing was removed.");
    const verified=await tx.workspaceSnapshot.findUniqueOrThrow({where:{businessId}}),data=verified.data as WorkspaceSnapshotData;
    assert.deepEqual(data,after,"The saved catalogue must match the validated change exactly.");
    return {business:business.name,removed:services.length,backupAuditId:backup.id,revision:verified.revision};
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
  console.log(JSON.stringify(result));
}
main().catch(error=>{console.error(error instanceof Error?error.message:"Catalogue clearing failed.");process.exitCode=1;}).finally(()=>prisma.$disconnect());
