import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ApiError, errorResponse } from "@/lib/api";
import { receiptDocument, receiptWithCustomerPhone, type ReceiptDocument } from "@/lib/invoice-receipts";
import { manualInvoiceSharing } from '@/lib/invoice-whatsapp-status';
import type { Transaction } from "@/lib/transactions";
import type { WorkspaceSnapshotData } from "@/lib/workspace-snapshot";
import { requireReceiptSession } from "@/services/invoice-receipts";
import { invoicePdfBuffer } from "@/services/invoice-pdf";
import { applyInvoiceBranding } from "@/services/invoice-branding";

let rendering=0;
const headers={"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer","X-Robots-Tag":"noindex, nofollow, noarchive","X-Content-Type-Options":"nosniff"};
// Owner/staff download does not grant WhatsApp consent or create a public link.
export async function GET(request:NextRequest) {
  // Keep Next's prerender interruption outside application error handling.
  const requestHeaders=request.headers;
  try {
    const session=await requireReceiptSession(requestHeaders);
    const id=request.nextUrl.searchParams.get("transactionId");
    if(!id||id.length>180)throw new ApiError(422,"Choose an invoice.");
    const [snapshot,saved,business]=await Promise.all([
      prisma.workspaceSnapshot.findUnique({where:{businessId:session.businessId}}),
      prisma.invoiceReceipt.findUnique({where:{businessId_transactionId:{businessId:session.businessId,transactionId:id}}}),
      prisma.business.findUnique({where:{id:session.businessId},select:{name:true}}),
    ]);
    const data=(snapshot?.data??{}) as WorkspaceSnapshotData;
    const record=((data["arixa-checkout-transactions"]??[]) as Transaction[]).find(row=>row.id===id);
    if(!record)throw new ApiError(404,"Invoice not found in this workspace.");
    const preview=request.nextUrl.searchParams.get("preview")==="1";
    if(!preview&&(record.paymentStatus!=="Paid"||record.outstanding!==0))throw new ApiError(409,"Complete payment before downloading the paid bill.");
    // Use the same frozen invoice snapshot as the customer's WhatsApp PDF.
    const document=applyInvoiceBranding(saved?receiptWithCustomerPhone(saved.document as ReceiptDocument,saved.customerPhone):receiptDocument(record,data,business?.name??"Your business"),session.businessId);
    if(request.nextUrl.searchParams.get("format")==="json") {
      return NextResponse.json({document,...manualInvoiceSharing(record,data,document,saved)},{headers});
    }
    if(rendering>=3)return NextResponse.json({error:"Please try downloading again in a moment."},{status:429,headers:{...headers,"Retry-After":"2"}});
    rendering++;
    try {
      const pdf=await invoicePdfBuffer(document);
      const filename=record.invoice.replace(/[^a-zA-Z0-9_.-]/g,"-").slice(0,140)+".pdf";
      return new NextResponse(new Uint8Array(pdf),{headers:{...headers,"Content-Type":"application/pdf","Content-Disposition":`${preview?"inline":"attachment"}; filename="${filename}"`}});
    }finally{rendering--;}
  }catch(error){return errorResponse(error);}
}
