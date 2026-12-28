import { readFileSync } from "node:fs";
import path from "node:path";

/** Prisma 6 calls the server CA `sslcert`; node-postgres calls it
 * `sslrootcert` (its `sslcert` is a client certificate). Keep both the CLI
 * and runtime on verified TLS without putting credentials in diagnostics. */
export function postgresConnectionOptions(connectionString: string) {
  const url = new URL(connectionString);
  const supabase = url.hostname.endsWith(".pooler.supabase.com") || url.hostname.endsWith(".supabase.co");
  if (!supabase) return { connectionString };

  const rootCertificate = url.searchParams.get("sslrootcert");
  const prismaCertificate = url.searchParams.get("sslcert");
  const certificatePath = rootCertificate
    ? path.resolve(rootCertificate)
    : path.resolve("prisma", prismaCertificate || "supabase-ca.crt");
  const ca = readFileSync(certificatePath, "utf8");
  // URL SSL parameters override pg's explicit ssl object. Remove them so
  // verification cannot accidentally be disabled by a copied connection URL.
  for (const key of ["ssl", "sslmode", "sslcert", "sslkey", "sslrootcert", "sslaccept", "uselibpqcompat"]) url.searchParams.delete(key);
  return { connectionString: url.toString(), ssl: { ca, rejectUnauthorized: true } };
}
