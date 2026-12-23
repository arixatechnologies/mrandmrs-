import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { prisma } from "../lib/prisma";
import { createTransaction, applyTransactionPayment } from "../lib/transactions";
import { runBrowserSmoke } from "./browser-smoke.mjs";

async function main(){
const db=new URL(process.env.DATABASE_URL!),origin=process.env.NEXTAUTH_URL||"http://localhost:3000";
assert.ok(["localhost","127.0.0.1"].includes(db.hostname)&&db.port==="5433"&&db.pathname==="/arixa_salon_local");
assert.ok(["localhost","127.0.0.1"].includes(new URL(origin).hostname));
const tag="qa-staff-"+randomUUID(),email=tag+"@example.invalid",staffEmail=tag+"-cashier@example.invalid",password=randomUUID()+randomUUID(),staffPassword=randomUUID()+randomUUID(),resetPassword=randomUUID()+randomUUID();
let businessId="";const createdUsers:string[]=[];
async function request(path:string,cookie="",method="GET",body?:unknown,foreign=false){return fetch(origin+path,{method,redirect:"manual",headers:{Origin:foreign?"https://untrusted.invalid":origin,"Content-Type":"application/json",...(cookie?{Cookie:cookie}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});}
async function login(email:string,password:string,mode="owner") {const response=await request("/api/session","","POST",{email,password,mode});assert.equal(response.status,200,await response.clone().text());return response.headers.get("set-cookie")!.split(";")[0];}
async function getWorkspace(cookie:string){const response=await request("/api/workspace",cookie);assert.equal(response.status,200,await response.clone().text());return response.json();}
try {
 const business=await prisma.business.create({data:{name:tag,slug:tag}});businessId=business.id;
 const user=await prisma.user.create({data:{name:"QA Owner",email,passwordHash:await bcrypt.hash(password,12),memberships:{create:{businessId,role:"OWNER",permittedLocationIds:[]}}}});createdUsers.push(user.id);
 const owner=await login(email,password),workspace=await getWorkspace(owner),data=workspace.data;
 data["arixa-data:staff"]=[{id:1,name:"QA Cashier",mobile:"9876543210",email:staffEmail,active:true},{id:2,name:"QA Inactive",mobile:"",email:"",active:false}];
 data["arixa-data:services"]=[{id:1,name:"QA Haircut",category:"Grooming",price:100,duration:30}];
 data["arixa-data:products"]=[{id:1,name:"QA Product",category:"Products",price:100,stock:"Unlimited"}];
 data["arixa-data:clients"]=[{id:1,name:"QA Client",phone:"9876543211",segment:"active",lastVisit:"Never"}];
 data["arixa-data:expenses"]=[{id:1,date:"2026-12-02",category:"Rent",type:"Expense",reference:"QA",payment:"Cash",amount:100}];
 assert.equal((await request("/api/workspace",owner,"PUT",{revision:0,data})).status,200);
 assert.equal((await request("/api/staff-access")).status,401);
 const access={staffId:1,email:staffEmail,password:staffPassword,enabled:true};
 for(const [body,status] of [[{...access,password:"weak"},422],[{...access,email},409],[{...access,staffId:99},404],[{...access,staffId:2},422]] as const)assert.equal((await request("/api/staff-access",owner,"PUT",body)).status,status);
 assert.equal((await request("/api/staff-access",owner,"PUT",access,true)).status,403);
 let response=await request("/api/staff-access",owner,"PUT",{...access,role:"OWNER"});assert.equal(response.status,200,await response.text());
 const membership=await prisma.businessUser.findUniqueOrThrow({where:{businessId_staffRecordId:{businessId,staffRecordId:1}},include:{user:true}});createdUsers.push(membership.userId);assert.equal(membership.role,"BILLING_EXECUTIVE");assert.notEqual(membership.user.passwordHash,staffPassword);assert.ok(await bcrypt.compare(staffPassword,membership.user.passwordHash));
 assert.equal((await request("/api/session","","POST",{email:staffEmail,password:staffPassword})).status,403);
 const staff=await login(staffEmail,staffPassword,"staff"),staffSession=await (await request("/api/session",staff)).json();assert.equal(staffSession.checkoutOnly,true);assert.equal(staffSession.canOwner,false);
 let reduced=await getWorkspace(staff);assert.deepEqual(reduced.data["arixa-data:expenses"],[]);assert.equal(reduced.data["arixa-data:staff"][0].mobile,"");assert.deepEqual(reduced.data["arixa-data:staffSettings"],[]);
 for(const path of ["/api/staff-access","/api/customers"])assert.equal((await request(path,staff)).status,403,path);
 assert.equal((await request("/api/session",staff,"PATCH",{mode:"owner"})).status,403);
 for(const path of ["/reports/sales","/loyalty","/staff","/settings/login","/settings/billing","/catalogue/services/manage","/dashboard"]) {
  const response=await request(path,staff);
  if(response.status===200){const html=await response.text();assert.ok(html.includes("/sales/quick-sale")&&html.includes("NEXT_REDIRECT"),path+" is guarded by a streamed redirect");}
  else {assert.ok([307,303].includes(response.status),path+" guarded");assert.equal(response.headers.get("location"),"/sales/quick-sale");}
 }
 for(const mutate of [(next:typeof data)=>next["arixa-data:expenses"].push(data["arixa-data:expenses"][0]),(next:typeof data)=>next["arixa-data:services"][0].price=1,(next:typeof data)=>next["arixa-data:staff"][0].active=false,(next:typeof data)=>next["arixa-data:clients"][0].name="Changed",(next:typeof data)=>next["arixa-data:clients"]=[]]) {
  const next=structuredClone(reduced.data);mutate(next);assert.equal((await request("/api/workspace",staff,"PUT",{revision:reduced.revision,data:next})).status,403);
 }
 const invoice=createTransaction({idempotencyKey:tag+"-invoice",route:"/catalogue/services",checkoutType:"service",customer:{name:"QA Client",phone:"9876543211"},lines:[{id:"service-1",name:"QA Haircut",category:"Grooming",price:100,original:100,duration:"30 mins",quantity:1}],subtotal:100,total:100,tax:0,tips:0,charges:0,discount:0,paid:0,method:"Cash",staff:"QA Cashier",note:"QA staff checkout"},1);
 reduced.data["arixa-checkout-transactions"]=[invoice];reduced.data["arixa-data:clients"].push({id:2,name:"QA New Client",phone:"9876543212",segment:"active",lastVisit:"Never"});
 response=await request("/api/workspace",staff,"PUT",reduced);assert.equal(response.status,200,await response.text());
 const shared=await getWorkspace(owner);assert.equal(shared.data["arixa-checkout-transactions"][0].invoice,invoice.invoice);assert.equal(shared.data["arixa-data:clients"].length,2);assert.deepEqual(shared.data["arixa-data:expenses"],data["arixa-data:expenses"]);
 shared.data["arixa-data:services"][0].price=125;assert.equal((await request("/api/workspace",owner,"PUT",shared)).status,200);assert.equal((await request("/api/workspace",staff,"PUT",reduced)).status,409);
 reduced=await getWorkspace(staff);assert.equal(reduced.data["arixa-data:services"][0].price,125);
 const permissionOnly=structuredClone(reduced);permissionOnly.data["arixa-data:clients"][0].invoiceWhatsAppNotification=true;assert.equal((await request("/api/workspace",staff,"PUT",permissionOnly)).status,403,'Cashiers cannot edit permission independently of a payment');
 reduced.data["arixa-data:clients"][0].invoiceWhatsAppNotification=true;
 reduced.data["arixa-checkout-transactions"][0]=applyTransactionPayment(reduced.data["arixa-checkout-transactions"][0],{method:"Cash",paid:100,whatsappReceiptConsent:true});assert.equal((await request("/api/workspace",staff,"PUT",reduced)).status,200);
 assert.equal((await getWorkspace(owner)).data["arixa-data:clients"][0].invoiceWhatsAppNotification,true);
 const bill=await request('/api/invoice-receipts?transactionId='+invoice.id,staff);assert.equal(bill.status,200);assert.equal((await bill.json()).receipt.status,'BLOCKED','Staff-paid bill is queued without pretending Meta is connected');
 assert.equal((await getWorkspace(owner)).data["arixa-checkout-transactions"][0].paid,100);
 const audit=await prisma.auditLog.findFirst({where:{businessId,actorId:membership.userId,action:"WORKSPACE_SAVED"}});assert.ok(audit);
 response=await request("/api/staff-access",owner,"PUT",{...access,password:resetPassword});assert.equal(response.status,200,await response.text());assert.equal((await request("/api/workspace",staff)).status,401);assert.equal((await request("/api/session","","POST",{email:staffEmail,password:staffPassword,mode:"staff"})).status,401);
 const fresh=await login(staffEmail,resetPassword,"staff");assert.equal((await request("/api/staff-access",owner,"PUT",{...access,password:"",enabled:false})).status,200);assert.equal((await request("/api/workspace",fresh)).status,401);
 assert.equal((await request("/api/staff-access",owner,"PUT",{...access,password:staffPassword,enabled:true})).status,200);
 const preview=await login(email,password,"staff");assert.equal((await (await request("/api/session",preview)).json()).canOwner,true);assert.equal((await request("/api/staff-access",preview)).status,403);assert.equal((await request("/api/session",preview,"PATCH",{mode:"owner"})).status,200);assert.equal((await request("/api/staff-access",preview)).status,200);
 console.log("PASS: separate staff credentials, hashes, server page/API guards, payload minimisation, allowlisted writes, shared owner/staff invoices/clients/payments, conflict protection, audit attribution, reset/disable revocation and owner staff-view access.");
 if(process.argv.includes("--browser"))await runBrowserSmoke({origin,email,password,staffAuthOnly:true,staffEmail,staffPassword});
} finally {
 if(businessId){const linked=await prisma.businessUser.findMany({where:{businessId},select:{userId:true}});for(const entry of linked)if(!createdUsers.includes(entry.userId))createdUsers.push(entry.userId);await prisma.auditLog.deleteMany({where:{businessId}});await prisma.business.delete({where:{id:businessId}});}
 if(createdUsers.length)await prisma.user.deleteMany({where:{id:{in:createdUsers}}});
 await prisma.$disconnect();
}
}
main().catch(error=>{console.error(error instanceof Error?error.stack:"Staff access verification failed.");process.exitCode=1;});
