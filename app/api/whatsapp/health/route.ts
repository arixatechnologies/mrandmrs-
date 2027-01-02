import { NextRequest, NextResponse } from 'next/server';
import { errorResponse } from '@/lib/api';
import { requireReceiptSession } from '@/services/invoice-receipts';
import { whatsappBillingHealth } from '@/services/whatsapp-health';

export async function GET(request:NextRequest) {
  const headers = request.headers;
  try {
    const session = await requireReceiptSession(headers);
    return NextResponse.json(await whatsappBillingHealth(session.businessId), {headers:{'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}});
  } catch (error) { return errorResponse(error); }
}
