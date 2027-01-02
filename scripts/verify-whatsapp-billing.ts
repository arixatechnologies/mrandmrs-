import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
import {NextRequest} from 'next/server';
import {isDeepStrictEqual} from 'node:util';
import {prisma} from '../lib/prisma';
import {createTransaction} from '../lib/transactions';
import {receiptDocument} from '../lib/invoice-receipts';
import {processInvoiceReceipt,processPendingInvoiceReceipts} from '../services/invoice-receipts';
import {POST as invoiceWebhook} from '../app/api/whatsapp/webhook/route';

// Disposable QA business only. All provider GETs and POSTs are intercepted by
// the injected transport; no real customer messages, owner edits or bills.
async function main(){
  const savedEnv={...process.env};let businessId:string|undefined;
  const existing=await prisma.workspaceSnapshot.findMany({select:{businessId:true,revision:true,updatedAt:true},orderBy:{businessId:'asc'}});
  try{
    const business=await prisma.business.create({data:{name:'WhatsApp Billing QA',slug:'qa-whatsapp-billing-'+randomUUID()}});businessId=business.id;
    Object.assign(process.env,{WHATSAPP_WORKSPACE_BUSINESS_ID:business.id,WHATSAPP_ACCESS_TOKEN:'qa-fake-token-no-network',WHATSAPP_PHONE_NUMBER_ID:'12345',WHATSAPP_BUSINESS_ACCOUNT_ID:'67890',WHATSAPP_API_VERSION:'v27.0',WHATSAPP_INVOICE_TEMPLATE:'aniq_bill_receipt',WHATSAPP_INVOICE_LANGUAGE:'en',WHATSAPP_INVOICE_FORMAT:'document',INVOICE_PUBLIC_URL:'https://receipts.example.com',AUTH_SECRET:'qa-only-secret-for-synthetic-invoice-links-1234567890',WHATSAPP_APP_SECRET:'qa-only-webhook-signing-secret-no-network'});
    const sale=(index:number,consent=true)=>createTransaction({idempotencyKey:randomUUID(),route:'/catalogue/services',checkoutType:'service',customer:{name:'QA customer '+index,phone:'987654321'+index},lines:[{id:'qa-service',name:'QA service',category:'Service',duration:'30 mins',quantity:1,price:600,original:600}],subtotal:600,discount:0,tax:0,tips:0,charges:0,total:600,paid:600,method:'Cash',note:'Private test cashier note',whatsappReceiptConsent:consent},index);
    const fresh=sale(1),old=sale(2),withdrawn=sale(3,false),wrongTemplate=sale(4),deniedSale=sale(5);
    const records=[fresh,old,withdrawn,wrongTemplate,deniedSale];
    const data={'arixa-checkout-transactions':records,'arixa-data:notificationSettings':[{id:'client:WhatsApp:invoice',enabled:true}]};
    await prisma.workspaceSnapshot.create({data:{businessId:business.id,revision:1,data:JSON.parse(JSON.stringify(data))}});
    const receipt=async(record:typeof fresh,status:'PENDING'|'BLOCKED')=>prisma.invoiceReceipt.create({data:{businessId:business.id,transactionId:record.id,invoiceNumber:record.invoice,customerPhone:'91'+record.customer!.phone,document:JSON.parse(JSON.stringify(receiptDocument(record,data,business.name))),status,expiresAt:new Date(Date.now()+60_000)}});
    const freshReceipt=await receipt(fresh,'PENDING'),oldReceipt=await receipt(old,'BLOCKED'),withdrawnReceipt=await receipt(withdrawn,'PENDING');
    let sends=0;
    const transport:typeof fetch=async(url,options)=>{
      const target=new URL(String(url));assert.equal(target.origin,'https://graph.facebook.com');
      if(!options?.method||options.method==='GET'){
        assert.equal(target.pathname,'/v27.0/67890/message_templates');
        return Response.json({data:[{name:'aniq_bill_receipt',language:'en',category:'UTILITY',status:'APPROVED',components:[{type:'HEADER',format:'DOCUMENT'},{type:'BODY',text:'Hi {{1}}, your paid invoice from {{2}} ({{3}}) is attached. Thank you.'}]}]});
      }
      assert.equal(options.method,'POST');assert.equal(target.pathname,'/v27.0/12345/messages');
      const body=JSON.parse(String(options.body));assert.ok(['919876543211','919876543212'].includes(body.to));assert.equal(body.template.components[0].type,'header');
      assert.match(body.template.components[0].parameters[0].document.link,/^https:\/\/receipts\.example\.com\/api\/invoice-receipts\/download\//);
      assert.equal(body.template.components[1].parameters.length,3);assert.ok(!JSON.stringify(body).includes('Private test cashier note'));
      sends++;return Response.json({messages:[{id:'wamid.qa-'+randomUUID()}]});
    };
    await Promise.all([processPendingInvoiceReceipts(business.id,undefined,transport),processPendingInvoiceReceipts(business.id,undefined,transport)]);
    assert.equal(sends,1,'Concurrent recovery workers send a paid invoice only once');
    assert.equal((await prisma.invoiceReceipt.findUniqueOrThrow({where:{id:freshReceipt.id}})).status,'ACCEPTED','Accepted is not delivered');
    assert.equal((await prisma.invoiceReceipt.findUniqueOrThrow({where:{id:oldReceipt.id}})).status,'BLOCKED','Activation never auto-replays old blocked bills');
    assert.equal((await prisma.invoiceReceipt.findUniqueOrThrow({where:{id:withdrawnReceipt.id}})).status,'CANCELLED','Customer opt-out is rechecked before submission');
    await processInvoiceReceipt(oldReceipt.id,business.id,true,transport);assert.equal(sends,2,'Explicit individual retry is still supported');
    const rejected=await receipt(wrongTemplate,'PENDING');
    await processPendingInvoiceReceipts(business.id,[rejected.id],async()=>Response.json({data:[{name:'aniq_bill_receipt',language:'en',status:'APPROVED',category:'MARKETING'}]}));
    const blocked=await prisma.invoiceReceipt.findUniqueOrThrow({where:{id:rejected.id}});assert.equal(blocked.status,'BLOCKED');assert.equal(blocked.attempts,0);
    const denied=await receipt(deniedSale,'PENDING');let deniedSends=0;
    const logs:unknown[][]=[],previousWarn=console.warn;
    console.warn=(...args:unknown[])=>{logs.push(args);};
    try{
      await processInvoiceReceipt(denied.id,business.id,false,async(url,options)=>{
        if(!options?.method||options.method==='GET')return transport(url,options);
        deniedSends++;return Response.json({error:{code:10,error_subcode:1234567,fbtrace_id:'AZxySafe_Reference-abc',error_data:{details:'Missing granular permission for QA customer 5 '+process.env.WHATSAPP_ACCESS_TOKEN}}},{status:403});
      });
      const failure=await prisma.invoiceReceipt.findUniqueOrThrow({where:{id:denied.id}});
      assert.equal(failure.status,'FAILED');assert.equal(failure.attempts,1);assert.equal(deniedSends,1);assert.match(failure.error!,/code 10, subcode 1234567, HTTP 403/);assert.match(failure.error!,/account-specific messaging permission/);
      assert.ok(!failure.error!.includes('QA customer 5'));assert.ok(!JSON.stringify(logs).includes(process.env.WHATSAPP_ACCESS_TOKEN!));
      // Synthetic ACCEPTED receipt: invoke the real signed-webhook handler,
      // without any provider submission or requests to the running salon app.
      const messageId='wamid.qa-webhook-'+randomUUID();
      await prisma.invoiceReceipt.update({where:{id:denied.id},data:{status:'ACCEPTED',providerMessageId:messageId,error:null}});
      const raw=JSON.stringify({object:'whatsapp_business_account',entry:[{changes:[{value:{metadata:{phone_number_id:'12345'},statuses:[{id:messageId,status:'failed',recipient_id:'919876543215',biz_opaque_callback_data:denied.id+':1',errors:[{code:131026,error_data:{details:'Message undeliverable for QA customer 5 '+process.env.WHATSAPP_ACCESS_TOKEN}}]}]}}]}]});
      const webhookRequest=(valid:boolean)=>new NextRequest('https://receipts.example.com/api/whatsapp/webhook',{method:'POST',headers:{'Content-Type':'application/json','x-hub-signature-256':valid?'sha256='+createHmac('sha256',process.env.WHATSAPP_APP_SECRET!).update(raw).digest('hex'):'invalid'},body:raw});
      assert.equal((await invoiceWebhook(webhookRequest(false))).status,403);
      assert.equal((await prisma.invoiceReceipt.findUniqueOrThrow({where:{id:denied.id}})).status,'ACCEPTED');
      assert.equal((await invoiceWebhook(webhookRequest(true))).status,200);
      const deliveredFailure=await prisma.invoiceReceipt.findUniqueOrThrow({where:{id:denied.id}});
      assert.equal(deliveredFailure.status,'FAILED');assert.match(deliveredFailure.error!,/delivery failed \(code 131026\)/);assert.ok(!deliveredFailure.error!.includes('QA customer 5'));
      const count=logs.length;assert.equal((await invoiceWebhook(webhookRequest(true))).status,200);assert.equal(logs.length,count,'Duplicate failure callbacks do not duplicate logs or regress status');
      for(const value of ['QA customer 5','919876543215',process.env.WHATSAPP_ACCESS_TOKEN!,process.env.WHATSAPP_APP_SECRET!])assert.ok(!JSON.stringify(logs).includes(value));
    }finally{console.warn=previousWarn;}
    console.log(JSON.stringify({pdfAttachment:true,correctRecipient:true,concurrentDuplicatesPrevented:true,consentRechecked:true,noHistoricalAutoReplay:true,wrongTemplateBlocked:true,apiFailureDiagnostics:true,signedWebhookFailureDiagnostics:true,privateDataExcludedFromDiagnostics:true,allMetaCallsSimulated:true}));
  }finally{
    if(businessId)await prisma.business.deleteMany({where:{id:businessId,slug:{startsWith:'qa-whatsapp-billing-'}}});
    for(const key of Object.keys(process.env))if(!(key in savedEnv))delete process.env[key];Object.assign(process.env,savedEnv);
    const after=await prisma.workspaceSnapshot.findMany({select:{businessId:true,revision:true,updatedAt:true},orderBy:{businessId:'asc'}});
    assert.ok(isDeepStrictEqual(existing,after),'Existing workspace records must remain unchanged');
    console.log(JSON.stringify({testRecordsRemoved:true,existingWorkspacesUnchanged:true}));
  }
}
main().catch(error=>{console.error(error instanceof assert.AssertionError?error.message:'WhatsApp billing verification failed; no credentials were printed.');process.exitCode=1;}).finally(()=>prisma.$disconnect());
