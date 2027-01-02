import assert from "node:assert/strict";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { prisma } from "../lib/prisma";
import { createSession, sessionCookie } from "../services/session";
import { createTransaction, applyTransactionPayment, type Transaction } from "../lib/transactions";
import { processInvoiceReceipt as processSavedInvoiceReceipt } from "../services/invoice-receipts";
import { POST as webhook } from "../app/api/whatsapp/webhook/route";
import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { receiptLink } from "../services/invoice-receipts";
import type { ReceiptDocument } from "../lib/invoice-receipts";

async function processInvoiceReceipt(id:string,businessId:string,allowFailed:boolean,transport:typeof fetch) {
  return processSavedInvoiceReceipt(id,businessId,allowFailed,async(url,options)=>{
    if(!options?.method||options.method==='GET'){
      assert.match(String(url),/^https:\/\/graph\.facebook\.com\/v27\.0\/67890\/message_templates\?/);
      return Response.json({data:[{name:'invoice_receipt',language:'en',status:'APPROVED',category:'UTILITY',components:[{type:'BODY',text:'Hi {{1}}, invoice {{3}} from {{2}} is ready: {{4}}. Thank you.'}]}]});
    }
    return transport(url,options);
  });
}

async function main(){
  const target=new URL(process.env.DATABASE_URL||"http://unconfigured"),origin=process.env.NEXTAUTH_URL||"http://localhost:3000";
  assert.ok(["localhost","127.0.0.1"].includes(target.hostname)&&target.port==="5433"&&target.pathname==="/arixa_salon_local");assert.ok(["localhost","127.0.0.1"].includes(new URL(origin).hostname));
  const businessIds:string[]=[],userIds:string[]=[],savedEnv={...process.env};
  const http=(path:string,cookie="",method="GET",body?:unknown,foreign=false)=>fetch(origin+path,{method,headers:{Cookie:cookie,Origin:foreign?"https://untrusted.example":origin,"Content-Type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)})});
  async function fixture(){const tag="qa-receipts-"+randomUUID(),business=await prisma.business.create({data:{name:"Receipt QA Salon",slug:tag}});businessIds.push(business.id);const user=await prisma.user.create({data:{name:"Receipt QA",email:tag+"@example.invalid",passwordHash:randomBytes(32).toString("hex"),memberships:{create:{businessId:business.id,role:"OWNER",permittedLocationIds:[]}}}});userIds.push(user.id);const session=await createSession(user.id,business.id);return {businessId:business.id,cookie:sessionCookie+"="+session.token};}
  try {
    const first=await fixture(),other=await fixture();
    const initial=await http('/api/workspace',first.cookie);assert.equal(initial.status,200);let snapshot=await initial.json();
    snapshot.data['arixa-data:clients']=[{id:1,name:'Receipt QA Client',phone:'9876543210',segment:'active',lastVisit:'Never'},{id:2,name:'Repeat QA Client',phone:'9876543211',segment:'active',lastVisit:'Never'}];
    snapshot.data['arixa-data:services']=[{id:1,name:'Receipt QA Service',price:248,category:'Hair',duration:30}];
    snapshot.data['arixa-data:notificationSettings']=[{id:'client:WhatsApp:invoice',kind:'preference',group:'client',channel:'WhatsApp',topic:'invoice',enabled:true}];
    let saves=0;
    const save=async()=>{saves++;const response=await http('/api/workspace',first.cookie,'PUT',snapshot);assert.equal(response.status,200,`QA save ${saves}: ${await response.text().then(text=>response.ok?'Saved':text)}`);snapshot=await (await http('/api/workspace',first.cookie)).json();};
    await save();
    const sale=(id:string,consent=true,paid=248)=>createTransaction({idempotencyKey:id,route:'/catalogue/services',checkoutType:'service',customer:{name:'Receipt QA Client',phone:'9876543210'},lines:[{id:'service-1',name:'Receipt QA Service',category:'Service',duration:'30 mins',price:248,original:248,quantity:1}],discount:0,tips:0,charges:0,note:'Internal cashier note — never expose',subtotal:248,tax:0,total:248,method:'Cash',paid,...(consent?{whatsappReceiptConsent:true}:{})},snapshot.data['arixa-checkout-transactions'].length+1);
    const add=async(record:Transaction)=>{snapshot.data['arixa-checkout-transactions'].unshift(record);await save();};
    for(const customer of [null,{name:'Unsaved client',phone:'9876543212'}]){
      const invalid=structuredClone(snapshot);invalid.data['arixa-checkout-transactions'].push({...sale(randomUUID()),customer});
      const blocked=await http('/api/workspace',first.cookie,'PUT',invalid);assert.equal(blocked.status,422);assert.match((await blocked.json()).error,/client/);
      assert.equal((await (await http('/api/workspace',first.cookie)).json()).revision,snapshot.revision,'Rejected clientless payment writes nothing');
    }
    assert.equal((await http('/api/sales/checkout',first.cookie,'POST',{locationId:'c123456789012345678901234',items:[{serviceId:'c223456789012345678901234',quantity:1}],payments:[{method:'CASH',amount:100,idempotencyKey:randomUUID()}]})).status,422,'Alternate checkout API also requires a customer');
    console.log('PASS: direct snapshot payments without a client or with an unsaved client are rejected without a revision change; alternate checkout API rejects a missing customer.');
    const noConsent=sale(randomUUID(),false);await add(noConsent);assert.equal(await prisma.invoiceReceipt.count({where:{businessId:first.businessId}}),0,'No consent means no receipt or message');
    const privatePath='/api/invoices/pdf?transactionId='+encodeURIComponent(noConsent.id);
    assert.equal((await http(privatePath)).status,401,'Staff download requires login');
    assert.equal((await http(privatePath,other.cookie)).status,404,'Cannot download another tenant invoice');
    assert.equal((await http(privatePath,first.cookie)).headers.get('content-type'),'application/pdf','Paid invoice downloads even without WhatsApp permission');
    const preview=await (await http(privatePath+'&format=json',first.cookie)).json();assert.equal(preview.document.total,248);assert.equal(preview.document.customerPhone,'+91 9876543210');assert.ok(!JSON.stringify(preview.document).includes('Internal cashier note'));
    assert.equal(await prisma.invoiceReceipt.count({where:{businessId:first.businessId}}),0,'Preview/download never grants consent or queues a message');
    const partial=sale(randomUUID(),true,100);await add(partial);assert.equal(await prisma.invoiceReceipt.count({where:{businessId:first.businessId}}),0,'Partial payments do not queue a paid bill');
    assert.equal((await http('/api/invoices/pdf?transactionId='+partial.id,first.cookie)).status,409,'Partial bill is not labelled Paid');
    const final=applyTransactionPayment(partial,{method:'Cash',paid:148});snapshot.data['arixa-checkout-transactions']=snapshot.data['arixa-checkout-transactions'].map((row:Transaction)=>row.id===final.id?final:row);await save();
    let receipt=await prisma.invoiceReceipt.findUniqueOrThrow({where:{businessId_transactionId:{businessId:first.businessId,transactionId:final.id}}});
    assert.equal(receipt.status,'BLOCKED','The real server cannot send from this unconfigured QA business');assert.equal(receipt.attempts,0);
    const document=receipt.document as Record<string,unknown>;assert.equal(document.total,248);assert.equal(document.paid,248);assert.ok(!('note' in document));
    await save();assert.equal(await prisma.invoiceReceipt.count({where:{businessId:first.businessId}}),1,'Repeated saves cannot queue the receipt twice');
    assert.equal((await http('/api/invoice-receipts?transactionId='+final.id)).status,401);
    const statusResponse=await http('/api/invoice-receipts?transactionId='+final.id,first.cookie);assert.equal(statusResponse.status,200);assert.equal(statusResponse.headers.get('cache-control'),'no-store');
    const status=await statusResponse.json();assert.ok(status.receipt.url,'Configured AUTH_SECRET can sign the PDF link');
    const downloadPath=new URL(status.receipt.url).pathname;
    const pdf=await http(downloadPath);assert.equal(pdf.status,200);assert.equal(pdf.headers.get('content-type'),'application/pdf');assert.match(pdf.headers.get('content-disposition')!,/^attachment; filename=".*\.pdf"$/);assert.equal(pdf.headers.get('referrer-policy'),'no-referrer');const bytes=Buffer.from(await pdf.arrayBuffer());assert.equal(bytes.subarray(0,5).toString(),'%PDF-');assert.ok(bytes.toString('latin1').includes('Roboto'));
    const ownerPreview=await (await http('/api/invoices/pdf?transactionId='+final.id+'&format=json',first.cookie)).json();assert.deepEqual(ownerPreview.document,receipt.document,'Owner preview and customer PDF use the same frozen document');
    const historical={...(receipt.document as object),customerPhone:'+91 98••••3210'};
    await prisma.invoiceReceipt.update({where:{id:receipt.id},data:{document:historical}});
    const historicalPreview=await (await http('/api/invoices/pdf?transactionId='+final.id+'&format=json',first.cookie)).json();
    assert.equal(historicalPreview.document.customerPhone,'+91 9876543210','Older receipts display their original full phone');
    const historicalPdf=await http(downloadPath);assert.equal(historicalPdf.status,200);
    const historicalBytes=Buffer.from(await historicalPdf.arrayBuffer());
    assert.deepEqual((await prisma.invoiceReceipt.findUniqueOrThrow({where:{id:receipt.id}})).document,historical,'Downloading never rewrites the saved document');
    await prisma.invoiceReceipt.update({where:{id:receipt.id},data:{document:receipt.document!}});
    const artifacts=await mkdtemp(path.join(os.tmpdir(),'arixa-invoice-template-'));await writeFile(path.join(artifacts,'paid.pdf'),bytes);await writeFile(path.join(artifacts,'historical.pdf'),historicalBytes);
    // Synthetic reference/long/legacy fixtures exercise the real signed PDF endpoint.
    const reference:ReceiptDocument={business:{name:'SALON Aniq TATTOOS',address:'Krishna College Road, Opp. Alliance Hotel Management\nCollege, Maddilapalem, Visakhapatnam',phone:'7733884221',email:'aniqstudiovizag@gmail.com'},invoice:'VINV11395/2026',createdAt:'2026-11-07T07:01:00Z',customer:'Sample Customer',customerPhone:'+91 90••••7678',paymentMethod:'Digital (UPI)',paidAt:'2026-11-07T07:01:00Z',lines:[{name:'Hair Cut',staff:'Kasib',quantity:1,price:199,amount:199},{name:'Shaving / Trimming',staff:'Kasib',quantity:1,price:99,amount:99}],subtotal:298,discount:0,tax:0,tips:0,charges:0,roundOff:0,total:298,paid:298,outstanding:0,gstNumber:'',footer:[]};
    for(const [name,doc] of [['reference',{...reference,business:{...reference.business,headerArtwork:'aniq'}}],['long',{...reference,business:{...reference.business,headerArtwork:'aniq'},lines:Array.from({length:65},(_,i)=>({...reference.lines[0],name:`Service ${i+1}: Hair treatment with conditioner`}))}],['legacy',{...reference,customerPhone:undefined,paymentMethod:undefined,paidAt:undefined,lines:reference.lines.map(({staff,...line})=>{void staff;return line;})}]] as const){
      const testReceipt=await prisma.invoiceReceipt.create({data:{businessId:first.businessId,transactionId:randomUUID(),invoiceNumber:reference.invoice,customerPhone:'919876543210',document:JSON.parse(JSON.stringify(doc)),status:'CANCELLED',expiresAt:new Date(Date.now()+60000)}});
      const link=await receiptLink(testReceipt),response=await http(new URL(link).pathname);assert.equal(response.status,200,name+' template renders');const rendered=Buffer.from(await response.arrayBuffer());assert.ok(rendered.length>10_000);
      if(name==='long')assert.ok((rendered.toString('latin1').match(/\/Type \/Page\b/g)??[]).length>1,'Long bill paginates');
      if(name!=='legacy')assert.ok(rendered.toString('latin1').includes('/Subtype /Image'),'The supplied header is embedded in the PDF, not just an empty image box');
      await writeFile(path.join(artifacts,name+'.pdf'),rendered);await prisma.invoiceReceipt.delete({where:{id:testReceipt.id}});
    }
    console.log('PDF template artifacts: '+artifacts);
    assert.equal((await http(downloadPath+'x')).status,404);
    await prisma.invoiceReceipt.update({where:{id:receipt.id},data:{revokedAt:new Date()}});assert.equal((await http(downloadPath)).status,404);await prisma.invoiceReceipt.update({where:{id:receipt.id},data:{revokedAt:null}});
    await prisma.invoiceReceipt.update({where:{id:receipt.id},data:{expiresAt:new Date(Date.now()-1000)}});assert.equal((await http(downloadPath)).status,404);await prisma.invoiceReceipt.update({where:{id:receipt.id},data:{expiresAt:receipt.expiresAt}});
    const otherStatus=await (await http('/api/invoice-receipts?transactionId='+final.id,other.cookie)).json();assert.equal(otherStatus.receipt,null);
    assert.equal((await http('/api/invoice-receipts',other.cookie,'POST',{id:receipt.id})).status,404);
    assert.equal((await http('/api/invoice-receipts',first.cookie,'POST',{id:receipt.id},true)).status,403);
    console.log('PASS: full-settlement-only receipt creation, explicit consent, saved invoice values, idempotent queue, tenant/auth/CSRF checks, anonymous PDF download and revoked/invalid-link rejection.');

    const automaticSale=()=>({...sale(randomUUID(),false),customer:{name:'Repeat QA Client',phone:'9876543211'}});
    snapshot.data['arixa-data:clients'][1].invoiceWhatsAppNotification=true;await save();
    const automatic=automaticSale();await add(automatic);
    const autoReceipt=await prisma.invoiceReceipt.findUniqueOrThrow({where:{businessId_transactionId:{businessId:first.businessId,transactionId:automatic.id}}});
    assert.equal(autoReceipt.customerPhone,'919876543211');assert.equal(autoReceipt.status,'BLOCKED');
    const nextVisit=automaticSale();await add(nextVisit);
    assert.equal(await prisma.invoiceReceipt.count({where:{businessId:first.businessId}}),3,'Each opted-in customer visit automatically queues its own bill');
    await save();assert.equal(await prisma.invoiceReceipt.count({where:{businessId:first.businessId}}),3,'Unrelated saves never duplicate bills');
    await add({...automaticSale(),whatsappReceiptConsent:false});assert.equal(await prisma.invoiceReceipt.count({where:{businessId:first.businessId}}),3,'Explicit bill opt-out wins');
    snapshot.data['arixa-data:clients'][1].invoiceWhatsAppNotification=false;await save();
    assert.equal((await prisma.invoiceReceipt.findUniqueOrThrow({where:{id:autoReceipt.id}})).status,'CANCELLED','Withdrawal cancels pending bills in the same save');
    assert.equal((await prisma.invoiceReceipt.findUniqueOrThrow({where:{id:receipt.id}})).status,'BLOCKED','Another customer’s permission and queued bill remain untouched');
    await add(automaticSale());assert.equal(await prisma.invoiceReceipt.count({where:{businessId:first.businessId}}),3,'Customer opt-out stops later bills');

    // These environment values affect ONLY this test process. The running app
    // remains unconfigured for QA. Every Meta send below uses a fake transport.
    Object.assign(process.env,{WHATSAPP_WORKSPACE_BUSINESS_ID:first.businessId,WHATSAPP_ACCESS_TOKEN:'test-only-no-network',WHATSAPP_PHONE_NUMBER_ID:'12345',WHATSAPP_BUSINESS_ACCOUNT_ID:'67890',WHATSAPP_API_VERSION:'v27.0',WHATSAPP_INVOICE_TEMPLATE:'invoice_receipt',WHATSAPP_INVOICE_LANGUAGE:'en',WHATSAPP_INVOICE_FORMAT:'link',INVOICE_PUBLIC_URL:'https://receipts.example.com',WHATSAPP_APP_SECRET:randomBytes(32).toString('hex')});
    let withdrawnSends=0;await processInvoiceReceipt(autoReceipt.id,first.businessId,false,async()=>{withdrawnSends++;return Response.json({messages:[{id:'wamid.should-not-send'}]});});assert.equal(withdrawnSends,0,'Queued bills recheck permission before submitting');
    assert.match((await prisma.invoiceReceipt.findUniqueOrThrow({where:{id:autoReceipt.id}})).error!,/permission was withdrawn/);
    snapshot.data['arixa-data:clients'][1].invoiceWhatsAppNotification=true;await save();
    await processInvoiceReceipt(autoReceipt.id,first.businessId,true,async()=>{withdrawnSends++;return Response.json({messages:[{id:'wamid.should-not-replay'}]});});assert.equal(withdrawnSends,0,'Restoring permission never replays cancelled old bills');
    assert.equal((await http('/api/invoice-receipts',first.cookie,'POST',{id:autoReceipt.id})).status,409);
    const restored=automaticSale();await add(restored);const restoredReceipt=await prisma.invoiceReceipt.findUniqueOrThrow({where:{businessId_transactionId:{businessId:first.businessId,transactionId:restored.id}}});
    await processInvoiceReceipt(restoredReceipt.id,first.businessId,false,async(_url,options)=>{const body=JSON.parse(String(options!.body));assert.equal(body.to,'919876543211');assert.equal(body.template.components[0].parameters[2].text,restored.invoice);return Response.json({messages:[{id:'wamid.automatic-'+randomUUID()}]});});
    assert.equal((await prisma.invoiceReceipt.findUniqueOrThrow({where:{id:restoredReceipt.id}})).status,'ACCEPTED');
    console.log('PASS: remembered customer opt-in queues every paid visit; explicit opt-out and withdrawal cancel queued sends; restored permission applies to new bills without replaying cancelled ones.');
    let sends=0;const messageId='wamid.'+randomUUID();
    const accepted:typeof fetch=async(_url,options)=>{sends++;const body=JSON.parse(String(options!.body));assert.equal(body.to,'919876543210');assert.equal(body.template.components[0].parameters[2].text,final.invoice);assert.match(body.template.components[0].parameters[3].text,/^https:\/\/receipts\.example\.com\/api\/invoice-receipts\/download\//);return Response.json({messages:[{id:messageId}]});};
    await Promise.all([processInvoiceReceipt(receipt.id,first.businessId,false,accepted),processInvoiceReceipt(receipt.id,first.businessId,false,accepted)]);assert.equal(sends,1);
    receipt=await prisma.invoiceReceipt.findUniqueOrThrow({where:{id:receipt.id}});assert.equal(receipt.status,'ACCEPTED');assert.equal(receipt.attempts,1);
    const event=async(id:string,attempt:number,state:string,waId:string,valid=true)=>{const raw=JSON.stringify({object:'whatsapp_business_account',entry:[{changes:[{value:{metadata:{phone_number_id:'12345'},statuses:[{id:waId,status:state,biz_opaque_callback_data:`${id}:${attempt}`}]}}]}]});return webhook(new NextRequest(origin+'/api/whatsapp/webhook',{method:'POST',headers:{'Content-Type':'application/json','x-hub-signature-256':valid?'sha256='+createHmac('sha256',process.env.WHATSAPP_APP_SECRET!).update(raw).digest('hex'):'invalid'},body:raw}));};
    assert.equal((await event(receipt.id,1,'read',messageId,false)).status,403);
    for(const state of ['delivered','read','sent'])assert.equal((await event(receipt.id,1,state,messageId)).status,200);
    assert.equal((await prisma.invoiceReceipt.findUniqueOrThrow({where:{id:receipt.id}})).status,'READ','Delayed sent events cannot regress read status');
    console.log('PASS: concurrent send claims submit one WhatsApp template; only signed, account-bound status webhooks can mark delivered/read.');

    const uncertain=sale(randomUUID());await add(uncertain);const unknown=await prisma.invoiceReceipt.findUniqueOrThrow({where:{businessId_transactionId:{businessId:first.businessId,transactionId:uncertain.id}}});let unknownSends=0;
    const timeout:typeof fetch=async()=>{unknownSends++;throw new Error('Simulated lost response');};
    await processInvoiceReceipt(unknown.id,first.businessId,false,timeout);await processInvoiceReceipt(unknown.id,first.businessId,true,timeout);assert.equal(unknownSends,1);assert.equal((await prisma.invoiceReceipt.findUniqueOrThrow({where:{id:unknown.id}})).status,'UNKNOWN');
    assert.equal((await event(unknown.id,1,'delivered','wamid.'+randomUUID())).status,200);assert.equal((await prisma.invoiceReceipt.findUniqueOrThrow({where:{id:unknown.id}})).status,'DELIVERED','Verified tracking can reconcile a lost API response');
    const early=sale(randomUUID());await add(early);const earlyReceipt=await prisma.invoiceReceipt.findUniqueOrThrow({where:{businessId_transactionId:{businessId:first.businessId,transactionId:early.id}}});const earlyId='wamid.'+randomUUID();
    await processInvoiceReceipt(earlyReceipt.id,first.businessId,false,async()=>{assert.equal((await event(earlyReceipt.id,1,'read',earlyId)).status,200);return Response.json({messages:[{id:earlyId}]});});assert.equal((await prisma.invoiceReceipt.findUniqueOrThrow({where:{id:earlyReceipt.id}})).status,'READ','An early webhook is not overwritten by later API acceptance');
    console.log('PASS: lost responses remain unconfirmed without duplicate sends; signed delivery reconciles them; early and out-of-order callbacks preserve delivery truth. No real WhatsApp messages were sent.');
  } finally {
    for(const key of Object.keys(process.env))if(!(key in savedEnv))delete process.env[key];Object.assign(process.env,savedEnv);
    await prisma.auditLog.deleteMany({where:{businessId:{in:businessIds}}});await prisma.business.deleteMany({where:{id:{in:businessIds}}});await prisma.user.deleteMany({where:{id:{in:userIds}}});
  }
}
main().catch(error=>{console.error(error instanceof Error?error.message:'Receipt verification failed.');process.exitCode=1;}).finally(()=>prisma.$disconnect());
