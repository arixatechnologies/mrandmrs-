import { z } from "zod";
import { indiaDate, shiftDate, type Transaction } from "./transactions";
import type { Appointment, Client, ManagedPlan, WorkspaceCollections } from "./workspace-data";
import type { WorkspaceSnapshotData } from "./workspace-snapshot";
import { receiptPhone } from "./invoice-receipts";
import { segmentedClients } from "./client-segmentation";
import { membershipReports } from "./client-operational-reports";

export const marketingAudiences=["all","active","inactive","churn","active-members"] as const;
const template=z.string().trim().regex(/^[a-z0-9_]{1,100}$/,"Use the exact approved Meta template name.");
const language=z.string().regex(/^[a-z]{2,3}(?:_[A-Z]{2})?$/);
export const marketingRuleSchema=z.object({
 id:z.string().uuid(),name:z.string().trim().min(1).max(120),enabled:z.boolean(),
 kind:z.enum(["visit","service"]),serviceIds:z.array(z.number().int().positive()).max(100),
 days:z.number().int().min(1).max(365),repeatDays:z.number().int().min(1).max(365),maxReminders:z.number().int().min(1).max(10),
 audience:z.enum(marketingAudiences),template,language,
}).strict().refine(rule=>rule.kind!=="service"||rule.serviceIds.length>0,"Choose at least one service.").refine(rule=>new Set(rule.serviceIds).size===rule.serviceIds.length,"Service IDs must be unique.");
export const marketingConfigSchema=z.object({
 enabled:z.boolean(),sendHour:z.number().int().min(9).max(18),endHour:z.number().int().min(10).max(21),
 cooldownDays:z.number().int().min(1).max(30),dailyLimit:z.number().int().min(1).max(5000),
 rules:z.array(marketingRuleSchema).max(30),
 offers:z.object({enabled:z.boolean(),audience:z.enum(marketingAudiences),template:z.string().trim().max(100),language}).strict(),
}).strict().superRefine((config,ctx)=>{
 if(config.endHour<=config.sendHour)ctx.addIssue({code:"custom",message:"End hour must be after start hour."});
 if(new Set(config.rules.map(rule=>rule.id)).size!==config.rules.length)ctx.addIssue({code:"custom",message:"Rule IDs must be unique."});
 if(config.offers.enabled&&!template.safeParse(config.offers.template).success)ctx.addIssue({code:"custom",message:"Enter the approved discount template name."});
});
export type MarketingConfig=z.infer<typeof marketingConfigSchema>;
export type MarketingRule=MarketingConfig["rules"][number];
export const defaultMarketingConfig:MarketingConfig={enabled:false,sendHour:10,endHour:19,cooldownDays:7,dailyLimit:100,rules:[],offers:{enabled:false,audience:"all",template:"",language:"en"}};
export type MarketingEventInput={id:string;discountId:number;payload:ManagedPlan;createdAt:Date};
export type MarketingCandidate={dedupeKey:string;clientId:number;phone:string;kind:"REMINDER"|"OFFER";ruleId?:string;eventId?:string;payload:{customer:string;details:string;template:string;language:string;signature:string;visitDate?:string;cycle?:number}};
export const discountSignature=(plan:ManagedPlan)=>JSON.stringify([plan.id,plan.name,plan.value,plan.type,plan.minimum??0,plan.validFrom??"",plan.validTill??"",plan.services,plan.active]);
export const ruleSignature=(rule:MarketingRule)=>JSON.stringify([rule.kind,rule.serviceIds.slice().sort((a,b)=>a-b),rule.days,rule.repeatDays,rule.maxReminders,rule.audience,rule.template,rule.language]);
const day=(value:string)=>Date.parse(value+"T00:00:00Z")/86400000;
const serviceId=(id:string)=>/^service-(\d+)$/.exec(id)?.[1];
type Visit={date:string;serviceIds:number[];names:string[]};
export function clientServiceVisits(client:Client,data:WorkspaceSnapshotData,today:string):Visit[]{
 const phone=receiptPhone(client.phone),sales=(data["arixa-checkout-transactions"]??[]) as Transaction[];
 const visits:Visit[]=sales.filter(sale=>sale.paymentStatus==="Paid"&&sale.customer&&receiptPhone(sale.customer.phone)===phone).flatMap(sale=>{
  const lines=sale.lines.filter(line=>!line.prepaid&&!line.giftCard&&(serviceId(line.id)||/^quick-service-/.test(line.id)));
  return lines.length?[{date:indiaDate(sale.createdAt),serviceIds:lines.flatMap(line=>serviceId(line.id)?[Number(serviceId(line.id))]:[]),names:lines.map(line=>line.name)}]:[];
 });
 const appointments=(data["arixa-data:appointments"]??[]) as Appointment[];
 for(const appointment of appointments)if(appointment.status==="Completed"&&appointment.clientId===client.id){
  const ids=appointment.items?.flatMap(item=>item.serviceId?[item.serviceId]:[])??(appointment.serviceId?[appointment.serviceId]:[]);
  visits.push({date:appointment.date,serviceIds:ids,names:appointment.items?.map(item=>item.name)??[appointment.service]});
 }
 return visits.filter(visit=>/^\d{4}-\d{2}-\d{2}$/.test(visit.date)&&visit.date<=today).sort((a,b)=>b.date.localeCompare(a.date));
}
export function marketingWindow(config:MarketingConfig,now:Date){const local=new Date(now.getTime()+330*60000);return local.getUTCHours()>=config.sendHour&&local.getUTCHours()<config.endHour;}
export function marketingDayStart(now:Date){return new Date(indiaDate(now.toISOString())+"T00:00:00+05:30");}
export function marketingCandidates(data:WorkspaceSnapshotData,config:MarketingConfig,enabledAt:Date,events:MarketingEventInput[],suppressed:ReadonlySet<string>,now=new Date()):MarketingCandidate[]{
 if(!config.enabled||((data["arixa-data:channelSettings"]??[]) as WorkspaceCollections["channelSettings"]).some(channel=>channel.id==="whatsapp"&&channel.inactive))return [];
 const today=indiaDate(now.toISOString()),start=indiaDate(enabledAt.toISOString()),sales=(data["arixa-checkout-transactions"]??[]) as Transaction[];
 const clients=segmentedClients((data["arixa-data:clients"]??[]) as Client[],sales,(data["arixa-data:operationalSettings"]??[]) as WorkspaceCollections["operationalSettings"],today);
 const members=new Set(membershipReports(sales,today).rows.filter(row=>row.active).map(row=>receiptPhone(row.phone)));
 const eligible=(client:Client,audience:string)=>client.segment!=="lead"&&(audience==="all"||audience==="active-members"&&members.has(receiptPhone(client.phone))||audience===client.segment);
 const plans=(data["arixa-data:discounts"]??[]) as ManagedPlan[],appointments=(data["arixa-data:appointments"]??[]) as Appointment[];
 const results:MarketingCandidate[]=[];
 for(const client of clients){
  const phone=receiptPhone(client.phone);if(client.importedPhoneUnverified===true||!phone||client.marketingWhatsAppNotification!==true||suppressed.has(phone))continue;
  const visits=clientServiceVisits(client,data,today);
  for(const rule of config.rules){
   if(!rule.enabled||!eligible(client,rule.audience))continue;
   const visit=visits.find(visit=>rule.kind==="visit"||visit.serviceIds.some(id=>rule.serviceIds.includes(id)));if(!visit)continue;
   const elapsed=day(today)-day(visit.date);if(elapsed<rule.days)continue;
   const cycle=Math.floor((elapsed-rule.days)/rule.repeatDays)+1;if(cycle>rule.maxReminders)continue;
   const due=shiftDate(visit.date,rule.days+(cycle-1)*rule.repeatDays);if(due<start)continue;
   if(appointments.some(appointment=>appointment.clientId===client.id&&appointment.date>=today&&["Booked","Confirmed","In Service"].includes(appointment.status)&&(rule.kind==="visit"||[appointment.serviceId,...(appointment.items??[]).map(item=>item.serviceId)].some(id=>id!==undefined&&rule.serviceIds.includes(id)))))continue;
   const names=rule.kind==="service"?((data["arixa-data:services"]??[]) as WorkspaceCollections["services"]).filter(service=>rule.serviceIds.includes(service.id)&&visit.serviceIds.includes(service.id)).map(service=>service.name):visit.names;
   results.push({dedupeKey:`reminder:${rule.id}:${client.id}:${visit.date}:${cycle}`,clientId:client.id,phone,kind:"REMINDER",ruleId:rule.id,payload:{customer:client.name,details:`It has been ${elapsed} days since your ${names.join(", ")||"salon service"} visit on ${visit.date}. We would love to see you again.`,template:rule.template,language:rule.language,signature:ruleSignature(rule),visitDate:visit.date,cycle}});
  }
  if(config.offers.enabled&&eligible(client,config.offers.audience))for(const event of events){
   if(event.createdAt<enabledAt)continue;
   const plan=plans.find(plan=>plan.id===event.discountId);
   if(!plan?.active||discountSignature(plan)!==discountSignature(event.payload)||plan.validFrom&&plan.validFrom>today||plan.validTill&&plan.validTill<today)continue;
   const detail=`${plan.name}: ${plan.type==="Percentage"?`${plan.value}%`:`INR ${plan.value}`} off ${plan.services||"eligible services"}.${plan.minimum?` Minimum bill INR ${plan.minimum}.`:""}${plan.validFrom?` From ${plan.validFrom}.`:""}${plan.validTill?` Valid through ${plan.validTill}.`:""}`;
   results.push({dedupeKey:`offer:${event.id}:${client.id}`,clientId:client.id,phone,kind:"OFFER",eventId:event.id,payload:{customer:client.name,details:detail,template:config.offers.template,language:config.offers.language,signature:discountSignature(plan)}});
  }
 }
 return results;
}
