import { Prisma } from "@prisma/client";

/** P2028 also covers expired/closed transactions and unknown commit outcomes.
 * Only the pinned client's exact startup error proves the callback never ran. */
export function isTransactionStartTimeout(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2028" &&
    (error.message === "Transaction API error: Unable to start a transaction in the given time." ||
     error.meta?.error === "Unable to start a transaction in the given time.");
}

/** Recognise connectivity failures without exposing connection URLs or driver
 * messages (which may contain credentials or database internals). */
export function databaseFailure(error: unknown, connectionString?: string): { status: number; code: string; message: string; retryAfter?: number } | null {
  const codes = new Set<string>();
  const visited = new Set<object>();
  function inspect(value: unknown, depth = 0) {
    if (!value || typeof value !== "object" || visited.has(value) || depth > 5) return;
    visited.add(value);
    const record = value as Record<string, unknown>;
    for (const key of ["code", "originalCode", "kind"]) if (typeof record[key] === "string") codes.add(record[key]);
    for (const key of ["cause", "meta", "driverAdapterError"]) inspect(record[key], depth + 1);
    if (Array.isArray(record.errors)) for (const item of record.errors) inspect(item, depth + 1);
  }
  inspect(error);
  if (isTransactionStartTimeout(error) || ["P2024", "P2037", "53300", "TooManyConnections"].some(code => codes.has(code))) {
    return { status: 503, code: "DATABASE_BUSY", message: "Database is busy. Please wait a moment and try again.", retryAfter: 1 };
  }
  let projectLocal = false;
  try {
    const url = new URL(connectionString || "http://unconfigured");
    projectLocal = ["127.0.0.1", "localhost"].includes(url.hostname) && url.port === "5433" && url.pathname === "/arixa_salon_local";
  } catch { /* Invalid connection settings are not returned to the browser. */ }
  if (["P1001", "P1002", "P1008", "P1017", "ECONNREFUSED", "ETIMEDOUT", "ENOTFOUND", "DatabaseNotReachable", "ConnectionClosed"].some(code => codes.has(code))) {
    return { status: 503, code: "DATABASE_UNAVAILABLE", message: projectLocal ? "Local PostgreSQL is stopped or unreachable. Run npm run db:local:start, then try signing in again." : "Cannot connect to PostgreSQL right now. Check the database connection and try again." };
  }
  if (["P1000", "28P01", "28000", "AuthenticationFailed"].some(code => codes.has(code))) return { status: 503, code: "DATABASE_AUTH_FAILED", message: "The server cannot authenticate with PostgreSQL. Check the database credentials in DATABASE_URL." };
  if (["P2021", "P2022", "42P01", "42703"].some(code => codes.has(code))) return { status: 503, code: "DATABASE_SCHEMA_MISSING", message: "The PostgreSQL schema is not ready. Apply the project database migrations before signing in." };
  return null;
}
