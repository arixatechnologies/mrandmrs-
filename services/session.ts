import { createHash, randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api";

import { ownerRole } from "@/lib/staff-access";
import type { StaffMember } from "@/lib/workspace-data";
import { securitySettings, type OperationalSetting } from "@/lib/operational-settings";
import { sessionIdleDeadline } from "@/lib/session-timeout";

export const sessionCookie="arixa_session";
export const hashToken=(token:string)=>createHash("sha256").update(token).digest("hex");
/** Authentication is a sequence of reads, not a lease on the business row.
 * Cleanup/deletion may commit after requireSession has checked membership. */
export async function sessionBusiness(session:{businessId:string}) {
 const business=await prisma.business.findUnique({where:{id:session.businessId},select:{id:true,name:true}});
 if(!business)throw new ApiError(401,"Your business access is no longer available. Sign in again.");
 return business;
}
export function assertSameOrigin(request:Request) {
 const origin=request.headers.get("origin");const expected=new URL(process.env.NEXTAUTH_URL||request.url).origin;
 if(!origin||origin!==expected)throw new ApiError(403,"Cross-site requests are not allowed.");
}
export async function requireSession(headers:Headers) {
 if(!process.env.DATABASE_URL)throw new ApiError(503,"PostgreSQL is not configured. Set DATABASE_URL and apply the database schema.");
 const token=headers.get("cookie")?.split(";").map(part=>part.trim()).find(part=>part.startsWith(sessionCookie+"="))?.slice(sessionCookie.length+1);
 if(!token||!/^[a-f0-9]{64}$/.test(token))throw new ApiError(401,"Sign in before continuing.");
 const session=await prisma.authSession.findUnique({where:{tokenHash:hashToken(token)},include:{user:true}});
 if(!session||session.expiresAt<=new Date()||!session.user.active)throw new ApiError(401,"Your session has expired. Sign in again.");
 const membership=await prisma.businessUser.findUnique({where:{businessId_userId:{businessId:session.businessId,userId:session.userId}}});
 if(!membership||!membership.loginEnabled)throw new ApiError(403,"Business access is not allowed.");
 const workspace=await prisma.workspaceSnapshot.findUnique({where:{businessId:session.businessId}});
 const configuration=(workspace?.data as Record<string,unknown>|undefined)?.["arixa-data:operationalSettings"] as OperationalSetting[]|undefined;
 const idleMinutes=securitySettings(configuration??[]).idleMinutes;
 const idleDeadline=sessionIdleDeadline(session.lastActivityAt,session.expiresAt,idleMinutes);
 if(idleDeadline<=new Date())throw new ApiError(401,"Your session timed out due to inactivity. Sign in again.");
 if(!ownerRole(membership.role)) {
  if(membership.role!=="BILLING_EXECUTIVE"||!membership.staffRecordId)throw new ApiError(403,"This account has no checkout access.");
  const staff=(workspace?.data as Record<string,unknown>|undefined)?.["arixa-data:staff"] as StaffMember[]|undefined;
  if(!staff?.some(member=>member.id===membership.staffRecordId&&member.active))throw new ApiError(403,"Staff login is disabled. Contact the owner.");
 }
 return {...session,membership,idleMinutes,idleDeadline,checkoutOnly:session.checkoutOnly||!ownerRole(membership.role),canOwner:ownerRole(membership.role)};
}
export async function createSession(userId:string,businessId:string,checkoutOnly=false) {
 const token=randomBytes(32).toString("hex");const expiresAt=new Date(Date.now()+8*60*60*1000);
 try {await prisma.authSession.create({data:{tokenHash:hashToken(token),userId,businessId,expiresAt,checkoutOnly}});}
 catch(error) {
  // Only this insert's user/business foreign keys are authentication context.
  // Do not globally turn unrelated missing-record/foreign-key errors into 401.
  if(error instanceof Prisma.PrismaClientKnownRequestError&&error.code==="P2003")throw new ApiError(401,"Your account access changed. Sign in again.");
  throw error;
 }
 return {token,expiresAt};
}
