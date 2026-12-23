import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, rmdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

// This owns only this checkout's cluster. It never changes the system service,
// its password/authentication rules, or an existing DATABASE_URL.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const directory = path.join(root, ".local-postgres");
const dataDirectory = path.join(directory, "data");
const configPath = path.join(directory, "config.json");
const envPath = path.join(root, ".env");
const prismaCli = path.join(root, "node_modules", "prisma", "build", "index.js");
const action = process.argv[2] || "setup";
const host = "127.0.0.1", port = 5433, database = "arixa_salon_local", role = "arixa_local";

function execute(file, args, options = {}) {
  const result = spawnSync(file, args, { cwd: root, encoding: "utf8", windowsHide: true, ...options });
  if (result.error || result.status !== 0) {
    // SQL input/credentials are never included in diagnostics.
    throw new Error(`${path.basename(file)} failed: ${result.error?.message || result.stderr?.trim() || "check .local-postgres/server.log"}`);
  }
  return result.stdout;
}
function executable(bin, name) { return path.join(bin, name + (process.platform === "win32" ? ".exe" : "")); }
function findBin() {
  if (process.env.LOCAL_POSTGRES_BIN && existsSync(executable(process.env.LOCAL_POSTGRES_BIN, "initdb"))) return process.env.LOCAL_POSTGRES_BIN;
  if (process.platform === "win32") {
    const base = path.join(process.env.ProgramFiles || "C:/Program Files", "PostgreSQL");
    for (const version of (existsSync(base) ? readdirSync(base) : []).sort((a, b) => Number(b) - Number(a))) {
      const bin = path.join(base, version, "bin");
      if (existsSync(executable(bin, "initdb"))) return bin;
    }
  }
  throw new Error("Set LOCAL_POSTGRES_BIN to your installed PostgreSQL bin directory (containing initdb and pg_ctl).");
}
function isRunning(config) {
  return spawnSync(executable(config.bin, "pg_ctl"), ["status", "-D", dataDirectory], { windowsHide: true, stdio: "ignore" }).status === 0;
}
function connection(config) { return `postgresql://${role}:${config.password}@${host}:${port}/${database}?schema=public`; }
function checkConfig(config) {
  if (config.host !== host || config.port !== port || config.database !== database || config.role !== role || !/^[a-f0-9]{64}$/.test(config.password) || !/^[a-f0-9]{64}$/.test(config.adminPassword)) throw new Error("Unexpected local database configuration. No changes made.");
  if (!existsSync(executable(config.bin, "pg_ctl"))) throw new Error("The recorded PostgreSQL installation is unavailable. Set up PostgreSQL before starting this cluster.");
}
async function checkPort() {
  await new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", () => reject(new Error(`Port ${port} is in use by another server. It has not been changed or stopped.`)));
    server.listen(port, host, () => server.close(resolve));
  });
}
async function start(config) {
  if (isRunning(config)) return;
  await checkPort();
  // A detached PostgreSQL process must not retain Node's captured pipe handles.
  execute(executable(config.bin, "pg_ctl"), ["start", "-D", dataDirectory, "-l", path.join(directory, "server.log"), "-o", `-h ${host} -p ${port}`, "-w", "-t", "30"], { stdio: "ignore" });
}
function psql(config, admin, sql) {
  return execute(executable(config.bin, "psql"), ["-X", "-w", "-v", "ON_ERROR_STOP=1", "-h", host, "-p", String(port), "-U", admin ? "arixa_local_admin" : role, "-d", admin ? "postgres" : database, "-At"], { env: { ...process.env, PGPASSWORD: admin ? config.adminPassword : config.password }, input: sql });
}

try {
  if (!["setup", "start", "stop", "status"].includes(action)) throw new Error("Use setup, start, stop or status.");
  let config = existsSync(configPath) ? JSON.parse(readFileSync(configPath, "utf8")) : null;
  if (config) checkConfig(config);
  if (action !== "setup" && !config) throw new Error("Run npm run db:local first. No local project database exists yet.");
  if (action === "status") {
    console.log(`Project PostgreSQL: ${isRunning(config) ? "running" : "stopped"} at ${host}:${port}/${database}`);
  } else if (action === "stop") {
    if (isRunning(config)) execute(executable(config.bin, "pg_ctl"), ["stop", "-D", dataDirectory, "-m", "fast", "-w", "-t", "30"]);
    console.log("Project PostgreSQL stopped. Data retained; the system PostgreSQL service was not changed.");
  } else if (action === "start") {
    await start(config);
    console.log(`Project PostgreSQL running at ${host}:${port}/${database}`);
  } else {
    const previousEnv = existsSync(envPath) ? readFileSync(envPath, "utf8") : "";
    const existing = parseEnv(previousEnv);
    if ([existing.DATABASE_URL, process.env.DATABASE_URL].some(value => value && (!config || value !== connection(config)))) throw new Error("An existing DATABASE_URL is configured. It has not been overwritten. Use db:local:start for an already provisioned local cluster.");
    if (!config) {
      if (existsSync(dataDirectory)) throw new Error("A data directory already exists without this setup's configuration. It has not been modified.");
      await checkPort();
      config = { bin: findBin(), host, port, database, role, password: randomBytes(32).toString("hex"), adminPassword: randomBytes(32).toString("hex") };
      mkdirSync(directory, { recursive: true });
      writeFileSync(configPath, JSON.stringify(config, null, 2), { mode: 0o600, flag: "wx" });
    }
    if (!existsSync(path.join(dataDirectory, "PG_VERSION"))) {
      const temporary = mkdtempSync(path.join(tmpdir(), "arixa-pg-init-"));
      const passwordFile = path.join(temporary, "password");
      try {
        writeFileSync(passwordFile, config.adminPassword + "\n", { mode: 0o600 });
        execute(executable(config.bin, "initdb"), ["-D", dataDirectory, "-U", "arixa_local_admin", "--pwfile", passwordFile, "--auth=scram-sha-256", "--encoding=UTF8", "--locale=C"]);
      } finally {
        rmSync(passwordFile, { force: true });
        // Exact temporary directory just created by this operation, never a broad path.
        rmdirSync(temporary);
      }
    }
    await start(config);
    if (psql(config, true, `SELECT 1 FROM pg_roles WHERE rolname='${role}';`).trim() !== "1") {
      psql(config, true, `CREATE ROLE ${role} LOGIN PASSWORD '${config.password}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;`);
    }
    if (psql(config, true, `SELECT 1 FROM pg_database WHERE datname='${database}';`).trim() !== "1") psql(config, true, `CREATE DATABASE ${database} OWNER ${role};`);
    const url = connection(config);
    const auth = existing.AUTH_SECRET || randomBytes(32).toString("hex");
    let content = previousEnv;
    for (const [key, value] of Object.entries({ DATABASE_URL: url, AUTH_SECRET: auth, NEXTAUTH_URL: existing.NEXTAUTH_URL || "http://localhost:3000" })) {
      content = content.replace(new RegExp(`^${key}=.*(?:\\r?\\n|$)`, "m"), "");
      content += `${content.endsWith("\n") || !content ? "" : "\n"}${key}="${value}"\n`;
    }
    writeFileSync(envPath, content, { mode: 0o600 });
    const env = { ...process.env, ...parseEnv(content), NODE_ENV: "development" };
    console.log(`Local PostgreSQL ready at ${host}:${port}/${database}. Credentials saved to ignored local files; none printed.`);
    for (const command of [[prismaCli, "generate"], [prismaCli, "migrate", "deploy"], ["--import", "tsx", "prisma/seed.ts"]]) {
      execute(process.execPath, command, { env, stdio: "inherit" });
    }
    psql(config, false, "SELECT 1;");
    console.log("Setup complete. Start the app at http://localhost:3000 and sign in with the development owner documented in DATABASE.md.");
    console.log("Browser-preview records remain separate and have not been deleted or automatically imported.");
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : "Local PostgreSQL setup failed.");
  process.exitCode = 1;
}
