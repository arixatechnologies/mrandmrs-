import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api";
import { requireReceiptSession } from "./invoice-receipts";
import { requireSession } from "./session";
import { defaultMarketingConfig, discountSignature, marketingCandidates, marketingConfigSchema, marketingDayStart, marketingWindow, type MarketingConfig, type MarketingEventInput } from "@/lib/advanced-marketing";
import type { WorkspaceSnapshotData } from "@/lib/workspace-snapshot";
import type { ManagedPlan } from "@/lib/workspace-data";
import { invoiceWhatsAppConfig } from "./whatsapp-invoice";
import { approvedMarketingTemplate, sendMarketingTemplate } from "./whatsapp-marketing";

export function requireMarketingModels(){if(!prisma.marketingSettings)throw new ApiError(503,"Restart the app server to load the new marketing database client.");}
export async function requireMarketingOwner(headers:Headers){const session=await requireSession(headers);if(!session.canOwner||session.checkoutOnly)throw new ApiError(403,"Owner access is required for marketing.");await requireReceiptSession(headers);requireMarketingModels();return session;}
const json=(value:unknown)=>value as Prisma.InputJsonValue;
const configOf=(row:{config:unknown}|null)=>row?marketingConfigSchema.parse(row.config):structuredClone(defaultMarketingConfig);
async function source(businessId:string){
 const [workspace,events,suppressions]=await Promise.all([prisma.workspaceSnapshot.findUnique({where:{businessId}}),prisma.marketingEvent.findMany({where:{businessId},orderBy:{createdAt:"desc"},take:500}),prisma.marketingSuppression.findMany({where:{businessId},select:{phone:true}})]);
 return {data:(workspace?.data??{}) as WorkspaceSnapshotData,events:events.map(event=>({...event,payload:event.payload as unknown as ManagedPlan})) as MarketingEventInput[],suppressed:new Set(suppressions.map(row=>row.phone))};
}
export async function marketingOverview(businessId:string,now=new Date()){
 const [settings,deliveries,suppressionCount]=await Promise.all([prisma.marketingSettings.findUnique({where:{businessId}}),prisma.marketingDelivery.findMany({where:{businessId},orderBy:{createdAt:"desc"},take:50}),prisma.marketingSuppression.count({where:{businessId}})]);
 const config=configOf(settings),data=await source(businessId);
 const candidates=marketingCandidates(data.data,{...config,enabled:true},settings?.enabledAt??now,data.events,data.suppressed,now);
 const {error}=invoiceWhatsAppConfig(businessId,{...process.env,WHATSAPP_INVOICE_TEMPLATE:"marketing_readiness",WHATSAPP_INVOICE_LANGUAGE:"en"});
 return {revision:settings?.revision??0,config,enabledAt:settings?.enabledAt,providerError:error||(!process.env.WHATSAPP_BUSINESS_ACCOUNT_ID?"Configure WHATSAPP_BUSINESS_ACCOUNT_ID before template verification.":null),suppressionCount,eligible:candidates.length,preview:candidates.slice(0,20).map(row=>({client:row.payload.customer,kind:row.kind,details:row.payload.details,template:row.payload.template})),deliveries:deliveries.map(row=>({id:row.id,client:(row.payload as {customer?:string}).customer??"Client",kind:row.kind,status:row.status==="SENDING"&&row.claimedAt&&now.getTime()-row.claimedAt.getTime()>60_000?"UNKNOWN":row.status,error:row.error,createdAt:row.createdAt}))};
}
export async function saveMarketingSettings(businessId:string,userId:string,revision:number,config:MarketingConfig,now=new Date()){
 return prisma.$transaction(async tx=>{
  const old=await tx.marketingSettings.findUnique({where:{businessId}});if((old?.revision??0)!==revision)throw new ApiError(409,"Marketing settings changed. Refresh before saving.");
  const enabledAt=config.enabled?(old&&configOf(old).enabled?old.enabledAt??now:now):old?.enabledAt;
  if(old){const changed=await tx.marketingSettings.updateMany({where:{businessId,revision},data:{config:json(config),enabledAt,revision:{increment:1}}});if(changed.count!==1)throw new ApiError(409,"Marketing settings changed. Refresh before saving.");}
  else await tx.marketingSettings.create({data:{businessId,config:json(config),enabledAt}});
  // Pause invalidates queued work, never messages already submitted to Meta.
  if(!config.enabled)await tx.marketingDelivery.updateMany({where:{businessId,status:{in:["PENDING","BLOCKED","FAILED"]}},data:{status:"CANCELLED",error:"Marketing paused by owner."}});
  await tx.auditLog.create({data:{businessId,actorId:userId,action:"MARKETING_SETTINGS_SAVED",entityType:"MarketingSettings",entityId:businessId,metadata:{revision:revision+1,enabled:config.enabled}}});
  return {revision:revision+1};
 }).catch(error=>{if(error instanceof Prisma.PrismaClientKnownRequestError&&error.code==="P2002")throw new ApiError(409,"Marketing settings changed. Refresh before saving.");throw error;});
}
/** One tiny event per new/changed discount, in the existing workspace save. No network or recipient fan-out. */
export async function captureDiscountEvents(tx:Prisma.TransactionClient,businessId:string,data:WorkspaceSnapshotData,previous:WorkspaceSnapshotData){
 // An old dev-server client must never break a financial save during deployment.
 if(!tx.marketingSettings)return;
 const settings=await tx.marketingSettings.findUnique({where:{businessId}});if(!settings)return;
 const config=configOf(settings);if(!config.enabled||!config.offers.enabled)return;
 const old=new Map(((previous["arixa-data:discounts"]??[]) as ManagedPlan[]).map(plan=>[plan.id,plan]));
 const changed=((data["arixa-data:discounts"]??[]) as ManagedPlan[]).filter(plan=>plan.active&&(!old.has(plan.id)||discountSignature(plan)!==discountSignature(old.get(plan.id)!)));
 if(changed.length)await tx.marketingEvent.createMany({skipDuplicates:true,data:changed.map(plan=>({businessId,discountId:plan.id,sourceKey:`discount:${plan.id}:${createHash("sha256").update(discountSignature(plan)).digest("hex")}`,payload:json(plan)}))});
}
/** Bounded, restart-safe planner. It never sends messages or changes client/history data. */
export async function planMarketing(businessId:string,now=new Date()){
 requireMarketingModels();const settings=await prisma.marketingSettings.findUnique({where:{businessId}});if(!settings?.enabledAt||!configOf(settings).enabled)return {queued:0};
 const data=await source(businessId),candidates=marketingCandidates(data.data,configOf(settings),settings.enabledAt,data.events,data.suppressed,now);
 if(!candidates.length)return {queued:0};
 return prisma.$transaction(async tx=>{
  await tx.$queryRaw`SELECT "businessId" FROM "MarketingSettings" WHERE "businessId"=${businessId} FOR UPDATE`;
  const current=await tx.marketingSettings.findUniqueOrThrow({where:{businessId}});if(current.revision!==settings.revision)return {queued:0};
  const cursor=current.plannerCursor%candidates.length,batch=[...candidates.slice(cursor),...candidates.slice(0,cursor)].slice(0,1000);
  const result=await tx.marketingDelivery.createMany({skipDuplicates:true,data:batch.map(candidate=>({...candidate,businessId,payload:json(candidate.payload)}))});
  await tx.marketingSettings.update({where:{businessId},data:{plannerCursor:(cursor+batch.length)%candidates.length}});
  return {queued:result.count};
 });
}
/** Business-level lock reserves daily budget/cooldown and claims an invoice once; network is outside the transaction. */
export async function processMarketingDelivery(id:string,businessId:string,transport:typeof fetch=fetch,now=new Date(),retryFailed=false){
 const statuses=["PENDING","BLOCKED",...(retryFailed?["FAILED"]:[])];
 const initial=await prisma.marketingDelivery.findFirst({where:{id,businessId,status:{in:statuses}}});if(!initial)return;
 const settings=await prisma.marketingSettings.findUnique({where:{businessId}}),current=await source(businessId);
 const eligible=settings&&marketingCandidates(current.data,configOf(settings),settings.enabledAt??now,current.events,current.suppressed,now).find(candidate=>candidate.dedupeKey===initial.dedupeKey&&candidate.phone===initial.phone&&candidate.payload.signature===(initial.payload as {signature:string}).signature);
 if(!eligible){await prisma.marketingDelivery.updateMany({where:{id,businessId,status:{in:statuses}},data:{status:"CANCELLED",error:"Rule, visit, discount, audience or customer permission is no longer eligible."}});return;}
 const payload=initial.payload as {template:string;language:string};
 // Check readiness before reserving paid-message budget. Re-check approval on send.
 const verified=await approvedMarketingTemplate(businessId,payload.template,payload.language,transport);
 if(!verified.config){await prisma.marketingDelivery.updateMany({where:{id,businessId,status:{in:statuses}},data:{status:"BLOCKED",error:verified.error}});return;}
 const claimed=await prisma.$transaction(async tx=>{
  await tx.$queryRaw`SELECT "businessId" FROM "MarketingSettings" WHERE "businessId"=${businessId} FOR UPDATE`;
  const [settings,row,workspace,suppression,events]=await Promise.all([tx.marketingSettings.findUnique({where:{businessId}}),tx.marketingDelivery.findFirst({where:{id,businessId,status:{in:statuses}}}),tx.workspaceSnapshot.findUnique({where:{businessId}}),tx.marketingSuppression.findUnique({where:{businessId_phone:{businessId,phone:initial.phone}}}),tx.marketingEvent.findMany({where:{businessId},take:500,orderBy:{createdAt:"desc"}})]);
  if(!row||!settings)return null;const config=configOf(settings),data=(workspace?.data??{}) as WorkspaceSnapshotData;
  const candidate=marketingCandidates(data,config,settings.enabledAt??now,events.map(event=>({...event,payload:event.payload as unknown as ManagedPlan})),new Set(suppression?[suppression.phone]:[]),now).find(candidate=>candidate.dedupeKey===row.dedupeKey);
  if(!candidate||candidate.phone!==row.phone||candidate.payload.signature!==(row.payload as {signature:string}).signature){await tx.marketingDelivery.update({where:{id},data:{status:"CANCELLED",error:"Rule, visit, discount, audience or customer permission is no longer eligible."}});return null;}
  if(!marketingWindow(config,now))return null;
  const [daily,recent]=await Promise.all([tx.marketingDelivery.count({where:{businessId,claimedAt:{gte:marketingDayStart(now)}}}),tx.marketingDelivery.findFirst({where:{businessId,phone:row.phone,claimedAt:{gte:new Date(now.getTime()-config.cooldownDays*86400000)},status:{in:["SENDING","ACCEPTED","DELIVERED","READ","UNKNOWN"]}}})]);
  if(daily>=config.dailyLimit||recent){await tx.marketingDelivery.update({where:{id},data:{error:daily>=config.dailyLimit?"Daily marketing send limit reached.":"Customer frequency limit: waiting for cooldown."}});return null;}
  const changed=await tx.marketingDelivery.updateMany({where:{id,businessId,status:{in:statuses}},data:{status:"SENDING",attempts:{increment:1},claimedAt:now,error:null,providerMessageId:null,payload:json(candidate.payload)}});if(changed.count!==1)return null;
  const account=await tx.business.findUniqueOrThrow({where:{id:businessId},select:{name:true}});
  return {attempt:row.attempts+1,phone:row.phone,payload:candidate.payload,parameters:[candidate.payload.customer,account.name,candidate.payload.details,verified.config!.baseUrl+"/book/"+businessId]};
 });
 if(!claimed)return;
 const result=await sendMarketingTemplate(businessId,claimed.phone,claimed.payload.template,claimed.payload.language,claimed.parameters,`marketing:${id}:${claimed.attempt}`,transport);
 await prisma.marketingDelivery.updateMany({where:{id,businessId,status:"SENDING"},data:{status:result.status,error:result.error??null,providerMessageId:"messageId" in result?result.messageId:null}});
}
export async function runMarketing(businessId:string,now=new Date(),transport:typeof fetch=fetch){
 const planned=await planMarketing(businessId,now);
 const rows=await prisma.marketingDelivery.findMany({where:{businessId,status:{in:["PENDING","BLOCKED"]}},orderBy:{updatedAt:"asc"},take:25,select:{id:true}});
 for(const row of rows)await processMarketingDelivery(row.id,businessId,transport,now);
 return {...planned,checked:rows.length};
}
export async function suppressMarketing(businessId:string,phone:string,reason:string){
 await prisma.$transaction(async tx=>{
  await tx.marketingSuppression.upsert({where:{businessId_phone:{businessId,phone}},create:{businessId,phone,reason},update:{reason}});
  await tx.marketingDelivery.updateMany({where:{businessId,phone,status:{in:["PENDING","BLOCKED","FAILED"]}},data:{status:"CANCELLED",error:"Customer opted out of marketing."}});
 });
}
