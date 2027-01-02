import { Prisma } from '@prisma/client';
import { ApiError } from '@/lib/api';
import { prisma } from '@/lib/prisma';
import { retrySerialization, serializableTransactionOptions } from '@/lib/transaction-retry';
import { loyaltyInvoiceEligibility, loyaltyStampTarget, type LoyaltyStampStatus } from '@/lib/loyalty-stamps';
import { phoneKey, type Client } from '@/lib/workspace-data';
import type { Transaction } from '@/lib/transactions';
import type { WorkspaceSnapshotData } from '@/lib/workspace-snapshot';

type StampContext = {businessId:string; userId:string; tokenHash:string; checkoutOnly:boolean; canOwner:boolean; membership:{id:string; role:string; staffRecordId:number|null}};
async function invoiceStatus(tx:Prisma.TransactionClient,businessId:string,transactionId:string) {
  const workspace=await tx.workspaceSnapshot.findUnique({where:{businessId}});
  const data=(workspace?.data??{}) as WorkspaceSnapshotData;
  const record=((data['arixa-checkout-transactions']??[]) as Transaction[]).find(row=>row.id===transactionId);
  if(!record)throw new ApiError(404,'This saved invoice was not found. Wait for billing to finish saving, then retry.');
  const eligibility=loyaltyInvoiceEligibility(record);
  const existing=await tx.loyaltyStamp.findUnique({where:{businessId_transactionId:{businessId,transactionId}}});
  const clients=(data['arixa-data:clients']??[]) as Client[];
  const customer=existing?clients.find(row=>row.id===existing.customerId):clients.find(row=>!row.archived&&row.segment!=='lead'&&record.customer&&phoneKey(row.phone)===phoneKey(record.customer.phone));
  const customerId=existing?.customerId??customer?.id;
  const count=customerId===undefined?0:await tx.loyaltyStamp.count({where:{businessId,customerId}});
  const ready=count>=loyaltyStampTarget;
  const eligible=eligibility.eligible&&!!customer&&!customer.archived&&!existing&&!ready;
  const reason=existing?'One loyalty stamp has already been issued for this bill.':ready?'7 stamps complete — reward ready. Choose the offer or gift before redemption.':!customer||customer.archived?'This bill needs an active registered customer. Historical and walk-in bills cannot receive new stamps.':eligibility.reason;
  const status:LoyaltyStampStatus={transactionId,customerName:customer?.name??existing?.customerName??record.customer?.name??'Walk-in',serviceAmount:eligibility.serviceAmount,eligible,reason,alreadyIssued:!!existing,count,target:loyaltyStampTarget,ready};
  return {record,customer,status};
}

export async function getLoyaltyStampStatus(businessId:string,transactionId:string) {
  return prisma.$transaction(async tx=>(await invoiceStatus(tx,businessId,transactionId)).status);
}

export async function issueLoyaltyStamp(session:StampContext,transactionId:string) {
  return retrySerialization(()=>prisma.$transaction(async tx=>{
    // Serialize issuance per workspace, including first-time cards and concurrent devices.
    // This lock does not rewrite invoice data or change the snapshot revision.
    await tx.$queryRaw`SELECT "businessId" FROM "WorkspaceSnapshot" WHERE "businessId"=${session.businessId} FOR UPDATE`;
    const liveSession=await tx.authSession.findUnique({where:{tokenHash:session.tokenHash},include:{user:{select:{active:true}}}});
    const member=await tx.businessUser.findUnique({where:{id:session.membership.id}});
    if(!liveSession||liveSession.expiresAt<=new Date()||!liveSession.user.active||liveSession.businessId!==session.businessId||liveSession.userId!==session.userId||session.canOwner&&liveSession.checkoutOnly!==session.checkoutOnly||!member?.loginEnabled||member.businessId!==session.businessId||member.userId!==session.userId||member.role!==session.membership.role||member.staffRecordId!==session.membership.staffRecordId)throw new ApiError(403,'Your checkout access changed. Sign in again.');
    const {record,customer,status}=await invoiceStatus(tx,session.businessId,transactionId);
    if(member.role==='BILLING_EXECUTIVE'){
      const workspace=await tx.workspaceSnapshot.findUnique({where:{businessId:session.businessId}});
      const staff=(workspace?.data as WorkspaceSnapshotData|undefined)?.['arixa-data:staff'] as {id:number;active:boolean}[]|undefined;
      if(!staff?.some(row=>row.id===member.staffRecordId&&row.active))throw new ApiError(403,'Staff login is disabled.');
    }
    if(status.alreadyIssued)return status; // Idempotent retries never award a second stamp.
    if(!status.eligible||!customer)throw new ApiError(422,status.reason);
    await tx.loyaltyStamp.create({data:{businessId:session.businessId,transactionId,invoiceNumber:record.invoice,customerId:customer.id,customerPhone:phoneKey(customer.phone),customerName:customer.name,serviceAmount:status.serviceAmount,issuedBy:session.userId}});
    await tx.auditLog.create({data:{businessId:session.businessId,actorId:session.userId,action:'LOYALTY_STAMP_ISSUED',entityType:'LoyaltyStamp',entityId:transactionId,metadata:{customerId:customer.id,invoice:record.invoice,stamp:status.count+1,target:loyaltyStampTarget}}});
    return {...status,eligible:false,alreadyIssued:true,count:status.count+1,ready:status.count+1>=loyaltyStampTarget,reason:status.count+1>=loyaltyStampTarget?'7 stamps complete — reward ready. Choose the offer or gift before redemption.':'Loyalty stamp saved. One stamp issued for this bill.'};
  // The workspace row lock is the issuance mutex. READ COMMITTED is deliberate:
  // a waiting second request must see stamps committed by the previous holder,
  // rather than the old snapshot established before its lock wait.
  },{...serializableTransactionOptions,isolationLevel:Prisma.TransactionIsolationLevel.ReadCommitted}));
}
