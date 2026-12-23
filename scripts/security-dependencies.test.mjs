import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const require = createRequire(import.meta.url);
const prismaRequire = createRequire(require.resolve("prisma/package.json"));
const configRequire = createRequire(prismaRequire.resolve("@prisma/config"));
const eslintRequire = createRequire(require.resolve("eslint"));
const parserRequire = createRequire(require.resolve("@typescript-eslint/typescript-estree"));

async function installedVersion(name, resolveFrom = require) {
  let directory;
  try {
    return JSON.parse(await readFile(resolveFrom.resolve(name + "/package.json"), "utf8")).version;
  } catch (error) {
    if (error.code !== "ERR_PACKAGE_PATH_NOT_EXPORTED" && error.code !== "MODULE_NOT_FOUND") throw error;
    directory = path.dirname(resolveFrom.resolve(name));
  }
  for (;;) {
    try {
      const manifest = JSON.parse(await readFile(path.join(directory, "package.json"), "utf8"));
      if (manifest.name === name) return manifest.version;
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    const parent = path.dirname(directory);
    assert.notEqual(parent, directory, `Cannot locate the installed manifest for ${name}`);
    directory = parent;
  }
}

test("Prisma versions stay aligned and consumers resolve the security-patched dependencies", async () => {
  for (const name of ["prisma", "@prisma/client", "@prisma/adapter-pg"])
    assert.equal(await installedVersion(name), "6.19.3", name);
  assert.equal(await installedVersion("@prisma/config", prismaRequire), "6.19.3");
  assert.equal(await installedVersion("deepmerge-ts", configRequire), "8.0.0");
  assert.equal(await installedVersion("effect", configRequire), "3.22.1");
  assert.equal(await installedVersion("cross-spawn", eslintRequire), "7.1.2");
  assert.equal(await installedVersion("minimatch", parserRequire), "11.0.12");
});

test("patched merging supports plain Prisma configuration and recursive objects without stack exhaustion", () => {
  const { deepmerge } = configRequire("deepmerge-ts");
  const first = { connection: { host: "localhost", options: { ssl: false } } };
  const second = { connection: { port: 5433, options: { timeout: 5000 } } };
  assert.deepEqual(deepmerge(first, second), {
    connection: { host: "localhost", port: 5433, options: { ssl: false, timeout: 5000 } },
  });
  assert.deepEqual(first, { connection: { host: "localhost", options: { ssl: false } } });
  const left = { name: "left" }, right = { name: "right" };
  left.self = left;
  right.self = right;
  assert.doesNotThrow(() => deepmerge(left, right));
});

test("Prisma loads and validates a config file using the patched Effect and merge libraries", async () => {
  // Isolated filesystem fixture only: no database connections or migrations.
  const directory = await mkdtemp(path.join(os.tmpdir(), "arixa-prisma-security-"));
  try {
    await writeFile(path.join(directory, "prisma.config.mjs"),
      'export default { schema: "schema.prisma", migrations: { path: "migrations" } };\n');
    const { defineConfig, loadConfigFromFile } = prismaRequire("@prisma/config");
    assert.equal(defineConfig({ schema: "prisma/schema.prisma" }).schema, "prisma/schema.prisma");
    const result = await loadConfigFromFile({ configRoot: directory });
    assert.equal(result.error, undefined);
    assert.equal(result.config.schema, path.join(directory, "schema.prisma"));
    assert.equal(result.config.migrations.path, path.join(directory, "migrations"));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("patched process spawning and lint glob matching remain compatible", () => {
  const spawn = eslintRequire("cross-spawn");
  const result = spawn.sync(process.execPath, ["-e", 'process.stdout.write("patched-spawn-ok")'], {
    encoding: "utf8", windowsHide: true, timeout: 5000,
  });
  assert.ok(result.error == null);
  assert.equal(result.status, 0);
  assert.equal(result.stdout, "patched-spawn-ok");
  const { Minimatch } = parserRequire("minimatch");
  const matcher = new Minimatch("**/*.tsx");
  assert.equal(matcher.match("app/page.tsx"), true);
  assert.equal(matcher.match("app/styles.css"), false);
});
