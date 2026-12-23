import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { retrySerialization } from "../lib/transaction-retry";

// Forces PostgreSQL Serializable write skew at commit using disposable tenants.
// No application customer records, credentials or schema are modified.
async function main() {
  const target=new URL(process.env.DATABASE_URL||"http://unconfigured");
  assert.ok(["localhost","127.0.0.1"].includes(target.hostname)&&target.port==="5433"&&target.pathname==="/arixa_salon_local");
  const ids:string[]=[];
  let release=()=>{};
  try {
    for(let index=0;index<2;index++) {
      const tag="qa-serialization-"+randomUUID();
      const row=await prisma.business.create({data:{name:tag,slug:tag}});ids.push(row.id);
      await prisma.workspaceSnapshot.create({data:{businessId:row.id,revision:0,data:{}}});
    }
    const barrier=new Promise<void>(resolve=>{release=resolve;});
    let reads=0;
    const attempts=[0,0];
    await Promise.all(ids.map((id,index)=>retrySerialization(()=>prisma.$transaction(async tx=>{
      attempts[index]++;
      await tx.workspaceSnapshot.findMany({where:{businessId:{in:ids}},select:{revision:true}});
      if(++reads===2)release();
      if(attempts[index]===1)await barrier;
      await tx.workspaceSnapshot.update({where:{businessId:id},data:{revision:{increment:1}}});
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:10000}))));
    assert.ok(attempts.some(count=>count>1),"A real serialization rollback must be retried");
    assert.ok(attempts.every(count=>count<=3),"Retry count stays bounded");
    const saved=await prisma.workspaceSnapshot.findMany({where:{businessId:{in:ids}},select:{revision:true}});
    assert.deepEqual(saved.map(row=>row.revision),[1,1],"Each transaction commits exactly once, without lost updates");
    console.log("PASS: real PostgreSQL commit-time serialization conflict retries safely; both QA writes commit exactly once.");
  } finally {
    release();
    await prisma.workspaceSnapshot.deleteMany({where:{businessId:{in:ids}}});
    await prisma.business.deleteMany({where:{id:{in:ids}}});
  }
}
main().catch(error=>{console.error(error instanceof Error?error.message:"Transaction regression failed.");process.exitCode=1;}).finally(()=>prisma.$disconnect());
