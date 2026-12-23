import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { retrySerialization, serializableTransactionOptions } from "@/lib/transaction-retry";
import { ApiError, errorResponse } from "@/lib/api";
import { staffCredentialInput, ownerRoles } from "@/lib/staff-access";
import { assertSameOrigin, requireSession } from "@/services/session";
import type { StaffMember } from "@/lib/workspace-data";

async function owner(request:NextRequest) {
  const session=await requireSession(request.headers);
  if(!session.canOwner||session.checkoutOnly)throw new ApiError(403,"Owner access is required to manage staff logins.");
  return session;
}
export async function GET(request:NextRequest) {
 try {
  const session=await owner(request);
  const access=await prisma.businessUser.findMany({where:{businessId:session.businessId,staffRecordId:{not:null}},select:{staffRecordId:true,loginEnabled:true,user:{select:{email:true}}}});
  return NextResponse.json({access:access.map(item=>({staffId:item.staffRecordId,email:item.user.email,enabled:item.loginEnabled,access:"Checkouts only"}))},{headers:{"Cache-Control":"no-store"}});
 }catch(error){return errorResponse(error);}
}
export async function PUT(request:NextRequest) {
 try {
  assertSameOrigin(request);const session=await owner(request),raw=await request.text();if(raw.length>2048)throw new ApiError(413,"Request is too large.");
  let input:ReturnType<typeof staffCredentialInput>;try{input=staffCredentialInput(JSON.parse(raw));}catch(error){throw new ApiError(422,error instanceof Error?error.message:"Invalid login details.");}
  const hash=input.password?await bcrypt.hash(input.password,12):undefined;
  await retrySerialization(()=>prisma.$transaction(async tx=>{
   const workspace=await tx.workspaceSnapshot.findUnique({where:{businessId:session.businessId}});
   const member=((workspace?.data as Record<string,unknown>|undefined)?.["arixa-data:staff"] as StaffMember[]|undefined)?.find(member=>member.id===input.staffId);
   if(!member)throw new ApiError(404,"Save the staff member to the database before enabling login.");
   if(input.enabled&&!member.active)throw new ApiError(422,"Activate this staff member before enabling login.");
   const current=await tx.businessUser.findUnique({where:{businessId_staffRecordId:{businessId:session.businessId,staffRecordId:input.staffId}},include:{user:true}});
   const existing=await tx.user.findUnique({where:{email:input.email}});
   if(existing&&existing.id!==current?.userId)throw new ApiError(409,"This email belongs to another account. Use a separate staff email.");
   if(current&&current.role!=="BILLING_EXECUTIVE")throw new ApiError(403,"An owner or administrator account cannot be changed into a staff login.");
   if(current&&await tx.businessUser.findFirst({where:{userId:current.userId,role:{in:ownerRoles as ("OWNER"|"ADMIN"|"PLATFORM_ADMIN")[]}}}))throw new ApiError(403,"This identity also has administrator access. Manage its credentials through the administrator account.");
   if(!current&&!hash)throw new ApiError(422,"Set a password to create this staff login.");
   const user=current?await tx.user.update({where:{id:current.userId},data:{email:input.email,name:member.name,...(hash?{passwordHash:hash}:{})}}):await tx.user.create({data:{email:input.email,name:member.name,passwordHash:hash!}});
   await tx.businessUser.upsert({where:{businessId_staffRecordId:{businessId:session.businessId,staffRecordId:input.staffId}},create:{businessId:session.businessId,userId:user.id,staffRecordId:input.staffId,role:"BILLING_EXECUTIVE",loginEnabled:input.enabled,permittedLocationIds:[]},update:{loginEnabled:input.enabled}});
   // Changes revoke current staff sessions, including after an email/password reset.
   await tx.authSession.deleteMany({where:{businessId:session.businessId,userId:user.id}});
   await tx.auditLog.create({data:{businessId:session.businessId,actorId:session.userId,action:input.enabled?"STAFF_LOGIN_ENABLED":"STAFF_LOGIN_DISABLED",entityType:"StaffLogin",entityId:String(input.staffId),metadata:{access:"CHECKOUTS_ONLY",passwordReset:!!hash}}});
  },serializableTransactionOptions));
  return NextResponse.json({ok:true});
 }catch(error){if(error instanceof Prisma.PrismaClientKnownRequestError&&["P2002","P2034"].includes(error.code))return NextResponse.json({error:"Another update used these login details. Refresh and try again."},{status:409});return errorResponse(error);}
}
