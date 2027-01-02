import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { GET, POST } from '../app/api/loyalty-stamps/route';
import { createSession, sessionCookie } from '../services/session';
import { createTransaction, type TransactionInput } from '../lib/transactions';

async function main() {
  const businesses:string[]=[],users:string[]=[],origin=new URL(process.env.NEXTAUTH_URL||'http://localhost:3000').origin;
  const request=(path:string,cookie='',body?:unknown,foreign=false)=>new NextRequest(origin+path,{method:body===undefined?'GET':'POST',headers:{Cookie:cookie,Origin:foreign?'https://untrusted.invalid':origin,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
  async function fixture() {
    const tag='qa-stamps-'+randomUUID();
    const business=await prisma.business.create({data:{name:'Loyalty test only',slug:tag}});businesses.push(business.id);
    const user=await prisma.user.create({data:{name:'Loyalty test owner',email:tag+'@example.invalid',passwordHash:'disabled-test-login',memberships:{create:{businessId:business.id,role:'OWNER',permittedLocationIds:[]}}}});users.push(user.id);
    const client={id:1,name:'Loyalty test customer',phone:'9876543210',segment:'active',lastVisit:''};
    const base:TransactionInput={idempotencyKey:'',route:'/sales/quick-sale',checkoutType:'service',customer:{name:client.name,phone:client.phone},lines:[{id:'service-1',name:'Eligible service',category:'Grooming',duration:'30 mins',price:600,original:600,quantity:1}],subtotal:600,discount:0,tax:0,tips:0,charges:0,total:600,paid:600,method:'Cash',note:''};
    const records=Array.from({length:10},(_,index)=>createTransaction({...base,idempotencyKey:'test-stamp-'+index},index+1));
    records.push(createTransaction({...base,idempotencyKey:'partial',paid:100},11));
    records.push(createTransaction({...base,idempotencyKey:'product',lines:[{...base.lines[0],id:'product-1',category:'Product'}]},12));
    records.push(createTransaction({...base,idempotencyKey:'boundary',lines:[{...base.lines[0],price:500,original:500}],subtotal:500,total:500,paid:500},13));
    const data={'arixa-checkout-transactions':records,'arixa-data:clients':[client],'arixa-data:staff':[{id:1,name:'Loyalty test staff',mobile:'',email:'',active:true}]};
    await prisma.workspaceSnapshot.create({data:{businessId:business.id,revision:1,data:data as unknown as Prisma.InputJsonObject}});
    const session=await createSession(user.id,business.id);
    return {businessId:business.id,userId:user.id,cookie:sessionCookie+'='+session.token,records};
  }
  try {
    const a=await fixture(),b=await fixture(),invoice='test-stamp-0';
    const before=await prisma.workspaceSnapshot.findUniqueOrThrow({where:{businessId:a.businessId}});
    assert.equal((await GET(request('/api/loyalty-stamps?transactionId='+invoice))).status,401);
    assert.equal((await POST(request('/api/loyalty-stamps',a.cookie,{transactionId:invoice},true))).status,403);
    assert.equal((await POST(request('/api/loyalty-stamps',a.cookie,{transactionId:invoice,count:7}))).status,422);
    assert.equal((await GET(request('/api/loyalty-stamps?transactionId=other-tenant-only',b.cookie))).status,404);
    for(const transactionId of ['partial','product','boundary'])assert.equal((await POST(request('/api/loyalty-stamps',a.cookie,{transactionId}))).status,422,transactionId+' cannot earn a stamp');
    let response=await GET(request('/api/loyalty-stamps?transactionId='+invoice,a.cookie));
    assert.equal((await response.json()).status.count,0,'Reading must not award a stamp');
    assert.equal(await prisma.loyaltyStamp.count({where:{businessId:a.businessId}}),0);
    // Repeat clicks and two devices issuing the same bill produce exactly one stamp.
    const repeated=await Promise.all([1,2].map(()=>POST(request('/api/loyalty-stamps',a.cookie,{transactionId:invoice}))));
    for(const result of repeated)assert.equal(result.status,200,await result.clone().text());
    assert.equal(await prisma.loyaltyStamp.count({where:{businessId:a.businessId}}),1);
    for(let index=1;index<6;index++)assert.equal((await POST(request('/api/loyalty-stamps',a.cookie,{transactionId:'test-stamp-'+index}))).status,200);
    const seventh=await Promise.all([6,7].map(index=>POST(request('/api/loyalty-stamps',a.cookie,{transactionId:'test-stamp-'+index}))));
    assert.deepEqual(seventh.map(result=>result.status).sort(),[200,422],'Only one concurrent seventh stamp can complete the card');
    assert.equal(await prisma.loyaltyStamp.count({where:{businessId:a.businessId}}),7);
    assert.equal((await POST(request('/api/loyalty-stamps',a.cookie,{transactionId:'test-stamp-8'}))).status,422,'No automatic reset or eighth stamp');
    const list=await (await GET(request('/api/loyalty-stamps',a.cookie))).json();
    assert.equal(list.cards.length,1);assert.equal(list.cards[0].count,7);assert.equal(list.cards[0].ready,true);assert.equal(list.cards[0].history.length,7);
    assert.equal((await (await GET(request('/api/loyalty-stamps?q=no-match',a.cookie))).json()).cards.length,0);
    assert.equal((await (await GET(request('/api/loyalty-stamps',b.cookie))).json()).cards.length,0,'Other businesses cannot see this card');
    // A bill ID from business A alone never grants access in B.
    const unique='only-in-a-'+randomUUID(),extended={...before.data as object,'arixa-checkout-transactions':[...a.records,{...a.records[0],id:unique,idempotencyKey:unique,invoice:'PRIVATE-A'}]};
    await prisma.workspaceSnapshot.update({where:{businessId:a.businessId},data:{data:extended as unknown as Prisma.InputJsonObject}});
    assert.equal((await GET(request('/api/loyalty-stamps?transactionId='+unique,b.cookie))).status,404);
    assert.equal((await POST(request('/api/loyalty-stamps',b.cookie,{transactionId:unique}))).status,404);
    await prisma.workspaceSnapshot.update({where:{businessId:a.businessId},data:{data:before.data as Prisma.InputJsonObject,updatedAt:before.updatedAt}});
    assert.deepEqual(await prisma.workspaceSnapshot.findUniqueOrThrow({where:{businessId:a.businessId}}),before,'Issuing stamps cannot rewrite billing data or snapshot revisions');
    const staffUser=await prisma.user.create({data:{name:'Loyalty test cashier',email:randomUUID()+'@example.invalid',passwordHash:'disabled-test-login',memberships:{create:{businessId:a.businessId,role:'BILLING_EXECUTIVE',staffRecordId:1,permittedLocationIds:[]}}}});users.push(staffUser.id);
    const staffSession=await createSession(staffUser.id,a.businessId,true),staffCookie=sessionCookie+'='+staffSession.token;
    assert.equal((await GET(request('/api/loyalty-stamps',staffCookie))).status,403,'Cashiers cannot list every customer loyalty card');
    assert.equal((await GET(request('/api/loyalty-stamps?transactionId='+invoice,staffCookie))).status,200,'Cashiers can check the paid bill');
    response=await POST(request('/api/loyalty-stamps',staffCookie,{transactionId:invoice}));assert.equal(response.status,200,'Cashier retry is idempotent');
    await prisma.businessUser.create({data:{businessId:b.businessId,userId:staffUser.id,role:'BILLING_EXECUTIVE',staffRecordId:1,permittedLocationIds:[]}});
    const otherStaffSession=await createSession(staffUser.id,b.businessId,true),otherStaffCookie=sessionCookie+'='+otherStaffSession.token;
    assert.equal((await POST(request('/api/loyalty-stamps',otherStaffCookie,{transactionId:invoice}))).status,200,'Active cashiers can issue one earned stamp');
    const bSnapshot=await prisma.workspaceSnapshot.findUniqueOrThrow({where:{businessId:b.businessId}});
    const disabled={...bSnapshot.data as object,'arixa-data:staff':[{id:1,name:'Loyalty test staff',mobile:'',email:'',active:false}]};
    await prisma.workspaceSnapshot.update({where:{businessId:b.businessId},data:{data:disabled}});
    assert.equal((await POST(request('/api/loyalty-stamps',otherStaffCookie,{transactionId:'test-stamp-1'}))).status,403,'Disabled cashiers cannot issue stamps');
    const security=await prisma.$queryRaw<{relrowsecurity:boolean}[]>`SELECT relrowsecurity FROM pg_class JOIN pg_namespace ON pg_namespace.oid=pg_class.relnamespace WHERE relname='LoyaltyStamp' AND nspname='public'`;
    assert.equal(security[0]?.relrowsecurity,true,'Loyalty data is protected by row-level security');
    console.log('PASS loyalty stamps: manual-only issuance, eligibility, same-bill idempotency, concurrent 7-stamp limit, tenant/role/origin checks, saved history and unchanged invoices.');
  } finally {
    // Exact IDs created above only; never touch actual customer/business records.
    for(const businessId of businesses){await prisma.loyaltyStamp.deleteMany({where:{businessId}});await prisma.auditLog.deleteMany({where:{businessId}});await prisma.business.delete({where:{id:businessId}});}
    for(const id of users)await prisma.user.delete({where:{id}});
    console.log('Temporary loyalty test workspaces and their test data removed.');
  }
}
main().catch(error=>{console.error(error instanceof assert.AssertionError?error.message:'Loyalty verification failed; no credentials were logged.');process.exitCode=1;}).finally(()=>prisma.$disconnect());
