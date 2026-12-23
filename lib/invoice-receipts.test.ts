import assert from "node:assert/strict";
import { test } from "node:test";
import { randomBytes } from "node:crypto";
import { applyTransactionPayment, createTransaction } from "./transactions";
import { completedReceiptTransactions, invoiceWhatsAppEnabled, receiptDocument, receiptPhone } from "./invoice-receipts";
import { receiptToken, verifyReceiptToken } from "./invoice-receipt-token";
import { invoiceWhatsAppConfig, submitWhatsAppInvoice } from "../services/whatsapp-invoice";
import { validateSnapshot } from "./workspace-snapshot";

const sale=()=>createTransaction({idempotencyKey:"receipt-test",route:"/catalogue/services",checkoutType:"service",customer:{name:"Receipt QA",phone:"9876543210"},lines:[{id:"service-1",name:"Haircut",category:"Service",duration:"30 mins",quantity:1,price:248,original:248}],discount:0,tips:0,charges:0,note:"Internal note must not reach the receipt",subtotal:248,tax:0,total:248,method:"Cash",paid:100,whatsappReceiptConsent:true},1,new Date("2026-12-20T09:00:00Z"));
const document=()=>receiptDocument(applyTransactionPayment(sale(),{method:"Cash",paid:148}),{},"Receipt Salon");
const env={WHATSAPP_WORKSPACE_BUSINESS_ID:"qa-business",WHATSAPP_ACCESS_TOKEN:"test-only-token",WHATSAPP_PHONE_NUMBER_ID:"12345",WHATSAPP_API_VERSION:"v27.0",WHATSAPP_INVOICE_TEMPLATE:"invoice_receipt",WHATSAPP_INVOICE_LANGUAGE:"en",INVOICE_PUBLIC_URL:"https://receipts.example.com"};

test("receipt phone formatting normalizes Indian numbers and rejects non-phone input",()=>{
  assert.equal(receiptPhone("98765 43210"),"919876543210");assert.equal(receiptPhone("+91 (98765) 43210"),"919876543210");assert.equal(receiptPhone("+44 7700 900123"),"447700900123");
  for(const phone of ["", "abc9876543210", "0000000000", "1234567890", "9", "+1234567890123456"])assert.equal(receiptPhone(phone),null);
});
test("only the transition to full payment with receipt consent and a customer queues a receipt",()=>{
  const partial=sale(),paid=applyTransactionPayment(partial,{method:"Cash",paid:148});
  const before={"arixa-checkout-transactions":[partial]},after={"arixa-checkout-transactions":[paid]};
  assert.equal(completedReceiptTransactions(before,{}).length,0);assert.deepEqual(completedReceiptTransactions(after,before),[paid]);assert.equal(completedReceiptTransactions(after,after).length,0);
  assert.equal(completedReceiptTransactions({"arixa-checkout-transactions":[{...paid,whatsappReceiptConsent:false}]},{}).length,0);
  assert.equal(completedReceiptTransactions({"arixa-checkout-transactions":[{...paid,customer:null}]},{}).length,0);
  assert.equal(applyTransactionPayment({...partial,whatsappReceiptConsent:undefined},{method:"Cash",paid:148,whatsappReceiptConsent:true}).whatsappReceiptConsent,true);
});
test("saved invoice permission automatically queues each new paid bill for only that customer's number",()=>{
  const paid={...applyTransactionPayment(sale(),{method:"Cash",paid:148}),whatsappReceiptConsent:undefined};
  const client={id:1,name:"Receipt QA",phone:"+91 98765 43210",segment:"active",lastVisit:"Never",invoiceWhatsAppNotification:true};
  const data={"arixa-data:clients":[client],"arixa-checkout-transactions":[paid]};
  assert.deepEqual(completedReceiptTransactions(data,{}),[paid]);
  assert.equal(completedReceiptTransactions(data,data).length,0,"No duplicate or historical sends");
  assert.equal(completedReceiptTransactions({...data,"arixa-checkout-transactions":[{...paid,customer:{name:"Other",phone:"9876543211"}}]},{}).length,0);
  assert.equal(completedReceiptTransactions({...data,"arixa-data:clients":[{...client,invoiceWhatsAppNotification:undefined,marketingWhatsAppNotification:true,appointmentWhatsAppNotification:true}]},{}).length,0,"Other consent is never invoice permission");
  assert.equal(completedReceiptTransactions({...data,"arixa-checkout-transactions":[{...paid,whatsappReceiptConsent:false}]},{}).length,0,"Explicit invoice opt-out is respected");
  assert.equal(completedReceiptTransactions({...data,"arixa-data:clients":[{...client,invoiceWhatsAppNotification:false}],"arixa-checkout-transactions":[{...paid,whatsappReceiptConsent:true}]},{}).length,0,"Withdrawal overrides earlier invoice permission");
});
test("a customer may withdraw bill permission on settlement without changing earlier payment history",()=>{
  const partial=sale(),paid=applyTransactionPayment(partial,{method:"Cash",paid:148,whatsappReceiptConsent:false});
  assert.equal(paid.whatsappReceiptConsent,false);assert.deepEqual(paid.payments[0],partial.payments[0]);
  assert.doesNotThrow(()=>validateSnapshot({"arixa-checkout-transactions":[paid]},{"arixa-checkout-transactions":[partial]},false));
  assert.throws(()=>validateSnapshot({"arixa-checkout-transactions":[{...paid,whatsappReceiptConsent:true}]},{"arixa-checkout-transactions":[paid]},false),/new payment/);
  assert.equal(completedReceiptTransactions({"arixa-checkout-transactions":[paid]},{"arixa-checkout-transactions":[partial]}).length,0);
});
test("receipt contents use the invoice values and exclude internal notes, staff and private client records",()=>{
  const receipt=document();assert.equal(receipt.total,248);assert.equal(receipt.paid,248);assert.equal(receipt.outstanding,0);assert.equal(receipt.lines[0].amount,248);
  assert.ok(!("note" in receipt));assert.ok(!("staff" in receipt));assert.ok(!("phone" in receipt));
  assert.equal(invoiceWhatsAppEnabled({}),false);assert.equal(invoiceWhatsAppEnabled({"arixa-data:notificationSettings":[{id:"client:WhatsApp:invoice",enabled:true}]}),true);
});
test("settlement ignores JSONB object-key ordering but still protects invoice contents and payment history",()=>{
  const reorder=(value:unknown):unknown=>Array.isArray(value)?value.map(reorder):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).reverse().map(([key,item])=>[key,reorder(item)])):value;
  const partial=sale(),paid=applyTransactionPayment(partial,{method:'Cash',paid:148}),previous={'arixa-checkout-transactions':[reorder(partial)]};
  assert.doesNotThrow(()=>validateSnapshot({'arixa-checkout-transactions':[paid]},previous,false));
  assert.throws(()=>validateSnapshot({'arixa-checkout-transactions':[{...paid,customer:{...paid.customer!,name:'Changed customer'}}]},previous,false),/cannot be changed/);
  assert.throws(()=>validateSnapshot({'arixa-checkout-transactions':[{...paid,payments:paid.payments.map((row,index)=>index===0?{...row,method:'Card'}:row)}]},previous,false),/cannot be changed/);
});
test("signed receipt links enforce purpose, expiration and verification without putting customer details in the payload",async()=>{
  const secret=randomBytes(32).toString("hex"),receipt={id:"c"+randomBytes(12).toString("hex"),expiresAt:new Date(Date.now()+60_000)};
  const token=await receiptToken(receipt,secret);assert.equal(await verifyReceiptToken(token,secret),receipt.id);
  assert.ok(!Buffer.from(token.split('.')[1],'base64url').toString().includes('Receipt QA'));
  await assert.rejects(()=>verifyReceiptToken(token,randomBytes(32).toString('hex')));
  await assert.rejects(()=>verifyReceiptToken(token,secret,new Date(Date.now()+120_000)));
  await assert.rejects(()=>verifyReceiptToken(token+'x',secret));
});
test("WhatsApp configuration is bound to one business and requires a public HTTPS origin",()=>{
  assert.ok(invoiceWhatsAppConfig('other-business',env).error);assert.ok(invoiceWhatsAppConfig('qa-business',{...env,WHATSAPP_ACCESS_TOKEN:''}).error);
  for(const url of ['http://receipts.example.com','https://localhost','https://127.0.0.1','https://192.168.1.1','https://receipts.example.com/path','https://user:pass@receipts.example.com'])assert.ok(invoiceWhatsAppConfig('qa-business',{...env,INVOICE_PUBLIC_URL:url}).error);
  assert.ok(invoiceWhatsAppConfig('qa-business',env).config);
});
test("WhatsApp submits exactly the selected customer's invoice template, not a marketing message",async()=>{
  const config=invoiceWhatsAppConfig('qa-business',env).config!;let calls=0;
  const transport:typeof fetch=async(url,options)=>{calls++;assert.equal(url,'https://graph.facebook.com/v27.0/12345/messages');const body=JSON.parse(String(options!.body));assert.equal(body.to,'919876543210');assert.equal(body.template.name,'invoice_receipt');assert.equal(body.biz_opaque_callback_data,'receipt:1');assert.deepEqual(body.template.components[0].parameters.map((row:{text:string})=>row.text),['Receipt QA','Receipt Salon',document().invoice,'https://receipts.example.com/bill']);return Response.json({messages:[{id:'wamid.test'}]});};
  assert.deepEqual(await submitWhatsAppInvoice(config,'919876543210','https://receipts.example.com/bill',document(),transport,'receipt:1'),{status:'ACCEPTED',messageId:'wamid.test'});assert.equal(calls,1);
});
test("ambiguous send failures are not automatically replayed or reported as delivered",async()=>{
  const config=invoiceWhatsAppConfig('qa-business',env).config!;
  for(const response of [()=>Response.json({}, {status:503}),()=>Response.json({}),()=>{throw new Error('Timeout');}]){
    let calls=0;const transport:typeof fetch=async()=>{calls++;return response();};
    const result=await submitWhatsAppInvoice(config,'919876543210','https://receipts.example.com/bill',document(),transport);assert.equal(result.status,'UNKNOWN');assert.equal(calls,1);
  }
  const rejected=await submitWhatsAppInvoice(config,'919876543210','https://receipts.example.com/bill',document(),async()=>Response.json({error:{code:132000,message:'Private provider detail'}},{status:400}));assert.equal(rejected.status,'FAILED');assert.ok(!rejected.error!.includes('Private provider detail'));
});
