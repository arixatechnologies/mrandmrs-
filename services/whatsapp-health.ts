import { createHash } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { invoiceWhatsAppEnabled } from '@/lib/invoice-receipts';
import { effectiveReceiptStatus, invoiceWhatsAppProblem } from '@/lib/invoice-whatsapp-status';
import type { WorkspaceSnapshotData } from '@/lib/workspace-snapshot';
import { approvedInvoiceTemplate, invoiceWhatsAppConfig } from './whatsapp-invoice';

type ProviderHealth = {ok:boolean; detail:string};
export type WhatsAppBillingHealth = {
  state:'off'|'setup'|'error'|'attention'|'ready';
  title:string;
  message:string;
  checkedAt:string;
  issues:{transactionId:string;invoice:string;status:string}[];
};
// Bounded, credential-keyed cache coalesces tabs/operators. All provider calls
// here are GET-only; this monitor must never send a message or run a worker.
const checks = new Map<string,{until:number; result:Promise<ProviderHealth>}>();
async function providerHealth(businessId:string, transport:typeof fetch, now:number) {
  const {config,error} = invoiceWhatsAppConfig(businessId);
  const account = process.env.WHATSAPP_BUSINESS_ACCOUNT_ID;
  if (!config || !account || !/^\d+$/.test(account)) return {ok:false,detail:error || 'The WhatsApp account ID is missing.'};
  const key = createHash('sha256').update(JSON.stringify([businessId,config,account])).digest('hex');
  const cached = checks.get(key);
  if (cached && cached.until > now) return cached.result;
  if (checks.size >= 50) checks.clear();
  const result = (async ():Promise<ProviderHealth> => {
    try {
      const response = await transport(`https://graph.facebook.com/${config.version}/${config.phoneId}?fields=id,status`, {method:'GET',headers:{Authorization:`Bearer ${config.accessToken}`},signal:AbortSignal.timeout(8000),redirect:'error'});
      const body = await response.json();
      if (!response.ok) return {ok:false,detail:Number(body?.error?.code) === 190 ? 'The WhatsApp access token is invalid or expired. Contact your developer to reconnect it.' : 'Meta rejected the connection check. Contact your developer to check account access and permissions.'};
      if (body.id !== config.phoneId || body.status !== 'CONNECTED') return {ok:false,detail:'The sending number is not connected to the WhatsApp API. Contact your developer.'};
      const template = await approvedInvoiceTemplate(config,account,transport);
      return template.ok ? {ok:true,detail:''} : {ok:false,detail:template.error};
    } catch { return {ok:false,detail:'The WhatsApp API could not be reached. Check the connection; contact your developer if this continues.'}; }
  })();
  checks.set(key,{until:now+60_000,result});
  return result;
}

export async function whatsappBillingHealth(businessId:string, transport:typeof fetch=fetch, now=Date.now()):Promise<WhatsAppBillingHealth> {
  const snapshot = await prisma.workspaceSnapshot.findUnique({where:{businessId},select:{data:true}});
  const data = (snapshot?.data ?? {}) as WorkspaceSnapshotData;
  const rows = await prisma.invoiceReceipt.findMany({where:{businessId,revokedAt:null,createdAt:{gte:new Date(now-7*86400000)},OR:[
    {status:{in:['BLOCKED','FAILED','UNKNOWN']}},
    {status:'PENDING',createdAt:{lte:new Date(now-120_000)}},
    {status:'SENDING',claimedAt:{lte:new Date(now-60_000)}},
    {status:'ACCEPTED',OR:[{claimedAt:{lte:new Date(now-300_000)}},{claimedAt:null,createdAt:{lte:new Date(now-300_000)}}]},
  ]},orderBy:{createdAt:'desc'},take:20,select:{transactionId:true,invoiceNumber:true,status:true,createdAt:true,claimedAt:true}});
  const issues = rows.filter(row=>invoiceWhatsAppProblem({...row,createdAt:row.createdAt.toISOString(),claimedAt:row.claimedAt?.toISOString()},now)).map(row=>({transactionId:row.transactionId,invoice:row.invoiceNumber,status:effectiveReceiptStatus(row,now)}));
  const common = {checkedAt:new Date(now).toISOString(),issues};
  if (!invoiceWhatsAppEnabled(data)) return {...common,state:issues.length?'attention':'off',title:issues.length?'Some automatic WhatsApp bills need attention':'Automatic WhatsApp billing is off',message:'Automatic invoice notifications are disabled. Use manual WhatsApp sharing with customer permission, or ask your developer to finish the setup.'};
  const {config,error} = invoiceWhatsAppConfig(businessId);
  if (!config || !process.env.WHATSAPP_BUSINESS_ACCOUNT_ID || !process.env.WHATSAPP_APP_SECRET || !process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || !process.env.AUTH_SECRET || Buffer.byteLength(process.env.AUTH_SECRET)<32) return {...common,state:'setup',title:'Automatic WhatsApp billing setup is incomplete',message:'Contact your developer to finish the WhatsApp API, approved bill template, public PDF URL and delivery webhook setup. You can share bills manually. '+(error || '')};
  const provider = await providerHealth(businessId,transport,now);
  if (!provider.ok) return {...common,state:'error',title:'Automatic WhatsApp messaging is not working',message:provider.detail+' Send bills manually while this is being fixed.'};
  if (issues.length) return {...common,state:'attention',title:'Some WhatsApp bills were not sent or delivery is unconfirmed',message:'The API connection is available, but individual bills need checking. Contact your developer about repeated failures. Check the customer’s chat before retrying or sharing manually.'};
  return {...common,state:'ready',title:'WhatsApp API connection is available',message:'Connection and template checks passed. Each bill’s delivery is confirmed separately by WhatsApp.'};
}
