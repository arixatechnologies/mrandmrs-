import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { spawnSync } from "node:child_process";
import { isManagedLocalDatabase } from "./local-postgres-target.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mode = process.argv[2] === "production" ? "production" : "development";
try {
  let settings = {};
  // Respect Next's local overrides and shell environment. No credentials logged.
  for (const name of [".env", `.env.${mode}`, ".env.local", `.env.${mode}.local`]) {
    const filename = path.join(root, name);
    if (existsSync(filename)) settings = { ...settings, ...parseEnv(readFileSync(filename, "utf8")) };
  }
  const connectionString = process.env.DATABASE_URL ?? settings.DATABASE_URL;
  const configPath = path.join(root, ".local-postgres", "config.json");
  if (connectionString && existsSync(configPath)) {
    const config = JSON.parse(readFileSync(configPath, "utf8"));
    if (isManagedLocalDatabase(connectionString, config)) {
      const result = spawnSync(process.execPath, [path.join(root, "scripts", "local-postgres.mjs"), "start"], { cwd: root, windowsHide: true, stdio: "inherit" });
      if (result.error || result.status !== 0) throw new Error("Could not start project PostgreSQL. Run npm run db:local:start to check it before signing in.");
    }
  }
} catch (error) {
  console.error(error instanceof Error && error.message.startsWith("Could not start project") ? error.message : "Could not read the local PostgreSQL configuration. Check your local setup; no credentials were printed.");
  process.exitCode = 1;
}
