# Mehfil backend production readiness

Last reviewed: 26 December 2026

## Current state (26 December 2026)

Since the first review the product has gained: Aadhaar host verification through DigiLocker (pluggable, not yet connected to live credentials), a sectioned listing form with drafts, cover photos and venue pins, gathering rooms with live updates over Supabase Realtime, a paged and CDN-cached public feed (the 100-event cap is gone), host trust facts on listings, email and phone notifications with an outbox, an installable app that opens offline with the guest's pass, door check-in that works without signal, profiles with photos, following, blocking, bringing a friend (+1), editing published gatherings, data download and account deletion. `docs/backend-operations.md` describes each.

All twenty-one migrations apply in order on a fresh local PostgreSQL with the Supabase stand-ins in `scripts/local-supabase-bootstrap.sql`, and the local checks pass: reservation lifecycle, 100 concurrent attempts for one seat (exactly one confirmed), notifications, people, +1, account deletion, room message retention and UPI payments (`scripts/local-*-smoke.sql`). **None of this has run against a staging Supabase project yet**, which remains the first release gate.

The grievance form writes to a private queue and returns a reference, but alerting, human response, verified contact details and legal review remain release gates. The legal pages are product drafts and do not establish statutory compliance on their own.

## Assessment

The original website was a browser-local demo with a partial API and Supabase adapter. This change adds an authenticated live path for free gatherings. A successful build alone does not verify SMS delivery, moderation, operational response, or staging deployment.

## Implemented in this change

- The server validates Supabase phone sessions and derives user and host identity from them. Private endpoints never trust a caller-supplied user ID.
- Production API writes use Supabase PostgreSQL as the source of truth. Database failures return errors; they do not fall back to in-process state.
- Reservation, waitlist promotion, host approval/removal, one-use check-in, and event cancellation run in database functions. Seat-changing operations lock the event row.
- A production migration removes fictional seed accounts, revokes direct browser table access, adds relevant indexes, and limits function execution to the service role.
- Public event responses mask addresses and coordinates. Guest passes are visible only to their owners. Room access follows current approval, and feedback requires checked-in attendance.
- The live UI includes phone sign-in, profiles, event creation, requests, room messages, QR passes and scanning, and safety reports. (Host applications were later replaced by DigiLocker verification.)
- CI now runs tests, TypeScript checks, and a production build on pushes and pull requests.
- Local PostgreSQL tests covered reservation lifecycle, cancellation, privilege grants, and 100 concurrent attempts for one seat. Staging tests remain required.

## Priority order

| Priority | Change | Completion criterion |
| --- | --- | --- |
| P0 | Make database writes authoritative and fail closed | No production mutation reports success after a failed database write; no in-memory fallback or demo seed in production responses. |
| P0 | Authenticate every private operation | The server derives the user ID from a validated session. Guests cannot act as hosts or other guests. |
| P0 | Transactional reservation lifecycle | Concurrent last-seat requests never exceed capacity; retries are idempotent; cancellation and waitlist promotion happen atomically. |
| P0 | Protect addresses, tokens, profiles, messages, and reports | Public responses contain no private data; approved guests see an address only at the configured reveal time. |
| P0 | Remove simulated paid and identity verification from live flows | Paid events and host verification cannot be self-attested as successful. |
| P1 | Durable check-in, room, review, and report operations | One-use passes survive restarts; only authorized members can see or write room data; reports reach a monitored queue. |
| P1 | Align schema, types, and deployment | Migrations, TypeScript types, and API state agree; production is deployed with dynamic API handlers. |
| P2 | Read scalability and operations | Discovery is paginated, images use object storage, and health checks, logs, alerts, backups, and CI are in place. |

## Reservation rules

1. `capacity` is the total group size, including the host. Available guest seats are `capacity - 1`. Seats taken are the sum of confirmed requests' `seats`: a guest bringing a friend holds 2, and the friend's own request holds 0 and follows the guest's status.
2. Open, free events confirm the earliest eligible request while a seat remains.
3. Host-reviewed requests remain pending until the host approves them. Approval consumes a seat only when the database transaction commits. A full event puts the request on the waitlist.
4. The waitlist is ordered by database creation time and request ID; promotion takes the earliest request that fits the free seats, so a party of two is never split. No payment or gender category receives an implicit priority. A cancelled confirmed seat promotes the earliest eligible request. In host-review mode, promotion returns the guest to the host queue.
5. One row represents a user's request for an event. Retries return its current state; a cancelled request can be reopened with a new pass token.
6. Checked-in requests cannot be cancelled or removed through the ordinary flow. Every host override should be audited.
7. Online payments need a short-lived seat hold, a server-created order, verified settlement, and idempotent webhooks before paid events can launch. Pay-at-venue is a separate unpaid state.

The existing gender quota code is not suitable for launch. The browser sends only `female` or `prefer_not_to_say`, while the SQL schema cannot store the quota mode or waitlist status. Keep the production reservation policy unrestricted until a complete product policy and implementation exist.

## Evidence from the original code

> **Update, 25 December 2026:** the demo and the files listed below (browser-local state, `server/db/supabase-repo.ts`, `server/services/*`, the payment, demo OTP and KYC routes, and the static-export setup) have been removed. The list is kept as a record of why the production path was rebuilt.

- `app/page.tsx` loads and writes full state in `localStorage`, then sends RSVP, approval, payment, and creation requests without waiting for server confirmation.
- `server/db/supabase-repo.ts` logs database failures and falls back to process memory. An empty database can display seeded events.
- `server/services/quota.service.ts` calls an in-memory reservation “atomic”; it is not shared between server instances.
- `app/api/v1/requests/[id]/status/route.ts` lets callers directly set request status without host ownership or capacity checks.
- `app/api/v1/state/route.ts` returns all events, pass tokens, messages, reviews, and reports. Public SQL event and user policies expose full rows.
- `app/api/v1/payments/checkout/route.ts` marks a caller-supplied transaction as paid without a payment provider. The checkout UI asks for raw card details.
- `server/services/auth.service.ts` accepts the fixed demo OTP. `server/services/kyc.service.ts` accepts demo Aadhaar OTP or a PAN format check as verification.
- `app/api/v1/organizer/check-in/route.ts` updates only memory and accepts a missing host ID.
- `README.md` describes static export, but the current build produces dynamic API routes. Static-only hosting cannot serve those routes.

## Release gates

- A staging Supabase project has the production migrations, real authentication, no demo accounts or events, and separate credentials.
- A concurrency test submits at least 100 requests for one remaining seat; exactly one is confirmed and the rest have truthful states.
- Authorization tests cover public, guest, host, and unrelated user access to every private endpoint.
- Database outage and rejected writes return errors without changing the UI to a confirmed state.
- Duplicate request, cancellation, promotion, and check-in retries are safe and persistent.
- No public response or browser storage contains private addresses before release, pass tokens belonging to others, phone numbers, or reports. (By design, a signed-in person's own phone keeps a copy of their own upcoming passes and, once revealed, their own gathering's address, so they open offline; it is removed after the gathering and on sign-out.)
- Outside services are configured and tested in staging: the SMS provider for sign-in codes, DigiLocker credentials, Resend with a verified sending domain and bounce webhook, Web Push keys, pg_cron and pg_net with the Vault secrets, and the Google Maps key restricted to the site.
- Counsel has reviewed data retention (room messages deleted 3 days after a gathering unless a pending report needs them; after account deletion, safety reports kept without the account and the host identity code kept 180 days) and the privacy notice.
- Someone owns the report queue: a pending report keeps its room's messages until it is resolved or dismissed.
- Counsel has worked through `docs/legal-review-pack.md`, in particular the minimum age (the product has none today) and the grievance officer.
- Error tracking is switched on (`NEXT_PUBLIC_SENTRY_DSN`) and someone is alerted on new errors.
- Online payment stays disabled until a provider and operational review are complete. Host identity is verified only through DigiLocker; its mock provider is refused in production builds.
- Production health checks exercise the database, and operators have logs, alerts, backups, and a report-response process.

## Rollout recommendation

Release authenticated, free and pay-at-venue gatherings first, with DigiLocker host verification once its credentials are live. Enable online payment and gender quotas only after their separate integrations and tests pass. The demo, with its fixed OTP, seeded identities and simulated receipts, has been removed from the codebase.
