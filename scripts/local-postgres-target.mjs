// Exact match only: starting the app must never start or alter another database.
export function isManagedLocalDatabase(connectionString, config) {
  if (!connectionString || !config || config.host !== "127.0.0.1" || config.port !== 5433 || config.database !== "arixa_salon_local" || config.role !== "arixa_local") return false;
  try {
    const url = new URL(connectionString);
    return ["postgres:", "postgresql:"].includes(url.protocol)
      && ["127.0.0.1", "localhost"].includes(url.hostname)
      && url.port === String(config.port) && url.pathname === "/" + config.database
      && decodeURIComponent(url.username) === config.role && decodeURIComponent(url.password) === config.password;
  } catch { return false; }
}
