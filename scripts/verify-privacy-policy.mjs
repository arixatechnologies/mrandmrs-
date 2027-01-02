import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import os from "node:os";
import path from "node:path";

// Test the production page anonymously, with no database and no message writes.
// Run npm run build first. Screenshots stay in a temporary directory.
const pause = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
const artifacts = await mkdtemp(path.join(os.tmpdir(), "aniq-privacy-policy-"));
const probe = createServer();
await new Promise(resolve => probe.listen(0, "127.0.0.1", resolve));
const port = probe.address().port;
await new Promise(resolve => probe.close(resolve));
const origin = `http://127.0.0.1:${port}`;
const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port), "-H", "127.0.0.1"], {
  windowsHide: true, stdio: "ignore", env: { ...process.env, DATABASE_URL: "" },
});
let browser, socket, launchError;
app.on("error", error => { launchError = error; });
try {
  let response;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (launchError) throw launchError;
    if (app.exitCode !== null) throw new Error("Production server exited. Run npm run build first.");
    try { response = await fetch(`${origin}/privacy-policy`, { redirect: "manual", signal: AbortSignal.timeout(2000) }); break; }
    catch { await pause(150); }
  }
  assert.equal(response?.status, 200, "Policy is public without a login cookie");
  assert.equal(response.headers.get("set-cookie"), null, "Reading the policy does not create a session");
  const html = await response.text();
  assert.ok(html.includes("Privacy Policy | AniQ Studio"));
  for (const section of ["information", "whatsapp", "data-deletion", "contact"]) assert.ok(html.includes(`id="${section}"`));
  assert.ok(html.includes("aniqstudiovizag@gmail.com"));
  assert.ok(html.includes("tel:+919642771100"));
  assert.ok(!html.includes("arixa-data:clients") && !html.includes("WHATSAPP_ACCESS_TOKEN"));
  const login = await fetch(`${origin}/login`).then(result => result.text());
  assert.ok(login.includes('href="/privacy-policy"'), "Login links to the public page");

  const executable = [process.env.SMOKE_BROWSER_PATH, "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "/usr/bin/google-chrome", "/usr/bin/chromium"].find(value => value && existsSync(value));
  assert.ok(executable, "Set SMOKE_BROWSER_PATH to Chrome or Edge.");
  browser = spawn(executable, ["--headless=new", "--disable-gpu", "--no-first-run", "--remote-debugging-port=0", `--user-data-dir=${artifacts}`, "about:blank"], { windowsHide: true, stdio: "ignore" });
  browser.on("error", error => { launchError = error; });
  let debugPort;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (launchError) throw launchError;
    try { debugPort = Number((await readFile(path.join(artifacts, "DevToolsActivePort"), "utf8")).split("\n")[0]); break; }
    catch { await pause(100); }
  }
  assert.ok(debugPort, "Browser started");
  const targets = await fetch(`http://127.0.0.1:${debugPort}/json/list`).then(result => result.json());
  socket = new WebSocket(targets.find(target => target.type === "page").webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener("open", resolve, { once: true }); socket.addEventListener("error", reject, { once: true }); });
  let sequence = 0;
  const pending = new Map(), requests = [];
  socket.addEventListener("message", event => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const task = pending.get(message.id);
      if (!task) return;
      pending.delete(message.id); clearTimeout(task.timer);
      if (message.error) task.reject(new Error(message.error.message)); else task.resolve(message.result);
    }
    if (message.method === "Network.requestWillBeSent") requests.push(message.params.request);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Browser timeout: ${method}`)); }, 15000);
    pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => {
    const result = await send("Runtime.evaluate", { expression, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    return result.result.value;
  };
  await send("Page.enable"); await send("Network.enable"); await send("Runtime.enable");
  await send("Emulation.setScriptExecutionDisabled", { value: true });
  await send("Page.navigate", { url: `${origin}/privacy-policy` });
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await evaluate("document.readyState==='complete'&&!!document.querySelector('#contact')")) break;
    await pause(100);
  }
  assert.equal(await evaluate("document.querySelector('h1')?.textContent"), "Privacy Policy", "Full content renders with JavaScript disabled");
  assert.equal(await evaluate("document.querySelectorAll('main').length"), 1);
  for (const [width, height] of [[320, 568], [390, 844], [768, 1024], [1440, 900]]) {
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    await pause(120);
    assert.ok(await evaluate("document.documentElement.scrollWidth<=innerWidth"), `No horizontal overflow at ${width}px`);
    assert.ok(await evaluate("parseFloat(getComputedStyle(document.querySelector('.privacy-policy-content p')).fontSize)>=15"), "Readable mobile text");
    assert.ok(await evaluate("parseFloat(getComputedStyle(document.querySelector('h1')).fontSize)>=30"), "Policy styles load without JavaScript");
    assert.ok(await evaluate("document.querySelector('main').getBoundingClientRect().width<=960&&parseFloat(getComputedStyle(document.querySelector('.privacy-policy-content')).paddingLeft)>=22"), "Readable card width and content spacing");
    await evaluate("window.scrollTo(0,0)");
    const screenshot = await send("Page.captureScreenshot", { format: "png" });
    await writeFile(path.join(artifacts, `privacy-${width}.png`), Buffer.from(screenshot.data, "base64"));
  }
  await evaluate("document.querySelector('a[href=\"#data-deletion\"]').click()");
  assert.equal(await evaluate("location.hash"), "#data-deletion");
  assert.ok(await evaluate("document.querySelector('#data-deletion').getBoundingClientRect().top<innerHeight"), "Deletion instructions reachable without JavaScript");
  assert.ok(requests.every(request => request.method === "GET" && !new URL(request.url).pathname.startsWith("/api/")), "No API calls, database reads or message writes");
  console.log(JSON.stringify({ publicWithoutLogin: true, noSessionCookie: true, noDatabaseRequired: true, worksWithoutJavaScript: true, responsiveViewports: 4, deletionInstructions: true, loginLink: true, noApiRequests: true, artifacts }));
} finally {
  socket?.close(); browser?.kill(); app.kill();
}
