import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api";
import { receiptPhone } from "@/lib/invoice-receipts";
import { requireMarketingModels, suppressMarketing } from "@/services/advanced-marketing";
import { invoiceDiagnosticSecrets, invoiceMetaDiagnostic, invoiceMetaFailureMessage } from "@/lib/whatsapp-invoice-diagnostics";

export async function GET(request:NextRequest) {
  const expected=process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;
  if(!expected)return new NextResponse("Webhook not configured",{status:503});
  if(request.nextUrl.searchParams.get("hub.mode")!=="subscribe"||request.nextUrl.searchParams.get("hub.verify_token")!==expected)return new NextResponse("Forbidden",{status:403});
  return new NextResponse(request.nextUrl.searchParams.get("hub.challenge")??"",{headers:{"Cache-Control":"no-store"}});
}
export async function POST(request:NextRequest) {
  const secret=process.env.WHATSAPP_APP_SECRET,businessId=process.env.WHATSAPP_WORKSPACE_BUSINESS_ID,phoneId=process.env.WHATSAPP_PHONE_NUMBER_ID;
  if(!secret||!businessId||!phoneId)return new NextResponse("Webhook not configured",{status:503});
  if(Number(request.headers.get("content-length")??0)>1_000_000)return new NextResponse("Too large",{status:413});
  const raw=await request.text();if(raw.length>1_000_000)return new NextResponse("Too large",{status:413});
  const supplied=request.headers.get("x-hub-signature-256")??"",expected="sha256="+createHmac("sha256",secret).update(raw).digest("hex");
  if(!/^sha256=[a-f0-9]{64}$/.test(supplied)||!timingSafeEqual(Buffer.from(supplied),Buffer.from(expected)))return new NextResponse("Forbidden",{status:403});
  try {
    const input=JSON.parse(raw);
    if(!input||input.object!=="whatsapp_business_account")return NextResponse.json({ok:true});
    if(!Array.isArray(input.entry))return new NextResponse("Invalid payload",{status:422});
    for(const entry of input.entry)for(const change of Array.isArray(entry?.changes)?entry.changes:[]) {
      const value=change.value;if(value?.metadata?.phone_number_id!==phoneId)continue;
      for(const message of Array.isArray(value.messages)?value.messages:[]){
        const texts=[message?.text?.body,message?.button?.payload,message?.button?.text,message?.interactive?.button_reply?.id,message?.interactive?.button_reply?.title];
        if(!texts.some(text=>typeof text==="string"&&/^\s*(?:STOP|UNSUBSCRIBE|STOP_MARKETING|STOP PROMOTIONS|CANCEL MARKETING)\s*$/i.test(text)))continue;
        const phone=typeof message.from==="string"?receiptPhone(message.from):null;
        if(phone){requireMarketingModels();await suppressMarketing(businessId,phone,"Customer requested STOP on WhatsApp");}
      }
      for(const row of Array.isArray(value.statuses)?value.statuses:[]) {
        if(typeof row?.id!=="string"||!row.id.startsWith("wamid."))continue;
        const status=row.status==="read"?"READ":row.status==="delivered"?"DELIVERED":row.status==="failed"?"FAILED":row.status==="sent"?"ACCEPTED":null;
        if(!status)continue;
        const allowed=status==="READ"?["SENDING","ACCEPTED","DELIVERED","FAILED","UNKNOWN"]:status==="DELIVERED"?["SENDING","ACCEPTED","FAILED","UNKNOWN"]:["SENDING","ACCEPTED","UNKNOWN"];
        const match=typeof row.biz_opaque_callback_data==="string"?/^(c[a-z0-9]{20,40}):(\d{1,8})$/.exec(row.biz_opaque_callback_data):null;
        // Signed tracking identifies the exact send attempt even when a webhook
        // arrives before Meta's HTTP response or that response is lost.
        const diagnostic=status==="FAILED"?invoiceMetaDiagnostic({error:Array.isArray(row.errors)?row.errors[0]:undefined},"webhook",undefined,[...invoiceDiagnosticSecrets(),row.recipient_id,row.id,row.biz_opaque_callback_data]):null;
        const updated=await prisma.invoiceReceipt.updateMany({where:{businessId,...(match?{id:match[1],attempts:Number(match[2]),OR:[{providerMessageId:null},{providerMessageId:row.id}]}:{providerMessageId:row.id}),status:{in:allowed}},data:{status,providerMessageId:row.id,error:diagnostic?invoiceMetaFailureMessage(diagnostic):null}});
        if(diagnostic&&updated.count)console.warn("WhatsApp invoice delivery failed",diagnostic);
        const marketingMatch=typeof row.biz_opaque_callback_data==="string"?/^marketing:(c[a-z0-9]{20,40}):(\d{1,8})$/.exec(row.biz_opaque_callback_data):null;
        if(prisma.marketingDelivery)await prisma.marketingDelivery.updateMany({where:{businessId,...(marketingMatch?{id:marketingMatch[1],attempts:Number(marketingMatch[2]),OR:[{providerMessageId:null},{providerMessageId:row.id}]}:{providerMessageId:row.id}),status:{in:allowed}},data:{status,providerMessageId:row.id,error:status==="FAILED"?"Meta reported marketing delivery failure. Check WhatsApp Manager before retrying.":null}});
      }
    }
    return NextResponse.json({ok:true});
  }catch(error){return errorResponse(error);}
}
