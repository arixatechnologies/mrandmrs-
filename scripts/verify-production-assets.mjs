import assert from "node:assert/strict";
import { X509Certificate } from "node:crypto";
import { spawnSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, readdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

// Read build artifacts and simulate a packaged runtime directory. Never loads
// .env, connects to PostgreSQL, logs credentials or starts a messaging worker.
const root = process.cwd();
const certificate = path.resolve(root, "prisma/supabase-ca.crt");
const serverRoot = path.resolve(root, ".next/server/app");
async function manifests(directory) {
  const found = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const name = path.join(directory, entry.name);
    if (entry.isDirectory()) found.push(...await manifests(name));
    else if (entry.name.endsWith(".nft.json")) found.push(name);
  }
  return found;
}

const traces = await manifests(serverRoot);
const loginTrace = path.join(serverRoot, "api/session/route.js.nft.json");
assert.ok(traces.includes(loginTrace), "Build the application before verifying its deployment assets.");
for (const manifest of traces) {
  const { files } = JSON.parse(await readFile(manifest, "utf8"));
  const resolved = files.map(file => path.resolve(path.dirname(manifest), file));
  assert.ok(resolved.includes(certificate), `Database CA is missing from ${path.relative(serverRoot, manifest)}`);
  assert.ok(resolved.every(file => !/^\.env(?:\.|$)/.test(path.basename(file))), "Environment files must not be bundled into server functions");
}

for (const route of ["api/invoices/pdf", "api/invoice-receipts/download/[token]"]) {
  const manifest = path.join(serverRoot, route, "route.js.nft.json");
  const { files } = JSON.parse(await readFile(manifest, "utf8"));
  assert.ok(files.some(file => file.replaceAll("\\", "/").includes("public/fonts/")), "Keep existing invoice font assets");
  assert.ok(files.some(file => file.endsWith("invoice-header.png")), "Keep existing invoice artwork");
}

const artifacts = await mkdtemp(path.join(os.tmpdir(), "aniq-runtime-assets-"));
await mkdir(path.join(artifacts, "prisma"));
await copyFile(certificate, path.join(artifacts, "prisma/supabase-ca.crt"));
const pem = await readFile(path.join(artifacts, "prisma/supabase-ca.crt"), "utf8");
assert.ok(!pem.includes("PRIVATE KEY"), "Only the public CA certificate is shipped");
assert.equal(new X509Certificate(pem).ca, true);
const loader = pathToFileURL(path.resolve(root, "node_modules/tsx/dist/loader.mjs")).href;
const moduleUrl = pathToFileURL(path.resolve(root, "lib/postgres-connection.ts")).href;
const result = spawnSync(process.execPath, ["--import", loader, "--input-type=module", "-e", `
  import assert from 'node:assert/strict';
  import {postgresConnectionOptions} from ${JSON.stringify(moduleUrl)};
  for (const suffix of ['', '?sslmode=require&sslcert=supabase-ca.crt', '?ssl=false&sslmode=no-verify']) {
    const options=postgresConnectionOptions('postgresql://test:example@aws-0-region.pooler.supabase.com:5432/postgres'+suffix);
    assert.equal(options.ssl.rejectUnauthorized,true);
    assert.ok(options.ssl.ca.includes('BEGIN CERTIFICATE'));
    assert.equal(new URL(options.connectionString).searchParams.has('sslmode'),false);
  }
  console.log('Packaged database CA loads with TLS verification enabled');
`], { cwd: artifacts, encoding: "utf8", timeout: 15000 });
assert.equal(result.status, 0, "Packaged runtime must load the traced CA without disabling TLS: " + result.stderr);
console.log(JSON.stringify({ serverTracesChecked: traces.length, loginCertificateIncluded: true, invoiceAssetsPreserved: true, noEnvFilesBundled: true, packagedCertificateLoads: true, tlsVerificationEnabled: true, noDatabaseOrMessaging: true }));
