import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { NextRequest } from 'next/server';
import { prisma } from '../lib/prisma';
import { createSession, sessionCookie } from '../services/session';
import { createTransaction } from '../lib/transactions';
import { receiptDocument } from '../lib/invoice-receipts';
import { whatsappBillingHealth, type WhatsAppBillingHealth } from '../services/whatsapp-health';
import { GET as healthGET } from '../app/api/whatsapp/health/route';
import { manualInvoiceSharing } from '../lib/invoice-whatsapp-status';
import { GET as receiptGET } from '../app/api/invoice-receipts/route';

// Disposable QA tenants only; all Meta calls are intercepted, GET-only, and
// no delivery workers are called. Real workspace records must not change.
async function main() {
  const savedEnv={...process.env},originalFetch=globalThis.fetch;
  const before=await prisma.workspaceSnapshot.findMany({select:{businessId:true,revision:true,updatedAt:true},orderBy:{businessId:'asc'}});
  const businesses:string[]=[],users:string[]=[];
  const origin=new URL(process.env.NEXTAUTH_URL||'http://localhost:3000').origin;
  let requests=0,mode='ok';
  const transport:typeof fetch=async(input,options)=>{
    assert.ok(!options?.method||options.method==='GET','Health monitoring must never send or write to Meta');requests++;
    const url=new URL(String(input));assert.equal(url.origin,'https://graph.facebook.com');
    if(mode==='network')throw new Error('Synthetic connection failure');
    if(mode==='token')return Response.json({error:{code:190,message:'PRIVATE_PROVIDER_DETAIL_MUST_NOT_LEAK'}},{status:401});
    if(url.pathname.endsWith('/message_templates'))return Response.json({data:[{name:'aniq_bill_receipt',language:'en',category:mode==='marketing'?'MARKETING':'UTILITY',status:'APPROVED',components:[{type:'HEADER',format:'DOCUMENT'},{type:'BODY',text:'Hi {{1}}, invoice {{3}} from {{2}} is attached.'}]}]});
    assert.equal(url.pathname,'/v27.0/12345');
    return Response.json({id:'12345',status:mode==='offline'?'DISCONNECTED':'CONNECTED'});
  };
  globalThis.fetch=transport;
  const request=(pathname:string,cookie='')=>new NextRequest(origin+pathname,{headers:{Cookie:cookie}});
  async function fixture() {
    const tag='qa-whatsapp-alerts-'+randomUUID();
    const business=await prisma.business.create({data:{name:'Isolated WhatsApp alert QA',slug:tag}});businesses.push(business.id);
    const user=await prisma.user.create({data:{name:'QA owner',email:tag+'@example.invalid',passwordHash:'qa-unused-hash',memberships:{create:{businessId:business.id,role:'OWNER',permittedLocationIds:[]}}}});users.push(user.id);
    const session=await createSession(user.id,business.id);
    return {businessId:business.id,cookie:sessionCookie+'='+session.token,userId:user.id};
  }
  try {
    const a=await fixture(),b=await fixture();
    Object.assign(process.env,{WHATSAPP_WORKSPACE_BUSINESS_ID:a.businessId,WHATSAPP_ACCESS_TOKEN:'qa-only-'+randomUUID(),WHATSAPP_PHONE_NUMBER_ID:'12345',WHATSAPP_BUSINESS_ACCOUNT_ID:'67890',WHATSAPP_API_VERSION:'v27.0',WHATSAPP_INVOICE_TEMPLATE:'aniq_bill_receipt',WHATSAPP_INVOICE_LANGUAGE:'en',WHATSAPP_INVOICE_FORMAT:'document',INVOICE_PUBLIC_URL:'https://receipts.example.com',WHATSAPP_APP_SECRET:'qa-only-app-secret',WHATSAPP_WEBHOOK_VERIFY_TOKEN:'qa-only-verify-token',AUTH_SECRET:'qa-only-invoice-link-key-over-thirty-two-bytes'});
    const sale=createTransaction({idempotencyKey:randomUUID(),route:'/catalogue/services',checkoutType:'service',customer:{name:'QA receipt customer',phone:'9876543210'},lines:[{id:'qa-service',name:'QA service',category:'Service',duration:'30 mins',quantity:1,price:600,original:600}],subtotal:600,discount:0,tax:0,tips:0,charges:0,total:600,paid:600,method:'Cash',note:'Private cashier note',whatsappReceiptConsent:true},1);
    const data={'arixa-checkout-transactions':[sale],'arixa-data:notificationSettings':[{id:'client:WhatsApp:invoice',enabled:true}]};
    await prisma.workspaceSnapshot.create({data:{businessId:a.businessId,revision:1,data:JSON.parse(JSON.stringify(data))}});
    await prisma.workspaceSnapshot.create({data:{businessId:b.businessId,data:{}}});
    assert.equal((await healthGET(request('/api/whatsapp/health'))).status,401);
    const response=await healthGET(request('/api/whatsapp/health',a.cookie));assert.equal(response.status,200);
    let health:WhatsAppBillingHealth=await response.json();assert.equal(health.state,'ready');assert.equal(requests,2);
    assert.equal(response.headers.get('Cache-Control'),'private, no-store');
    await healthGET(request('/api/whatsapp/health',a.cookie));assert.equal(requests,2,'Tabs coalesce provider checks for one minute');
    const saved=await prisma.invoiceReceipt.create({data:{businessId:a.businessId,transactionId:sale.id,invoiceNumber:sale.invoice,customerPhone:'919876543210',document:JSON.parse(JSON.stringify(receiptDocument(sale,data,'QA salon'))),status:'FAILED',error:'Synthetic delivery rejection',expiresAt:new Date(Date.now()+3600_000)}});
    health=await whatsappBillingHealth(a.businessId,transport);assert.equal(health.state,'attention');assert.deepEqual(health.issues.map(row=>row.transactionId),[sale.id]);
    const other=await healthGET(request('/api/whatsapp/health',b.cookie));assert.equal((await other.json()).issues.length,0,'Another business cannot see failed invoice identifiers');
    assert.equal((await receiptGET(request('/api/invoice-receipts?transactionId='+sale.id,b.cookie))).status,200);
    assert.equal((await (await receiptGET(request('/api/invoice-receipts?transactionId='+sale.id,b.cookie))).json()).receipt,null);
    const document=receiptDocument(sale,data,'QA salon');
    const manual=manualInvoiceSharing(sale,data,document,saved);assert.equal(manual.sharePhone,'919876543210');assert.equal(manual.manualWhatsAppAllowed,true);
    const changedPhone={...data,'arixa-checkout-transactions':[{...sale,customer:{name:'Edited customer',phone:'9876543211'}}]};
    await prisma.workspaceSnapshot.update({where:{businessId:a.businessId},data:{data:JSON.parse(JSON.stringify(changedPhone))}});
    assert.equal(manualInvoiceSharing(changedPhone['arixa-checkout-transactions'][0],changedPhone,document,saved).sharePhone,'919876543210','Manual sharing uses the invoice-frozen phone, not a subsequently edited record');
    await prisma.workspaceSnapshot.update({where:{businessId:a.businessId},data:{data:JSON.parse(JSON.stringify({...data,'arixa-checkout-transactions':[{...sale,whatsappReceiptConsent:false}]}))}});
    const optedOut=manualInvoiceSharing({...sale,whatsappReceiptConsent:false},data,document,saved);assert.equal(optedOut.manualWhatsAppAllowed,false);assert.equal(optedOut.sharePhone,null);
    await prisma.workspaceSnapshot.update({where:{businessId:a.businessId},data:{data:JSON.parse(JSON.stringify(data))}});
    await prisma.invoiceReceipt.update({where:{id:saved.id},data:{status:'SENDING',claimedAt:new Date(Date.now()-120_000)}});
    health=await whatsappBillingHealth(a.businessId,transport);assert.equal(health.issues[0].status,'UNKNOWN');
    await prisma.invoiceReceipt.update({where:{id:saved.id},data:{status:'DELIVERED'}});
    assert.equal((await whatsappBillingHealth(a.businessId,transport)).state,'ready','Verified delivery clears the issue');
    for(mode of ['token','marketing','offline','network']) {
      process.env.WHATSAPP_ACCESS_TOKEN='qa-only-'+randomUUID();
      health=await whatsappBillingHealth(a.businessId,transport);assert.equal(health.state,'error',mode+' triggers a warning');
      assert.ok(!JSON.stringify(health).includes('PRIVATE_PROVIDER_DETAIL_MUST_NOT_LEAK'));assert.ok(!JSON.stringify(health).includes(process.env.WHATSAPP_ACCESS_TOKEN));
    }
    mode='ok';process.env.WHATSAPP_ACCESS_TOKEN='qa-only-'+randomUUID();assert.equal((await whatsappBillingHealth(a.businessId,transport)).state,'ready','A repaired connection clears the API warning');
    process.env.INVOICE_PUBLIC_URL='';const calls=requests;
    assert.equal((await whatsappBillingHealth(a.businessId,transport)).state,'setup');assert.equal(requests,calls,'Incomplete setup cannot invoke a sending worker or Meta');
    const staff=await prisma.user.create({data:{name:'QA cashier',email:'qa-alert-cashier-'+randomUUID()+'@example.invalid',passwordHash:'qa-unused-hash',memberships:{create:{businessId:a.businessId,role:'BILLING_EXECUTIVE',staffRecordId:1,permittedLocationIds:[]}}}});users.push(staff.id);
    await prisma.workspaceSnapshot.update({where:{businessId:a.businessId},data:{data:JSON.parse(JSON.stringify({...data,'arixa-data:staff':[{id:1,name:'QA cashier',active:true}]}))}});
    const staffSession=await createSession(staff.id,a.businessId,true);
    assert.equal((await healthGET(request('/api/whatsapp/health',sessionCookie+'='+staffSession.token))).status,200,'Cashiers can see delivery warnings without credentials');
    await prisma.businessUser.update({where:{businessId_userId:{businessId:a.businessId,userId:staff.id}},data:{permittedLocationIds:['qa-location']}});
    await prisma.location.create({data:{businessId:a.businessId,name:'Other QA location',code:'QA-OTHER'}});
    assert.equal((await healthGET(request('/api/whatsapp/health',sessionCookie+'='+staffSession.token))).status,403,'Restricted-location staff cannot see unrestricted invoices');
    console.log(JSON.stringify({warningsAndRecovery:true,readOnlyMetaChecks:true,providerChecksCached:true,tenantAndStaffAccessProtected:true,frozenManualRecipient:true,optOutRespected:true,noRealMessagesSent:true}));
  } finally {
    globalThis.fetch=originalFetch;
    for(const businessId of businesses) {
      const own=await prisma.business.findFirst({where:{id:businessId,slug:{startsWith:'qa-whatsapp-alerts-'}}});
      if(!own)continue;
      await prisma.location.deleteMany({where:{businessId,name:'Other QA location',code:'QA-OTHER'}});
      await prisma.business.delete({where:{id:businessId}});
    }
    for(const id of users)await prisma.user.deleteMany({where:{id,email:{endsWith:'@example.invalid'}}});
    for(const key of Object.keys(process.env))if(!(key in savedEnv))delete process.env[key];Object.assign(process.env,savedEnv);
    const after=await prisma.workspaceSnapshot.findMany({select:{businessId:true,revision:true,updatedAt:true},orderBy:{businessId:'asc'}});
    assert.ok(isDeepStrictEqual(before,after),'Real workspace records are unchanged');
    console.log('Temporary WhatsApp-alert fixtures removed; existing workspaces unchanged.');
  }
}
main().catch(error=>{console.error(error instanceof assert.AssertionError?error.message:'WhatsApp alert verification failed; credentials and private responses were not printed.');process.exitCode=1;}).finally(()=>prisma.$disconnect());
