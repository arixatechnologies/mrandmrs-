import { ApiError } from "./api";

/** Only the public booking route allows the configured external website origins.
 * No cookies, admin APIs, tokens or wildcard origins are shared with websites.
 */
export function publicBookingHeaders(request: Request, env: { NEXTAUTH_URL?: string; PUBLIC_BOOKING_ALLOWED_ORIGINS?: string } = { NEXTAUTH_URL:process.env.NEXTAUTH_URL, PUBLIC_BOOKING_ALLOWED_ORIGINS:process.env.PUBLIC_BOOKING_ALLOWED_ORIGINS }) {
  const headers = new Headers({ "Cache-Control": "no-store", Vary: "Origin" });
  const origin = request.headers.get("origin");
  if (!origin) {
    if (!["GET", "HEAD"].includes(request.method)) throw new ApiError(403, "A booking website origin is required.");
    return headers;
  }
  const allowed = [new URL(env.NEXTAUTH_URL || request.url).origin, ...(env.PUBLIC_BOOKING_ALLOWED_ORIGINS || "").split(",").map(value => value.trim()).filter(Boolean)];
  if (!allowed.some(value => { try { const url = new URL(value); return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password && url.origin === value && value === origin; } catch { return false; } })) throw new ApiError(403, "This website is not enabled for online booking.");
  headers.set("Access-Control-Allow-Origin", origin);
  headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  headers.set("Access-Control-Allow-Headers", "Content-Type");
  return headers;
}
