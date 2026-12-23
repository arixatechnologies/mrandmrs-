# Arixa Salon Operations Architecture

The application uses Next.js App Router, React, Prisma and PostgreSQL. The existing reference layouts are composed by workspace components, with shared theme tokens in `app/theme.css`.

Local development now runs an isolated PostgreSQL 18 cluster under ignored `.local-postgres/`, bound to `127.0.0.1:5433`. Prisma uses the JavaScript `pg` adapter rather than a native query-engine DLL. This is the same PostgreSQL schema/session/snapshot architecture intended for a later hosted connection; switching the URL does not migrate data automatically.

## Current UI data flow

Management screens → typed shared workspace collections → checkout/appointments → recorded invoice ledger → Transactions/Reports/Dashboard.

Without `DATABASE_URL`, these flows run in an explicitly labeled local preview. The preview's records are browser-local and do not sync between devices.

With a configured database, `WorkspaceConnection` first verifies `/api/session` and loads the authenticated business's `/api/workspace` snapshot. Child workspace screens do not mount before this boundary resolves. Cached records are namespaced by the authenticated business ID; preview data is kept separate. Writes are queued as complete snapshots with a revision. A failed/conflicting write does not overwrite a newer server snapshot. Unsynced state is retained, visible, exportable, and recoverable after reload. Taking the latest server version requires explicit confirmation.

## Server boundary

An opaque random session token is stored only in an HTTP-only, SameSite cookie; only its hash is stored in PostgreSQL. Every request rechecks expiry, active user and business membership. Caller-supplied user/business headers confer no authority. Mutation routes check request origin. Aggregate snapshots require owner/admin access.

Snapshot saves use a serializable Prisma transaction, revision comparison and an audit record. Validation rejects inconsistent money/stock and mutation/deletion of existing finalised invoice contents/payment history. This is a coarse-grained aggregate repository, not a complete production accounting system.

## Existing normalized foundation

The relational customer/sale/invoice/stock tables and `services/sale.service.ts` remain an earlier foundation. Their REST routes are not the UI's data source. A migration or adapter is required before using normalized REST writes alongside snapshots. Do not treat those two persistence paths as automatically reconciled.

External SMS, WhatsApp, payment-gateway and biometric services are not operational. Their screens must not show false successful external actions. The customer booking route `/book/[businessId]` and allowlisted `/api/public-booking/[businessId]` use the same revisioned workspace as the owner. Booking requires saved enabled settings, future India-time slots, policy acceptance and server-validated catalogue prices, business hours and staff availability. Serializable writes, retries and audit records protect concurrent bookings. The current localhost address is not reachable by customers on other devices; public hosting and deployment-grade abuse protection are still required. See `IMPLEMENTATION_STATUS.md` for remaining work and verification limits.
