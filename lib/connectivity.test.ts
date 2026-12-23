import assert from "node:assert/strict";
import { test } from "node:test";
import { validateCollection, initialProducts, type Appointment } from "./workspace-data";
import { readCollection, writeCollection } from "./workspace-store";
import { setStorageScope, storageKey } from "./storage-scope";
import { availableStock, clientVisit, prepaidBalance, transactionRevenue } from "./workspace-selectors";
import { validateAppointment } from "./appointments";
import { appointmentClock, appointmentsInSlot, calendarAppointments, calendarStaff, calendarTimes } from "./appointment-calendar";
import { parseCsv, csvContent } from "./download";
import { createTransaction, applyTransactionPayment, type TransactionInput } from "./transactions";
import { validateSnapshot } from "./workspace-snapshot";
import { assertSameOrigin, requireSession, hashToken } from "../services/session";
import { listCheckoutDrafts, saveCheckoutDraft } from "./checkout-drafts";
import { autoConsumptionEnabled, consumptionStockQuantity, serviceConsumption, supplierCreatedDate, supplierProductCount } from "./inventory-consumption";
import { checkoutProjection, mergeCheckoutChanges } from "./staff-access";

const sale:TransactionInput={idempotencyKey:"invoice-1",route:"/catalogue/products",checkoutType:"product",customer:{name:"Test Client",phone:"9876543210"},lines:[{id:"product-1",name:"Round comb",category:"Product",duration:"",price:225,original:225,quantity:2}],discount:0,tips:0,charges:0,subtotal:450,tax:0,total:450,note:"Original",method:"Cash",paid:100};
test("workspace validation rejects malformed records and duplicate client phones",()=>{
 assert.throws(()=>validateCollection("constructor",[]));
 assert.throws(()=>validateCollection("products",[{...initialProducts[0],price:-1}]));
 assert.throws(()=>validateCollection("products",[{...initialProducts[0],stock:"broken"}]));
 assert.throws(()=>validateCollection("services",[{id:1,name:"Cut",price:10,category:"Hair",duration:0}]));
 assert.throws(()=>validateCollection("discounts",[{id:1,name:"Bad",value:101,type:"Percentage",active:true}]));
 const client={id:1,name:"First",phone:"9876543210",lastVisit:"Never",segment:"active"};
 assert.throws(()=>validateCollection("clients",[client,{...client,id:2,phone:"+91 9876543210"}]));
 validateCollection("clients",[client]);
});
test("shared records survive remounts, isolate businesses, and preserve failed writes",()=>{
 const originalWindow=Object.getOwnPropertyDescriptor(globalThis,"window");const storage=new Map<string,string>();let refuse=false;
 Object.defineProperty(globalThis,"window",{configurable:true,value:{localStorage:{getItem:(key:string)=>storage.get(key)??null,setItem:(key:string,value:string)=>{if(refuse)throw Error("Storage full");storage.set(key,value);}},dispatchEvent:()=>true}});
 try {
  setStorageScope("");writeCollection("products",[{...initialProducts[0],name:"Shared product"}]);assert.equal(readCollection("products")[0].name,"Shared product");
  setStorageScope("second-business");assert.equal(readCollection("products")[0].name,initialProducts[0].name);writeCollection("products",[]);assert.deepEqual(readCollection("products"),[]);
  setStorageScope("");assert.equal(readCollection("products")[0].name,"Shared product");refuse=true;assert.throws(()=>writeCollection("products",[]));assert.equal(readCollection("products")[0].name,"Shared product");
  assert.equal(storageKey("data"),"data");
 }finally{setStorageScope("");if(originalWindow)Object.defineProperty(globalThis,"window",originalWindow);else Reflect.deleteProperty(globalThis,"window");}
});
test("corrupt saved drafts are reported and cannot be silently overwritten",()=>{
 const originalWindow=Object.getOwnPropertyDescriptor(globalThis,"window");let stored="broken data";
 Object.defineProperty(globalThis,"window",{configurable:true,value:{localStorage:{getItem:()=>stored,setItem:(_key:string,value:string)=>{stored=value;}},dispatchEvent:()=>true}});
 try{assert.throws(()=>listCheckoutDrafts());assert.throws(()=>saveCheckoutDraft({...sale,lines:sale.lines}));assert.equal(stored,"broken data");}
 finally{if(originalWindow)Object.defineProperty(globalThis,"window",originalWindow);else Reflect.deleteProperty(globalThis,"window");}
});
test("appointment conflicts respect staff, date, duration, edits and cancellations",()=>{
 const appointment:Appointment={id:1,date:"2026-11-25",staffId:"1",time:"09:00",client:"First",service:"Haircut",duration:45,status:"Booked"};
 validateAppointment(appointment,[appointment]);
 assert.throws(()=>validateAppointment({...appointment,id:2,time:"09:30"},[appointment]));
 validateAppointment({...appointment,id:2,time:"09:45"},[appointment]);
 validateAppointment({...appointment,id:2,staffId:"2"},[appointment]);
 validateAppointment({...appointment,id:2,date:"2026-11-26"},[appointment]);
 validateAppointment({...appointment,id:2,status:"Cancelled"},[appointment]);
 assert.throws(()=>validateAppointment({...appointment,date:"2026-02-30"},[]));
});
test("calendar visibility retains every staff member and orphaned historical bookings without enabling new bookings",()=>{
 const staff=[{id:1,name:"Available",mobile:"",email:"",active:true},{id:2,name:"Disabled",mobile:"",email:"",active:true,allowCalendarBookings:false},{id:3,name:"Inactive",mobile:"",email:"",active:false}];
 const appointment:Appointment={id:1,date:"2026-11-28",staffId:"99",time:"09:00",client:"First",service:"Haircut",duration:15,status:"Booked"};
 const rows=calendarStaff(staff,[appointment,{...appointment,id:2}]);
 assert.deepEqual(rows.map(row=>row.id),["1","2","3","99"]);
 assert.deepEqual(rows.map(row=>row.bookable),[true,false,false,false]);
 assert.equal(rows[1].availability,"Bookings disabled");assert.match(rows[3].name,/Unassigned staff/);
 assert.equal(staff.length,3);
});
test("calendar lists every same-slot appointment and consistently filters/sorts dates and staff",()=>{
 const first:Appointment={id:1,date:"2026-11-28",staffId:"1",time:"09:00",client:"First",service:"Haircut",duration:15,status:"Booked"};
 const records=[{...first,id:3,time:"10:00"},{...first,id:2,time:"09:15"},first,{...first,id:4,staffId:"2"},{...first,id:5,date:"2026-11-29"}];
 assert.deepEqual(appointmentsInSlot(calendarAppointments(records,first.date),"1","09:00").map(row=>row.id),[1,2]);
 assert.deepEqual(calendarAppointments(records,first.date,first.date,"2").map(row=>row.id),[4]);
 assert.equal(calendarAppointments(records,first.date,"2026-11-30").length,5);
 assert.equal(records[0].id,3,"does not mutate the source collection");
});
test("calendar time axis includes early/late bookings and uses explicit AM/PM",()=>{
 const first:Appointment={id:1,date:"2026-11-28",staffId:"1",time:"06:15",client:"First",service:"Haircut",duration:15,status:"Booked"};
 const times=calendarTimes([first,{...first,id:2,time:"23:45"}]);
 assert.equal(times[0],"06:00");assert.equal(times.at(-1),"23:30");
 assert.equal(appointmentClock("00:00"),"12:00 AM");assert.equal(appointmentClock("12:00"),"12:00 PM");assert.equal(appointmentClock("21:30"),"9:30 PM");
 assert.throws(()=>appointmentClock("00:30 AM"));
});
test("appointments preserve exact client/service IDs and reject invalid IDs/statuses",()=>{
 const appointment:Appointment={id:1,date:"2026-11-28",staffId:"1",time:"09:00",client:"First",clientId:2,service:"Haircut",serviceId:10,duration:15,status:"Booked"};
 validateAppointment(appointment,[]);validateSnapshot({"arixa-data:appointments":[appointment]});
 assert.throws(()=>validateAppointment({...appointment,clientId:-1},[]));assert.throws(()=>validateAppointment({...appointment,serviceId:1.5},[]));
 assert.throws(()=>validateAppointment({...appointment,status:"Invalid" as Appointment["status"]},[]));
});
test("stock derives product sales and service auto-consumption from the same ledger",()=>{
 const record=createTransaction(sale,1);
 assert.equal(availableStock({...initialProducts[0],stock:"5"},[record]),3);
 const service={...record,lines:[{...record.lines[0],id:"service-9",quantity:2,consumption:[{productId:1,quantity:.5}]}]};
 assert.equal(availableStock({...initialProducts[0],stock:"5"},[record,service]),2);
 assert.equal(availableStock(initialProducts[0],[record]),Infinity);
});

test("auto-consumption toggle, measured quantities and immutable stock history",()=>{
 const product={...initialProducts[0],stock:"5",volume:100,volumeUnit:"g" as const};
 const rule={id:1,serviceId:9,productId:product.id,quantity:15,unit:"g" as const};
 assert.equal(autoConsumptionEnabled([]),true);
 assert.equal(autoConsumptionEnabled([{id:"auto-consumption",enabled:false}]),false);
 assert.equal(consumptionStockQuantity(rule,product),.15);
 assert.equal(consumptionStockQuantity({...rule,unit:undefined},product),15);
 assert.throws(()=>consumptionStockQuantity(rule,{...product,volume:undefined}),/volume per stock unit/);
 assert.throws(()=>consumptionStockQuantity({...rule,unit:"ml"},product),/volume per stock unit/);
 assert.deepEqual(serviceConsumption("product-9",[rule],[product]),[]);
 assert.deepEqual(serviceConsumption("service-9",[rule],[product],false),[]);
 assert.throws(()=>serviceConsumption("service-9",[rule],[]),/no longer/);
 const consumed=serviceConsumption("service-9",[rule],[product]);
 const record=createTransaction({...sale,lines:[{...sale.lines[0],id:"service-9",consumption:consumed}]},1);
 assert.equal(availableStock(product,[record]),4.7);
 rule.quantity=30;serviceConsumption("service-9",[rule],[product],false);
 assert.equal(availableStock(product,[record]),4.7,"Later rules/toggles cannot rewrite a completed invoice");
 const tiny={...record,lines:record.lines.map(line=>({...line,consumption:[{productId:product.id,quantity:.000001}]}))};
 assert.equal(availableStock(product,[tiny]),4.999998,"Measured stock is not rounded to currency precision");
});

test("supplier counts and dates use saved data and inventory preferences remain owner-only writes",()=>{
 const supplier={id:1,name:"QA Supplier",phone:"",email:""};
 assert.equal(supplierProductCount(supplier,[{...initialProducts[0],supplier:" qa supplier "},initialProducts[1]]),1);
 assert.equal(supplierCreatedDate(),"—");assert.equal(supplierCreatedDate("invalid"),"—");
 assert.equal(supplierCreatedDate("2025-07-19T13:18:00Z"),"19 Jul 2025 06:48 PM");
 const data={"arixa-data:inventorySettings":[{id:"auto-consumption",enabled:false}],"arixa-data:clients":[],"arixa-checkout-transactions":[],"arixa-checkout-drafts":[]};
 const projected=checkoutProjection(data);assert.deepEqual(projected["arixa-data:inventorySettings"],data["arixa-data:inventorySettings"]);
 assert.deepEqual(mergeCheckoutChanges(projected,data),data);
 assert.throws(()=>mergeCheckoutChanges({...projected,"arixa-data:inventorySettings":[{id:"auto-consumption",enabled:true}]},data),/limited to Checkouts/);
 validateSnapshot({"arixa-data:consumption":[{id:1,serviceId:9,productId:1,quantity:.5}]});
 validateCollection("inventorySettings",data["arixa-data:inventorySettings"]);
 for(const settings of [[{id:"auto-consumption",enabled:"yes"}],[{id:"unknown",enabled:true}]])assert.throws(()=>validateCollection("inventorySettings",settings));
 for(const bad of [{id:1,serviceId:0,productId:1,quantity:1},{id:1,serviceId:1,productId:1,quantity:1,unit:"kg"}])assert.throws(()=>validateCollection("consumption",[bad]));
 assert.throws(()=>validateCollection("products",[{...initialProducts[0],volume:-1}]));
});

test("server checks changed consumption references and conversions without invalidating archived rules",()=>{
 const service={id:9,name:"Hair colour",category:"Hair",price:100,duration:30};
 const product={...initialProducts[0],volume:100,volumeUnit:"g"};
 const base={"arixa-data:services":[service],"arixa-data:products":[product],"arixa-data:consumption":[]};
 const rule={id:1,serviceId:9,productId:product.id,quantity:15,unit:"g"};
 validateSnapshot({...base,"arixa-data:consumption":[rule]},base);
 assert.throws(()=>validateSnapshot({...base,"arixa-data:consumption":[{...rule,unit:"ml"}]},base),/volume per stock unit/);
 assert.throws(()=>validateSnapshot({...base,"arixa-data:consumption":[{...rule,serviceId:999}]},base),/existing service/);
 assert.throws(()=>validateSnapshot({...base,"arixa-data:consumption":[rule,{...rule,id:2}]},base),/already exists/);
 const archived={...base,"arixa-data:services":[],"arixa-data:consumption":[rule]};
 validateSnapshot(archived,archived);
 validateSnapshot({...archived,"arixa-data:consumption":[]},archived);
});
test("client visit and prepaid summaries are derived from recorded checkouts",()=>{
 const record=createTransaction(sale,1,new Date("2026-11-25T10:00:00Z"));
 assert.equal(clientVisit({id:1,name:"Test",phone:"+91 9876543210",segment:"active",lastVisit:"Never"},[record]),"2026-11-25");
 assert.equal(prepaidBalance("9876543210",[record]),0);
 const prepaid={date:"2026-11-25",source:"Add Prepaid" as const,amount:450,bonus:50,credit:500,description:"Test"};
 assert.equal(prepaidBalance("9876543210",[{...record,lines:[{...record.lines[0],prepaid,quantity:1}]}]),0);
 assert.equal(prepaidBalance("9876543210",[{...record,paid:450,outstanding:0,paymentStatus:"Paid",lines:[{...record.lines[0],prepaid,quantity:1}]}]),500);
});
test("CSV import handles BOMs, escaped quotes and embedded newlines and exports safely",()=>{
 assert.deepEqual(parseCsv('\uFEFFname,price\r\n"Comb, round",225\r\n"A ""quoted""\nname",10'),[["name","price"],["Comb, round","225"],["A \"quoted\"\nname","10"]]);
 assert.throws(()=>parseCsv('"unclosed'));
 assert.ok(csvContent([["=SUM(A1)","+91",225]]).includes("'=SUM"));
});
test("prepaid receipts and redemptions are not counted twice as sales or cash",()=>{
 const credit={date:"2026-11-25",source:"Add Prepaid" as const,amount:200,bonus:20,credit:220,description:""};
 const topup=createTransaction({...sale,idempotencyKey:"topup",lines:[{...sale.lines[0],id:"prepaid-1",price:200,original:200,quantity:1,prepaid:credit}],subtotal:200,total:200,paid:200},1);
 const service=createTransaction({...sale,idempotencyKey:"service",lines:[{...sale.lines[0],id:"service-1",price:50,original:50,quantity:1}],subtotal:50,total:50,paid:50,method:"Prepaid"},2);
 assert.equal(transactionRevenue(topup).gross,0);assert.equal(transactionRevenue(topup).creditReceipts,200);assert.equal(transactionRevenue(topup).cashCollected,200);
 assert.equal(transactionRevenue(service).gross,50);assert.equal(transactionRevenue(service).cashCollected,0);
 assert.equal(prepaidBalance("9876543210",[topup,service]),170);
});
test("database snapshots validate totals and forbid deleting or editing finalised invoices",()=>{
 const record=createTransaction(sale,1);const previous={"arixa-checkout-transactions":[record]};
 validateSnapshot(previous);
 const savedClient={id:1,name:record.customer!.name,phone:record.customer!.phone,segment:"active",lastVisit:"Never"};
 const updated=applyTransactionPayment(record,{method:"UPI",paid:350});validateSnapshot({"arixa-data:clients":[savedClient],"arixa-checkout-transactions":[updated]},previous);
 assert.throws(()=>validateSnapshot({"arixa-checkout-transactions":[]},previous));
 assert.throws(()=>validateSnapshot({"arixa-checkout-transactions":[{...record,note:"Changed"}]},previous));
 assert.throws(()=>validateSnapshot({"arixa-checkout-transactions":[{...record,total:1}]}));
 assert.throws(()=>validateSnapshot({"arixa-checkout-transactions":[record],"arixa-data:products":[{...initialProducts[0],stock:"1"}]}));
});
test("session boundaries reject cross-origin requests and spoofed identity headers",async()=>{
 const previousUrl=process.env.NEXTAUTH_URL;delete process.env.NEXTAUTH_URL;
 try {assertSameOrigin(new Request("http://localhost/api/session",{headers:{origin:"http://localhost"}}));assert.throws(()=>assertSameOrigin(new Request("http://localhost/api/session",{headers:{origin:"https://other.example"}})));assert.throws(()=>assertSameOrigin(new Request("http://localhost/api/session")));}
 finally{if(previousUrl)process.env.NEXTAUTH_URL=previousUrl;}
 const previous=process.env.DATABASE_URL;process.env.DATABASE_URL="postgresql://unused:unused@localhost:5432/unused";
 try {await assert.rejects(()=>requireSession(new Headers({"x-arixa-user-id":"owner","x-arixa-business-id":"business"})),/Sign in/);assert.equal(hashToken("token").length,64);}
 finally{if(previous)process.env.DATABASE_URL=previous;else delete process.env.DATABASE_URL;}
});

test("finalised invoice and sale dates cannot be rewritten during snapshot sync", () => {
 const record=createTransaction({...sale,saleDate:"2026-11-21"},1);
 const previous={"arixa-checkout-transactions":[record]};
 assert.throws(()=>validateSnapshot({"arixa-checkout-transactions":[{...record,saleDate:"2026-11-22"}]},previous));
 assert.throws(()=>validateSnapshot({"arixa-checkout-transactions":[{...record,createdAt:"2026-11-22T06:30:00.000Z"}]},previous));
 validateSnapshot({"arixa-data:clients":[{id:1,name:record.customer!.name,phone:record.customer!.phone,segment:"active",lastVisit:"Never"}],"arixa-checkout-transactions":[applyTransactionPayment(record,{method:"UPI",paid:350})]},previous);
});
