import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { tenantContext } from "@/services/tenant-context";
import { assertSameOrigin } from "@/services/session";
import { customerInput } from "@/validations/customer";

export async function GET(request: NextRequest) { try { const ctx = await tenantContext(request.headers); const q = request.nextUrl.searchParams.get("q")?.trim(); const customers = await prisma.customer.findMany({ where: { businessId: ctx.businessId, ...(q ? { OR: [{ firstName: { contains: q, mode: "insensitive" } }, { mobile: { contains: q } }] } : {}) }, orderBy: { createdAt: "desc" }, take: 50 }); return NextResponse.json({ customers }); } catch (error) { return errorResponse(error); } }
export async function POST(request: NextRequest) { try { assertSameOrigin(request);const ctx = await tenantContext(request.headers); const data = customerInput.parse(await request.json()); const customer = await prisma.customer.create({ data: { businessId: ctx.businessId, ...data, email: data.email || null } }); return NextResponse.json({ customer }, { status: 201 }); } catch (error) { return errorResponse(error); } }
