import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { createTransaction } from "./transactions";
import { defaultMarketingConfig, discountSignature, marketingCandidates, marketingConfigSchema, marketingDayStart, marketingWindow, type MarketingConfig } from "./advanced-marketing";
import { approvedMarketingTemplate, sendMarketingTemplate } from "../services/whatsapp-marketing";
import type { Client, ManagedPlan } from "./workspace-data";
import type { WorkspaceSnapshotData } from "./workspace-snapshot";

const now=new Date("2026-12-21T05:30:00Z"),activated=new Date("2026-12-01T05:30:00Z");
const client:Client={id:1,name:"QA Client",phone:"9876543210",segment:"active",lastVisit:"Never",marketingWhatsAppNotification:true};
const rule={id:randomUUID(),name:"Haircut follow-up",enabled:true,kind:"service" as const,serviceIds:[1],days:15,repeatDays:15,maxReminders:3,audience:"all" as const,template:"salon_reminder",language:"en"};
const config:MarketingConfig={...defaultMarketingConfig,enabled:true,rules:[rule]};
const sale=(date="2026-12-06",service=1,kind="service")=>createTransaction({idempotencyKey:randomUUID(),route:"/catalogue/services",checkoutType:"service",customer:{name:client.name,phone:client.phone},lines:[{id:`${kind}-${service}`,name:service===1?"Haircut":"Facial",category:kind==="service"?"Hair":"Product",duration:"30 mins",price:100,original:100,quantity:1}],subtotal:100,discount:0,tips:0,charges:0,tax:0,total:100,paid:100,method:"Cash",note:""},1,new Date(date+"T05:30:00Z"));
const data=()=>({"arixa-data:clients":[client],"arixa-data:services":[{id:1,name:"Haircut",category:"Hair",price:100,duration:30}],"arixa-checkout-transactions":[sale()]});
const candidates=(value:WorkspaceSnapshotData=data(),configuration=config,date=now)=>marketingCandidates(value,configuration,activated,[],new Set(),date);

test("15-day reminders follow the last paid matching service, repeat at the interval, and stop at the configured maximum",()=>{
 assert.equal(candidates(undefined,undefined,new Date("2026-12-20T05:30:00Z")).length,0);
 const first=candidates();assert.equal(first.length,1);assert.equal(first[0].payload.cycle,1);assert.match(first[0].payload.details,/Haircut/);assert.match(first[0].payload.details,/15 days/);
 assert.equal(candidates(undefined,undefined,new Date("2027-01-05T05:30:00Z"))[0].payload.cycle,2);
 assert.equal(candidates(undefined,undefined,new Date("2027-02-04T05:30:00Z")).length,0);
 const reset=data();reset["arixa-checkout-transactions"].push(sale("2026-12-20"));assert.equal(candidates(reset).length,0);
 const unrelated=data();unrelated["arixa-checkout-transactions"].push(sale("2026-12-20",2),sale("2026-12-20",3,"product"));assert.equal(candidates(unrelated).length,1);
 assert.equal(candidates({...data(),"arixa-checkout-transactions":[{...sale(),paymentStatus:"Unpaid" as const}]}).length,0);
});
test("audiences and marketing consent are independent of invoice/appointment permission and opt-outs",()=>{
 for(const patch of [{marketingWhatsAppNotification:false,invoiceWhatsAppNotification:true},{marketingWhatsAppNotification:false,marketingNotification:true},{segment:"lead" as const}])assert.equal(candidates({...data(),"arixa-data:clients":[{...client,...patch}]}).length,0);
 assert.equal(marketingCandidates(data(),config,activated,[],new Set(["919876543210"]),now).length,0);
 assert.equal(candidates(undefined,{...config,rules:[{...rule,audience:"inactive"}]}).length,0);
 assert.equal(candidates({...data(),"arixa-data:clients":[{...client,segment:"inactive"}]},{...config,rules:[{...rule,audience:"inactive"}]}).length,1);
 assert.equal(candidates(undefined,{...config,enabled:false}).length,0);
 assert.equal(candidates({...data(),"arixa-data:channelSettings":[{id:"whatsapp",inactive:true}]}).length,0,"The existing WhatsApp account pause also stops marketing");
 assert.equal(candidates({...data(),"arixa-data:clients":[{...client,importedPhoneUnverified:true}]}).length,0,"Unverified imported phone numbers cannot receive marketing");
 assert.equal(marketingCandidates(data(),config,new Date("2026-12-22T05:30:00Z"),[],new Set(),new Date("2026-12-23T05:30:00Z")).length,0,"No catch-up burst for due dates before activation");
});
test("completed appointments count as visits and a relevant upcoming booking suppresses a reminder",()=>{
 const appointment={id:1,date:"2026-12-06",time:"09:00",client:client.name,clientId:1,service:"Haircut",serviceId:1,staffId:"1",duration:30,status:"Completed" as const};
 const snapshot={...data(),"arixa-checkout-transactions":[],"arixa-data:appointments":[appointment]};
 assert.equal(candidates(snapshot).length,1);
 const booked={...appointment,id:2,date:"2026-12-22",status:"Booked" as const};
 assert.equal(candidates({...snapshot,"arixa-data:appointments":[appointment,booked]}).length,0);
 assert.equal(candidates({...snapshot,"arixa-data:appointments":[appointment,{...booked,serviceId:2}]}).length,1);
});
test("active paid memberships have a separate audience and never turn a membership purchase into a service visit",()=>{
 const member=sale("2026-12-01",1,"membership");member.lines[0].duration="30 days";
 const snapshot=data();snapshot["arixa-checkout-transactions"].push(member);
 assert.equal(candidates(snapshot,{...config,rules:[{...rule,audience:"active-members"}]}).length,1);
 assert.equal(candidates({...snapshot,"arixa-checkout-transactions":[member]}).length,0);
});
test("discount announcements reflect current value, minimum spend, validity and customer eligibility; stale/expired/historical offers do not send",()=>{
 const offer:ManagedPlan={id:1,name:"Winter offer",value:10,type:"Percentage",minimum:200,validFrom:"2026-12-21",validTill:"2026-12-25",services:"Hair services",validity:"Custom range",active:true};
 const snapshot={...data(),"arixa-data:discounts":[offer]},configuration={...config,rules:[],offers:{enabled:true,audience:"all" as const,template:"salon_offer",language:"en"}};
 const event={id:"event-1",discountId:1,payload:offer,createdAt:now};
 const eligible=marketingCandidates(snapshot,configuration,activated,[event],new Set(),now);
 assert.equal(eligible.length,1);assert.match(eligible[0].payload.details,/10%/);assert.match(eligible[0].payload.details,/200/);assert.equal(eligible[0].payload.signature,discountSignature(offer));
 for(const changed of [{...offer,active:false},{...offer,value:15},{...offer,validFrom:"2026-12-22"},{...offer,validTill:"2026-12-20"}])assert.equal(marketingCandidates({...snapshot,"arixa-data:discounts":[changed]},configuration,activated,[event],new Set(),now).length,0);
 assert.equal(marketingCandidates(snapshot,configuration,activated,[{...event,createdAt:new Date("2026-11-30")}],new Set(),now).length,0);
});
test("marketing settings and India-time send windows enforce bounded cadence, message caps and quiet hours",()=>{
 assert.ok(marketingConfigSchema.safeParse(config).success);
 for(const patch of [{dailyLimit:0},{dailyLimit:5001},{cooldownDays:0},{sendHour:20},{endHour:10,sendHour:11},{rules:[{...rule,days:0}]},{rules:[{...rule,serviceIds:[]}]}])assert.equal(marketingConfigSchema.safeParse({...config,...patch}).success,false);
 assert.equal(marketingWindow(config,new Date("2026-12-21T04:29:00Z")),false);assert.equal(marketingWindow(config,new Date("2026-12-21T04:30:00Z")),true);assert.equal(marketingWindow(config,new Date("2026-12-21T13:30:00Z")),false);
 assert.equal(marketingDayStart(now).toISOString(),"2026-12-20T18:30:00.000Z");
});
test("Meta marketing delivery verifies APPROVED/MARKETING category, exact language, body parameters and STOP before sending",async()=>{
 const previous={...process.env};Object.assign(process.env,{WHATSAPP_WORKSPACE_BUSINESS_ID:'qa-business',WHATSAPP_ACCESS_TOKEN:'test-only',WHATSAPP_PHONE_NUMBER_ID:'12345',WHATSAPP_BUSINESS_ACCOUNT_ID:'67890',WHATSAPP_API_VERSION:'v27.0',INVOICE_PUBLIC_URL:'https://salon.example.com'});
 const template={name:'salon_reminder',language:'en',status:'APPROVED',category:'MARKETING',components:[{type:'BODY',text:'Hello {{1}}, {{2}}: {{3}} Book: {{4}}. Reply STOP to opt out.'}]};
 try{
  for(const patch of [{status:'PENDING'},{category:'UTILITY'},{language:'hi'},{components:[{type:'BODY',text:'No variables'}]}])assert.ok((await approvedMarketingTemplate('qa-business','salon_reminder','en',async()=>Response.json({data:[{...template,...patch}]}))).error);
  let posts=0;const transport:typeof fetch=async(_url,options)=>{if(options?.method==='POST'){posts++;const body=JSON.parse(String(options.body));assert.equal(body.to,'919876543210');assert.equal(body.biz_opaque_callback_data,'marketing:receipt:1');assert.deepEqual(body.template.components[0].parameters.map((row:{text:string})=>row.text),['Client','Salon','Haircut reminder','https://salon.example.com/book/qa-business']);return Response.json({messages:[{id:'wamid.test'}]});}return Response.json({data:[template]});};
  const result=await sendMarketingTemplate('qa-business','919876543210','salon_reminder','en',['Client','Salon','Haircut reminder','https://salon.example.com/book/qa-business'],'marketing:receipt:1',transport);assert.equal(result.status,'ACCEPTED');assert.equal(posts,1);
  const blocked=await sendMarketingTemplate('wrong-business','919876543210','salon_reminder','en',[],'tracking',transport);assert.equal(blocked.status,'BLOCKED');assert.equal(posts,1);
  const lost=await sendMarketingTemplate('qa-business','919876543210','salon_reminder','en',[],'tracking',async(_url,options)=>{if(options?.method==='POST')throw new Error('Lost response');return Response.json({data:[template]});});assert.equal(lost.status,'UNKNOWN');
 }finally{for(const key of Object.keys(process.env))if(!(key in previous))delete process.env[key];Object.assign(process.env,previous);}
});
