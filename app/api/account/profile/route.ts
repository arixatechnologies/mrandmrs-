import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { ApiError, errorResponse } from '@/lib/api';
import { accountProfileInput } from '@/lib/account-profile';
import { ownerRole } from '@/lib/staff-access';
import { retrySerialization, serializableTransactionOptions } from '@/lib/transaction-retry';
import { assertSameOrigin, requireSession } from '@/services/session';

const headers={'Cache-Control':'private, no-store'};
const attempts=new Map<string,{count:number;until:number}>();
async function owner(requestHeaders:Headers) {
  const session=await requireSession(requestHeaders);
  if(!session.canOwner||session.checkoutOnly)throw new ApiError(403,'Owner access is required to edit the account profile.');
  return session;
}
export async function GET(request:NextRequest) {
  const requestHeaders=request.headers;
  try {
    const {user}=await owner(requestHeaders);
    return NextResponse.json({profile:{name:user.name,email:user.email,updatedAt:user.updatedAt.toISOString()}},{headers});
  }catch(error){return errorResponse(error);}
}
export async function PATCH(request:NextRequest) {
  try {
    assertSameOrigin(request);
    const session=await owner(request.headers),raw=await request.text();
    if(Buffer.byteLength(raw)>4096)throw new ApiError(413,'Profile request is too large.');
    let input:ReturnType<typeof accountProfileInput>;
    try {input=accountProfileInput(JSON.parse(raw));}catch(error){if(error instanceof SyntaxError)throw error;throw new ApiError(422,error instanceof Error?error.message:'Invalid account details.');}
    if(input.updatedAt!==session.user.updatedAt.toISOString())throw new ApiError(409,'Your account changed elsewhere. Reload your profile before saving.');
    const emailChanged=input.email!==session.user.email;
    if(emailChanged){
      const now=Date.now();
      for(const [key,value] of attempts)if(value.until<=now)attempts.delete(key);
      const previous=attempts.get(session.userId);
      if(previous&&previous.count>=5)throw new ApiError(429,'Too many password checks. Try again in 15 minutes.');
      if(!previous&&attempts.size>=5000)throw new ApiError(429,'Please try updating your profile later.');
      if(!input.currentPassword)throw new ApiError(422,'Enter your current password to change your login email.');
      attempts.set(session.userId,{count:(previous?.count??0)+1,until:previous?.until??now+15*60_000});
      if(!await bcrypt.compare(input.currentPassword,session.user.passwordHash))throw new ApiError(422,'The current password is incorrect.');
    }
    const profile=await retrySerialization(()=>prisma.$transaction(async tx=>{
      const [live,access,user]=await Promise.all([
        tx.authSession.findUnique({where:{tokenHash:session.tokenHash}}),
        tx.businessUser.findUnique({where:{businessId_userId:{businessId:session.businessId,userId:session.userId}}}),
        tx.user.findUnique({where:{id:session.userId}}),
      ]);
      if(!live||live.userId!==session.userId||live.businessId!==session.businessId||live.expiresAt<=new Date()||!user?.active)throw new ApiError(401,'Your session has expired. Sign in again.');
      if(live.checkoutOnly||!access?.loginEnabled||!ownerRole(access.role))throw new ApiError(403,'Owner access is required to edit the account profile.');
      if(user.updatedAt.toISOString()!==input.updatedAt||user.passwordHash!==session.user.passwordHash)throw new ApiError(409,'Your account changed elsewhere. Reload your profile before saving.');
      const changedFields=[...(user.name!==input.name?['name']:[]),...(user.email!==input.email?['email']:[])];
      if(!changedFields.length)return {name:user.name,email:user.email,updatedAt:user.updatedAt.toISOString()};
      const changed=await tx.user.updateMany({where:{id:session.userId,updatedAt:user.updatedAt,active:true},data:{name:input.name,email:input.email}});
      if(changed.count!==1)throw new ApiError(409,'Your account changed elsewhere. Reload your profile before saving.');
      if(emailChanged)await tx.authSession.deleteMany({where:{userId:session.userId,tokenHash:{not:session.tokenHash}}});
      await tx.auditLog.create({data:{businessId:session.businessId,actorId:session.userId,action:'ACCOUNT_PROFILE_UPDATED',entityType:'User',entityId:session.userId,metadata:{changedFields}}});
      const updated=await tx.user.findUniqueOrThrow({where:{id:session.userId},select:{name:true,email:true,updatedAt:true}});
      return {...updated,updatedAt:updated.updatedAt.toISOString()};
    },serializableTransactionOptions));
    if(emailChanged)attempts.delete(session.userId);
    return NextResponse.json({profile,emailChanged},{headers});
  }catch(error){
    if(error instanceof Prisma.PrismaClientKnownRequestError&&error.code==='P2002')return NextResponse.json({error:'This email is already used by another account.'},{status:409,headers});
    return errorResponse(error);
  }
}
