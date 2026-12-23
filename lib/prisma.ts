import { PrismaClient } from "@prisma/client";
import { postgresAdapter } from "./postgres-adapter";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };
function getClient() {
  if (!globalForPrisma.prisma) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("PostgreSQL is not configured. Set DATABASE_URL.");
    const schema = new URL(connectionString).searchParams.get("schema") || "public";
    const adapter = postgresAdapter(connectionString, schema);
    globalForPrisma.prisma = new PrismaClient({ adapter });
  }
  return globalForPrisma.prisma;
}

// Avoid starting a database engine while Next.js inspects route modules at build time.
// The actual client is constructed only when a request invokes a repository method.
export const prisma = new Proxy({} as PrismaClient, {
  get(_target, property) {
    const value = Reflect.get(getClient(), property);
    return typeof value === "function" ? value.bind(getClient()) : value;
  },
});
