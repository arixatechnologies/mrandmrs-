import { Prisma } from "@prisma/client";

// Match the adapter's bounded 5s connection wait instead of failing after the
// client's default 2s. Keep execution timeout and pool size bounded/unchanged.
export const serializableTransactionOptions = Object.freeze({
  isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
  maxWait: 5000,
  timeout: 5000,
});

export function isSerializationFailure(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) return error.code === "P2034";
  // adapter-pg 6 can surface a commit-time SQLSTATE 40001 directly, rather
  // than wrapping it as P2034. Its typed cause confirms a rolled-back write
  // conflict. Never infer retry safety from a message, timeout or connection loss.
  if (!(error instanceof Error) || error.name !== "DriverAdapterError") return false;
  const cause = error.cause;
  return Boolean(cause && typeof cause === "object" && "kind" in cause && cause.kind === "TransactionWriteConflict");
}

/** Retry only transactions PostgreSQL has rolled back for serialization/deadlock.
 * The callback must contain database work only. Revision conflicts, validation,
 * permissions and uniqueness errors must still reach the caller unchanged. */
export async function retrySerialization<T>(operation: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try { return await operation(); }
    catch (error) {
      if (!isSerializationFailure(error) || attempt >= 2) throw error;
      await new Promise(resolve => setTimeout(resolve, 25 * (attempt + 1)));
    }
  }
}
