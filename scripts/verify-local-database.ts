import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import bcrypt from "bcryptjs";
import { prisma } from "../lib/prisma";
import { applyTransactionPayment, createTransaction, indiaDate, shiftDate } from "../lib/transactions";
import {emptyGiftCard} from "../lib/gift-cards";
import { validateSnapshot } from "../lib/workspace-snapshot";
import { runBrowserSmoke } from "./browser-smoke.mjs";
import {referenceProducts,referencePackages} from "../lib/reference-catalogue";
import {mergeReferenceServices} from "../lib/service-categories";
import {scheduleMonday} from "../lib/staff-schedule";

// Opt-in integration test: creates ONLY UUID-labelled QA tenants, then removes
// those exact tenants in finally. Never operates on the development owner's data.
async function main() {
const connection = new URL(process.env.DATABASE_URL || "http://unconfigured");
assert.ok(["127.0.0.1", "localhost"].includes(connection.hostname) && connection.port === "5433" && connection.pathname === "/arixa_salon_local", "This check only runs against the project-local development database on port 5433.");
const origin = process.env.NEXTAUTH_URL || "http://localhost:3000";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(origin).hostname), "The test app must be local.");
const prefix = "qa-" + randomUUID();
const ids: string[] = [];
let userId: string | undefined;
const password = randomUUID() + randomUUID();
const email = prefix + "@example.invalid";
async function request(route: string, cookie = "", method = "GET", body?: unknown, foreign = false) {
  return fetch(origin + route, { method, headers: { Origin: foreign ? "https://untrusted.example" : origin, ...(cookie ? { Cookie: cookie } : {}), "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
}
async function login() {
  const response = await request("/api/session", "", "POST", { email, password });
  assert.equal(response.status, 200, "QA owner can sign in");
  const cookie = response.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie?.startsWith("arixa_session="));
  return cookie;
}
try {
  const first = await prisma.business.create({ data: { name: "Local Verification", slug: prefix } }); ids.push(first.id);
  const second = await prisma.business.create({ data: { name: "Isolated Verification", slug: prefix + "-other" } }); ids.push(second.id);
  const user = await prisma.user.create({ data: { email, name: "Local QA Owner", passwordHash: await bcrypt.hash(password, 12), memberships: { create: { businessId: first.id, role: "OWNER", permittedLocationIds: [] } } } }); userId = user.id;
  assert.equal((await request("/api/workspace")).status, 401, "Authentication required");
  const cookie = await login();
  for(const payload of [null, [], 42, {}, {email:"x".repeat(255),password:"invalid"}]) {
    assert.equal((await request("/api/session","","POST",payload)).status,422,"Malformed login payload returns validation, never a server error");
  }
  for(const payload of [null, [], 42, {}]) {
    assert.equal((await request("/api/session",cookie,"PATCH",payload)).status,422,"Malformed view-switch payload returns validation");
    assert.equal((await request("/api/workspace",cookie,"PUT",payload)).status,422,"Malformed snapshot payload returns validation without writing");
  }
  const invalidJson=await fetch(origin+"/api/session",{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},body:"{"});
  assert.equal(invalidJson.status,400,"Broken JSON returns a client error");
  const bootstrap = await request("/api/workspace", cookie); assert.equal(bootstrap.status, 200);
  const workspace = await bootstrap.json(); validateSnapshot(workspace.data);
  const data = workspace.data;
  data["arixa-data:clients"] = [{ id: 1, name: "QA Client", phone: "9876543210", segment: "active", lastVisit: "Never" }];
  if(process.argv.includes("--clients")) {
    data["arixa-data:clients"].push(
      {id:2,name:"Zeta Client",phone:"9876543211",email:"zeta@example.invalid",segment:"churn",lastVisit:"2026-11-02"},
      {id:3,name:"Beta Client",phone:"9876543212",segment:"inactive",lastVisit:"Never"},
      {id:4,name:"Lead Client",phone:"9876543213",segment:"lead",lastVisit:"Never"},
    );
    data["arixa-data:leads"]=[{id:1,name:"Duplicate lead",contact:"9876543213",email:"",source:"Referral",status:"New",followUp:"Not scheduled",owner:""},{id:2,name:"New Lead",contact:"9876543214",email:"",source:"Referral",status:"New",followUp:"Not scheduled",owner:""}];
  }
  data["arixa-data:products"] = [{ id: 1, name: "QA Product", category: "Products list", price: 100, stock: "10", taxRate: 0 }];
  if(process.argv.includes("--reference-settings")) {
    data["arixa-data:services"]=[{id:1,name:"QA Haircut",price:100,category:"Hair",duration:30}];
  }
  if(process.argv.includes("--operational-settings")) data["arixa-data:products"][0]={...data["arixa-data:products"][0],price:100.4,taxRate:18};
  data["arixa-data:staff"] = [{ id: 1, name: "QA Staff", mobile: "", email: "", active: true }];
  if(process.argv.includes("--reference-settings")||process.argv.includes("--staff-allocation")) data["arixa-data:staff"].push({id:2,name:"QA Second",mobile:"",email:"",active:true});
  if(process.argv.includes("--staff-layout")) {
    const names=["Chandu","Kasib","Mari","Naheem","Yamini"],week=scheduleMonday(indiaDate(new Date().toISOString()));
    data["arixa-data:staff"]=names.map((name,index)=>({id:index+1,name,mobile:"",email:"",active:true}));
    data["arixa-data:staffSettings"]=[
      {id:1,kind:"Shift Timings",name:"Regular Shift",value:"",startTime:"08:00",endTime:"22:00"},
      {id:2,kind:"Shift Timings",name:"Unisex shift",value:"",startTime:"09:00",endTime:"21:30"},
      {id:3,kind:"Shift Timings",name:"beautician shift",value:"",startTime:"09:00",endTime:"20:30"},
      ...names.map((name,index)=>({id:10+index,kind:"Schedule",name,value:"",schedule:{staffId:index+1,weekStart:week,repeat:true,days:Array.from({length:7},()=>({working:true,startTime:index===2||index===4?"09:00":"08:00",endTime:index===2||index===4?"20:30":"22:00"}))}}))
    ];
  }
  if(process.argv.includes("--marketing")) {
    const day=indiaDate(new Date().toISOString());
    data["arixa-data:staff"]=["Chandu","Mari","Kasib","Naheem","Yamini"].map((name,index)=>({id:index+1,name,mobile:"",email:"",active:true,allowCalendarBookings:true}));
    data["arixa-data:campaigns"]=[{id:1,channel:"SMS",message:"QA saved campaign",createdAt:new Date().toISOString()}];
    const lead={id:1,name:"QA Lead Today",contact:"9876543215",email:"today@example.invalid",owner:"Chandu",source:"Referral",status:"New",followUp:day+"T10:00",leadDate:day,followUpDate:day,followUpTime:"10:00",gender:"Male",campaign:"SMS #1"};
    data["arixa-data:leads"]=[lead,{...lead,id:2,name:"QA Lead Previous",contact:"9876543216",email:"previous@example.invalid",owner:"Mari",source:"Facebook",status:"Follow up",gender:"Female",leadDate:shiftDate(day,-1),followUpDate:shiftDate(day,-1),followUp:shiftDate(day,-1)+"T10:00"},{...lead,id:3,name:"QA Lead Legacy",contact:"9876543217",email:"",owner:"Kasib",source:"Other",status:"Contacted",gender:"Other",leadDate:"",followUpDate:undefined,followUpTime:undefined,followUp:day+"T14:07",campaign:"Archived campaign"},{...lead,id:4,name:"QA Lead Future",contact:"9876543218",email:"",owner:"Yamini",source:"Website",status:"Prospective",gender:"Others",followUpDate:shiftDate(day,2),followUp:shiftDate(day,2)+"T10:00"}];
    data["arixa-data:booking"]={...data["arixa-data:booking"],phone:"9876543299",address:"QA booking address"};
    data["arixa-business-profiles"][0]={...data["arixa-business-profiles"][0],phone:"9876543299",address:"QA booking address"};
  }
  if(process.argv.includes("--header")) data["arixa-data:packages"]=referencePackages.map((plan,index)=>({...plan,id:1000+index}));
  if(process.argv.includes("--inventory") || process.argv.includes("--automations") || process.argv.includes("--ui") || process.argv.includes("--calendar") || process.argv.includes("--booking") || process.argv.includes("--public-booking") || process.argv.includes("--workflows")) {
    data["arixa-data:services"]=[{id:1,name:"QA Haircut",price:100,category:"Hair",duration:30},{id:2,name:"QA Wash",price:50,category:"Hair",duration:15}];
    data["arixa-data:packages"]=[{id:1,name:"QA Package",value:120,type:"Session",validity:"1 month",services:"2 services",active:true}];
    data["arixa-data:staff"].push({id:2,name:"QA Second",mobile:"",email:"",active:true,allowCalendarBookings:true},{id:3,name:"QA Disabled",mobile:"",email:"",active:false});
  }
  if(process.argv.includes("--settings")) {
    data["arixa-data:staff"].push({ id: 2, name: "QA Access Requested", mobile: "9876543211", email: "qa-staff@example.invalid", active: false, loginAccessRequested: true });
  }
  if(process.argv.includes("--cart")||process.argv.includes("--layout")||process.argv.includes("--checkout-refinements")||process.argv.includes("--staff-allocation")) {
    data["arixa-data:products"]=referenceProducts.map((product,index)=>({...product,id:1000+index}));
    data["arixa-data:packages"]=referencePackages.map((plan,index)=>({...plan,id:1000+index}));
    data["arixa-data:services"]=mergeReferenceServices([]).services;
  }
  const sale = { idempotencyKey: prefix + "-invoice", route: "/catalogue/products", checkoutType: "product", customer: { name: "QA Client", phone: "9876543210" }, lines: [{ id: "product-1", name: "QA Product", category: "Product", duration: "", price: 100, original: 100, quantity: 2 }], discount: 0, tips: 0, charges: 0, subtotal: 200, tax: 0, total: 200, note: "QA only", method: "Cash" as const, paid: 200, staff: "QA Staff" };
  data["arixa-checkout-transactions"] = [createTransaction(sale, 1)];
  if(process.argv.includes("--staff-revenue")) {
    const people=["Naheem","Mustufa","Kasib","Yasoda","Chandu"],values=[2140,2086,1992,499,419],day=indiaDate(new Date().toISOString());
    for(const [index,name] of people.entries()){
      const id=index+2,value=values[index];data["arixa-data:staff"].push({id,name,mobile:"",email:"",active:true});
      data["arixa-checkout-transactions"].push(createTransaction({...sale,idempotencyKey:prefix+"-staff-chart-"+id,lines:[{id:"service-1",name:"QA Service",category:"Services",duration:"30 mins",price:value,original:value,quantity:1,staffId:id,staffName:name}],subtotal:value,total:value,paid:value,staff:name},index+2));
    }
    data["arixa-checkout-transactions"].push(createTransaction({...sale,idempotencyKey:prefix+"-staff-chart-older",lines:[{...sale.lines[0],quantity:1,price:9999,original:9999}],subtotal:9999,total:9999,paid:9999},7,new Date(shiftDate(day,-1)+"T12:00:00+05:30")));
  }
  if(process.argv.includes('--client-profile')) {
    const day=indiaDate(new Date().toISOString());
    Object.assign(data['arixa-data:clients'][0],{createdAt:'2025-02-03',gender:'Male',email:'profile@example.invalid',notes:'QA allergy note',appointmentWhatsAppNotification:true,marketingNotification:false});
    data['arixa-data:reportEntries']=[{id:1,kind:'Reward Points',date:day,reference:'QA-PROFILE-POINTS',phone:'9876543210',staffId:'',notes:'Earned',points:20},{id:2,kind:'Reward Points',date:day,reference:'QA-PROFILE-REDEEM',phone:'9876543210',staffId:'',notes:'Redeemed',points:-5},{id:3,kind:'Feedback',date:day,reference:'QA-PROFILE-FEEDBACK',phone:'9876543210',staffId:'',notes:'Good',rating:4}];
    const gift={...emptyGiftCard,name:'QA Profile Gift',saleValue:200,cardValue:200,code:'QA_'+prefix};
    const assetLines=[{id:'membership-1',name:'QA Profile Membership',category:'memberships',duration:'30 days',price:399,original:399,quantity:1},{id:'package-1',name:'QA Profile Package',category:'packages',duration:'30 days',price:120,original:120,quantity:1},{id:'prepaid-1',name:'QA Profile Prepaid',category:'Prepaid',duration:'',price:500,original:500,quantity:1,prepaid:{date:day,source:'Add Prepaid',amount:500,bonus:0,credit:500,description:'QA'}},{id:'gift-1',name:gift.name,category:'gift-cards',duration:'30 days',price:200,original:200,quantity:1,giftCard:gift}];
    for(const [index,line] of assetLines.entries())data['arixa-checkout-transactions'].push(createTransaction({...sale,idempotencyKey:prefix+'-profile-'+index,lines:[line],subtotal:line.price,total:line.price,paid:line.price},index+2));
  }
  if(process.argv.includes("--client-reports")) {
    const day=indiaDate(new Date().toISOString()),month=day.slice(0,7),first=month+"-01",previous=shiftDate(first,-1);
    data["arixa-data:clients"][0]={...data["arixa-data:clients"][0],gender:"Female",birthday:"2000-01-01"};
    data["arixa-data:clients"].push({id:2,name:"QA Other",phone:"9876543211",segment:"churn",lastVisit:"Never",gender:"Male"});
    data["arixa-data:staff"].push({id:2,name:"QA Second",mobile:"",email:"",active:true});
    data["arixa-data:automations"]=[{id:"reminders",days:30,channel:"WhatsApp",message:"QA draft only",enabled:false}];
    data["arixa-data:reportEntries"]=[{id:1,kind:"Reward Points",date:day,reference:"QA-POINT-1",phone:"9876543210",staffId:"",notes:"Imported",points:100},{id:2,kind:"Reward Points",date:day,reference:"QA-POINT-2",phone:"9876543210",staffId:"",notes:"Redemption",points:-20},{id:3,kind:"Reward Points",date:day,reference:"QA-POINT-3",phone:"9876543211",staffId:"",notes:"Imported",points:50},{id:4,kind:"Feedback",date:day,reference:data["arixa-checkout-transactions"][0].invoice,phone:"9876543210",staffId:"",notes:"Excellent service",rating:5},{id:5,kind:"Attendance",date:day,reference:"QA-IN-1",phone:"",staffId:"1",notes:"Imported",checkIn:"09:00",checkOut:"17:00"},{id:6,kind:"Attendance",date:day,reference:"QA-IN-2",phone:"",staffId:"1",notes:"Duplicate interval",checkIn:"10:00",checkOut:"11:00"}];
    data["arixa-data:staffSettings"]=[{id:1,kind:"Schedule",name:"QA regular",value:"",schedule:{staffId:1,weekStart:scheduleMonday(first),startDate:first,repeat:true,days:Array.from({length:7},()=>({working:true,startTime:"09:00",endTime:"18:00"}))}}];
    const membership={id:"membership-1",name:"QA Monthly Member",category:"memberships",duration:"30 days",price:399,original:399,quantity:1};
    const prepaid={id:"prepaid-1",name:"QA wallet",category:"Prepaid",duration:"",price:500,original:500,quantity:1,prepaid:{date:day,source:"Add Prepaid",amount:500,bonus:50,credit:550,description:"QA only"}};
    data["arixa-checkout-transactions"].push(
      createTransaction({...sale,idempotencyKey:prefix+"-member",lines:[membership],subtotal:399,total:399,paid:399},2),
      createTransaction({...sale,idempotencyKey:prefix+"-expired",saleDate:previous,lines:[{...membership,name:"QA Expired Member",duration:"1 day"}],subtotal:399,total:399,paid:399},3),
      createTransaction({...sale,idempotencyKey:prefix+"-unpaid-member",lines:[{...membership,name:"QA Unpaid Member"}],subtotal:399,total:399,paid:0},4),
      createTransaction({...sale,idempotencyKey:prefix+"-wallet",lines:[prepaid],subtotal:500,total:500,paid:500},5),
      createTransaction({...sale,idempotencyKey:prefix+"-redeem",lines:[{id:"service-1",name:"QA Service",category:"Grooming",duration:"30 mins",price:100,original:100,quantity:1}],subtotal:100,total:100,paid:100,method:"Prepaid"},6),
    );
  }
  if(process.argv.includes("--reports")||process.argv.includes("--sales-reports")) {
    const day=indiaDate(new Date().toISOString());
    data["arixa-data:services"]=mergeReferenceServices([]).services;
    data["arixa-data:staff"].push({id:2,name:"QA Second",mobile:"",email:"",active:true});
    data["arixa-data:clients"][0]={...data["arixa-data:clients"][0],gender:"Female"};
    data["arixa-data:appointments"]=[{id:1,date:day,time:"09:00",client:"QA Client",clientId:1,staffId:"2",service:data["arixa-data:services"][0].name,duration:30,status:"Booked"}];
    data["arixa-checkout-transactions"].push(createTransaction({...sale,idempotencyKey:prefix+"-consumption",lines:[{id:"service-1",name:"QA Haircut",category:"Grooming",duration:"30 mins",price:90,original:100,unitPrice:100,lineDiscount:10,lineDiscountUnit:"amount",quantity:2,staffId:2,staffName:"QA Second",taxRate:5,consumption:[{productId:1,quantity:.5}]},{id:"product-1",name:"QA Product",category:"Product",duration:"",price:120,original:120,quantity:1,taxRate:18,staffId:2,staffName:"QA Second"}],subtotal:300,discount:30,tips:5,charges:10,tax:27.54,total:312.54,paid:100},2));
  }
  if(process.argv.includes("--sales-reports")) {
    const day=indiaDate(new Date().toISOString());
    data["arixa-data:appointments"].push({...data["arixa-data:appointments"][0],id:2,time:"10:00",staffId:"1",status:"Cancelled"},{...data["arixa-data:appointments"][0],id:3,time:"11:00",service:data["arixa-data:services"][1].name,status:"Completed"});
    data["arixa-checkout-transactions"][1].lines=data["arixa-checkout-transactions"][1].lines.map((line:{id:string})=>({...line,hsnCode:line.id.startsWith("service-")?"9987":"3305"}));
    const member={id:"membership-1",name:"QA Monthly",category:"memberships",duration:"30 days",price:399,original:399,quantity:1};
    const prepaid={id:"prepaid-1",name:"QA Wallet",category:"Prepaid",duration:"",price:500,original:500,quantity:1,prepaid:{date:day,source:"Add Prepaid",amount:500,bonus:50,credit:550,description:"QA only"}};
    const gift={...emptyGiftCard,name:"QA Gift",saleValue:200,cardValue:250,code:"QA_"+prefix};
    const old=createTransaction({...sale,idempotencyKey:prefix+"-settled-old",saleDate:shiftDate(day,-2),lines:[{id:"service-2",name:"QA Older Service",category:"Grooming",duration:"15 mins",price:50,original:50,quantity:1}],subtotal:50,total:50,paid:0},6);
    data["arixa-checkout-transactions"].push(createTransaction({...sale,idempotencyKey:prefix+"-member",lines:[member],subtotal:399,total:399,paid:399,method:"UPI"},3),createTransaction({...sale,idempotencyKey:prefix+"-credit",lines:[prepaid],subtotal:500,total:500,paid:500},4),createTransaction({...sale,idempotencyKey:prefix+"-gift",lines:[{id:"gift-1",name:gift.name,category:"Gift Card",duration:"30 days",price:200,original:200,quantity:1,giftCard:gift}],subtotal:200,total:200,paid:200,method:"Card"},5),applyTransactionPayment(old,{method:"UPI",paid:50}));
  }
  if(process.argv.includes("--tax")) {
    const date=indiaDate(new Date().toISOString());
    const line=(id:string,price:number,taxRate?:number)=>({id,name:"QA "+id,category:id.startsWith("product-")?"Product":"Grooming",duration:"30 mins",price,original:price,quantity:1,...(taxRate===undefined?{}:{taxRate})});
    data["arixa-checkout-transactions"].push(
      createTransaction({...sale,idempotencyKey:prefix+"-mixed",lines:[{...line("service-1",100,5),quantity:2},line("product-1",300,18)],subtotal:500,discount:100,tips:20,charges:10,tax:51.2,total:481.2,paid:481.2},2),
      createTransaction({...sale,idempotencyKey:prefix+"-legacy",lines:[line("service-2",100),line("product-2",200)],subtotal:300,tax:45,total:345,paid:345,saleDate:shiftDate(date,-1)},3),
      createTransaction({...sale,idempotencyKey:prefix+"-credit",lines:[{...line("prepaid-1",100),category:"Prepaid",prepaid:{date,source:"Add Prepaid",amount:100,bonus:0,credit:100,description:"QA only"}}],subtotal:100,total:100,paid:100},4),
    );
  }
  if(process.argv.includes("--revenue-report")) {
    const today=indiaDate(new Date().toISOString()),date=new Date(today+"T00:00:00Z");
    for(let index=0;index<3;index++)for(const previous of [false,true]) {
      const month=new Date(Date.UTC(date.getUTCFullYear()-(previous?1:0),date.getUTCMonth()-2+index,1)).toISOString().slice(0,7);
      const value=previous?[400000,350000,500000][index]:[550000,600000,499800][index];
      data["arixa-checkout-transactions"].push(createTransaction({...sale,idempotencyKey:prefix+"-revenue-"+month,lines:[{id:"service-1",name:"QA Haircut",category:"Hair",duration:"30 mins",price:value,original:value,quantity:1}],subtotal:value,total:value,paid:value},data["arixa-checkout-transactions"].length+1,new Date(month+"-02T05:30:00Z")));
    }
    const olderMonth=new Date(Date.UTC(date.getUTCFullYear()-2,date.getUTCMonth(),1)).toISOString().slice(0,7),value=240000;
    data["arixa-checkout-transactions"].push(createTransaction({...sale,idempotencyKey:prefix+"-revenue-older",lines:[{id:"service-1",name:"QA Haircut",category:"Hair",duration:"30 mins",price:value,original:value,quantity:1}],subtotal:value,total:value,paid:value},data["arixa-checkout-transactions"].length+1,new Date(olderMonth+"-02T05:30:00Z")));
  }
  data["arixa-checkout-drafts"] = [{ ...sale, id: prefix + "-draft", createdAt: new Date().toISOString() }];
  const save = await request("/api/workspace", cookie, "PUT", { revision: workspace.revision, data });
  assert.equal(save.status, 200, "Workspace including client/draft/invoice can be saved");
  const saved = await save.json(); assert.equal(saved.revision, 1);
  const stored = await prisma.workspaceSnapshot.findUniqueOrThrow({ where: { businessId: first.id } });
  assert.equal(stored.revision, 1); assert.equal((stored.data as typeof data)["arixa-checkout-transactions"][0].total, 200);
  assert.equal(await prisma.workspaceSnapshot.count({ where: { businessId: second.id } }), 0, "No cross-tenant write");
  const otherCookie = await login();
  const fetched = await (await request("/api/workspace", otherCookie)).json();
  assert.equal(fetched.data["arixa-data:clients"][0].name, "QA Client", "A second login reads PostgreSQL data");
  assert.equal(fetched.data["arixa-checkout-drafts"].length, 1);
  assert.equal((await request("/api/workspace", cookie, "PUT", { revision: 0, data })).status, 409, "Stale revision rejected");
  assert.equal((await request("/api/workspace", cookie, "PUT", { revision: 1, data }, true)).status, 403, "Cross-origin save rejected");
  const changed = structuredClone(data); changed["arixa-checkout-transactions"][0].note = "Illegal edit";
  assert.equal((await request("/api/workspace", cookie, "PUT", { revision: 1, data: changed })).status, 422, "Finalised invoice edits rejected");
  assert.equal(await prisma.auditLog.count({ where: { businessId: first.id, action: "WORKSPACE_SAVED" } }), 1);
  assert.equal((await request("/api/session", cookie, "DELETE")).status, 200);
  assert.equal((await request("/api/workspace", cookie)).status, 401, "Logout revokes the session");
  assert.equal((await request("/api/workspace", otherCookie)).status, 200, "Other login remains valid");
  console.log("PASS: real PostgreSQL login/logout, snapshot persistence, second-session reads, client/draft/invoice storage, revision conflicts, tenant isolation, CSRF and invoice immutability.");
  if(process.argv.includes("--client-import")) {
    const current=await prisma.workspaceSnapshot.findUniqueOrThrow({where:{businessId:first.id}}),data=current.data as Record<string,unknown>;
    const archived={...data,"arixa-data:clients":(data["arixa-data:clients"] as object[]).map(client=>({...client,archived:true}))};
    assert.equal((await request("/api/workspace",otherCookie,"PUT",{revision:current.revision,data:archived})).status,200,"Archiving clients preserves existing invoices and loads safely");
  }
  if(process.argv.includes("--requested-services")) {
    const requestedBatches: [string,number][] = [["december-request",68]];
    if(process.argv.includes("--care-services")||process.argv.includes("--women-finish-services"))requestedBatches.push(["december-care-request",105]);
    if(process.argv.includes("--women-finish-services"))requestedBatches.push(["december-women-finish",26]);
    for(const [batch,count] of requestedBatches) {
    const before=await prisma.workspaceSnapshot.findUniqueOrThrow({where:{businessId:first.id}});
    const auditCount=await prisma.auditLog.count({where:{businessId:first.id,action:"REFERENCE_SERVICES_IMPORTED"}});
    const args=["--env-file=.env","--import","tsx","scripts/import-reference-services.ts","--business-id",first.id,"--expected-revision",String(before.revision),"--batch",batch];
    const run=(values:string[])=>JSON.parse(execFileSync(process.execPath,values,{encoding:"utf8",windowsHide:true,timeout:30000}).trim());
    const dry=run(args);assert.equal(dry.applied,false);assert.equal(dry.addedServices,count);assert.equal((await prisma.workspaceSnapshot.findUniqueOrThrow({where:{businessId:first.id}})).revision,before.revision);
    const applied=run([...args,"--apply"]);assert.equal(applied.addedServices,count);
    const after=await prisma.workspaceSnapshot.findUniqueOrThrow({where:{businessId:first.id}}),previous=before.data as Record<string,unknown>,next=after.data as Record<string,unknown>;
    assert.equal(after.revision,before.revision+1);for(const key of Object.keys(previous))if(key!=="arixa-data:services")assert.deepEqual(next[key],previous[key],"Catalogue import preserves "+key);
    assert.deepEqual((next["arixa-data:services"] as unknown[]).slice(0,(previous["arixa-data:services"] as unknown[]).length),previous["arixa-data:services"],"Earlier catalogue rows remain unchanged");
    assert.equal(await prisma.auditLog.count({where:{businessId:first.id,action:"REFERENCE_SERVICES_IMPORTED"}}),auditCount+1);
    assert.throws(()=>run([...args,"--apply"]),/revision changed/);
    const repeat=[...args];repeat[repeat.indexOf("--expected-revision")+1]=String(after.revision);assert.equal(run([...repeat,"--apply"]).addedServices,0);assert.equal((await prisma.workspaceSnapshot.findUniqueOrThrow({where:{businessId:first.id}})).revision,after.revision);
    console.log(`PASS: ${batch} actual importer dry-run, atomic ${count}-row import, stale revision rejection, no-op repeat, audit and unchanged earlier services/history/settings.`);
    }
  }
  if(process.argv.includes("--public-booking")) {
    const route="/api/public-booking/"+first.id;
    assert.equal((await request("/api/public-booking/"+second.id)).status,404);
    assert.deepEqual(Object.keys(await (await request(route)).json()).sort(),["enabled","name"]);
    let latest=await (await request("/api/workspace",otherCookie)).json();
    latest.data["arixa-data:booking"].enabled=true;
    assert.equal((await request("/api/workspace",otherCookie,"PUT",latest)).status,200);
    const page=await (await request(route)).json();assert.equal(page.enabled,true);assert.equal(page.services.length,2);
    for(const key of ["clients","appointments","revision","email","mobile"])assert.ok(!Object.hasOwn(page,key));assert.deepEqual(Object.keys(page.staff[0]).sort(),["id","name"]);
    const input={requestId:randomUUID(),name:"QA Online Customer",phone:"9876543288",date:shiftDate(indiaDate(new Date().toISOString()),1),time:"10:00",serviceId:1,staffId:"1",acceptPolicy:true,price:0};
    assert.equal((await request(route,"","POST",input,true)).status,403);
    const booked=await request(route,"","POST",input);assert.equal(booked.status,201,await booked.text());
    assert.equal((await request(route,"","POST",input)).status,201);
    latest=await (await request("/api/workspace",otherCookie)).json();
    assert.equal(latest.data["arixa-data:appointments"].length,1);assert.equal(latest.data["arixa-data:appointments"][0].price,100);assert.equal(latest.data["arixa-data:clients"][0].marketingWhatsAppNotification,false);
    assert.equal((await request(route,"","POST",{...input,requestId:randomUUID()})).status,422);
    const race=await Promise.all(["9876543286","9876543287"].map(phone=>request(route,"","POST",{...input,requestId:randomUUID(),phone,time:"11:00"})));
    assert.equal(race.filter(response=>response.status===201).length,1,"Concurrent bookings never double-book a staff slot");
    latest=await (await request("/api/workspace",otherCookie)).json();assert.equal(latest.data["arixa-data:appointments"].length,2);
    const blockedDate=shiftDate(input.date,1);latest.data["arixa-data:staffSettings"]=[{id:1,kind:"Time off",name:"QA blocked",value:"",timeOff:{staffId:1,startDate:blockedDate,endDate:blockedDate,reason:"QA",category:"Leave"}}];
    assert.equal((await request("/api/workspace",otherCookie,"PUT",latest)).status,200);
    assert.equal((await request(route,"","POST",{...input,requestId:randomUUID(),phone:"9876543285",date:blockedDate})).status,422);
    latest=await (await request("/api/workspace",otherCookie)).json();latest.data["arixa-data:booking"].enabled=false;assert.equal((await request("/api/workspace",otherCookie,"PUT",latest)).status,200);
    assert.equal((await request(route,"","POST",{...input,requestId:randomUUID(),phone:"9876543284",time:"12:00"})).status,422);
    assert.equal((await request("/book/"+first.id)).status,200,"Customer page is available without a session");
    console.log("PASS: public customer page/API, private-data allowlist, catalogue pricing, explicit policy acceptance, owner-session visibility, retry idempotency, concurrent slot protection, blocked dates, disabled booking and CSRF.");
  }
  if (process.argv.includes("--header-shortcuts") || process.argv.includes("--reference-settings") || process.argv.includes("--cash-security") || process.argv.includes("--operational-settings") || process.argv.includes("--staff-layout") || process.argv.includes("--discounts") || process.argv.includes("--inventory") || process.argv.includes("--automations") || process.argv.includes("--workflows") || process.argv.includes("--ui") || process.argv.includes("--booking") || process.argv.includes("--calendar") || process.argv.includes("--browser") || process.argv.includes("--header") || process.argv.includes("--cart") || process.argv.includes("--layout") || process.argv.includes("--tax") || process.argv.includes("--settings") || process.argv.includes("--clients") || process.argv.includes("--marketing") || process.argv.includes("--whatsapp") || process.argv.includes("--reports") || process.argv.includes("--client-reports") || process.argv.includes("--sales-reports")) {
    const headerOnly=process.argv.includes("--header");
    await runBrowserSmoke({ origin, email, password, headerShortcutsOnly:process.argv.includes("--header-shortcuts"), referenceSettingsOnly:process.argv.includes("--reference-settings"), cashSecurityOnly:process.argv.includes("--cash-security"), operationalOnly:process.argv.includes('--operational-settings'), staffLayoutOnly:process.argv.includes("--staff-layout"), discountsOnly:process.argv.includes("--discounts"), inventoryOnly:process.argv.includes("--inventory"), automationOnly:process.argv.includes("--automations"), workflowOnly:process.argv.includes("--workflows"), uiOnly:process.argv.includes("--ui"), bookingOnly:process.argv.includes("--booking"), calendarOnly:process.argv.includes("--calendar"), headerOnly,cartOnly:process.argv.includes("--cart"),layoutOnly:process.argv.includes("--layout"),taxOnly:process.argv.includes("--tax"),settingsOnly:process.argv.includes("--settings"),clientsOnly:process.argv.includes("--clients"),marketingOnly:process.argv.includes("--marketing"),whatsappOnly:process.argv.includes("--whatsapp"),reportsOnly:process.argv.includes("--reports"),clientReportsOnly:process.argv.includes("--client-reports"),salesReportsOnly:process.argv.includes("--sales-reports") });
    const finalSnapshot = await prisma.workspaceSnapshot.findUniqueOrThrow({ where: { businessId: first.id } });
    validateSnapshot(finalSnapshot.data);
    const finalBusiness=await prisma.business.findUniqueOrThrow({where:{id:first.id}});
    assert.equal(finalBusiness.name,(finalSnapshot.data as Record<string,{id:string;name:string}[]>)["arixa-business-profiles"].find(profile=>profile.id==="aniq-studio-vizag")!.name,"Business identity in PostgreSQL follows the saved profile");
    if(process.argv.includes("--staff-revenue"))assert.equal(finalSnapshot.revision,1,"Read-only chart interactions must not save or change the workspace");
    else assert.ok(finalSnapshot.revision >= (process.argv.includes("--ui")||headerOnly||process.argv.includes("--layout")||process.argv.includes("--tax")||process.argv.includes("--settings")||process.argv.includes("--clients")||process.argv.includes("--reports")||process.argv.includes("--client-reports")||process.argv.includes("--sales-reports")?1:2), "Browser interactions were persisted to PostgreSQL");
    const secondSession = await (await request("/api/workspace", otherCookie)).json();
    assert.equal(secondSession.revision, finalSnapshot.revision, "Another session reads the browser's saved revision");
    assert.deepEqual(secondSession.data, finalSnapshot.data, "A separate session reads the browser-created data from PostgreSQL");
    assert.equal(await prisma.workspaceSnapshot.count({ where: { businessId: second.id } }), 0, "Browser flows remained tenant-isolated");
    console.log("PASS: browser-created data confirmed directly in PostgreSQL; no cross-tenant writes.");
    if(process.argv.includes("--cash-security")) {
      const activityCookie=await login();assert.ok(activityCookie);const token=activityCookie.split("=")[1],tokenHash=createHash("sha256").update(token).digest("hex");
      assert.equal((await request("/api/session/activity","","POST")).status,401,"Activity requires authentication");
      assert.equal((await request("/api/session/activity",activityCookie,"POST",undefined,true)).status,403,"Activity enforces same origin");
      const before=await prisma.authSession.findUniqueOrThrow({where:{tokenHash}});
      assert.equal((await request("/api/session",activityCookie)).status,200);assert.equal((await request("/api/workspace",activityCookie)).status,200);
      assert.equal((await prisma.authSession.findUniqueOrThrow({where:{tokenHash}})).lastActivityAt.getTime(),before.lastActivityAt.getTime(),"Background reads do not renew idle time");
      assert.equal((await request("/api/session/activity",activityCookie,"POST")).status,200);
      const renewed=await prisma.authSession.findUniqueOrThrow({where:{tokenHash}});assert.ok(renewed.lastActivityAt>before.lastActivityAt);assert.equal(renewed.expiresAt.getTime(),before.expiresAt.getTime(),"Activity cannot extend absolute expiry");
      await prisma.authSession.update({where:{tokenHash},data:{lastActivityAt:new Date(Date.now()-16*60_000)}});
      assert.equal((await request("/api/session",activityCookie)).status,401,"Saved timeout rejects idle sessions");assert.equal((await request("/api/workspace",activityCookie)).status,401,"Idle sessions cannot read or change business records");assert.equal((await request("/api/session/activity",activityCookie,"POST")).status,401,"Expired idle sessions cannot be revived");assert.equal((await request("/api/workspace",otherCookie)).status,200,"A different active session remains valid");
      console.log("PASS: server-enforced saved idle timeout, authenticated/CSRF-protected activity, background reads cannot renew sessions, expired sessions cannot revive, absolute eight-hour expiry unchanged.");
    }
  }
} finally {
  // Exact test-created IDs only, using FK cascades; no workspace reset or truncation.
  await prisma.auditLog.deleteMany({ where: { businessId: { in: ids } } });
  for (const id of ids) await prisma.business.delete({ where: { id } });
  if (userId) await prisma.user.delete({ where: { id: userId } });
  await prisma.$disconnect();
}
}
void main().catch(error => { console.error(error instanceof Error ? error.message : "Local database verification failed."); process.exitCode = 1; });
