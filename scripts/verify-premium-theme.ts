import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { isDeepStrictEqual } from "node:util";
import { prisma } from "../lib/prisma";
import { createSession, hashToken } from "../services/session";

async function main() {
  const origin = new URL(process.env.NEXTAUTH_URL || "http://localhost:3000");
  assert.ok(["localhost", "127.0.0.1"].includes(origin.hostname), "Visual checks must target a local app");
  const owners = await prisma.businessUser.findMany({ where: { role: "OWNER", ...(process.env.THEME_AUDIT_BUSINESS_ID ? { businessId: process.env.THEME_AUDIT_BUSINESS_ID } : {}) } });
  assert.equal(owners.length, 1, "Set THEME_AUDIT_BUSINESS_ID when more than one workspace exists");
  const owner = owners[0];
  const before = await prisma.workspaceSnapshot.findUnique({ where: { businessId: owner.businessId } });
  const session = await createSession(owner.userId, owner.businessId);
  try {
    if (process.env.THEME_AUDIT_DIGITAL_LOYALTY === "1") {
      for (const route of ["/api/session", "/api/workspace", "/api/loyalty-stamps"]) {
        const response = await fetch(new URL(route, origin), { headers: { Cookie: "arixa_session=" + session.token }, signal: AbortSignal.timeout(20000) });
        console.log(JSON.stringify({ loyaltyPreflight: route, status: response.status }));
        assert.equal(response.status, 200, "The running app must load " + route);
      }
    }
    const child = spawn(process.execPath, ["scripts/audit-premium-theme.mjs"], { windowsHide: true, stdio: "inherit", env: { ...process.env, THEME_AUDIT_TOKEN: session.token, ...(process.argv.includes("--staff-ui") ? { THEME_AUDIT_ROUTES: JSON.stringify(["/staff"]), THEME_AUDIT_STAFF: "1" } : {}), ...(process.argv.includes("--settings-ui") ? { THEME_AUDIT_ROUTES: JSON.stringify(["/settings/business"]), THEME_AUDIT_SETTINGS: "1" } : {}), ...(process.argv.includes("--shift-ui") ? { THEME_AUDIT_ROUTES: JSON.stringify(["/staff/shift-timings"]), THEME_AUDIT_SHELL: "1" } : {}), ...(process.argv.includes("--shell-ui") ? { THEME_AUDIT_ROUTES: JSON.stringify(["/dashboard", "/sales/quick-sale", "/catalogue/services", "/staff", "/settings/business", "/settings/businesses"]), THEME_AUDIT_SHELL: "1" } : {}) } });
    const result = await new Promise<number | null>((resolve, reject) => { child.on("error", reject); child.on("exit", resolve); });
    const after = await prisma.workspaceSnapshot.findUnique({ where: { businessId: owner.businessId } });
    assert.ok(isDeepStrictEqual(before, after), "Visual checks must not change workspace data");
    console.log(JSON.stringify({ workspaceDataUnchanged: true, browserExitCode: result }));
    assert.equal(result, 0, "Browser visual checks must finish successfully");
  } finally { await prisma.authSession.deleteMany({ where: { tokenHash: hashToken(session.token) } }); }
}
main().catch(error => { console.error(error instanceof assert.AssertionError ? error.message : "Visual audit failed; no credentials were logged."); process.exitCode = 1; }).finally(() => prisma.$disconnect());
