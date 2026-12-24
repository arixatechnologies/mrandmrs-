import { after, NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { ApiError, errorResponse } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { retrySerialization, serializableTransactionOptions } from "@/lib/transaction-retry";
import { initialCollections } from "@/lib/workspace-data";
import { defaultBusiness } from "@/lib/business-profiles";
import { defaultMultiLocationSettings } from "@/lib/multi-location";
import { validateSnapshot, type WorkspaceSnapshotData } from "@/lib/workspace-snapshot";
import { requireSession, sessionBusiness, assertSameOrigin } from "@/services/session";
import { checkoutProjection, mergeCheckoutChanges, ownerRole } from "@/lib/staff-access";
import { enqueueInvoiceReceipts, processPendingInvoiceReceipts } from "@/services/invoice-receipts";
import { captureDiscountEvents } from "@/services/advanced-marketing";
import { completedPaidTransactions } from "@/lib/invoice-receipts";
async function context(request:NextRequest) {const session=await requireSession(request.headers);if(!ownerRole(session.membership.role)&&!session.checkoutOnly)throw new ApiError(403,"Owner or administrator access is required for this workspace.");const allowed=session.membership.permittedLocationIds;if(allowed.length){const locations=await prisma.location.findMany({where:{businessId:session.businessId},select:{id:true}});if(locations.some(location=>!allowed.includes(location.id)))throw new ApiError(403,"This aggregate workspace requires access to every business location. Location-restricted workspaces are not implemented yet.");}return session;}
export async function GET(request:NextRequest) {
 try {const session=await context(request);const existing=await prisma.workspaceSnapshot.findUnique({where:{businessId:session.businessId}});if(existing)return NextResponse.json({revision:existing.revision,data:session.checkoutOnly?checkoutProjection(existing.data as WorkspaceSnapshotData):existing.data},{headers:{"Cache-Control":"no-store"}});
  const business=await sessionBusiness(session);
  const data:WorkspaceSnapshotData=Object.fromEntries(Object.entries(initialCollections).map(([key,value])=>["arixa-data:"+key,Array.isArray(value)?key==="serviceCategories"?value:[]:{...value,name:business.name}]));
  data["arixa-checkout-transactions"]=[];data["arixa-checkout-drafts"]=[];data["arixa-business-profiles"]=[{...defaultBusiness,name:business.name,city:"Not provided",address:"Not provided",phone:"",email:session.user.email,verified:false}];data["arixa-multi-location-settings"]=defaultMultiLocationSettings;
  return NextResponse.json({revision:0,data:session.checkoutOnly?checkoutProjection(data):data},{headers:{"Cache-Control":"no-store"}});
 }catch(error){return errorResponse(error);}
}
export async function PUT(request:NextRequest) {
 try {
  assertSameOrigin(request);const session=await context(request);const raw=await request.text();if(raw.length>5_000_000)throw new ApiError(413,"Workspace snapshot is too large.");const input=JSON.parse(raw);
  if(!input||typeof input!=="object"||Array.isArray(input)||!Number.isSafeInteger(input.revision)||input.revision<0)throw new ApiError(422,"Invalid snapshot revision.");
  const result=await retrySerialization(()=>prisma.$transaction(async tx=>{
   const current=await tx.workspaceSnapshot.findUnique({where:{businessId:session.businessId}});if((current?.revision??0)!==input.revision)throw new ApiError(409,"Another session changed this workspace. Export your unsynced changes before reloading; the server was not overwritten.");
   const liveSession=await tx.authSession.findUnique({where:{tokenHash:session.tokenHash}});
   const liveMember=await tx.businessUser.findUnique({where:{id:session.membership.id}});
   if(!liveSession||!liveMember?.loginEnabled||liveMember.role!==session.membership.role||liveMember.staffRecordId!==session.membership.staffRecordId||liveSession.checkoutOnly!==session.checkoutOnly&&session.canOwner)throw new ApiError(403,"Your access changed. Sign in again.");
   if(session.checkoutOnly&&!session.canOwner) {
    const staff=(current?.data as Record<string,unknown>|undefined)?.["arixa-data:staff"] as {id:number;active:boolean}[]|undefined;
    if(!staff?.some(member=>member.id===liveMember.staffRecordId&&member.active))throw new ApiError(403,"Staff login is disabled.");
   }
   let data:WorkspaceSnapshotData;try{data=validateSnapshot(session.checkoutOnly?mergeCheckoutChanges(input.data,(current?.data??{}) as WorkspaceSnapshotData):input.data,(current?.data??{}) as WorkspaceSnapshotData,true);}catch(error){throw new ApiError(session.checkoutOnly?403:422,error instanceof Error?error.message:"Invalid workspace data.");}
   const nextRevision=input.revision+1;
   const primary=(data["arixa-business-profiles"] as {id:string;name:string}[]|undefined)?.find(profile=>profile.id===defaultBusiness.id);
   if(primary&&!session.checkoutOnly){const changed=await tx.business.updateMany({where:{id:session.businessId},data:{name:primary.name}});if(changed.count!==1)throw new ApiError(401,"Your business access is no longer available. Sign in again.");}
   if(current){const updated=await tx.workspaceSnapshot.updateMany({where:{businessId:session.businessId,revision:input.revision},data:{revision:nextRevision,data:data as Prisma.InputJsonValue}});if(updated.count!==1)throw new ApiError(409,"Concurrent update. Export your unsynced changes before reloading.");}
   else await tx.workspaceSnapshot.create({data:{businessId:session.businessId,revision:nextRevision,data:data as Prisma.InputJsonValue}});
   if(session.canOwner&&!session.checkoutOnly) {
    const active=((data["arixa-data:staff"]??[]) as {id:number;active:boolean}[]).filter(member=>member.active).map(member=>member.id);
    const disabled=await tx.businessUser.findMany({where:{businessId:session.businessId,staffRecordId:{not:null,notIn:active}},select:{userId:true}});
    if(disabled.length)await tx.authSession.deleteMany({where:{businessId:session.businessId,userId:{in:disabled.map(member=>member.userId)}}});
   }
   const receipts=await enqueueInvoiceReceipts(tx,session.businessId,primary?.name??"Your business",data,(current?.data??{}) as WorkspaceSnapshotData);
   await captureDiscountEvents(tx,session.businessId,data,(current?.data??{}) as WorkspaceSnapshotData);
   const paidInvoices=completedPaidTransactions(data,(current?.data??{}) as WorkspaceSnapshotData).map(record=>record.id);
   await tx.auditLog.create({data:{businessId:session.businessId,actorId:session.userId,action:"WORKSPACE_SAVED",entityType:"WorkspaceSnapshot",entityId:session.businessId,metadata:{revision:nextRevision}}});return {revision:nextRevision,receipts,paidInvoices};
  },serializableTransactionOptions));
  if(result.receipts.some(row=>row.status==="PENDING"))after(async()=>{try{await processPendingInvoiceReceipts(session.businessId,result.receipts.map(row=>row.id));}catch{console.warn("Invoice delivery deferred. The paid invoice and receipt remain saved; check receipt status before retrying.");}});
  return NextResponse.json(result);
 }catch(error){if(error instanceof Prisma.PrismaClientKnownRequestError&&["P2002","P2034"].includes(error.code))return NextResponse.json({error:"Another session saved first. Export your unsynced changes before reloading."},{status:409});return errorResponse(error);}
}
