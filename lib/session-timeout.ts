/** The existing eight-hour absolute session lifetime is not extended by activity. */
export function sessionIdleDeadline(lastActivityAt: Date, expiresAt: Date, idleMinutes: number) {
  return new Date(Math.min(expiresAt.getTime(), lastActivityAt.getTime() + idleMinutes * 60_000));
}
