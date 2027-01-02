import { NextRequest, NextResponse } from 'next/server';
import { ApiError, errorResponse } from '@/lib/api';
import { prisma } from '@/lib/prisma';
import { loyaltyStampTarget, type DigitalLoyaltyCard } from '@/lib/loyalty-stamps';
import { type Client } from '@/lib/workspace-data';
import type { WorkspaceSnapshotData } from '@/lib/workspace-snapshot';
import { assertSameOrigin } from '@/services/session';
import { requireReceiptSession } from '@/services/invoice-receipts';
import { getLoyaltyStampStatus, issueLoyaltyStamp } from '@/services/loyalty-stamps';

const json=(value:unknown)=>NextResponse.json(value,{headers:{'Cache-Control':'no-store'}});
function invoiceId(value:unknown):string {
  if(typeof value!=='string'||!value.trim()||value.length>180)throw new ApiError(422,'Choose a saved invoice.');
  return value;
}

export async function GET(request:NextRequest) {
  try {
    const session=await requireReceiptSession(request.headers);
    const transactionId=request.nextUrl.searchParams.get('transactionId');
    if(transactionId!==null)return json({status:await getLoyaltyStampStatus(session.businessId,invoiceId(transactionId))});
    if(!session.canOwner||session.checkoutOnly)throw new ApiError(403,'Owner access is required to view all loyalty cards.');
    const page=Number(request.nextUrl.searchParams.get('page')??1),q=(request.nextUrl.searchParams.get('q')??'').trim().slice(0,150);
    if(!Number.isSafeInteger(page)||page<1||page>100000)throw new ApiError(422,'Choose a valid page.');
    const snapshot=await prisma.workspaceSnapshot.findUnique({where:{businessId:session.businessId}});
    const clients=((snapshot?.data as WorkspaceSnapshotData|undefined)?.['arixa-data:clients']??[]) as Client[];
    const matched=clients.filter(client=>`${client.name} ${client.phone}`.toLowerCase().includes(q.toLowerCase())).map(client=>client.id);
    const groups=await prisma.loyaltyStamp.groupBy({by:['customerId'],where:{businessId:session.businessId,...(q?{OR:[{customerId:{in:matched}},{customerName:{contains:q,mode:'insensitive'}},{customerPhone:{contains:q}}]}:{})},_count:{_all:true},orderBy:{customerId:'asc'},skip:(page-1)*20,take:21});
    const shown=groups.slice(0,20);
    const history=await prisma.loyaltyStamp.findMany({where:{businessId:session.businessId,customerId:{in:shown.map(group=>group.customerId)}},orderBy:{createdAt:'desc'}});
    const cards:DigitalLoyaltyCard[]=shown.map(group=>{
      const rows=history.filter(row=>row.customerId===group.customerId),client=clients.find(row=>row.id===group.customerId);
      return {customerId:group.customerId,name:client?.name??rows[0].customerName,phone:client?.phone??rows[0].customerPhone,archived:!client||!!client.archived,count:group._count._all,ready:group._count._all>=loyaltyStampTarget,lastActivity:rows[0].createdAt.toISOString(),history:rows.map(row=>({invoice:row.invoiceNumber,createdAt:row.createdAt.toISOString(),serviceAmount:Number(row.serviceAmount)}))};
    });
    return json({cards,page,hasNext:groups.length>20});
  } catch(error){return errorResponse(error);}
}

export async function POST(request:NextRequest) {
  try {
    assertSameOrigin(request);
    const session=await requireReceiptSession(request.headers),raw=await request.text();
    if(raw.length>1000)throw new ApiError(413,'Loyalty request is too large.');
    const input=JSON.parse(raw);
    if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(key=>key!=='transactionId'))throw new ApiError(422,'Send only the saved invoice reference.');
    return json({status:await issueLoyaltyStamp(session,invoiceId(input.transactionId))});
  } catch(error){return errorResponse(error);}
}
