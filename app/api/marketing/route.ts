import { NextRequest, NextResponse } from "next/server";
import { ApiError, errorResponse } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { marketingConfigSchema } from "@/lib/advanced-marketing";
import { assertSameOrigin } from "@/services/session";
import { marketingOverview, requireMarketingOwner, saveMarketingSettings } from "@/services/advanced-marketing";
import type { WorkspaceCollections } from "@/lib/workspace-data";

export async function GET(request:NextRequest){try{const session=await requireMarketingOwner(request.headers);return NextResponse.json(await marketingOverview(session.businessId),{headers:{"Cache-Control":"no-store"}});}catch(error){return errorResponse(error);}}
export async function PUT(request:NextRequest){try{
 assertSameOrigin(request);const session=await requireMarketingOwner(request.headers),raw=await request.text();if(raw.length>50_000)throw new ApiError(413,"Marketing configuration is too large.");
 const input=JSON.parse(raw);if(!input||!Number.isSafeInteger(input.revision)||input.revision<0)throw new ApiError(422,"Invalid marketing revision.");
 const config=marketingConfigSchema.parse(input.config),workspace=await prisma.workspaceSnapshot.findUnique({where:{businessId:session.businessId}});
 const services=((workspace?.data as Record<string,unknown>|undefined)?.["arixa-data:services"]??[]) as WorkspaceCollections["services"];
 if(config.rules.some(rule=>rule.kind==="service"&&rule.serviceIds.some(id=>!services.some(service=>service.id===id))))throw new ApiError(422,"A selected service no longer exists.");
 return NextResponse.json(await saveMarketingSettings(session.businessId,session.userId,input.revision,config),{headers:{"Cache-Control":"no-store"}});
}catch(error){return errorResponse(error);}}

export async function POST(request:NextRequest){try{
 assertSameOrigin(request);const session=await requireMarketingOwner(request.headers),raw=await request.text();if(raw.length>1000)throw new ApiError(413,"Request is too large.");
 const input=JSON.parse(raw);
 if(input?.action!=="retry"||typeof input.id!=="string"||input.id.length>80)throw new ApiError(422,"Choose a failed delivery.");
 const row=await prisma.marketingDelivery.findFirst({where:{id:input.id,businessId:session.businessId}});if(!row)throw new ApiError(404,"Delivery not found.");
 if(!["FAILED","BLOCKED","PENDING"].includes(row.status))throw new ApiError(409,"This delivery cannot be replayed. Check its verified status in WhatsApp Manager.");
 if(row.claimedAt&&Date.now()-row.claimedAt.getTime()<30_000)throw new ApiError(429,"Wait before retrying.");
 // Requeue only. The trusted worker applies hours, consent, limits and approval.
 await prisma.marketingDelivery.updateMany({where:{id:row.id,businessId:session.businessId,status:row.status},data:{status:"PENDING",error:null}});
 await prisma.auditLog.create({data:{businessId:session.businessId,actorId:session.userId,action:"MARKETING_RETRY_REQUESTED",entityType:"MarketingDelivery",entityId:row.id}});
 return NextResponse.json({ok:true},{headers:{"Cache-Control":"no-store"}});
}catch(error){return errorResponse(error);}}
