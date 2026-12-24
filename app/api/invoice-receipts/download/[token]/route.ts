import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyReceiptToken } from "@/lib/invoice-receipt-token";
import { receiptWithCustomerPhone, type ReceiptDocument } from "@/lib/invoice-receipts";
import { invoicePdfBuffer } from "@/services/invoice-pdf";
import { errorResponse } from "@/lib/api";
import { applyInvoiceBranding } from "@/services/invoice-branding";

let rendering=0;
const headers={"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer","X-Robots-Tag":"noindex, nofollow, noarchive","X-Content-Type-Options":"nosniff"};
export async function GET(_request:NextRequest,context:{params:Promise<{token:string}>}) {
  const {token}=await context.params;
  let id:string;
  try{id=await verifyReceiptToken(token);}catch{return NextResponse.json({error:"This invoice link is invalid or expired."},{status:404,headers});}
  try {
    const receipt=await prisma.invoiceReceipt.findUnique({where:{id}});
    if(!receipt||receipt.revokedAt||receipt.expiresAt<=new Date())return NextResponse.json({error:"This invoice link is invalid or expired."},{status:404,headers});
    if(rendering>=3)return NextResponse.json({error:"Please try downloading again in a moment."},{status:429,headers:{...headers,"Retry-After":"2"}});
    rendering++;
    try {
      const pdf=await invoicePdfBuffer(applyInvoiceBranding(receiptWithCustomerPhone(receipt.document as unknown as ReceiptDocument,receipt.customerPhone),receipt.businessId));
      const filename=receipt.invoiceNumber.replace(/[^a-zA-Z0-9_.-]/g,"-").slice(0,140)+".pdf";
      return new NextResponse(new Uint8Array(pdf),{headers:{...headers,"Content-Type":"application/pdf","Content-Disposition":`attachment; filename="${filename}"`}});
    }finally{rendering--;}
  }catch(error){return errorResponse(error);}
}
