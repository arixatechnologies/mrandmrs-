import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { retrySerialization, serializableTransactionOptions } from "@/lib/transaction-retry";
import { ApiError, errorResponse } from "@/lib/api";
import { publicBookingPage, createPublicBooking } from "@/lib/public-booking";
import { validateSnapshot, type WorkspaceSnapshotData } from "@/lib/workspace-snapshot";
import { assertSameOrigin } from "@/services/session";

const attempts = new Map<string, { count: number; expires: number }>();
const headers = { "Cache-Control": "no-store" };
type Context = { params: Promise<{ businessId: string }> };
export async function GET(_request: NextRequest, context: Context) {
  try {
    const { businessId } = await context.params;
    const snapshot = await prisma.workspaceSnapshot.findUnique({ where: { businessId } });
    const page = snapshot && publicBookingPage(snapshot.data as WorkspaceSnapshotData);
    if (!page) throw new ApiError(404, "Booking page not found.");
    return NextResponse.json(page, { headers });
  } catch (error) { return errorResponse(error); }
}
export async function POST(request: NextRequest, context: Context) {
  try {
    assertSameOrigin(request);
    const { businessId } = await context.params;
    const raw = await request.text();
    if (raw.length > 4000) throw new ApiError(413, "Booking request is too large.");
    const input = JSON.parse(raw);
    if (!input || typeof input !== "object" || Array.isArray(input) || typeof input.requestId !== "string" || !/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(input.requestId)) throw new ApiError(422, "Invalid booking request.");
    const key = createHash("sha256").update(businessId + ":" + String(input.phone).replace(/\D/g, "")).digest("hex"), now = Date.now();
    for (const [id, item] of attempts) if (item.expires <= now) attempts.delete(id);
    const rate = attempts.get(key) ?? { count: 0, expires: now + 15 * 60000 };
    if (rate.count >= 8 || attempts.size >= 10000 && !attempts.has(key)) throw new ApiError(429, "Too many booking attempts. Please try again later.");
    rate.count++; attempts.set(key, rate);
    const result = await retrySerialization(() => prisma.$transaction(async tx => {
      const snapshot = await tx.workspaceSnapshot.findUnique({ where: { businessId } });
      if (!snapshot) throw new ApiError(404, "Booking page not found.");
      const previous = snapshot.data as WorkspaceSnapshotData;
      const retry = await tx.auditLog.findFirst({ where: { businessId, action: "PUBLIC_APPOINTMENT_BOOKED", metadata: { path: ["requestId"], equals: input.requestId } } });
      if (retry) return { booked: true, reference: retry.entityId };
      let created;
      try { created = createPublicBooking(previous, input); validateSnapshot(created.data, previous); }
      catch (error) { throw new ApiError(422, error instanceof Error ? error.message : "Could not book this time."); }
      const updated = await tx.workspaceSnapshot.updateMany({ where: { businessId, revision: snapshot.revision }, data: { revision: snapshot.revision + 1, data: created.data as Prisma.InputJsonValue } });
      if (updated.count !== 1) throw new ApiError(409, "Availability changed. Please try again.");
      await tx.auditLog.create({ data: { businessId, action: "PUBLIC_APPOINTMENT_BOOKED", entityType: "Appointment", entityId: String(created.record.id), metadata: { requestId: input.requestId } } });
      return { booked: true, reference: String(created.record.id) };
    }, serializableTransactionOptions));
    return NextResponse.json(result, { status: 201, headers });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2034", "P2002"].includes(error.code)) return NextResponse.json({ error: "Availability changed. Please try again." }, { status: 409, headers });
    return errorResponse(error);
  }
}
