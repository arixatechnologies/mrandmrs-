# Implementation Plan

## Phase 1 — Foundation (in progress)

- [x] Next.js TypeScript workspace
- [x] Multi-tenant core schema, locations and business memberships
- [x] Cookie-based tenant/membership boundary and owner/admin workspace access
- [x] Responsive workspace shell and independently navigable routes
- [x] Opaque-session credential login/logout code (verified against project-local PostgreSQL; hosted verification pending)
- [ ] Invitations, password reset and onboarding
- [ ] Prisma migration against configured PostgreSQL

## Phase 2 — Core billing (in progress)

- [x] Customer create/list endpoint
- [x] Service/product schema
- [x] Transactional checkout service and invoice snapshot
- [x] Stock deduction, idempotency and audit log
- [x] POS wired to shared catalogue/customer collections, payment screen and snapshot persistence
- [ ] Verify authenticated persistence against live PostgreSQL
- [ ] Invoice PDF, cancellation and refunds

## Next phases

Appointments and staff → inventory/purchases/expenses → wallets/packages/gift cards/loyalty → public online booking → CRM/campaigns → reporting/payroll → super-admin/subscriptions → production hardening and end-to-end test suite.
