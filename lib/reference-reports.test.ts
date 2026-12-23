import test from "node:test";
import assert from "node:assert/strict";
import { appointmentReportRows, cashReceiptReports, productConsumptionReports, staffSalesReports } from "./reference-reports";
import { applyTransactionPayment, createTransaction } from "./transactions";
import type { Appointment, Client, InventoryItem, StaffMember } from "./workspace-data";

const staff:StaffMember[]=[{id:1,name:"Chandu",mobile:"",email:"",active:true},{id:2,name:"Mari",mobile:"",email:"",active:true}];
const client:Client={id:1,name:"QA client",phone:"9876543210",segment:"active",lastVisit:"Never",gender:"Female"};
const period={from:"2026-12-01",to:"2026-12-01"};
const sale=createTransaction({idempotencyKey:"report-1",route:"/sales/quick-sale",checkoutType:"mixed",customer:{name:client.name,phone:client.phone},lines:[{id:"service-1",name:"Haircut",category:"Grooming",duration:"30 mins",price:90,original:100,unitPrice:100,lineDiscount:10,lineDiscountUnit:"amount",quantity:2,staffId:2,staffName:"Mari",taxRate:5,consumption:[{productId:1,quantity:.5}]},{id:"product-1",name:"Serum",category:"Product",duration:"",price:120,original:120,quantity:1,taxRate:18}],subtotal:300,discount:30,tips:5,charges:10,tax:27.54,total:312.54,paid:100,note:"",method:"Cash",staff:"Chandu"},1,new Date("2026-12-01T06:00:00Z"));

test("Staff summary groups billed assignments, conserves amounts and counts real clients",()=>{
  const prepaid={...sale,payments:[{method:"Prepaid" as const,amount:100,recordedAt:sale.createdAt}]};
  const groups=staffSalesReports([prepaid],period,"all",staff),service=groups[0].rows[0],product=groups[3].rows[0];
  assert.equal(service.name,"Mari");assert.equal(service.customers,1);assert.equal(service.services,2);assert.equal(service.amount,200);assert.equal(service.discount,38);assert.equal(service.net,162);assert.equal(service.tax,8.1);
  assert.equal(product.name,"Chandu");assert.equal(product.net,108);assert.equal(product.tax,19.44);assert.equal(service.net+product.net,270);assert.equal(service.tax+product.tax,27.54);
  assert.equal(service.gross,Math.round((service.net+service.tax-service.prepaid)*100)/100);assert.equal(service.average,service.gross);
  assert.ok(service.prepaid+product.prepaid<100,"Tips and charge prepaid shares do not become staff revenue");
  const selected=staffSalesReports([prepaid],period,"1",staff);assert.equal(selected[0].rows.length,0);assert.equal(selected[3].rows[0].name,"Chandu","Legacy invoice staff resolves to the current staff ID");
  assert.equal(staffSalesReports([sale],{from:"2026-12-02",to:"2026-12-02"},"all",staff).flatMap(group=>group.rows).length,0);
});

test("Staff reports preserve original invoice contents, exclude credits and keep archived/unassigned staff",()=>{
  const original=JSON.stringify(sale);
  const record={...sale,staff:"—",lines:sale.lines.map(line=>({...line,staffId:undefined,staffName:undefined}))};
  const result=staffSalesReports([record,{...sale,id:"credit",lines:[{...sale.lines[0],category:"Gift Card",giftCard:{} as never}]}],period);
  assert.equal(result[0].rows[0].name,"Unassigned");assert.equal(result[0].rows[0].services,2);assert.equal(JSON.stringify(sale),original);
  const tiny={...sale,lines:[1,2,3].map(id=>({...sale.lines[0],id:`service-${id}`,price:.01,original:.01,quantity:1,unitPrice:undefined,lineDiscount:undefined,lineDiscountUnit:undefined})),subtotal:.03,discount:.01,tax:.01,tips:0,charges:0,total:.03,payments:[]};
  const row=staffSalesReports([tiny],period)[0].rows[0];assert.equal(row.amount,.03);assert.equal(row.discount,.01);assert.equal(row.net,.02);assert.equal(row.tax,.01);
});

test("Consumption report uses historical snapshots, period quantities and all-time stock without counting retail sales as consumption",()=>{
  const products:InventoryItem[]=[{id:1,name:"Serum",category:"Hair care",price:120,stock:"20"}];
  const older={...sale,id:"older",createdAt:"2026-11-30T06:00:00Z"},rows=productConsumptionReports([sale,older],products,period);
  assert.equal(rows.length,1);assert.equal(rows[0].consumed,1);assert.equal(rows[0].stock,16);assert.equal(rows[0].history[0].quantity,1);
  assert.equal(productConsumptionReports([sale],products,period,"other").length,0);assert.equal(productConsumptionReports([{...sale,lines:[sale.lines[1]]}],products,period).length,0);
  assert.equal(productConsumptionReports([sale],[],period)[0].name,"Archived product #1");assert.equal(productConsumptionReports([sale],[{...products[0],stock:"Unlimited"}],period)[0].stock,Infinity);
});

test("Cash receipts use payment dates and do not fabricate opening/closing balances or denominations",()=>{
  const settled=applyTransactionPayment(sale,{method:"Cash",paid:212.54},new Date("2026-12-02T06:00:00Z"));
  const first=cashReceiptReports([settled],period);assert.equal(first.length,1);assert.equal(first[0].amount,100);assert.equal(first[0].shift,"Receipt");assert.equal(first[0].denominations,"Not recorded");
  const second=cashReceiptReports([settled],{from:"2026-12-02",to:"2026-12-02"});assert.equal(second[0].amount,212.54);assert.equal(cashReceiptReports([{...sale,payments:[{method:"Prepaid",amount:100,recordedAt:sale.createdAt}]}],period).length,0);
});

test("Appointment report combines dates, stable client ID, gender, mobile and displayed staff search",()=>{
  const appointments:Appointment[]=[{id:1,date:"2026-12-01",time:"09:00",staffId:"2",client:"Previous name",clientId:1,service:"Haircut",duration:30,status:"Booked"}];
  assert.equal(appointmentReportRows(appointments,[client],staff,period,"Mari","Female").length,1);
  assert.equal(appointmentReportRows(appointments,[client],staff,period,"9876543210","Female").length,1);
  assert.equal(appointmentReportRows(appointments,[client],staff,period,"","Male").length,0);
  assert.equal(appointmentReportRows(appointments,[client],staff,{from:"2026-12-02",to:"2026-12-02"},"","All").length,0);
});
