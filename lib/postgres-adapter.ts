import { PrismaPg } from "@prisma/adapter-pg";
import { isSerializationFailure } from "./transaction-retry";
import { postgresConnectionOptions } from "./postgres-connection";

type PgAdapter = Awaited<ReturnType<PrismaPg["connect"]>>;
type PgTransaction = Awaited<ReturnType<PgAdapter["startTransaction"]>>;

/** Prisma 6's JS transaction manager marks a failed COMMIT closed before calling
 * the adapter's release hook. PostgreSQL 40001 has already rolled back the work,
 * so return that connection once; otherwise repeated retries exhaust the pool.
 * Do not apply this to ambiguous timeouts/network errors or arbitrary queries. */
export function releaseFailedSerializationCommit(transaction: PgTransaction): PgTransaction {
  const execute = transaction.executeRaw.bind(transaction);
  const commit = transaction.commit.bind(transaction);
  const rollback = transaction.rollback.bind(transaction);
  let released = false;
  transaction.commit = async () => { if (!released) { released = true; await commit(); } };
  transaction.rollback = async () => { if (!released) { released = true; await rollback(); } };
  transaction.executeRaw = async query => {
    if (released) {
      // A future runtime may attempt its own rollback after our cleanup. Never
      // send that command on a connection already returned to the pool.
      if (/^\s*ROLLBACK\s*;?\s*$/i.test(query.sql)) return 0;
      throw new Error("This transaction connection has already been released.");
    }
    try { return await execute(query); }
    catch (error) {
      if (/^\s*COMMIT\s*;?\s*$/i.test(query.sql) && isSerializationFailure(error)) await transaction.rollback();
      throw error;
    }
  };
  return transaction;
}

export function postgresAdapter(connectionString: string, schema: string) {
  const factory = new PrismaPg({ ...postgresConnectionOptions(connectionString), max: 10, connectionTimeoutMillis: 5000 }, { schema });
  const connect = factory.connect.bind(factory);
  factory.connect = async () => {
    const adapter = await connect();
    const start = adapter.startTransaction.bind(adapter);
    adapter.startTransaction = async isolation => releaseFailedSerializationCommit(await start(isolation));
    return adapter;
  };
  return factory;
}
