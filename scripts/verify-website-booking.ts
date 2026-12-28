import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { prisma } from "../lib/prisma";
import { initialBooking, initialCollections } from "../lib/workspace-data";
import { validateSnapshot } from "../lib/workspace-snapshot";
import { indiaDate, shiftDate } from "../lib/transactions";
import { createSession } from "../services/session";

/** Safe on a connected database: all writes belong to a newly created QA tenant.
 * Never resets, imports into, pays an invoice in, or cleans up a real workspace.
 */
async function main() {
  const billing = process.env.NEXTAUTH_URL || "http://localhost:3001", website = process.env.BOOKING_WEBSITE_URL || "http://localhost:3000";
  for (const url of [billing,website]) assert.ok(["localhost","127.0.0.1"].includes(new URL(url).hostname), "Only local test servers may be used");
  const before = await prisma.workspaceSnapshot.findMany({orderBy:{businessId:"asc"}});
  const slug="qa-website-booking-"+randomUUID(), artifacts=await mkdtemp(path.join(os.tmpdir(),"arixa-website-booking-"));
  let businessId:string|undefined,userId:string|undefined;
  const date=shiftDate(indiaDate(new Date().toISOString()),2);
  try {
    const business=await prisma.business.create({data:{name:"Isolated Website Booking QA",slug}});businessId=business.id;
    const user=await prisma.user.create({data:{name:"Booking QA",email:slug+"@example.invalid",passwordHash:randomBytes(32).toString("hex"),memberships:{create:{businessId,role:"OWNER",permittedLocationIds:[]}}}});userId=user.id;
    const session=await createSession(userId,businessId);
    const data={...Object.fromEntries(Object.keys(initialCollections).map(key=>["arixa-data:"+key,[]])),"arixa-data:booking":{...initialBooking,enabled:true,showStaff:true,name:"Booking QA Studio"},"arixa-data:services":[{id:1,name:"QA Haircut",category:"Grooming",audience:"Men",price:199,duration:30},{id:2,name:"QA Hair Wash",category:"Grooming",audience:"Men",price:99,duration:15},{id:3,name:"QA Facial",category:"Facial",audience:"Women",price:499,duration:45}],"arixa-data:staff":[{id:1,name:"QA Stylist One",mobile:"",email:"",active:true},{id:2,name:"QA Stylist Two",mobile:"",email:"",active:true}],"arixa-checkout-transactions":[],"arixa-checkout-drafts":[]};
    validateSnapshot(data);
    await prisma.workspaceSnapshot.create({data:{businessId,data}});
    const endpoint=billing+"/api/public-booking/"+businessId;
    const preflight=await fetch(endpoint,{method:"OPTIONS",headers:{Origin:website,"Access-Control-Request-Method":"POST","Access-Control-Request-Headers":"content-type"}});
    assert.equal(preflight.status,204);assert.equal(preflight.headers.get("Access-Control-Allow-Origin"),website);assert.equal(preflight.headers.get("Access-Control-Allow-Credentials"),null);
    assert.equal((await fetch(endpoint,{method:"OPTIONS",headers:{Origin:"https://untrusted.example"}})).status,403);
    assert.equal((await fetch(billing+"/api/workspace",{method:"PUT",headers:{Origin:website,"Content-Type":"application/json"},body:"{}"})).status,403,"Website cannot write admin snapshots");
    const child=spawn(process.execPath,["scripts/browser-website-booking.mjs"],{windowsHide:true,stdio:"inherit",env:{...process.env,BOOKING_QA_BUSINESS_ID:businessId,BOOKING_QA_TOKEN:session.token,BOOKING_QA_DATE:date,BOOKING_BILLING_URL:billing,BOOKING_WEBSITE_URL:website,BOOKING_QA_ARTIFACTS:artifacts}});
    const code=await new Promise<number|null>((resolve,reject)=>{child.on("error",reject);child.on("exit",resolve);});
    assert.equal(code,0,"Website and calendar browser checks must pass");
    const posted=JSON.parse(await readFile(path.join(artifacts,"request.json"),"utf8"));
    const post=(body:unknown)=>fetch(endpoint,{method:"POST",headers:{Origin:website,"Content-Type":"application/json"},body:JSON.stringify(body)});
    const replay=await post(posted);assert.equal(replay.status,201);const repeated=await replay.json();
    assert.equal((await post({...posted,name:"Changed payload"})).status,409,"One request ID cannot represent a different booking");
    const current=await prisma.workspaceSnapshot.findUniqueOrThrow({where:{businessId}}),snapshot=current.data as Record<string,unknown>;
    const appointments=snapshot["arixa-data:appointments"] as unknown as {id:number;staffId:string;duration:number;price:number;items:unknown[];date:string;time:string}[];
    assert.equal(appointments.length,1,"Double click/replay creates only one appointment");
    assert.equal(String(appointments[0].id),repeated.reference);assert.equal(appointments[0].staffId,"2");assert.equal(appointments[0].duration,45);assert.equal(appointments[0].price,298);assert.equal(appointments[0].items.length,2);
    const availability=await (await fetch(endpoint+"?"+new URLSearchParams({date,serviceIds:"1,2",staffId:"2"}),{headers:{Origin:website}})).json();
    assert.ok(!availability.slots.includes(posted.time),"Booked slot disappears from availability");
    const race=await Promise.all(["9876543212","9876543213"].map(phone=>post({...posted,phone,staffId:"1",requestId:randomUUID()})));
    assert.equal(race.filter(response=>response.status===201).length,1,"Only one simultaneous customer can reserve the same staff slot");
    assert.ok(race.every(response=>[201,409,422].includes(response.status)),"Conflicts are graceful, not HTTP 500");
    const after=await prisma.workspaceSnapshot.findMany({where:{businessId:{not:businessId}},orderBy:{businessId:"asc"}});
    assert.deepEqual(after,before,"Existing workspaces must remain unchanged");
    console.log(JSON.stringify({websiteToDatabaseToStaffCalendar:true,servicesAndPricesLive:true,duplicateReplaySafe:true,concurrentBookingSafe:true,approvedOriginsOnly:true,realWorkspaceDataUnchanged:true,artifacts}));
  } finally {
    if(businessId){const target=await prisma.business.findUnique({where:{id:businessId}});assert.equal(target?.slug,slug,"Cleanup targets only this run's QA business");await prisma.auditLog.deleteMany({where:{businessId}});await prisma.business.delete({where:{id:businessId}});}
    if(userId)await prisma.user.delete({where:{id:userId}});
    console.log("Removed this run's isolated QA workspace, account, session and synthetic appointments.");
  }
}
main().catch(error=>{console.error(error instanceof assert.AssertionError?error.message:"Website booking verification failed; no credentials were logged.");process.exitCode=1;}).finally(()=>prisma.$disconnect());
