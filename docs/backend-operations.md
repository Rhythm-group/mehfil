# Live backend operations

The live backend is an initial free-event release path. It is separate from the browser-local demo. Online payment, automated government identity checks, image upload, automated moderation alerts, and full production load testing are still release gates. A production Next.js build defaults to the live path; set `NEXT_PUBLIC_MEHFIL_MODE=demo` only for an intentional demo deployment.

## Setup

1. Create separate staging and production Supabase projects. Enable phone OTP with an SMS provider in Supabase Auth.
2. Apply `supabase/migrations/20261106_init.sql`, then `supabase/migrations/20261123_production_backend.sql`. The second migration removes the fictional seed rows. Do not put real personal data in the demo environment.
3. Deploy Next.js with a server runtime such as the Vercel Next.js preset. Static export and `wrangler.jsonc` asset hosting do not serve these APIs.
4. Set `NEXT_PUBLIC_MEHFIL_MODE=production`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` in the server deployment. Never expose the service key to the browser.
5. Check `/api/v1/health`; it returns 503 if the production database cannot be reached. Run the authorization and last-seat concurrency tests against staging before enabling public access.

The production frontend signs users in through Supabase phone OTP. Every private API call sends the Supabase access token; the server verifies it with Supabase Auth and derives the user ID. The API uses the service role only after this check. Direct browser access to application tables is revoked by the second migration.

## Host approval

Users can submit a host application in Host studio. An operator must review the person, venue permission, and safety information outside the app. The application cannot approve itself. After a successful review, an operator with direct database access updates `public.host_applications.status` to `approved` and `public.users.host_verified` to `true` for the same `user_id`. Record the decision and reviewer in an operational audit system before launch; the current schema does not yet provide that audit trail.

The public app accepts only free events. Paid creation and checkout are deliberately rejected until a real payment provider, settlement verification, refunds, and reconciliation exist.

## Safety reports

Authenticated users can submit event reports through `/api/v1/events/:id/reports`. Reports are private database rows. An operator must monitor `public.reports` and record resolution. There is no automated alert or moderation dashboard yet; do not claim active monitoring until an operational responder and alert path are in place.

## Current technical limits

- SQL functions have passed local PostgreSQL smoke and concurrency checks, but have not been executed against a live staging Supabase project. Apply and test the migration there before deployment.
- Discovery currently returns at most 100 upcoming free events in the state endpoint. Add cursor pagination for larger volume.
- User profile updates are limited to name, email, and date of birth. Host verification is manual.
- Only the event day in Asia/Kolkata reveals the address to approved guests; hosts can see their own address earlier.
- Check-in is available on the event date in Asia/Kolkata. A checked-in pass cannot be used again or cancelled normally.
- Existing static share pages are generated only for demo mode. Production share pages are rendered by the Next.js server.

## Release verification

Run `npm test`, `npx tsc --noEmit`, and `NEXT_PUBLIC_MEHFIL_MODE=production npm run build`. Then use a staging Supabase project to verify: two hosts cannot act on each other's events; unrelated guests cannot read passes, rooms, addresses, or reports; 100 concurrent requests for the last seat produce one confirmed guest; cancellation promotes the earliest eligible waitlisted guest; repeated scans check in once; a database outage never confirms a booking in the UI. Set up backups, alerts, and report response before public launch.

The repository also includes disposable local PostgreSQL fixtures in `scripts/local-supabase-bootstrap.sql`, `scripts/local-reservation-smoke.sql`, `scripts/local-reservation-race.sql`, and `scripts/local-reservation-race.pgbench`. Apply both migrations to a fresh local database, then run the smoke file. For the race check, load the race fixture and run `pgbench -n -c 25 -j 4 -t 4 -f scripts/local-reservation-race.pgbench`; assert that the count of approved requests is exactly one. The 100 attempts include idempotent retries because the fixture samples 100 guest IDs.
