import assert from "node:assert/strict";
import { test } from "node:test";
import { randomBytes } from "node:crypto";
import { applyTransactionPayment, createTransaction } from "./transactions";
import { completedPaidTransactions, completedReceiptTransactions, invoiceWhatsAppEnabled, maskedReceiptPhone, receiptDate, receiptDisplayPhone, receiptDocument, receiptInvoiceScale, receiptLogo, receiptMoney, receiptPaymentLabel, receiptPhone, receiptServiceDisplayName, receiptTotals, receiptWithCustomerPhone } from "./invoice-receipts";
import { receiptToken, verifyReceiptToken } from "./invoice-receipt-token";
import { approvedInvoiceTemplate, invoiceWhatsAppConfig, submitWhatsAppInvoice } from "../services/whatsapp-invoice";
import { validateSnapshot } from "./workspace-snapshot";
import { applyInvoiceBranding } from "../services/invoice-branding";

const sale=()=>createTransaction({idempotencyKey:"receipt-test",route:"/catalogue/services",checkoutType:"service",customer:{name:"Receipt QA",phone:"9876543210"},lines:[{id:"service-1",name:"Haircut",category:"Service",duration:"30 mins",quantity:1,price:248,original:248}],discount:0,tips:0,charges:0,note:"Internal note must not reach the receipt",subtotal:248,tax:0,total:248,method:"Cash",paid:100,whatsappReceiptConsent:true},1,new Date("2026-12-20T09:00:00Z"));
const document=()=>receiptDocument(applyTransactionPayment(sale(),{method:"Cash",paid:148}),{},"Receipt Salon");
const env={WHATSAPP_WORKSPACE_BUSINESS_ID:"qa-business",WHATSAPP_ACCESS_TOKEN:"test-only-token",WHATSAPP_PHONE_NUMBER_ID:"12345",WHATSAPP_API_VERSION:"v27.0",WHATSAPP_INVOICE_TEMPLATE:"invoice_receipt",WHATSAPP_INVOICE_LANGUAGE:"en",INVOICE_PUBLIC_URL:"https://receipts.example.com"};

test("invoice presentation follows the supplied template without changing saved values",()=>{
  const name="Shaving / Trimming";
  assert.equal(receiptServiceDisplayName(name),"Shaving /\nTrimming");
  assert.equal(name,"Shaving / Trimming");
  assert.equal(receiptServiceDisplayName("Cut/Style"),"Cut/Style");
  assert.equal(receiptPaymentLabel("Digital (UPI)"),"Digital Payment");
  assert.equal(receiptPaymentLabel("Cash"),"Cash Payment");
  assert.equal(receiptInvoiceScale("VINV11395/2026"),1);
  assert.ok(receiptInvoiceScale("ARX/20261224/000002")<1);
  assert.equal(receiptInvoiceScale("A".repeat(100)),.6);
});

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
test("receipt contents use invoice values and exclude cashier notes, staff IDs and private client records",()=>{
  const receipt=document();assert.equal(receipt.total,248);assert.equal(receipt.paid,248);assert.equal(receipt.outstanding,0);assert.equal(receipt.lines[0].amount,248);
  assert.ok(!("note" in receipt));assert.ok(!("staff" in receipt));assert.ok(!("phone" in receipt));
  assert.equal(invoiceWhatsAppEnabled({}),false);assert.equal(invoiceWhatsAppEnabled({"arixa-data:notificationSettings":[{id:"client:WhatsApp:invoice",enabled:true}]}),true);
});

test("reference bill uses line staff names, full customer phone and actual settlement time without rewriting the sale",()=>{
  const partial=sale(),at=new Date("2026-12-23T07:01:00Z");
  const paid=applyTransactionPayment({...partial,lines:[{...partial.lines[0],staffId:7,staffName:"Kasib"}]},{method:"UPI",paid:148},at);
  const before=structuredClone(paid),receipt=receiptDocument(paid,{},"Receipt Salon");
  assert.equal(receipt.lines[0].staff,"Kasib");assert.equal(receipt.customerPhone,"+91 9876543210");
  assert.equal(receipt.paidAt,at.toISOString());assert.equal(receipt.paymentMethod,"Cash + Digital (UPI)");
  assert.equal(receiptDate(receipt.paidAt!,true),"23 Dec 2026, 12:31 PM");
  assert.equal(receiptMoney(298),"₹298.00");assert.equal(receiptMoney(25000.5),"₹25,000.50");
  assert.deepEqual(receiptTotals(receipt),[["Subtotal",248],["Discount",0]]);
  assert.deepEqual(paid,before);assert.ok(!JSON.stringify(receipt).includes("Internal note"));
  assert.ok(!JSON.stringify(receipt).includes('"staffId"'));assert.ok(JSON.stringify(receipt).includes("9876543210"));
  assert.deepEqual(completedPaidTransactions({"arixa-checkout-transactions":[{...paid,whatsappReceiptConsent:false}]},{}).map(row=>row.id),[paid.id]);
  assert.equal(completedReceiptTransactions({"arixa-checkout-transactions":[{...paid,whatsappReceiptConsent:false}]},{}).length,0);
});

test("full invoice phone formatting supports old masked receipts without mutating saved data",()=>{
  assert.equal(receiptDisplayPhone("98765 43210"),"+91 9876543210");
  assert.equal(receiptDisplayPhone("+44 7700 900123"),"+447700900123");
  assert.equal(receiptDisplayPhone("invalid"),"");assert.equal(receiptDisplayPhone(),"");
  const frozen={...document(),customerPhone:"+91 98••••3210"},before=structuredClone(frozen);
  const displayed=receiptWithCustomerPhone(frozen,"919876543210");
  assert.equal(displayed.customerPhone,"+91 9876543210");
  assert.deepEqual({...displayed,customerPhone:frozen.customerPhone},frozen);
  assert.deepEqual(frozen,before);
  assert.equal(receiptWithCustomerPhone(frozen,"invalid"),frozen);
  assert.equal(receiptWithCustomerPhone(frozen),frozen);
});

test("invoice logos never resolve remote URLs or local files and totals keep real tax/charges",()=>{
  for(const value of ["https://example.com/logo.png","file:///secret","C:/secret.png","data:image/svg+xml;base64,PHN2Zz4=",undefined])assert.equal(receiptLogo(value),undefined);
  const valid="data:image/png;base64,iVBORw0KGgo=";assert.equal(receiptLogo(valid),valid);
  assert.equal(maskedReceiptPhone("not a phone"),"");assert.ok(!maskedReceiptPhone("+44 7700 900123").includes("447700900123"));
  assert.deepEqual(receiptTotals({...document(),tax:10,tips:5,charges:2,roundOff:-.25}),[["Subtotal",248],["Discount",0],["Tax",10],["Tips",5],["Charges",2],["Round off",-.25]]);
});

test("the supplied invoice header applies only to its bound workspace and never changes financial/customer data",()=>{
  const original=document(),before=structuredClone(original),config={INVOICE_HEADER_WORKSPACE_BUSINESS_ID:"qa-aniq"};
  assert.equal(applyInvoiceBranding(original,"other",config),original);
  assert.equal(applyInvoiceBranding(original,"qa-aniq",{}),original);
  const branded=applyInvoiceBranding(original,"qa-aniq",config);
  assert.equal(branded.business.headerArtwork,"aniq");assert.deepEqual(original,before);
  const {headerArtwork,...identity}=branded.business;void headerArtwork;
  assert.deepEqual({...branded,business:identity},original);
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

test("PDF mode attaches this exact invoice URL and uses three body variables",async()=>{
  const config=invoiceWhatsAppConfig('qa-business',{...env,WHATSAPP_INVOICE_FORMAT:'document'}).config!;
  let calls=0;
  const transport:typeof fetch=async(_url,options)=>{
    calls++;const body=JSON.parse(String(options!.body));
    assert.equal(body.to,'919876543210');assert.equal(body.type,'template');
    assert.deepEqual(body.template.components,[{type:'header',parameters:[{type:'document',document:{link:'https://receipts.example.com/invoice.pdf',filename:document().invoice.replace(/[^a-zA-Z0-9_.-]/g,'-')+'.pdf'}}]},{type:'body',parameters:['Receipt QA','Receipt Salon',document().invoice].map(text=>({type:'text',text}))}]);
    return Response.json({messages:[{id:'wamid.pdf-test'}]});
  };
  assert.deepEqual(await submitWhatsAppInvoice(config,'919876543210','https://receipts.example.com/invoice.pdf',document(),transport),{status:'ACCEPTED',messageId:'wamid.pdf-test'});
  assert.equal(calls,1);
  assert.ok(invoiceWhatsAppConfig('qa-business',{...env,WHATSAPP_INVOICE_FORMAT:'unsupported'}).error);
});

test("a definite Meta rejection exposes only safe diagnostics in status and server logs",async(context)=>{
  const config=invoiceWhatsAppConfig('qa-business',env).config!,logs:unknown[][]=[];
  context.mock.method(console,'warn',(...args:unknown[])=>{logs.push(args);});
  let calls=0;
  const result=await submitWhatsAppInvoice(config,'919876543210','https://receipts.example.com/private-bill',document(),async()=>{
    calls++;return Response.json({error:{code:10,error_subcode:1234567,error_data:{details:'Missing granular permission for Receipt QA 919876543210 https://receipts.example.com/private-bill Bearer '+config.accessToken},fbtrace_id:'AZxySafe_Reference-abc'}},{status:403});
  });
  assert.equal(calls,1);assert.equal(result.status,'FAILED');assert.match(result.error!,/code 10, subcode 1234567, HTTP 403/);
  assert.match(result.error!,/account-specific messaging permission/);assert.match(result.error!,/Meta reference: AZxySafe_Reference-abc/);
  assert.equal(logs.length,1);
  for(const privateValue of [config.accessToken,'Receipt QA','919876543210','https://receipts.example.com/private-bill'])assert.ok(!(JSON.stringify(logs)+result.error).includes(privateValue));
});

test("provider 5xx diagnostics never turn an uncertain send into a definitive failure or retry",async(context)=>{
  const logs:unknown[][]=[];context.mock.method(console,'warn',(...args:unknown[])=>{logs.push(args);});
  let calls=0;
  const result=await submitWhatsAppInvoice(invoiceWhatsAppConfig('qa-business',env).config!,'919876543210','https://receipts.example.com/bill',document(),async()=>{calls++;return Response.json({error:{code:10,message:'Private provider detail'}},{status:503});});
  assert.equal(calls,1);assert.equal(result.status,'UNKNOWN');assert.match(result.error!,/unconfirmed/);assert.equal(logs.length,1);
  assert.ok(!JSON.stringify(logs).includes('Private provider detail'));
});

test("wrong recipient or external/private PDF URL cannot reach the provider",async()=>{
  const config=invoiceWhatsAppConfig('qa-business',env).config!;let calls=0;
  const transport:typeof fetch=async()=>{calls++;return Response.json({messages:[{id:'wamid.invalid'}]});};
  for(const [phone,url] of [['919876543211','https://receipts.example.com/bill'],['9876543210','https://receipts.example.com/bill'],['919876543210','https://other.example.com/bill'],['919876543210','http://localhost/bill']]){
    const result=await submitWhatsAppInvoice(config,phone,url,document(),transport);assert.equal(result.status,'FAILED');
  }
  assert.equal(calls,0);
});

test("invoice approval is a GET-only check of exact UTILITY language, header and parameters",async()=>{
  for(const format of ['link','document'] as const){
    const config=invoiceWhatsAppConfig('qa-business',{...env,WHATSAPP_INVOICE_FORMAT:format}).config!;
    const template={name:config.template,language:config.language,status:'APPROVED',category:'UTILITY',components:[...(format==='document'?[{type:'HEADER',format:'DOCUMENT'}]:[]),{type:'BODY',text:format==='document'?'Hi {{1}}, your paid invoice from {{2}} ({{3}}) is attached. Thank you.':'Hi {{1}}, invoice {{3}} from {{2}} is ready: {{4}}. Thank you.'}]};
    const check=async(value:unknown)=>approvedInvoiceTemplate(config,'67890',async(url,options)=>{
      const target=new URL(String(url));assert.equal(target.pathname,'/v27.0/67890/message_templates');assert.equal(target.searchParams.get('name'),config.template);assert.equal(options?.method,undefined);return Response.json({data:[value]});
    });
    assert.deepEqual(await check(template),{ok:true});
    for(const invalid of [{...template,category:'MARKETING'},{...template,status:'PENDING'},{...template,language:'en_US'},{...template,components:[{type:'BODY',text:'Hi {{1}}'}]},{...template,components:[...template.components,{type:'BUTTONS'}]}])assert.equal((await check(invalid)).ok,false);
    assert.equal((await approvedInvoiceTemplate(config,'',async()=>{throw new Error('Must not call Meta');})).ok,false);
  }
});
