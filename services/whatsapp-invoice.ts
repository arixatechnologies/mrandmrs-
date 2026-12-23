import type { ReceiptDocument } from "@/lib/invoice-receipts";
import { isIP } from "node:net";

export type InvoiceWhatsAppConfig={accessToken:string;phoneId:string;version:string;template:string;language:string;baseUrl:string};
export function invoiceWhatsAppConfig(businessId:string,env:Readonly<Record<string,string|undefined>>=process.env):{config?:InvoiceWhatsAppConfig;error?:string} {
  if(env.WHATSAPP_WORKSPACE_BUSINESS_ID!==businessId)return {error:"WhatsApp is not connected to this business. Configure the business binding and Meta credentials."};
  const accessToken=env.WHATSAPP_ACCESS_TOKEN,phoneId=env.WHATSAPP_PHONE_NUMBER_ID,version=env.WHATSAPP_API_VERSION,template=env.WHATSAPP_INVOICE_TEMPLATE,language=env.WHATSAPP_INVOICE_LANGUAGE,baseUrl=env.INVOICE_PUBLIC_URL;
  if(!accessToken||!phoneId||!version||!template||!language||!baseUrl)return {error:"WhatsApp invoice sending is not configured. Meta credentials, approved template and public HTTPS URL are required."};
  try {const url=new URL(baseUrl);if(url.protocol!=="https:"||url.username||url.password||url.port||url.pathname!=="/"||url.search||url.hash||!url.hostname.includes(".")||isIP(url.hostname.replace(/^\[|\]$/g,""))||/\.(localhost|local|internal|invalid|test)$/i.test(url.hostname))throw new Error();}
  catch{return {error:"INVOICE_PUBLIC_URL must be your public HTTPS origin, not localhost or a private address."};}
  if(!/^\d+$/.test(phoneId)||!/^v\d+\.0$/.test(version)||!/^\w{1,512}$/.test(template)||!/^\w{2,12}$/.test(language))return {error:"Check the WhatsApp phone ID, API version, template name and language."};
  return {config:{accessToken,phoneId,version,template,language,baseUrl:new URL(baseUrl).origin}};
}
export async function submitWhatsAppInvoice(config:InvoiceWhatsAppConfig,phone:string,url:string,document:ReceiptDocument,transport:typeof fetch=fetch,tracking?:string):Promise<{status:"ACCEPTED"|"FAILED"|"UNKNOWN";messageId?:string;error?:string}> {
  try {
    const response=await transport(`https://graph.facebook.com/${config.version}/${config.phoneId}/messages`,{method:"POST",headers:{Authorization:`Bearer ${config.accessToken}`,"Content-Type":"application/json"},signal:AbortSignal.timeout(8000),body:JSON.stringify({messaging_product:"whatsapp",to:phone,type:"template",...(tracking?{biz_opaque_callback_data:tracking}:{}),template:{name:config.template,language:{code:config.language},components:[{type:"body",parameters:[document.customer,document.business.name,document.invoice,url].map(text=>({type:"text",text}))}]}})});
    const result=await response.json().catch(()=>null);
    if(response.ok&&typeof result?.messages?.[0]?.id==="string"&&result.messages[0].id.startsWith("wamid."))return {status:"ACCEPTED",messageId:result.messages[0].id};
    // A server/network failure may occur after Meta accepted a send. Do not replay it automatically.
    if(response.status>=500||response.ok)return {status:"UNKNOWN",error:"WhatsApp acceptance is unconfirmed. Check WhatsApp Manager before attempting another send."};
    return {status:"FAILED",error:`WhatsApp rejected the invoice message${Number.isSafeInteger(result?.error?.code)?` (code ${result.error.code})`:""}. Check the approved template, recipient and account configuration.`};
  } catch {return {status:"UNKNOWN",error:"WhatsApp acceptance is unconfirmed after a connection timeout. No automatic resend was attempted."};}
}
