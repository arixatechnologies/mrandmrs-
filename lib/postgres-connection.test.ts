import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { postgresConnectionOptions } from "./postgres-connection";

test("local and other PostgreSQL connections are left unchanged", () => {
  for (const connectionString of ["postgresql://local:example@127.0.0.1:5433/arixa_salon_local?schema=public", "postgresql://user:example@database.example.com/db?sslmode=require", "postgresql://user:example@fake.supabase.co.example.com/db"]) {
    assert.deepEqual(postgresConnectionOptions(connectionString), { connectionString });
  }
});

test("Supabase uses the trusted server CA and keeps credentials/query settings", () => {
  const input = "postgresql://postgres.project:p%40ss@aws-0-region.pooler.supabase.com:5432/postgres?schema=public&sslmode=require&sslcert=supabase-ca.crt&sslaccept=strict";
  const options = postgresConnectionOptions(input);
  assert.equal(options.ssl?.rejectUnauthorized, true);
  assert.equal(options.ssl?.ca, readFileSync("prisma/supabase-ca.crt", "utf8"));
  const url = new URL(options.connectionString);
  assert.equal(decodeURIComponent(url.password), "p@ss");
  assert.equal(url.searchParams.get("schema"), "public");
  for (const parameter of ["sslmode", "sslcert", "sslaccept"]) assert.equal(url.searchParams.has(parameter), false);
});

test("Supabase copied insecure URL flags cannot disable verification", () => {
  const options = postgresConnectionOptions("postgresql://postgres:example@db.project.supabase.co/postgres?ssl=false&sslmode=no-verify&uselibpqcompat=true");
  assert.equal(options.ssl?.rejectUnauthorized, true);
  const url = new URL(options.connectionString);
  for (const parameter of ["ssl", "sslmode", "uselibpqcompat"]) assert.equal(url.searchParams.has(parameter), false);
});

test("Supabase refuses a missing explicitly configured CA", () => {
  assert.throws(() => postgresConnectionOptions("postgresql://postgres:example@db.project.supabase.co/postgres?sslcert=missing-test-certificate.crt"), { code: "ENOENT" });
});
