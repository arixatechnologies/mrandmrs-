import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api";
import { runMarketing } from "@/services/advanced-marketing";

// Trusted server-to-server scheduler only; never expose the cron secret in UI.
export async function POST(request:NextRequest){
 const secret=process.env.MARKETING_CRON_SECRET,businessId=process.env.WHATSAPP_WORKSPACE_BUSINESS_ID;
 if(!secret||Buffer.byteLength(secret)<32||!businessId)return new NextResponse("Marketing scheduler not configured",{status:503});
 const supplied=request.headers.get("authorization")??"",expected="Bearer "+secret;
 if(Buffer.byteLength(supplied)!==Buffer.byteLength(expected)||!timingSafeEqual(Buffer.from(supplied),Buffer.from(expected)))return new NextResponse("Unauthorized",{status:401});
 try{return NextResponse.json(await runMarketing(businessId),{headers:{"Cache-Control":"no-store"}});}catch(error){return errorResponse(error);}
}
