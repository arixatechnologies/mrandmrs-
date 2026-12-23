import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { ApiError, errorResponse } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { assertSameOrigin, createSession, requireSession, sessionBusiness, sessionCookie } from "@/services/session";
import { ownerRole } from "@/lib/staff-access";
import type { StaffMember } from "@/lib/workspace-data";
const attempts=new Map<string,{count:number;until:number}>();
export async function GET(request:NextRequest) {
 try{const session=await requireSession(request.headers);const business=await sessionBusiness(session);return NextResponse.json({user:{name:session.user.name,email:session.user.email},business:{id:business.id,name:business.name},role:session.membership.role,checkoutOnly:session.checkoutOnly,canOwner:session.canOwner},{headers:{"Cache-Control":"no-store"}});}catch(error){return errorResponse(error);}
}
export async function POST(request:NextRequest) {
 try {
  assertSameOrigin(request);if(!process.env.DATABASE_URL)throw new ApiError(503,"Configure PostgreSQL before signing in.");
  const body=await request.text();if(body.length>4096)throw new ApiError(413,"Request is too large.");
  const input=JSON.parse(body);if(!input||typeof input!=="object"||Array.isArray(input)||typeof input.email!=="string"||typeof input.password!=="string"||input.password.length>128||input.email.length>254)throw new ApiError(422,"Enter an email and password.");
  const email=input.email.trim().toLowerCase();const now=Date.now();const attempt=attempts.get(email);if(attempt&&attempt.until>now&&attempt.count>=8)throw new ApiError(429,"Too many attempts. Try again in 15 minutes.");
  if(attempts.size>=10000)for(const [key,value] of attempts)if(value.until<=now)attempts.delete(key);
  if(attempts.size>=10000&&!attempts.has(email))throw new ApiError(429,"Too many attempts. Try again later.");
  attempts.set(email,{count:attempt&&attempt.until>now?attempt.count+1:1,until:attempt&&attempt.until>now?attempt.until:now+15*60_000});
  const user=await prisma.user.findUnique({where:{email},include:{memberships:{orderBy:{createdAt:"asc"}}}});
  const valid=await bcrypt.compare(input.password,user?.passwordHash??"$2b$12$C6UzMDM.H6dfI/f/IKcEe.5d/jBZY9Q5e1qX1GJzG65pAS9x6Gz2e");
  if(!user?.active||!valid||!user.memberships.length)throw new ApiError(401,"Invalid email or password.");
  const staffLogin=input.mode==="staff";
  const membership=user.memberships.find(item=>item.loginEnabled&&ownerRole(item.role))??(staffLogin?user.memberships.find(item=>item.loginEnabled&&item.role==="BILLING_EXECUTIVE"&&item.staffRecordId):undefined);
  if(!membership)throw new ApiError(403,staffLogin?"Staff login is not enabled. Contact the owner.":"Use Staff Login for a checkout-only account.");
  if(!ownerRole(membership.role)) {
   const saved=await prisma.workspaceSnapshot.findUnique({where:{businessId:membership.businessId}});
   const staff=(saved?.data as Record<string,unknown>|undefined)?.["arixa-data:staff"] as StaffMember[]|undefined;
   if(!staff?.some(member=>member.id===membership.staffRecordId&&member.active))throw new ApiError(403,"Staff login is disabled. Contact the owner.");
  }
  const session=await createSession(user.id,membership.businessId,staffLogin||!ownerRole(membership.role));attempts.delete(email);
  const response=NextResponse.json({ok:true,redirect:staffLogin||!ownerRole(membership.role)?"/sales/quick-sale":"/dashboard"});response.cookies.set(sessionCookie,session.token,{httpOnly:true,secure:process.env.NODE_ENV==="production"&&new URL(process.env.NEXTAUTH_URL||request.url).protocol==="https:",sameSite:"strict",path:"/",expires:session.expiresAt});return response;
 }catch(error){return errorResponse(error);}
}
export async function DELETE(request:NextRequest) {
 try{assertSameOrigin(request);const session=await requireSession(request.headers);await prisma.authSession.deleteMany({where:{tokenHash:session.tokenHash}});const response=NextResponse.json({ok:true});response.cookies.set(sessionCookie,"",{httpOnly:true,sameSite:"strict",path:"/",maxAge:0});return response;}catch(error){return errorResponse(error);}
}
export async function PATCH(request:NextRequest) {
 try {
  assertSameOrigin(request);const session=await requireSession(request.headers);
  if(!session.canOwner)throw new ApiError(403,"Only the owner can switch to the owner workspace.");
  const raw=await request.text();if(raw.length>128)throw new ApiError(413,"Request is too large.");
  const input=JSON.parse(raw);if(!input||typeof input!=="object"||Array.isArray(input)||!["owner","staff"].includes(input.mode))throw new ApiError(422,"Choose owner or staff view.");
  const changed=await prisma.authSession.updateMany({where:{tokenHash:session.tokenHash},data:{checkoutOnly:input.mode==="staff"}});
  if(changed.count!==1)throw new ApiError(401,"Your session has expired. Sign in again.");
  return NextResponse.json({ok:true,redirect:input.mode==="staff"?"/sales/quick-sale":"/staff"});
 }catch(error){return errorResponse(error);}
}

