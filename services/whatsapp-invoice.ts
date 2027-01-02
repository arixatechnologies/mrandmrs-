import { receiptPhone, type ReceiptDocument } from "@/lib/invoice-receipts";
import { isIP } from "node:net";
import { invoiceDiagnosticSecrets, invoiceMetaDiagnostic, invoiceMetaFailureMessage } from "@/lib/whatsapp-invoice-diagnostics";

export type InvoiceWhatsAppConfig={accessToken:string;phoneId:string;version:string;template:string;language:string;baseUrl:string;format?:"link"|"document"};
export function invoiceWhatsAppConfig(businessId:string,env:Readonly<Record<string,string|undefined>>=process.env):{config?:InvoiceWhatsAppConfig;error?:string} {
  if(env.WHATSAPP_WORKSPACE_BUSINESS_ID!==businessId)return {error:"WhatsApp is not connected to this business. Configure the business binding and Meta credentials."};
  const accessToken=env.WHATSAPP_ACCESS_TOKEN,phoneId=env.WHATSAPP_PHONE_NUMBER_ID,version=env.WHATSAPP_API_VERSION,template=env.WHATSAPP_INVOICE_TEMPLATE,language=env.WHATSAPP_INVOICE_LANGUAGE,baseUrl=env.INVOICE_PUBLIC_URL;
  if(!accessToken||!phoneId||!version||!template||!language||!baseUrl)return {error:"WhatsApp invoice sending is not configured. Meta credentials, approved template and public HTTPS URL are required."};
  try {const url=new URL(baseUrl);if(url.protocol!=="https:"||url.username||url.password||url.port||url.pathname!=="/"||url.search||url.hash||!url.hostname.includes(".")||isIP(url.hostname.replace(/^\[|\]$/g,""))||/\.(localhost|local|internal|invalid|test)$/i.test(url.hostname))throw new Error();}
  catch{return {error:"INVOICE_PUBLIC_URL must be your public HTTPS origin, not localhost or a private address."};}
  if(!/^\d+$/.test(phoneId)||!/^v\d+\.0$/.test(version)||!/^\w{1,512}$/.test(template)||!/^\w{2,12}$/.test(language))return {error:"Check the WhatsApp phone ID, API version, template name and language."};
  const format=env.WHATSAPP_INVOICE_FORMAT||"link";
  if(format!=="link"&&format!=="document")return {error:"WHATSAPP_INVOICE_FORMAT must be document (PDF attachment) or link."};
  return {config:{accessToken,phoneId,version,template,language,baseUrl:new URL(baseUrl).origin,format}};
}

/** Read-only Meta lookup; an invoice must never accidentally use a marketing template. */
export async function approvedInvoiceTemplate(config:InvoiceWhatsAppConfig,accountId=process.env.WHATSAPP_BUSINESS_ACCOUNT_ID,transport:typeof fetch=fetch):Promise<{ok:true}|{ok:false;error:string}> {
  if(!accountId||!/^\d+$/.test(accountId))return {ok:false,error:"Configure WHATSAPP_BUSINESS_ACCOUNT_ID to verify the approved UTILITY invoice template."};
  try {
    const url=new URL(`https://graph.facebook.com/${config.version}/${accountId}/message_templates`);
    url.searchParams.set("name",config.template);url.searchParams.set("fields","name,language,status,category,components");url.searchParams.set("limit","100");
    const response=await transport(url,{headers:{Authorization:`Bearer ${config.accessToken}`},signal:AbortSignal.timeout(8000),redirect:"error"});
    const result=await response.json();
    const item=Array.isArray(result?.data)?result.data.find((row:{name?:string;language?:string})=>row?.name===config.template&&row.language===config.language):null;
    if(!response.ok||!item||item.status!=="APPROVED"||item.category!=="UTILITY")return {ok:false,error:"Meta must approve this exact invoice template and language in the UTILITY category before sending."};
    const components=Array.isArray(item.components)?item.components:[];
    const body=components.filter((row:{type?:string})=>row?.type==="BODY"),headers=components.filter((row:{type?:string})=>row?.type==="HEADER");
    const expected=config.format==="document"?["{{1}}","{{2}}","{{3}}"]:["{{1}}","{{2}}","{{3}}","{{4}}"];
    const parameters=body.length===1&&typeof body[0].text==="string"?[...new Set(body[0].text.match(/\{\{[^{}]*\}\}/g)??[])].sort():[];
    const validHeader=config.format==="document"?headers.length===1&&headers[0].format==="DOCUMENT":headers.length===0;
    if(!validHeader||JSON.stringify(parameters)!==JSON.stringify(expected)||components.some((row:{type?:string;text?:string})=>!['HEADER','BODY','FOOTER'].includes(row?.type??'')||row.type==='FOOTER'&&/\{\{/.test(row.text??'')))return {ok:false,error:config.format==="document"?"Use a DOCUMENT header and body parameters {{1}} customer, {{2}} business, {{3}} invoice; no buttons or other dynamic fields.":"Use a plain-text body with {{1}} customer, {{2}} business, {{3}} invoice, {{4}} PDF link; no header or buttons."};
    return {ok:true};
  }catch{return {ok:false,error:"Could not verify Meta invoice template approval. No message was sent."};}
}

export async function submitWhatsAppInvoice(config:InvoiceWhatsAppConfig,phone:string,url:string,document:ReceiptDocument,transport:typeof fetch=fetch,tracking?:string):Promise<{status:"ACCEPTED"|"FAILED"|"UNKNOWN";messageId?:string;error?:string}> {
  const savedPhone=receiptPhone(document.customerPhone??"");
  if(receiptPhone(phone)!==phone||savedPhone&&savedPhone!==phone)return {status:"FAILED",error:"The WhatsApp recipient does not match this customer's invoice phone number."};
  try {const pdf=new URL(url);if(pdf.protocol!=="https:"||pdf.origin!==config.baseUrl||pdf.username||pdf.password)throw new Error();}
  catch{return {status:"FAILED",error:"The invoice must use this business's public HTTPS download URL."};}
  const parameters=[document.customer,document.business.name,document.invoice,...(config.format==="document"?[]:[url])].map(text=>({type:"text",text}));
  const components=[...(config.format==="document"?[{type:"header",parameters:[{type:"document",document:{link:url,filename:(document.invoice.replace(/[^a-zA-Z0-9_.-]/g,"-").slice(0,100)||"Invoice")+".pdf"}}]}]:[]),{type:"body",parameters}];
  try {
    const response=await transport(`https://graph.facebook.com/${config.version}/${config.phoneId}/messages`,{method:"POST",headers:{Authorization:`Bearer ${config.accessToken}`,"Content-Type":"application/json"},signal:AbortSignal.timeout(8000),redirect:"error",body:JSON.stringify({messaging_product:"whatsapp",to:phone,type:"template",...(tracking?{biz_opaque_callback_data:tracking}:{}),template:{name:config.template,language:{code:config.language},components}})});
    const result=await response.json().catch(()=>null);
    if(response.ok&&typeof result?.messages?.[0]?.id==="string"&&result.messages[0].id.startsWith("wamid.")&&result.messages[0].id.length<=512)return {status:"ACCEPTED",messageId:result.messages[0].id};
    // A server/network failure may occur after Meta accepted a send. Do not replay it automatically.
    const diagnostic=invoiceMetaDiagnostic(result,"api",response.status,[...invoiceDiagnosticSecrets(),config.accessToken,phone,url,tracking,JSON.stringify(document)]);
    if(response.status>=500||response.ok){
      console.warn("WhatsApp invoice acceptance unconfirmed",diagnostic);
      return {status:"UNKNOWN",error:"WhatsApp acceptance is unconfirmed. Check WhatsApp Manager before attempting another send."};
    }
    console.warn("WhatsApp invoice send rejected",diagnostic);
    return {status:"FAILED",error:invoiceMetaFailureMessage(diagnostic)};
  } catch {return {status:"UNKNOWN",error:"WhatsApp acceptance is unconfirmed after a connection timeout. No automatic resend was attempted."};}
}
