import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api";
import { finaliseSale } from "@/services/sale.service";
import { tenantContext } from "@/services/tenant-context";
import { checkoutInput } from "@/validations/sale";
import { assertSameOrigin } from "@/services/session";
export async function POST(request: NextRequest) { try { assertSameOrigin(request);const ctx = await tenantContext(request.headers); const result = await finaliseSale(ctx, checkoutInput.parse(await request.json())); return NextResponse.json(result, { status: result.duplicate ? 200 : 201 }); } catch (error) { return errorResponse(error); } }
