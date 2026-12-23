import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { prisma } from "../lib/prisma";
import { postgresAdapter } from "../lib/postgres-adapter";
import { createSession, hashToken, sessionCookie } from "../services/session";
import { GET as sessionGet, PATCH as sessionPatch, POST as sessionPost } from "../app/api/session/route";
import { GET as workspaceGet, PUT as workspacePut } from "../app/api/workspace/route";

// Disposable tenants only. The delays/interception below exist in this test
// process, never in the running application or an externally accessible route.
async function main() {
  const connection=new URL(process.env.DATABASE_URL||"http://unconfigured");
  const origin=process.env.NEXTAUTH_URL||"http://localhost:3000";
  assert.ok(["localhost","127.0.0.1"].includes(connection.hostname)&&connection.port==="5433"&&connection.pathname==="/arixa_salon_local");
  assert.ok(["localhost","127.0.0.1"].includes(new URL(origin).hostname));
  const businesses:string[]=[],users:string[]=[];
  const password=randomUUID()+randomUUID(),passwordHash=await bcrypt.hash(password,12);
  const request=(route:string,cookie:string,method="GET",body?:unknown)=>new NextRequest(origin+route,{method,headers:{Cookie:cookie,Origin:origin,"Content-Type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)})});
  const http=(route:string,cookie:string,method="GET",body?:unknown)=>fetch(request(route,cookie,method,body));
  async function fixture() {
    const tag="qa-reliability-"+randomUUID();
    const business=await prisma.business.create({data:{name:"Reliability QA",slug:tag}});businesses.push(business.id);
    const user=await prisma.user.create({data:{name:"Reliability QA",email:tag+"@example.invalid",passwordHash,memberships:{create:{businessId:business.id,role:"OWNER",permittedLocationIds:[]}}}});users.push(user.id);
    const session=await createSession(user.id,business.id);
    return {businessId:business.id,userId:user.id,email:user.email,cookie:sessionCookie+"="+session.token,tokenHash:hashToken(session.token)};
  }
  async function denied(response:Response) {
    assert.equal(response.status,401);assert.equal(response.headers.get("Cache-Control"),"no-store");
    assert.equal(response.headers.get("Set-Cookie"),null);
    const body=await response.json();assert.equal(typeof body.error,"string");assert.ok(!("data" in body));
  }
  try {
    // Force the exact authentication/business-read gap, not a probabilistic race.
    for(const handler of [sessionGet,workspaceGet]) {
      const item=await fixture(),delegate=prisma.business,original=delegate.findUnique;
      let intercepted=false;
      delegate.findUnique=(async(args:Parameters<typeof original>[0])=>{
        if(args.where.id===item.businessId&&!intercepted){intercepted=true;await delegate.delete({where:{id:item.businessId}});}
        return original.call(delegate,args);
      }) as unknown as typeof original;
      try {await denied(await handler(request(handler===sessionGet?"/api/session":"/api/workspace",item.cookie)));assert.ok(intercepted);}
      finally {delegate.findUnique=original;}
    }
    // A view switch cannot revive a session removed after authentication.
    {
      const item=await fixture(),delegate=prisma.authSession,original=delegate.updateMany;
      let intercepted=false;
      delegate.updateMany=(async(args:Parameters<typeof original>[0])=>{
        if(args?.where?.tokenHash===item.tokenHash){intercepted=true;await delegate.deleteMany({where:{tokenHash:item.tokenHash}});}
        return original.call(delegate,args);
      }) as unknown as typeof original;
      try {await denied(await sessionPatch(request("/api/session",item.cookie,"PATCH",{mode:"staff"})));assert.ok(intercepted);}
      finally {delegate.updateMany=original;}
      assert.equal(await prisma.authSession.count({where:{tokenHash:item.tokenHash}}),0);
    }
    // Login must not turn a cleanup FK race into a 500 or issue a cookie.
    for(const removed of ["business","user"] as const) {
      const item=await fixture(),delegate=prisma.authSession,original=delegate.create;
      let intercepted=false;
      delegate.create=(async(args:Parameters<typeof original>[0])=>{
        if(args.data.userId===item.userId&&!intercepted){intercepted=true;if(removed==="business")await prisma.business.delete({where:{id:item.businessId}});else await prisma.user.delete({where:{id:item.userId}});}
        return original.call(delegate,args);
      }) as unknown as typeof original;
      try {await denied(await sessionPost(request("/api/session","","POST",{email:item.email,password})));assert.ok(intercepted);}
      finally {delegate.create=original;}
    }
    console.log("PASS: deterministic business-read, view-switch and login cleanup races return non-cacheable 401; no session is revived or cookie issued.");

    // Real pinned Prisma/pg start timeout with a separate, delayed test adapter.
    // No work callback can run, so no test write is guessed to have succeeded.
    {
      const item=await fixture(),snapshot=await (await workspaceGet(request("/api/workspace",item.cookie))).json();
      const adapter=postgresAdapter(connection.toString(),connection.searchParams.get("schema")||"public"),connect=adapter.connect.bind(adapter);
      adapter.connect=async()=>{const driver=await connect(),start=driver.startTransaction.bind(driver);driver.startTransaction=async level=>{await new Promise(resolve=>setTimeout(resolve,80));return start(level);};return driver;};
      const probe=new PrismaClient({adapter});
      const client=(globalThis as unknown as {prisma:PrismaClient}).prisma,original=client.$transaction;
      let attempts=0,callbacks=0;
      client.$transaction=(async()=>{attempts++;return probe.$transaction(async()=>{callbacks++;},{maxWait:5,timeout:1000});}) as unknown as typeof original;
      try {
        const response=await workspacePut(request("/api/workspace",item.cookie,"PUT",snapshot));
        assert.equal(response.status,503);assert.equal(response.headers.get("Retry-After"),"1");assert.equal(response.headers.get("Cache-Control"),"no-store");
        assert.deepEqual(await response.json(),{error:"Database is busy. Please wait a moment and try again.",code:"DATABASE_BUSY"});
        assert.equal(attempts,1);assert.equal(callbacks,0);
        assert.equal(await prisma.workspaceSnapshot.count({where:{businessId:item.businessId}}),0);
        assert.equal(await prisma.auditLog.count({where:{businessId:item.businessId}}),0);
      } finally {client.$transaction=original;await probe.$disconnect();}
      assert.equal((await workspacePut(request("/api/workspace",item.cookie,"PUT",snapshot))).status,200,"A deliberate fresh retry can save");
      assert.equal((await workspacePut(request("/api/workspace",item.cookie,"PUT",snapshot))).status,409,"A repeated stale save cannot duplicate the commit");
      assert.equal((await prisma.workspaceSnapshot.findUniqueOrThrow({where:{businessId:item.businessId}})).revision,1);
      assert.equal(await prisma.auditLog.count({where:{businessId:item.businessId}}),1);
      console.log("PASS: real transaction-start timeout reaches the workspace handler as 503/Retry-After; callback never runs, nothing is written, no automatic retry, deliberate retry commits exactly once.");
    }

    // Bounded localhost HTTP concurrency regression, not a capacity benchmark.
    const item=await fixture(),statusCounts:Record<number,number>={};
    for(let wave=0;wave<4;wave++) {
      const before=await (await http("/api/workspace",item.cookie)).json();
      const requests=Array.from({length:8},(_,index)=>{
        const data=structuredClone(before.data);
        data["arixa-data:clients"].push({id:wave+1,name:`QA wave ${wave} writer ${index}`,phone:"98765000"+String(wave+1).padStart(2,"0"),segment:"active",lastVisit:"Never"});
        return {revision:before.revision,data};
      });
      const responses=await Promise.all([
        ...requests.map(body=>http("/api/workspace",item.cookie,"PUT",body)),
        ...Array.from({length:4},()=>http("/api/session",item.cookie)),
        ...Array.from({length:4},()=>http("/api/workspace",item.cookie)),
      ]);
      for(const response of responses){statusCounts[response.status]=(statusCounts[response.status]||0)+1;assert.ok([200,409,503].includes(response.status),"Controlled response under parallel traffic: "+response.status);if(response.status===503)assert.equal((await response.json()).code,"DATABASE_BUSY");else await response.arrayBuffer();}
      const winners=responses.slice(0,8).flatMap((response,index)=>response.status===200?[index]:[]);
      assert.equal(winners.length,1,"Only one writer can commit a shared revision");
      const saved=await (await http("/api/workspace",item.cookie)).json();
      assert.equal(saved.revision,before.revision+1);assert.deepEqual(saved.data,requests[winners[0]].data);
      assert.equal(await prisma.auditLog.count({where:{businessId:item.businessId}}),wave+1);
    }
    console.log("PASS: 64 parallel HTTP operations across four waves; no lost updates or duplicate commits. Status counts:",JSON.stringify(statusCounts));

    for(let wave=0;wave<3;wave++) {
      const removed=await fixture(),snapshot=await (await http("/api/workspace",removed.cookie)).json();
      const pending=Array.from({length:12},(_,index)=>index%3===0?http("/api/session",removed.cookie):http("/api/workspace",removed.cookie,index%3===1?"GET":"PUT",index%3===2?snapshot:undefined));
      await prisma.business.delete({where:{id:removed.businessId}});
      const responses=await Promise.all(pending);
      for(const response of responses){assert.ok([200,401,403,409,503].includes(response.status),"No 500 during in-flight tenant cleanup: "+response.status);await response.arrayBuffer();}
      for(const route of ["/api/session","/api/workspace"]){const response=await http(route,removed.cookie);assert.ok([401,403].includes(response.status));assert.equal(response.headers.get("Cache-Control"),"no-store");}
    }
    console.log("PASS: 36 in-flight HTTP requests around exact QA-tenant deletion; no HTTP 500, and deleted sessions lose access.");
  } finally {
    await prisma.auditLog.deleteMany({where:{businessId:{in:businesses}}});
    await prisma.business.deleteMany({where:{id:{in:businesses}}});
    await prisma.user.deleteMany({where:{id:{in:users}}});
  }
}
main().catch(error=>{console.error(error instanceof Error?error.stack:"Request reliability verification failed.");process.exitCode=1;}).finally(()=>prisma.$disconnect());
