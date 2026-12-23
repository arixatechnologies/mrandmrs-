import assert from "node:assert/strict";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { prisma } from "../lib/prisma";
import { createSession, sessionCookie } from "../services/session";
import { createTransaction } from "../lib/transactions";
import { defaultMarketingConfig, type MarketingConfig } from "../lib/advanced-marketing";
import { captureDiscountEvents, planMarketing, processMarketingDelivery, saveMarketingSettings } from "../services/advanced-marketing";
import { GET, PUT, POST } from "../app/api/marketing/route";
import { POST as webhook } from "../app/api/whatsapp/webhook/route";
import { PUT as saveWorkspace } from "../app/api/workspace/route";
import type { WorkspaceSnapshotData } from "../lib/workspace-snapshot";

// Exact local DB guard; disposable QA tenants only. No real Meta transport.
async function main(){
 const db=new URL(process.env.DATABASE_URL||"http://unconfigured"),origin=process.env.NEXTAUTH_URL||"http://localhost:3000";
 assert.ok(["localhost","127.0.0.1"].includes(db.hostname)&&db.port==="5433"&&db.pathname==="/arixa_salon_local");
 assert.ok(["localhost","127.0.0.1"].includes(new URL(origin).hostname));
 const businesses:string[]=[],users:string[]=[],env={...process.env},now=new Date("2026-12-21T05:30:00Z");
 const fixture=async()=>{const tag="qa-marketing-"+randomUUID(),business=await prisma.business.create({data:{name:"Marketing QA Salon",slug:tag}});businesses.push(business.id);const user=await prisma.user.create({data:{name:"Marketing QA",email:tag+"@example.invalid",passwordHash:randomBytes(32).toString("hex"),memberships:{create:{businessId:business.id,role:"OWNER",permittedLocationIds:[]}}}});users.push(user.id);const session=await createSession(user.id,business.id);return {businessId:business.id,userId:user.id,cookie:sessionCookie+"="+session.token};};
 const request=(cookie="",body?:unknown,foreign=false)=>new NextRequest(origin+"/api/marketing",{method:body===undefined?"GET":"PUT",headers:{Cookie:cookie,Origin:foreign?"https://untrusted.example":origin,"Content-Type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)})});
 try{
  const first=await fixture(),other=await fixture(),id=first.businessId;
  const data:WorkspaceSnapshotData={"arixa-data:clients":[{id:1,name:"QA Haircut Client",phone:"9876543210",segment:"active",lastVisit:"Never",marketingWhatsAppNotification:true}],"arixa-data:services":[{id:1,name:"Haircut",category:"Hair",price:100,duration:30}],"arixa-checkout-transactions":[createTransaction({idempotencyKey:randomUUID(),route:"/catalogue/services",checkoutType:"service",customer:{name:"QA Haircut Client",phone:"9876543210"},lines:[{id:"service-1",name:"Haircut",category:"Hair",duration:"30 mins",price:100,original:100,quantity:1}],subtotal:100,total:100,tax:0,discount:0,tips:0,charges:0,paid:100,method:"Cash",note:""},1,new Date("2026-12-06T05:30:00Z"))]};
  await prisma.workspaceSnapshot.create({data:{businessId:id,data:JSON.parse(JSON.stringify(data))}});
  const config:MarketingConfig={...structuredClone(defaultMarketingConfig),enabled:true,rules:[{id:randomUUID(),name:"15-day haircut reminder",enabled:true,kind:"service",serviceIds:[1],days:15,repeatDays:15,maxReminders:3,audience:"all",template:"salon_reminder",language:"en"}],offers:{enabled:true,audience:"all",template:"salon_offer",language:"en"}};
  assert.equal((await GET(request())).status,401);assert.equal((await PUT(request(first.cookie,{revision:0,config},true))).status,403);
  assert.equal((await GET(request(first.cookie))).status,200);assert.equal((await GET(request(other.cookie))).status,200);
  const bad={...config,rules:[{...config.rules[0],serviceIds:[999]}]};assert.equal((await PUT(request(first.cookie,{revision:0,config:bad}))).status,422);
  await saveMarketingSettings(id,first.userId,0,config,new Date("2026-12-01T05:30:00Z"));
  assert.equal((await PUT(request(first.cookie,{revision:0,config}))).status,409);
  assert.equal((await planMarketing(id,now)).queued,1);assert.equal((await planMarketing(id,now)).queued,0);
  const row=await prisma.marketingDelivery.findFirstOrThrow({where:{businessId:id}});
  const foreignRetry=new NextRequest(origin+"/api/marketing",{method:"POST",headers:{Cookie:other.cookie,Origin:origin,"Content-Type":"application/json"},body:JSON.stringify({action:"retry",id:row.id})});assert.equal((await POST(foreignRetry)).status,404);
  console.log("PASS: owner authentication, same-origin, tenant isolation, service validation, revision conflicts and idempotent scheduling.");
  const never:typeof fetch=async()=>{throw new Error("Network must not be used");};
  const setClients=async(consent:boolean)=>{(data["arixa-data:clients"] as {marketingWhatsAppNotification:boolean}[])[0].marketingWhatsAppNotification=consent;await prisma.workspaceSnapshot.update({where:{businessId:id},data:{data:JSON.parse(JSON.stringify(data))}});};
  await setClients(false);await processMarketingDelivery(row.id,id,never,now);assert.equal((await prisma.marketingDelivery.findUniqueOrThrow({where:{id:row.id}})).status,"CANCELLED");await setClients(true);
  // Simulate a fresh eligible queued item to test worker safety independently.
  await prisma.marketingDelivery.update({where:{id:row.id},data:{status:"PENDING"}});
  Object.assign(process.env,{WHATSAPP_WORKSPACE_BUSINESS_ID:id,WHATSAPP_ACCESS_TOKEN:"test-no-network",WHATSAPP_PHONE_NUMBER_ID:"12345",WHATSAPP_BUSINESS_ACCOUNT_ID:"23456",WHATSAPP_API_VERSION:"v27.0",INVOICE_PUBLIC_URL:"https://salon.example.com",WHATSAPP_APP_SECRET:randomBytes(32).toString("hex")});
  let sends=0;const waId="wamid."+randomUUID();
  const approved:typeof fetch=async(url,options)=>{
   if(options?.method!=="POST"){const name=new URL(String(url)).searchParams.get("name");return Response.json({data:[{name,language:"en",status:"APPROVED",category:"MARKETING",components:[{type:"BODY",text:"Hi {{1}}, {{2}}: {{3}} Book: {{4}}. Reply STOP to opt out."}]}]});}
   sends++;const body=JSON.parse(String(options.body));assert.equal(body.to,"919876543210");assert.equal(body.template.components[0].parameters[1].text,"Marketing QA Salon");assert.match(body.template.components[0].parameters[2].text,/Haircut/);assert.equal(body.template.components[0].parameters[3].text,"https://salon.example.com/book/"+id);assert.equal(body.biz_opaque_callback_data,`marketing:${row.id}:1`);return Response.json({messages:[{id:waId}]});
  };
  await processMarketingDelivery(row.id,id,approved,new Date("2026-12-21T00:30:00Z"));assert.equal(sends,0,"Quiet hours prevent submission");
  await Promise.all([processMarketingDelivery(row.id,id,approved,now),processMarketingDelivery(row.id,id,approved,now)]);assert.equal(sends,1);assert.equal((await prisma.marketingDelivery.findUniqueOrThrow({where:{id:row.id}})).status,"ACCEPTED");
  const event=async(value:unknown,valid=true)=>{const raw=JSON.stringify({object:"whatsapp_business_account",entry:[{changes:[{value:{metadata:{phone_number_id:"12345"},...value as object}}]}]});return webhook(new NextRequest(origin+"/api/whatsapp/webhook",{method:"POST",headers:{"Content-Type":"application/json","x-hub-signature-256":valid?"sha256="+createHmac("sha256",process.env.WHATSAPP_APP_SECRET!).update(raw).digest("hex"):"invalid"},body:raw}));};
  const status=(state:string)=>({statuses:[{id:waId,status:state,biz_opaque_callback_data:`marketing:${row.id}:1`}]});
  assert.equal((await event(status("read"),false)).status,403);for(const state of ["delivered","read","sent"])assert.equal((await event(status(state))).status,200);assert.equal((await prisma.marketingDelivery.findUniqueOrThrow({where:{id:row.id}})).status,"READ");
  console.log("PASS: permission withdrawal, quiet hours, concurrent single claim, correct customer/service/booking payload and signed monotonic delivery status.");
  const offer={id:1,name:"Haircut Special",value:10,type:"Percentage",services:"Haircut",active:true,validFrom:"2026-12-21",validTill:"2027-01-01",minimum:100};data["arixa-data:discounts"]=[offer];
  const saveDiscount=async()=>{const current=await prisma.workspaceSnapshot.findUniqueOrThrow({where:{businessId:id}});const response=await saveWorkspace(new NextRequest(origin+"/api/workspace",{method:"PUT",headers:{Cookie:first.cookie,Origin:origin,"Content-Type":"application/json"},body:JSON.stringify({revision:current.revision,data})}));assert.equal(response.status,200,await response.text());};
  await saveDiscount();await saveDiscount();
  // Also prove repeated capture of the same content cannot duplicate an event.
  await prisma.$transaction(tx=>captureDiscountEvents(tx,id,data,{}));
  assert.equal(await prisma.marketingEvent.count({where:{businessId:id}}),1);assert.equal((await planMarketing(id,now)).queued,1);
  const offerRow=await prisma.marketingDelivery.findFirstOrThrow({where:{businessId:id,kind:"OFFER"}});await processMarketingDelivery(offerRow.id,id,approved,now);assert.equal(sends,1,"Cooldown protects client from same-day offer and reminder");
  await prisma.marketingSettings.update({where:{businessId:id},data:{config:{...config,dailyLimit:1}}});await processMarketingDelivery(offerRow.id,id,approved,now);assert.match((await prisma.marketingDelivery.findUniqueOrThrow({where:{id:offerRow.id}})).error!,/Daily/);
  await event({messages:[{from:"919876543210",button:{payload:"unrelated",text:"STOP"}}]});assert.equal(await prisma.marketingSuppression.count({where:{businessId:id}}),1);assert.equal((await prisma.marketingDelivery.findUniqueOrThrow({where:{id:offerRow.id}})).status,"CANCELLED");assert.equal((await planMarketing(id,now)).queued,0);
  console.log("PASS: discount event deduplication, customer cooldown, daily budget and STOP opt-out cancellation; no real customer messages sent.");
  // New business/phone: uncertain transport must never be automatically replayed.
  const unknownConfig={...config,offers:{...config.offers,enabled:false}};await saveMarketingSettings(other.businessId,other.userId,0,unknownConfig,new Date("2026-12-01T05:30:00Z"));await prisma.workspaceSnapshot.create({data:{businessId:other.businessId,data:JSON.parse(JSON.stringify({...data,"arixa-data:discounts":[]}))}});process.env.WHATSAPP_WORKSPACE_BUSINESS_ID=other.businessId;
  await planMarketing(other.businessId,now);const uncertain=await prisma.marketingDelivery.findFirstOrThrow({where:{businessId:other.businessId}});let uncertainSends=0;
  const timeout:typeof fetch=async(url,options)=>{if(options?.method!=="POST")return approved(url,options);uncertainSends++;throw new Error("Simulated lost response");};
  await processMarketingDelivery(uncertain.id,other.businessId,timeout,now);await processMarketingDelivery(uncertain.id,other.businessId,timeout,now,true);assert.equal(uncertainSends,1);assert.equal((await prisma.marketingDelivery.findUniqueOrThrow({where:{id:uncertain.id}})).status,"UNKNOWN");
  console.log("PASS: lost response remains UNKNOWN without duplicate resend.");
  await prisma.marketingDelivery.update({where:{id:uncertain.id},data:{status:"PENDING",attempts:0,claimedAt:null}});
  const changed=structuredClone(data);(changed["arixa-data:clients"] as {phone:string}[])[0].phone="9876543211";
  // Completed service ties the new number to this client, but an old outbox
  // entry must never be sent to the previous number after contact changes.
  changed["arixa-data:appointments"]=[{id:1,clientId:1,client:"QA Haircut Client",date:"2026-12-06",time:"09:00",staffId:"1",service:"Haircut",serviceId:1,duration:30,status:"Completed"}];
  await prisma.workspaceSnapshot.update({where:{businessId:other.businessId},data:{data:JSON.parse(JSON.stringify(changed))}});
  await processMarketingDelivery(uncertain.id,other.businessId,never,now);assert.equal((await prisma.marketingDelivery.findUniqueOrThrow({where:{id:uncertain.id}})).status,"CANCELLED");
  console.log("PASS: changed customer contact cancels old-number queue entries before network submission.");
 }finally{
  for(const key of Object.keys(process.env))if(!(key in env))delete process.env[key];Object.assign(process.env,env);
  await prisma.auditLog.deleteMany({where:{businessId:{in:businesses}}});await prisma.business.deleteMany({where:{id:{in:businesses}}});await prisma.user.deleteMany({where:{id:{in:users}}});
 }
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>prisma.$disconnect());
