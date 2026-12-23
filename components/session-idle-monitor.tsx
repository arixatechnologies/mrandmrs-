"use client";

import { useEffect, useState } from "react";
import { useWorkspaceConnection } from "./workspace-connection";

/** Polls never renew a session. Only foreground user activity sends a heartbeat. */
export function SessionIdleMonitor() {
  const { mode } = useWorkspaceConnection();
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    if (mode !== "server") return;
    let active = true, pendingActivity = false, busy = false, lastRenewRequest = 0;
    const controller = new AbortController();
    const check = async () => {
      if (!active || busy) return;
      busy = true;
      const renew = pendingActivity && document.visibilityState === "visible";
      pendingActivity = false;
      if (renew) lastRenewRequest = Date.now();
      try {
        const response = await fetch(renew ? "/api/session/activity" : "/api/session", { method: renew ? "POST" : "GET", cache: "no-store", signal: controller.signal });
        if (active && [401, 403].includes(response.status)) { setExpired(true); window.location.replace(new URL("/login?reason=timeout", window.location.origin).href); }
      } catch { /* Offline time does not extend the server-enforced deadline. */ }
      finally { busy = false; }
    };
    const activity = (event: Event) => { if (event.isTrusted && document.visibilityState === "visible") { pendingActivity = true; if (Date.now() - lastRenewRequest >= 30_000) void check(); } };
    const visibility = () => { if (document.visibilityState === "visible") void check(); };
    const events = ["pointerdown", "pointermove", "keydown", "scroll", "touchstart"];
    for (const event of events) window.addEventListener(event, activity, { passive: true });
    document.addEventListener("visibilitychange", visibility);
    const timer = window.setInterval(() => void check(), 30_000);
    void check();
    return () => { active = false; controller.abort(); window.clearInterval(timer); for (const event of events) window.removeEventListener(event, activity); document.removeEventListener("visibilitychange", visibility); };
  }, [mode]);
  return expired ? <div className="session-expired-lock" role="alertdialog" aria-modal="true" aria-labelledby="session-expired-heading"><h2 id="session-expired-heading">Session expired</h2><p>Sign in again to continue. Unsynced records on this device have not been deleted.</p><button className="settings-green-button" onClick={() => window.location.replace(new URL("/login?reason=timeout", window.location.origin).href)}>Sign in</button></div> : null;
}
