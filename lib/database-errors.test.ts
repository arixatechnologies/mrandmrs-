import assert from "node:assert/strict";
import { test } from "node:test";
import { databaseFailure, isTransactionStartTimeout } from "./database-errors";
import { ApiError, errorResponse } from "./api";
import { isManagedLocalDatabase } from "../scripts/local-postgres-target.mjs";
import { Prisma } from "@prisma/client";
import { retrySerialization, serializableTransactionOptions } from "./transaction-retry";
import { releaseFailedSerializationCommit } from "./postgres-adapter";

test("rolled-back serialization failures retry with a fresh transaction, at most three times", async () => {
  let attempts = 0;
  const conflict = new Prisma.PrismaClientKnownRequestError("rolled back", { code: "P2034", clientVersion: "test" });
  assert.equal(await retrySerialization(async () => { if (++attempts < 3) throw conflict; return "saved"; }), "saved");
  assert.equal(attempts, 3);
  attempts = 0;
  await assert.rejects(retrySerialization(async () => { attempts++; throw conflict; }), error => error === conflict);
  assert.equal(attempts, 3);
});

test("real revision conflicts, permission failures and uniqueness violations are never retried", async () => {
  for (const error of [new ApiError(409, "Stale revision"), new ApiError(403, "Access changed"), new Prisma.PrismaClientKnownRequestError("duplicate", { code: "P2002", clientVersion: "test" }), new Error("failed")]) {
    let attempts = 0;
    await assert.rejects(retrySerialization(async () => { attempts++; throw error; }), caught => caught === error);
    assert.equal(attempts, 1);
  }
});

test("adapter commit-time write conflicts retry, while ambiguous failures do not", async () => {
  const conflict = Object.assign(new Error("private adapter details"), { name:"DriverAdapterError", cause:{kind:"TransactionWriteConflict"} });
  let attempts=0;
  assert.equal(await retrySerialization(async()=>{if(++attempts<3)throw conflict;return "saved";}),"saved");
  assert.equal(attempts,3);
  attempts=0;
  await assert.rejects(retrySerialization(async()=>{attempts++;throw conflict;}),error=>error===conflict);
  assert.equal(attempts,3);
  for(const error of [new Error("TransactionWriteConflict"),Object.assign(new Error("lost connection"),{name:"DriverAdapterError",cause:{kind:"ConnectionClosed"}}),new Prisma.PrismaClientKnownRequestError("ambiguous timeout",{code:"P2028",clientVersion:"test"})]) {
    attempts=0;
    await assert.rejects(retrySerialization(async()=>{attempts++;throw error;}),caught=>caught===error);
    assert.equal(attempts,1);
  }
  const response=errorResponse(conflict);
  assert.equal(response.status,409);
  assert.equal(response.headers.get("Cache-Control"),"no-store");
  assert.deepEqual(await response.json(),{error:"Another request changed the data. Retry the operation; your previous data was not overwritten.",code:"DATABASE_WRITE_CONFLICT"});
});

const local = "postgresql://arixa_local:private-test-value@127.0.0.1:5433/arixa_salon_local?schema=public";

test("confirmed transaction-start timeouts return a sanitized non-cacheable busy response", async context => {
  context.mock.method(console,"warn",()=>{});
  const error=new Prisma.PrismaClientKnownRequestError("Transaction API error: Unable to start a transaction in the given time.",{code:"P2028",clientVersion:"test"});
  assert.equal(isTransactionStartTimeout(error),true);
  const response=errorResponse(error);
  assert.equal(response.status,503);assert.equal(response.headers.get("Retry-After"),"1");
  assert.equal(response.headers.get("Cache-Control"),"no-store");
  assert.deepEqual(await response.json(),{error:"Database is busy. Please wait a moment and try again.",code:"DATABASE_BUSY"});
  const metadataError=new Prisma.PrismaClientKnownRequestError("Private invocation details",{code:"P2028",clientVersion:"test",meta:{error:"Unable to start a transaction in the given time."}});
  assert.equal(databaseFailure(metadataError,local)?.code,"DATABASE_BUSY");
});

test("busy connection pools do not incorrectly suggest that PostgreSQL is stopped",()=>{
  for(const error of [{code:"P2024"},{code:"P2037"},{cause:{code:"53300"}},{cause:{kind:"TooManyConnections"}}]) {
    const result=databaseFailure(error,local);
    assert.equal(result?.code,"DATABASE_BUSY");assert.equal(result?.status,503);assert.equal(result?.retryAfter,1);
    assert.ok(!result.message.includes("db:local:start"));assert.ok(!JSON.stringify(result).includes("private-test-value"));
  }
});

test("neither transaction startup timeouts nor ambiguous transaction errors are automatically replayed",async()=>{
  for(const message of ["Transaction API error: Unable to start a transaction in the given time.","Transaction API error: An operation cannot be executed on an expired transaction.","COMMIT response lost"]) {
    const error=new Prisma.PrismaClientKnownRequestError(message,{code:"P2028",clientVersion:"test"});let attempts=0;
    await assert.rejects(retrySerialization(async()=>{attempts++;throw error;}),caught=>caught===error);
    assert.equal(attempts,1);
    if(!message.startsWith("Transaction API error: Unable to start"))assert.equal(databaseFailure(error,local),null);
  }
  assert.equal(isTransactionStartTimeout(Object.assign(new Error("Transaction API error: Unable to start a transaction in the given time."),{code:"P2028"})),false);
});

test("unrelated missing-record/foreign-key failures remain errors, not blanket authentication responses",async context=>{
  context.mock.method(console,"error",()=>{});
  for(const code of ["P2025","P2003"]) {
    const response=errorResponse(new Prisma.PrismaClientKnownRequestError("Private catalogue details",{code,clientVersion:"test"}));
    assert.equal(response.status,500);assert.deepEqual(await response.json(),{error:"An unexpected error occurred."});
  }
});

test("expired/revoked access responses cannot be cached or treated as retryable writes",()=>{
  for(const status of [401,403]) {
    const response=errorResponse(new ApiError(status,"Sign in again."));
    assert.equal(response.status,status);assert.equal(response.headers.get("Cache-Control"),"no-store");
    assert.equal(response.headers.get("Retry-After"),null);
  }
});

test("application transactions have a bounded connection wait without enlarging execution time",()=>{
  assert.equal(serializableTransactionOptions.maxWait,5000);
  assert.equal(serializableTransactionOptions.timeout,5000);
  assert.equal(serializableTransactionOptions.isolationLevel,Prisma.TransactionIsolationLevel.Serializable);
  assert.ok(Object.isFrozen(serializableTransactionOptions));
});

test("failed PostgreSQL serialization COMMIT releases once without issuing rollback on a reused connection", async () => {
  const conflict=Object.assign(new Error("rolled back"),{name:"DriverAdapterError",cause:{kind:"TransactionWriteConflict"}});
  let releases=0,queries=0;
  type Transaction=Parameters<typeof releaseFailedSerializationCommit>[0];
  const tx=releaseFailedSerializationCommit({executeRaw:async()=>{queries++;throw conflict;},commit:async()=>{releases++;},rollback:async()=>{releases++;}} as unknown as Transaction);
  const query={sql:"COMMIT",args:[],argTypes:[]};
  await assert.rejects(tx.executeRaw(query),error=>error===conflict);
  assert.equal(releases,1);
  assert.equal(await tx.executeRaw({...query,sql:"ROLLBACK"}),0);
  await tx.rollback();await tx.commit();
  assert.equal(releases,1);assert.equal(queries,1);
});

test("adapter cleanup preserves normal commit/rollback and does not release ambiguous failures", async () => {
  type Transaction=Parameters<typeof releaseFailedSerializationCommit>[0];
  for(const mode of ["commit","rollback"] as const) {
    let releases=0;
    const tx=releaseFailedSerializationCommit({executeRaw:async()=>0,commit:async()=>{releases++;},rollback:async()=>{releases++;}} as unknown as Transaction);
    await tx.executeRaw({sql:mode.toUpperCase(),args:[],argTypes:[]});await tx[mode]();assert.equal(releases,1);
  }
  const ambiguous=new Error("COMMIT network response lost");let releases=0;
  const tx=releaseFailedSerializationCommit({executeRaw:async()=>{throw ambiguous;},commit:async()=>{releases++;},rollback:async()=>{releases++;}} as unknown as Transaction);
  await assert.rejects(tx.executeRaw({sql:"COMMIT",args:[],argTypes:[]}),error=>error===ambiguous);assert.equal(releases,0);
});

test("statement-level serialization failures leave rollback and connection release to the transaction manager", async () => {
  type Transaction=Parameters<typeof releaseFailedSerializationCommit>[0];
  const conflict=Object.assign(new Error("statement conflict"),{name:"DriverAdapterError",cause:{kind:"TransactionWriteConflict"}});
  let releases=0;
  const tx=releaseFailedSerializationCommit({executeRaw:async(query:{sql:string})=>{if(query.sql!=="ROLLBACK")throw conflict;return 0;},commit:async()=>{releases++;},rollback:async()=>{releases++;}} as unknown as Transaction);
  await assert.rejects(tx.executeRaw({sql:"UPDATE fixture",args:[],argTypes:[]}),error=>error===conflict);assert.equal(releases,0);
  await tx.executeRaw({sql:"ROLLBACK",args:[],argTypes:[]});await tx.rollback();assert.equal(releases,1);
});
test("stopped local PostgreSQL gives actionable 503 without exposing secrets", () => {
  const result = databaseFailure({ code: "P1001", meta: { driverAdapterError: { cause: { kind: "DatabaseNotReachable" } } } }, local);
  assert.equal(result?.status, 503); assert.equal(result?.code, "DATABASE_UNAVAILABLE");
  assert.match(result!.message, /npm run db:local:start/);
  assert.ok(!JSON.stringify(result).includes("private-test-value"));
});
test("remote failures do not suggest starting an unrelated local database", () => {
  const result = databaseFailure({ cause: { code: "ECONNREFUSED" } }, "postgresql://owner:private-test-value@db.example.test:5432/production");
  assert.equal(result?.status, 503); assert.ok(!result?.message.includes("db:local:start"));
  assert.ok(!result?.message.includes("db.example.test"));
});
test("database credentials and missing migrations are separate from invalid account credentials", () => {
  assert.equal(databaseFailure({ code: "P1000" }, local)?.code, "DATABASE_AUTH_FAILED");
  assert.equal(databaseFailure({ cause: { originalCode: "28P01" } }, local)?.code, "DATABASE_AUTH_FAILED");
  assert.equal(databaseFailure({ code: "P2021" }, local)?.code, "DATABASE_SCHEMA_MISSING");
  assert.equal(databaseFailure({ code: "42P01" }, local)?.code, "DATABASE_SCHEMA_MISSING");
  assert.equal(errorResponse(new ApiError(401, "Invalid email or password.")).status, 401);
});
test("nested driver failures and cyclic causes are handled safely", () => {
  assert.equal(databaseFailure({ errors: [{ cause: { code: "ETIMEDOUT" } }] }, local)?.code, "DATABASE_UNAVAILABLE");
  const cycle: { cause?: unknown } = {}; cycle.cause = cycle;
  assert.equal(databaseFailure(cycle, local), null);
  assert.equal(databaseFailure(new Error("Unrelated error"), local), null);
});
test("API connectivity responses are non-cacheable and sanitized", async context => {
  context.mock.method(console, "error", () => {});
  const previous = process.env.DATABASE_URL; process.env.DATABASE_URL = local;
  try {
    const result = errorResponse({ code: "P1001", message: local });
    assert.equal(result.status, 503); assert.equal(result.headers.get("cache-control"), "no-store");
    const body = await result.json(); assert.equal(body.code, "DATABASE_UNAVAILABLE");
    assert.ok(!JSON.stringify(body).includes("private-test-value"));
  } finally { if (previous === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = previous; }
});
test("automatic startup only targets this exact project-managed database", () => {
  const config = { host: "127.0.0.1", port: 5433, database: "arixa_salon_local", role: "arixa_local", password: "private-test-value" };
  assert.equal(isManagedLocalDatabase(local, config), true);
  assert.equal(isManagedLocalDatabase(local.replace("127.0.0.1", "localhost"), config), true);
  for (const value of [local.replace("127.0.0.1", "db.example.test"), local.replace(":5433", ":5432"), local.replace("/arixa_salon_local", "/other"), local.replace("private-test-value", "wrong"), "not a URL", undefined]) assert.equal(isManagedLocalDatabase(value, config), false);
  assert.equal(isManagedLocalDatabase(local, null), false);
});
