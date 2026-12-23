import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { prisma } from "../lib/prisma";

// Read-only integrity check. Logs a digest/count only, never customer records.
async function main() {
  const target = new URL(process.env.DATABASE_URL || "http://unconfigured");
  assert.ok(["localhost", "127.0.0.1"].includes(target.hostname) && target.port === "5433" && target.pathname === "/arixa_salon_local", "Only this project's local development database is permitted.");
  const rows = await prisma.workspaceSnapshot.findMany({
    where: { business: { NOT: { slug: { startsWith: "qa-" } } } },
    orderBy: { businessId: "asc" },
    select: { businessId: true, revision: true, data: true },
  });
  const fingerprint = createHash("sha256").update(JSON.stringify(rows)).digest("hex");
  const expected = process.argv[2];
  if (expected) assert.equal(fingerprint, expected, "Non-QA workspace data changed during verification; investigate before release.");
  console.log(JSON.stringify({ nonQaSnapshots: rows.length, fingerprint, ...(expected ? { unchanged: true } : {}) }));
}

main().catch(error => { console.error(error instanceof Error ? error.message : "Integrity check failed."); process.exitCode = 1; }).finally(() => prisma.$disconnect());
