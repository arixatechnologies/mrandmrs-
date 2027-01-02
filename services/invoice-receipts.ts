import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api";
import { completedReceiptTransactions, hasInvoiceReceiptConsent, invoiceWhatsAppEnabled, receiptDocument, receiptPhone, type ReceiptDocument } from "@/lib/invoice-receipts";
import type { Transaction } from "@/lib/transactions";
import type { Client } from "@/lib/workspace-data";
import { receiptToken } from "@/lib/invoice-receipt-token";
import type { WorkspaceSnapshotData } from "@/lib/workspace-snapshot";
import { approvedInvoiceTemplate, invoiceWhatsAppConfig, submitWhatsAppInvoice } from "./whatsapp-invoice";
import { requireSession } from "./session";
import { applyInvoiceBranding } from "./invoice-branding";

export async function requireReceiptSession(headers:Headers) {
  const session=await requireSession(headers);
  if(!session.canOwner&&!session.checkoutOnly)throw new ApiError(403,"Checkout access is required.");
  const allowed=session.membership.permittedLocationIds;
  if(allowed.length&&await prisma.location.count({where:{businessId:session.businessId,id:{notIn:allowed}}}))throw new ApiError(403,"Access to every business location is required.");
  return session;
}

/** Called inside the same transaction that commits the paid invoice. No network IO. */
export async function enqueueInvoiceReceipts(tx:Prisma.TransactionClient,businessId:string,businessName:string,data:WorkspaceSnapshotData,previous:WorkspaceSnapshotData) {
  const oldClients=new Map(((previous["arixa-data:clients"]??[]) as Client[]).map(client=>[client.id,client]));
  const withdrawn=((data["arixa-data:clients"]??[]) as Client[]).filter(client=>client.invoiceWhatsAppNotification===false&&oldClients.get(client.id)?.invoiceWhatsAppNotification!==false).map(client=>receiptPhone(client.phone)).filter((phone):phone is string=>phone!==null);
  if(withdrawn.length)await tx.invoiceReceipt.updateMany({where:{businessId,customerPhone:{in:withdrawn},status:{in:["PENDING","BLOCKED","FAILED"]}},data:{status:"CANCELLED",error:"WhatsApp bill sending was cancelled because customer permission was withdrawn."}});
  const completed=completedReceiptTransactions(data,previous);
  if(!completed.length)return [];
  const configuration=invoiceWhatsAppConfig(businessId),enabled=invoiceWhatsAppEnabled(data);
  const error=!enabled?"Enable Digital Invoice / Receipt via WhatsApp in Settings → Automated messages → Client.":configuration.error;
  await tx.invoiceReceipt.createMany({skipDuplicates:true,data:completed.map(record=>({id:"c"+randomBytes(12).toString("hex"),businessId,transactionId:record.id,invoiceNumber:record.invoice,customerPhone:receiptPhone(record.customer!.phone)!,document:applyInvoiceBranding(receiptDocument(record,data,businessName),businessId) as unknown as Prisma.InputJsonValue,status:error?"BLOCKED":"PENDING",error,expiresAt:new Date(Date.now()+30*86400000)}))});
  return tx.invoiceReceipt.findMany({where:{businessId,transactionId:{in:completed.map(row=>row.id)}},select:{id:true,transactionId:true,status:true,error:true}});
}

export async function receiptLink(receipt:{id:string;expiresAt:Date}) {
  const origin=new URL(process.env.INVOICE_PUBLIC_URL||process.env.NEXTAUTH_URL||"http://localhost:3000").origin;
  return `${origin}/api/invoice-receipts/download/${await receiptToken(receipt)}`;
}

/** A database claim prevents parallel requests/workers from submitting the same receipt. */
export async function processInvoiceReceipt(id:string,businessId:string,allowFailed=false,transport:typeof fetch=fetch) {
  const receipt=await prisma.invoiceReceipt.findFirst({where:{id,businessId}});
  if(!receipt||receipt.revokedAt||!["PENDING","BLOCKED",...(allowFailed?["FAILED"]:[])].includes(receipt.status))return;
  const {config,error}=invoiceWhatsAppConfig(businessId);
  const workspace=await prisma.workspaceSnapshot.findUnique({where:{businessId}});
  const data=(workspace?.data??{}) as WorkspaceSnapshotData;
  const transaction=((data["arixa-checkout-transactions"]??[]) as Transaction[]).find(row=>row.id===receipt.transactionId);
  const allowed=transaction&&hasInvoiceReceiptConsent(transaction,data)&&transaction.customer&&receiptPhone(transaction.customer.phone)===receipt.customerPhone;
  if(!allowed){await prisma.invoiceReceipt.updateMany({where:{id,businessId,status:{in:["PENDING","BLOCKED",...(allowFailed?["FAILED"]:[])]}},data:{status:"CANCELLED",error:"WhatsApp bill sending was cancelled because customer permission was withdrawn."}});return;}
  const block=receipt.expiresAt<=new Date()?"The invoice link expired. This receipt was not sent.":!invoiceWhatsAppEnabled(data)?"WhatsApp invoice notifications are disabled in Settings.":error;
  if(block||!config){await prisma.invoiceReceipt.updateMany({where:{id,businessId,status:{in:["PENDING","BLOCKED",...(allowFailed?["FAILED"]:[])]}},data:{status:"BLOCKED",error:block??"WhatsApp is not configured."}});return;}
  const template=await approvedInvoiceTemplate(config,process.env.WHATSAPP_BUSINESS_ACCOUNT_ID,transport);
  if(!template.ok){await prisma.invoiceReceipt.updateMany({where:{id,businessId,status:{in:["PENDING","BLOCKED",...(allowFailed?["FAILED"]:[])]}},data:{status:"BLOCKED",error:template.error}});return;}
  let url:string;
  try{url=await receiptLink(receipt);}catch{await prisma.invoiceReceipt.updateMany({where:{id,businessId,status:{in:["PENDING","BLOCKED","FAILED"]}},data:{status:"BLOCKED",error:"Configure AUTH_SECRET before creating invoice links."}});return;}
  const claimed=await prisma.invoiceReceipt.updateMany({where:{id,businessId,status:{in:["PENDING","BLOCKED",...(allowFailed?["FAILED"]:[])]}},data:{status:"SENDING",claimedAt:new Date(),attempts:{increment:1},providerMessageId:null,error:null}});
  if(claimed.count!==1)return;
  const result=await submitWhatsAppInvoice(config,receipt.customerPhone,url,receipt.document as unknown as ReceiptDocument,transport,`${id}:${receipt.attempts+1}`);
  // Do not retry on a database failure after Meta accepted a message: the SENDING
  // row stays claimed and the status screen tells the operator to check Meta.
  await prisma.invoiceReceipt.updateMany({where:{id,businessId,status:"SENDING"},data:{status:result.status,providerMessageId:result.messageId,error:result.error??null}});
}

export async function processPendingInvoiceReceipts(businessId:string,ids?:string[],transport:typeof fetch=fetch) {
  // Setup must not suddenly send historical bills that were previously blocked.
  // An operator can explicitly retry those individual bills from their status UI.
  const rows=await prisma.invoiceReceipt.findMany({where:{businessId,status:"PENDING",revokedAt:null,expiresAt:{gt:new Date()},...(ids?{id:{in:ids}}:{})},orderBy:{createdAt:"asc"},take:10,select:{id:true}});
  for(const row of rows)await processInvoiceReceipt(row.id,businessId,false,transport);
}
