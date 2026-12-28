import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { prisma } from "../lib/prisma";
import { initialBooking, initialCollections, type Appointment, type Client } from "../lib/workspace-data";
import { validateSnapshot } from "../lib/workspace-snapshot";
import { indiaDate, shiftDate } from "../lib/transactions";
import { createSession } from "../services/session";

// Creates and removes ONLY a new QA business. No real records are edited.
async function main() {
  const origin=process.env.NEXTAUTH_URL||"http://localhost:3001";
  assert.ok(["localhost","127.0.0.1"].includes(new URL(origin).hostname));
  const before=await prisma.workspaceSnapshot.findMany({orderBy:{businessId:"asc"}}),slug="qa-appointment-cards-"+randomUUID();
  let businessId:string|undefined,userId:string|undefined;
  try {
    const business=await prisma.business.create({data:{name:"Appointment Cards QA",slug}});businessId=business.id;
    const user=await prisma.user.create({data:{name:"Appointment QA",email:slug+"@example.invalid",passwordHash:randomBytes(32).toString("hex"),memberships:{create:{businessId,role:"OWNER",permittedLocationIds:[]}}}});userId=user.id;
    const session=await createSession(userId,businessId),date=shiftDate(indiaDate(new Date().toISOString()),2);
    const names=["Online QA Client","Salon QA Client","Completed QA Client","Next Day QA Client","Old Staff QA Client"];
    const clients:Client[]=names.map((name,index)=>({id:index+1,name,phone:"987654321"+index,segment:"active",lastVisit:"Never"}));
    const appointments:Appointment[]=clients.map((client,index)=>({id:index+1,clientId:client.id,client:client.name,staffId:index===4?"99":index===1?"2":"1",date:index===3?shiftDate(date,1):date,time:["09:00","11:00","13:00","09:00","15:00"][index],service:index===1?"QA Facial":"QA Haircut",duration:30,price:index===1?499:199,status:(["Booked","Confirmed","Completed","Booked","Cancelled"] as const)[index],paymentStatus:"Unpaid",...(index===0?{notes:"Booked through the customer booking page.\nCustomer note: Gentle wash please.",bookingSource:"online" as const}:{bookingSource:"salon" as const})}));
    const data={...Object.fromEntries(Object.keys(initialCollections).map(key=>["arixa-data:"+key,[]])),"arixa-data:booking":{...initialBooking,enabled:true,showStaff:true},"arixa-data:clients":clients,"arixa-data:services":[{id:1,name:"QA Haircut",category:"Grooming",price:199,duration:30},{id:2,name:"QA Facial",category:"Facial",price:499,duration:30}],"arixa-data:staff":[{id:1,name:"QA Stylist One",mobile:"",email:"",active:true},{id:2,name:"QA Stylist Two",mobile:"",email:"",active:true}],"arixa-data:appointments":appointments,"arixa-checkout-transactions":[],"arixa-checkout-drafts":[]};
    validateSnapshot(data);await prisma.workspaceSnapshot.create({data:{businessId,data}});
    const child=spawn(process.execPath,["scripts/browser-appointment-management.mjs"],{windowsHide:true,stdio:"inherit",env:{...process.env,APPOINTMENT_QA_TOKEN:session.token,APPOINTMENT_QA_BUSINESS:businessId,APPOINTMENT_QA_DATE:date}});
    const code=await new Promise<number|null>((resolve,reject)=>{child.on("error",reject);child.on("exit",resolve);});assert.equal(code,0,"Card-based appointment browser checks");
    const saved=await prisma.workspaceSnapshot.findUniqueOrThrow({where:{businessId}}),records=(saved.data as Record<string,unknown>)["arixa-data:appointments"] as Appointment[];
    assert.equal(records.find(record=>record.id===1)?.status,"Completed");
    assert.equal(records.find(record=>record.id===1)?.paymentStatus,"Unpaid","Completing a visit never invents payment");
    assert.ok(records.some(record=>record.client==="New Appointment QA"&&record.status==="Cancelled"&&record.time==="14:30"&&record.staffId==="2"));
    assert.ok(records.some(record=>record.client==="Live Online QA"&&record.bookingSource==="online"));
    assert.deepEqual((saved.data as Record<string,unknown>)["arixa-checkout-transactions"],[]);
    assert.deepEqual(await prisma.workspaceSnapshot.findMany({where:{businessId:{not:businessId}},orderBy:{businessId:"asc"}}),before,"All real business data remains unchanged");
    console.log("PASS: appointment cards, lifecycle, client creation, staff assignment, reschedule conflicts, cancellation history, online booking sync and real-data isolation.");
  } finally {
    if(businessId){const target=await prisma.business.findUnique({where:{id:businessId}});if(target){assert.equal(target.slug,slug);await prisma.auditLog.deleteMany({where:{businessId}});await prisma.business.delete({where:{id:businessId}});}}
    if(userId)await prisma.user.deleteMany({where:{id:userId,email:slug+"@example.invalid"}});
    console.log("Removed only this run's isolated QA business and account.");
  }
}
main().catch(error=>{console.error(error instanceof assert.AssertionError?error.message:"Appointment verification failed; no credentials were logged.");process.exitCode=1;}).finally(()=>prisma.$disconnect());
