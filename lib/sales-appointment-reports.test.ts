import test from "node:test";
import assert from "node:assert/strict";
import { appointmentReport, appointmentReportOptions, billedReportLines, salesAppointmentRanges, salesAppointmentWindow, salesReport, salesReportOptions } from "./sales-appointment-reports";
import { applyTransactionPayment, createTransaction } from "./transactions";
import { emptyGiftCard } from "./gift-cards";
import type { Appointment, Client, StaffMember } from "./workspace-data";

const clients:Client[]=[{id:1,name:"QA Client",phone:"9876543210",segment:"active",lastVisit:"Never",gender:"Female"}];
const staff:StaffMember[]=[{id:1,name:"Chandu",mobile:"",email:"",active:true},{id:2,name:"Mari",mobile:"",email:"",active:true}];
const filters={range:"today" as const,date:"2026-12-01",end:"2026-12-01",query:"",gender:"All"};
const base={idempotencyKey:"sale-1",route:"/sales/quick-sale",checkoutType:"mixed",customer:{name:clients[0].name,phone:clients[0].phone},lines:[{id:"service-1",name:"Haircut",category:"Grooming",duration:"30 mins",price:90,original:100,unitPrice:100,lineDiscount:10,lineDiscountUnit:"amount" as const,quantity:2,taxRate:5,hsnCode:"9987",staffId:2,staffName:"Mari"},{id:"product-1",name:"Serum",category:"Product",duration:"",price:120,original:120,quantity:1,taxRate:18,hsnCode:"3305"}],subtotal:300,discount:30,tips:5,charges:10,tax:27.54,total:312.54,paid:100,method:"Cash" as const,note:"",staff:"Chandu"};
const mixed=createTransaction(base,1,new Date("2026-12-01T06:00:00Z"));

test("Sales and appointment dropdowns expose precisely the requested report/range choices",()=>{
  assert.deepEqual(salesReportOptions.map(([,label])=>label),["Sales list","Services sales","Product sales","Membership sales","Prepaid sales","Payment mode reports","Cancelled invoice reports","HSN/ SAC sales reports","Round off reports","Gift Card sales","Consolidated sales report"]);
  assert.deepEqual(appointmentReportOptions.map(([,label])=>label),["Appointment List","Appointment by Service","Appointment by Staff"]);
  assert.deepEqual(salesAppointmentRanges("2026-12-02").slice(0,6).map(([key])=>key),["today","yesterday","this-week","last-week","last-30","custom"]);
  assert.equal(salesAppointmentRanges("2026-12-02").length,19);
});
test("Custom report periods require real ordered dates and include both boundaries",()=>{
  assert.equal(salesAppointmentWindow("custom","2026-12-02","2026-12-01").error,"End date must not precede the start date.");
  for(const dates of [["","2026-12-01"],["2026-12-01",""],["2026-02-30","2026-12-01"]])assert.ok(salesAppointmentWindow("custom",...dates as [string,string]).error);
  assert.deepEqual(salesAppointmentWindow("last-week","2026-12-01","2026-12-01").window,{from:"2026-11-22",to:"2026-11-28"});
  const old={...mixed,id:"old",createdAt:"2026-11-30T18:29:00Z"},boundary={...mixed,id:"boundary",createdAt:"2026-11-30T18:30:00Z"};
  assert.equal(salesReport("list",[old,boundary],clients,filters).rows.length,1);
  assert.equal(salesReport("list",[old,boundary],clients,{...filters,range:"custom",date:"2026-11-30"}).rows.length,2);
  assert.equal(salesReport("list",[mixed],clients,{...filters,range:"custom",end:""}).rows.length,0);
});
test("Item and HSN/SAC reports reconcile saved item discounts, invoice discounts, tax and staff",()=>{
  const before=JSON.stringify(mixed),lines=billedReportLines(mixed);
  assert.deepEqual(lines.map(line=>[line.net,line.discount,line.tax,line.gross]),[[162,38,8.1,170.1],[108,12,19.44,127.44]]);
  assert.deepEqual(salesReport("services",[mixed],clients,filters).rows[0].slice(3),["Haircut",2,100,38,162,8.1,170.1,"Mari"]);
  assert.equal(salesReport("products",[mixed],clients,{...filters,query:"serum"}).rows.length,1);
  assert.equal(salesReport("services",[mixed],clients,{...filters,gender:"Male"}).rows.length,0);
  assert.deepEqual(salesReport("hsn",[mixed],clients,{...filters,query:"9987"}).rows,[["9987",2,162,8.1,170.1]]);
  const legacy={...mixed,lines:mixed.lines.map(line=>({...line,hsnCode:undefined,taxRate:undefined}))};
  assert.equal(salesReport("hsn",[legacy],clients,filters).rows[0][0],"Not recorded");assert.equal(salesReport("hsn",[legacy],clients,filters).rows[0][3],27.54);assert.equal(JSON.stringify(mixed),before);
});
test("Membership/prepaid/gift-card views stay distinct from retail service revenue",()=>{
  const membership=createTransaction({...base,idempotencyKey:"member",lines:[{id:"membership-1",name:"Monthly",category:"memberships",duration:"30 days",price:399,original:399,quantity:1}],subtotal:399,discount:0,tips:0,charges:0,tax:0,total:399,paid:399},2,new Date(mixed.createdAt));
  const prepaid=createTransaction({...base,idempotencyKey:"credit",lines:[{id:"prepaid-1",name:"Wallet",category:"Prepaid",duration:"",price:500,original:500,quantity:1,prepaid:{date:filters.date,source:"Add Prepaid",amount:500,bonus:50,credit:550,description:""}}],subtotal:500,discount:0,tips:0,charges:0,tax:0,total:500,paid:0},3,new Date(mixed.createdAt));
  const gift={...emptyGiftCard,name:"Gift",saleValue:200,cardValue:250,code:"QA-GIFT"};
  const giftSale=createTransaction({...base,idempotencyKey:"gift",lines:[{id:"gift-1",name:"Gift",category:"Gift Card",duration:"30 days",price:200,original:200,quantity:1,giftCard:gift}],subtotal:200,discount:0,tips:0,charges:0,tax:0,total:200,paid:200},4,new Date(mixed.createdAt));
  const records=[mixed,membership,prepaid,giftSale];
  assert.equal(salesReport("memberships",records,clients,filters).rows.length,1);assert.deepEqual(salesReport("prepaid",records,clients,filters).rows[0].slice(4),[500,50,0,"Unpaid"]);assert.deepEqual(salesReport("gift-cards",records,clients,filters).rows[0].slice(4),["QA-GIFT",1,200,250,"Paid"]);
  const daily=salesReport("consolidated",records,clients,filters).rows[0];assert.deepEqual(daily,["2026-12-01",4,162,108,399,0,0,10,27.54,706.54,500,200,5]);
});
test("Payment mode reports use real settlement dates, including receipts for older invoices",()=>{
  const settled=applyTransactionPayment(mixed,{method:"UPI",paid:212.54},new Date("2026-12-02T06:00:00Z"));
  assert.deepEqual(salesReport("payments",[settled],clients,filters).rows,[["Cash",1,100,"Receipt"]]);
  assert.deepEqual(salesReport("payments",[settled],clients,{...filters,date:"2026-12-02",end:"2026-12-02",query:"UPI"}).rows,[["UPI",1,212.54,"Receipt"]]);
  assert.equal(salesReport("list",[settled],clients,{...filters,date:"2026-12-02"}).rows.length,0);
});
test("Cancelled and round-off reports do not relabel unpaid invoices or invent adjustments",()=>{
  assert.equal(salesReport("cancelled",[mixed],clients,filters).rows.length,0);assert.ok(salesReport("cancelled",[mixed],clients,filters).note.includes("not cancellations"));
  assert.equal(salesReport("round-off",[mixed],clients,filters).rows.length,0);
  const positive={...mixed,id:"positive",invoice:"R-1",roundOff:.46},negative={...mixed,id:"negative",invoice:"R-2",roundOff:-.35};
  const result=salesReport("round-off",[mixed,positive,negative],clients,filters);
  assert.deepEqual(result.rows.map(row=>row[3]),[.46,-.35]);assert.equal(result.records.length,2);
  assert.equal(salesReport("round-off",[positive],clients,{...filters,date:"2026-12-02",end:"2026-12-02"}).rows.length,0);
});

test("Sales list includes outstanding, payment status and all recorded payment modes without changing invoice totals",()=>{
  const before=JSON.stringify(mixed),partial=salesReport("list",[mixed],clients,filters);
  assert.deepEqual(partial.headings,["Date","Invoice","Client","Mobile","Net total","Tax amount","Gross total","Paid","Outstanding","Status","Payment mode"]);
  assert.deepEqual(partial.money,[4,5,6,7,8]);
  assert.deepEqual(partial.rows[0],[filters.date,mixed.invoice,"QA Client","9876543210",285,27.54,312.54,100,212.54,"Partial","Cash"]);
  const settled=applyTransactionPayment(mixed,{method:"UPI",paid:212.54},new Date("2026-12-02T06:00:00Z"));
  assert.deepEqual(salesReport("list",[settled],clients,filters).rows[0].slice(7),[312.54,0,"Paid","Cash + UPI"]);
  const unpaid=createTransaction({...base,idempotencyKey:"unpaid",paid:0},2,new Date(mixed.createdAt));
  assert.deepEqual(salesReport("list",[unpaid],clients,filters).rows[0].slice(7),[0,312.54,"Unpaid","Not recorded"]);
  const repeated={...settled,payments:[...settled.payments,settled.payments[0]]};
  assert.equal(salesReport("list",[repeated],clients,filters).rows[0][10],"Cash + UPI");
  assert.equal(JSON.stringify(mixed),before);
});
test("All appointment views share date/search/gender filters and preserve every status exactly once",()=>{
  const appointment:Appointment={id:1,date:filters.date,time:"09:00",staffId:"1",client:"QA Client",clientId:1,service:"Haircut",duration:30,status:"Booked"};
  const records=[appointment,{...appointment,id:2,time:"10:00",status:"Cancelled" as const},{...appointment,id:3,staffId:"2",time:"11:00",service:"Facial",duration:60,status:"Completed" as const},{...appointment,id:4,time:"12:00",status:"No show" as const},{...appointment,id:5,date:"2026-11-30"}];
  const before=JSON.stringify(records);assert.equal(appointmentReport("list",records,clients,staff,filters).count,4);
  assert.deepEqual(appointmentReport("services",records,clients,staff,filters).rows,[["Facial",1,0,1,0,0,0,0,60],["Haircut",3,1,0,1,1,0,0,90]]);
  assert.deepEqual(appointmentReport("staff",records,clients,staff,{...filters,query:"Mari"}).rows,[["Mari",1,0,1,0,0,0,0,60]]);
  assert.equal(appointmentReport("services",records,clients,staff,{...filters,gender:"Male"}).count,0);assert.equal(JSON.stringify(records),before);
});

test("Appointment reference table uses saved identities, staff/status filters and no inferred price or payment",()=>{
  const records:Appointment[]=[{id:1,date:filters.date,time:"09:00",staffId:"1",client:"QA Client",clientId:1,service:"Haircut",duration:30,status:"Booked"},{id:2,date:filters.date,time:"10:00",staffId:"2",client:"QA Client",clientId:1,service:"Facial",duration:60,status:"Cancelled"}];
  const report=appointmentReport("list",records,clients,staff,{...filters,staffId:"2",status:"Cancelled"});
  assert.equal(report.count,1);assert.equal(report.totalValue,0);
  assert.deepEqual(report.headings,["Ref #","Client","Mobile","Services","Created Date","Scheduled Date","Appt Slot","Duration","Staff","Price","Status","Payment Status"]);
  assert.deepEqual(report.rows[0],["#2","QA Client","9876543210","Facial","Not recorded",filters.date,"10:00","60 mins","Mari","Not recorded","Cancelled","Not recorded"]);
  assert.equal(appointmentReport("services",records,clients,staff,{...filters,staffId:"1",status:"Cancelled"}).count,0);
});
