import { invoiceWhatsAppConfig } from "./whatsapp-invoice";

export async function approvedMarketingTemplate(businessId:string,name:string,language:string,transport:typeof fetch=fetch){
 const {config,error}=invoiceWhatsAppConfig(businessId,{...process.env,WHATSAPP_INVOICE_TEMPLATE:name,WHATSAPP_INVOICE_LANGUAGE:language});
 if(!config)return {error:error??"Connect WhatsApp first."};
 const account=process.env.WHATSAPP_BUSINESS_ACCOUNT_ID;
 if(!account||!/^\d+$/.test(account))return {error:"Configure WHATSAPP_BUSINESS_ACCOUNT_ID to verify approved MARKETING templates."};
 try{
  const url=new URL(`https://graph.facebook.com/${config.version}/${account}/message_templates`);url.searchParams.set("name",name);url.searchParams.set("fields","name,language,status,category,components");url.searchParams.set("limit","100");
  const response=await transport(url,{headers:{Authorization:`Bearer ${config.accessToken}`},signal:AbortSignal.timeout(8000),redirect:"error"});
  const result=await response.json();
  const item=Array.isArray(result?.data)?result.data.find((row:{name:string;language:string})=>row.name===name&&row.language===language):null;
  if(!response.ok||!item||item.status!=="APPROVED"||item.category!=="MARKETING")return {error:"Meta must approve this exact template/language in the MARKETING category before sending."};
  const body=item.components?.find((row:{type:string})=>row.type==="BODY")?.text;
  // Only a plain-text template with four positional body values is supported.
  // Dynamic header/media/URL buttons need a different payload, so fail closed.
  if(typeof body!=="string"||JSON.stringify([...new Set(body.match(/\{\{[^{}]*\}\}/g)??[])].sort())!==JSON.stringify(["{{1}}","{{2}}","{{3}}","{{4}}"])
    ||item.components.some((row:{type:string;text?:string;buttons?:{type:string;url?:string}[]})=>row.type==="HEADER"||row.buttons?.some(button=>button.type!=="QUICK_REPLY")))return {error:"Use a plain-text MARKETING template with body parameters 1–4 and optional static quick-reply buttons only."};
  if(!/\bSTOP\b/i.test(body))return {error:"The approved template must explain that the customer can reply STOP to opt out."};
  return {config,body};
 }catch{return {error:"Could not verify Meta template approval. Nothing was sent."};}
}
export async function sendMarketingTemplate(businessId:string,phone:string,template:string,language:string,parameters:string[],tracking:string,transport:typeof fetch=fetch){
 const verified=await approvedMarketingTemplate(businessId,template,language,transport);
 if(!verified.config)return {status:"BLOCKED" as const,error:verified.error};
 const config=verified.config;
 try{
  const response=await transport(`https://graph.facebook.com/${config.version}/${config.phoneId}/messages`,{method:"POST",headers:{Authorization:`Bearer ${config.accessToken}`,"Content-Type":"application/json"},signal:AbortSignal.timeout(8000),redirect:"error",body:JSON.stringify({messaging_product:"whatsapp",to:phone,type:"template",biz_opaque_callback_data:tracking,template:{name:template,language:{code:language},components:[{type:"body",parameters:parameters.map(text=>({type:"text",text}))}]}})});
  const result=await response.json().catch(()=>null);
  const id=result?.messages?.[0]?.id;
  if(response.ok&&typeof id==="string"&&id.startsWith("wamid.")&&id.length<=512)return {status:"ACCEPTED" as const,messageId:id};
  if(response.status>=500||response.ok)return {status:"UNKNOWN" as const,error:"Acceptance is unconfirmed. No automatic resend; check WhatsApp Manager."};
  return {status:"FAILED" as const,error:`Meta rejected the marketing message${Number.isSafeInteger(result?.error?.code)?` (code ${result.error.code})`:""}. Check the approved template, opt-in and account.`};
 }catch{return {status:"UNKNOWN" as const,error:"Acceptance is unconfirmed after a connection error. Check WhatsApp Manager before any resend."};}
}
