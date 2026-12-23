import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api";
import { assertSameOrigin, requireSession } from "@/services/session";
import { sessionIdleDeadline } from "@/lib/session-timeout";

// Only explicit foreground activity renews idle time. Reads/background sync do not.
export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const session = await requireSession(request.headers), now = new Date();
    await prisma.authSession.updateMany({ where: { tokenHash: session.tokenHash, lastActivityAt: { lt: now } }, data: { lastActivityAt: now } });
    return NextResponse.json({ idleDeadline: sessionIdleDeadline(now, session.expiresAt, session.idleMinutes) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}
