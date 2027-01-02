import { NextRequest, NextResponse } from "next/server";
import { ApiError, errorResponse } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { assertSameOrigin } from "@/services/session";
import { processInvoiceReceipt, receiptLink, requireReceiptSession } from "@/services/invoice-receipts";
import { effectiveReceiptStatus } from '@/lib/invoice-whatsapp-status';

export async function GET(request:NextRequest) {
  try {
    const session=await requireReceiptSession(request.headers),transactionId=request.nextUrl.searchParams.get("transactionId");
    if(!transactionId||transactionId.length>180)throw new ApiError(422,"Choose an invoice.");
    const receipt=await prisma.invoiceReceipt.findUnique({where:{businessId_transactionId:{businessId:session.businessId,transactionId}}});
    if(!receipt)return NextResponse.json({receipt:null},{headers:{"Cache-Control":"no-store"}});
    const status=effectiveReceiptStatus(receipt);
    let url:string|undefined;
    if(!receipt.revokedAt&&receipt.status!=="CANCELLED"&&receipt.expiresAt>new Date()){try{url=await receiptLink(receipt);}catch{/* Configuration error is shown separately; never expose secrets. */}}
    return NextResponse.json({receipt:{id:receipt.id,status,error:status==="UNKNOWN"?"Check WhatsApp Manager before resending. Acceptance is unconfirmed.":receipt.error,url,expiresAt:receipt.expiresAt.toISOString(),createdAt:receipt.createdAt.toISOString(),claimedAt:receipt.claimedAt?.toISOString()}},{headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});
  }catch(error){return errorResponse(error);}
}
export async function POST(request:NextRequest) {
  try {
    assertSameOrigin(request);const session=await requireReceiptSession(request.headers);
    const raw=await request.text();if(raw.length>1000)throw new ApiError(413,"Request is too large.");
    const input=JSON.parse(raw);
    if(!input||typeof input.id!=="string"||input.id.length>60)throw new ApiError(422,"Choose a receipt.");
    const receipt=await prisma.invoiceReceipt.findFirst({where:{id:input.id,businessId:session.businessId}});
    if(!receipt)throw new ApiError(404,"Receipt not found.");
    if(receipt.revokedAt||!["PENDING","BLOCKED","FAILED"].includes(receipt.status))throw new ApiError(409,"This receipt cannot be resent automatically. Refresh its status or check WhatsApp Manager.");
    if(receipt.claimedAt&&Date.now()-receipt.claimedAt.getTime()<30_000)throw new ApiError(429,"Please wait before retrying this receipt.");
    await processInvoiceReceipt(receipt.id,session.businessId,true);
    return NextResponse.json({ok:true},{headers:{"Cache-Control":"no-store"}});
  }catch(error){return errorResponse(error);}
}
