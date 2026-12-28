import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { retrySerialization, serializableTransactionOptions } from "@/lib/transaction-retry";
import { ApiError, errorResponse } from "@/lib/api";
import { publicBookingPage, publicBookingAvailability, createPublicBooking } from "@/lib/public-booking";
import { validateSnapshot, type WorkspaceSnapshotData } from "@/lib/workspace-snapshot";
import { publicBookingHeaders } from "@/lib/public-booking-origin";
import type { Appointment, StaffMember } from "@/lib/workspace-data";

const attempts = new Map<string, { count: number; expires: number }>();
type Context = { params: Promise<{ businessId: string }> };
function failure(error: unknown, headers?: Headers) {
  const response = errorResponse(error);
  headers?.forEach((value, key) => response.headers.set(key, value));
  return response;
}
function confirmation(record: Appointment, data: WorkspaceSnapshotData) {
  const staff = (data["arixa-data:staff"] ?? []) as StaffMember[];
  return { booked: true, reference: String(record.id), appointment: { date:record.date, time:record.time, duration:record.duration, price:record.price, status:record.status, staffName:staff.find(member => String(member.id) === record.staffId)?.name ?? "Salon team", services:record.items?.map(item => ({ name:item.name, price:item.price, duration:item.duration })) ?? [] } };
}
export async function OPTIONS(request: NextRequest) {
  try { return new NextResponse(null, { status:204, headers:publicBookingHeaders(request) }); }
  catch (error) { return failure(error); }
}
export async function GET(request: NextRequest, context: Context) {
  let headers: Headers | undefined;
  try {
    headers = publicBookingHeaders(request);
    const { businessId } = await context.params;
    const snapshot = await prisma.workspaceSnapshot.findUnique({ where: { businessId } });
    const page = snapshot && publicBookingPage(snapshot.data as WorkspaceSnapshotData);
    if (!page) throw new ApiError(404, "Booking page not found.");
    if (request.nextUrl.searchParams.has("date")) {
      const query = request.nextUrl.searchParams;
      let availability;
      try { availability = publicBookingAvailability(snapshot!.data as WorkspaceSnapshotData, { date:query.get("date"), serviceIds:(query.get("serviceIds") ?? "").split(",").map(Number), staffId:query.get("staffId") ?? "" }); }
      catch (error) { throw new ApiError(422, error instanceof Error ? error.message : "Could not check availability."); }
      return NextResponse.json(availability, { headers });
    }
    return NextResponse.json(page, { headers });
  } catch (error) { return failure(error, headers); }
}
export async function POST(request: NextRequest, context: Context) {
  let headers: Headers | undefined;
  try {
    headers = publicBookingHeaders(request);
    const { businessId } = await context.params;
    const raw = await request.text();
    if (raw.length > 4000) throw new ApiError(413, "Booking request is too large.");
    const input = JSON.parse(raw);
    if (!input || typeof input !== "object" || Array.isArray(input) || typeof input.requestId !== "string" || !/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(input.requestId)) throw new ApiError(422, "Invalid booking request.");
    const fingerprint = createHash("sha256").update(JSON.stringify({ name:input.name, phone:input.phone, date:input.date, time:input.time, serviceIds:input.serviceIds ?? [Number(input.serviceId)], staffId:input.staffId ?? "", notes:input.notes ?? "", acceptPolicy:input.acceptPolicy })).digest("hex");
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
      if (retry) {
        const metadata = retry.metadata as { fingerprint?:string } | null;
        if (metadata?.fingerprint && metadata.fingerprint !== fingerprint) throw new ApiError(409, "This booking reference was already used. Refresh availability before trying again.");
        const record = ((previous["arixa-data:appointments"] ?? []) as Appointment[]).find(row => String(row.id) === retry.entityId);
        if (!record) throw new ApiError(409, "This booking has changed. Contact the salon before booking again.");
        return confirmation(record, previous);
      }
      let created;
      try { created = createPublicBooking(previous, input); validateSnapshot(created.data, previous); }
      catch (error) { throw new ApiError(422, error instanceof Error ? error.message : "Could not book this time."); }
      const updated = await tx.workspaceSnapshot.updateMany({ where: { businessId, revision: snapshot.revision }, data: { revision: snapshot.revision + 1, data: created.data as Prisma.InputJsonValue } });
      if (updated.count !== 1) throw new ApiError(409, "Availability changed. Please try again.");
      await tx.auditLog.create({ data: { businessId, action: "PUBLIC_APPOINTMENT_BOOKED", entityType: "Appointment", entityId: String(created.record.id), metadata: { requestId: input.requestId, fingerprint } } });
      return confirmation(created.record, created.data);
    }, serializableTransactionOptions));
    return NextResponse.json(result, { status: 201, headers });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2034", "P2002"].includes(error.code)) return NextResponse.json({ error: "Availability changed. Please try again." }, { status: 409, headers });
    return failure(error, headers);
  }
}
