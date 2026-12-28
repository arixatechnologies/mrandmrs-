# Mr & Mrs website → salon appointments

The website checkout at `C:/Users/user/Desktop/mrmrs/mr-mrs-salon` reads live bookable services and staff from this billing project. It does not have a separate customer or appointment database. The public website remains statically exportable.

## Local connection (already configured)

- Website: `http://localhost:3000/book-appointment/`
- Billing: `http://localhost:3001/appointments/calendar`
- Start billing in this directory: `npm run dev -- --port 3001`
- Start the website in `C:/Users/user/Desktop/mrmrs`: `npm run dev -- --port 3000`

Billing `.env`:

```dotenv
NEXTAUTH_URL="http://localhost:3001"
PUBLIC_BOOKING_ALLOWED_ORIGINS="http://localhost:3000,http://127.0.0.1:3000"
```

Website `mr-mrs-salon/.env.local`:

```dotenv
NEXT_PUBLIC_BOOKING_API_URL="http://localhost:3001"
NEXT_PUBLIC_BOOKING_BUSINESS_ID="your-existing-billing-workspace-id"
NEXT_PUBLIC_BOOKING_STUDIO_NAME="Aniq Studio"
```

The actual workspace ID is already filled in the ignored local website configuration. It is a public routing ID, not a login or API key. Never copy DATABASE_URL, session tokens, AUTH_SECRET or WhatsApp credentials to the website.

Online booking has been enabled for the existing salon. Services with online booking disabled and inactive/non-calendar staff are deliberately excluded. Owners can pause booking under Online Booking, manage staff under Staff, and control business hours and leave in billing.

## Customer flow

1. Choose up to ten services, using live saved names, categories, audiences, prices and durations.
2. Choose a bookable staff member or any available member, a date, and an available time (India time).
3. Enter name, Indian mobile number, optional notes and appointment-specific consent.
4. The server rechecks availability and catalogue prices, then saves one unpaid `Booked` appointment containing every service and the actual assigned staff ID. New clients are added with marketing consent off; existing clients are matched without overwriting their profiles.
5. `/appointments/calendar` reads the same snapshot. An idle, connected billing screen refreshes from the database approximately every five seconds. Unsaved/conflicting billing edits are never overwritten automatically; resolve the sync banner first.

Availability respects full combined duration, business hours, staff schedules/breaks, leave/closed dates, existing appointments and mandatory resources. The public API returns available clock times, not customer records, private leave notes, internal schedules or the appointment diary.

## Before customers use the live website

1. Deploy billing to a stable HTTPS address connected to the existing Supabase database. It must remain running; a browser pointing to your laptop's localhost is not a public booking service.
2. Deploy the static MrMrs website to its HTTPS address.
3. Set the website's `NEXT_PUBLIC_BOOKING_API_URL` to the billing HTTPS origin. Keep the existing workspace ID. These variables are compiled into the website; rebuild and redeploy after changes.
4. On billing, set `PUBLIC_BOOKING_ALLOWED_ORIGINS` to the exact website origins, such as `https://mrmrs.example,https://www.mrmrs.example` (no trailing slashes or paths). Do not use `*`. Restart/redeploy billing after environment changes.
5. Check real business hours, online-visible services, staff calendars, leave and policies. Test one authorised booking before sharing the link.
6. For an internet-facing multi-instance deployment, use an edge/shared rate limiter or anti-bot service. The API's existing per-phone in-memory throttle is per server process, not a distributed anti-bot system. Booking does not currently verify customer phone ownership with OTP or send automatic confirmation messages.

The CORS allowlist applies only to `/api/public-booking/[businessId]`. Admin APIs retain their same-origin and session checks. Customer bookings do not carry billing session cookies.

## Later rename to Mr & Mrs

Change the website display setting `NEXT_PUBLIC_BOOKING_STUDIO_NAME` to `Mr & Mrs` and rebuild. Update the billing business/online booking profile through Settings when the physical business changes name. Keep the same workspace ID so all services, clients and appointment history stay connected. This integration does not change existing Aniq invoices or invoice branding.

## Verification

With both local servers running:

```text
node --env-file=.env --import tsx scripts/verify-website-booking.ts
```

This creates an isolated QA business/account, runs the real website-to-database-to-staff-calendar flow in an isolated headless browser, checks duplicate replay, concurrent slot conflicts and origin restrictions, verifies all existing snapshots are unchanged, then deletes only that run's QA data. It does not reset any existing workspace, send messages, or make payments. Screenshots are stored in a temporary folder reported by the script.
