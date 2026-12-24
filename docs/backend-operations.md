# Live backend operations

The live backend is an initial free-event release path. It is separate from the browser-local demo. Online payment, automated government identity checks, image upload, automated moderation alerts, and full production load testing are still release gates. A production Next.js build defaults to the live path; set `NEXT_PUBLIC_MEHFIL_MODE=demo` only for an intentional demo deployment.

## Setup

1. Create separate staging and production Supabase projects. Enable phone OTP with an SMS provider in Supabase Auth.
2. Apply `supabase/migrations/20261106_init.sql`, `supabase/migrations/20261123_production_backend.sql`, `supabase/migrations/20261130_checkin_window.sql`, then `supabase/migrations/20261201_categories_grievances.sql` in order. The second migration removes the fictional seed rows; the third narrows the check-in window and prevents cancellation after check-in; the fourth expands the category list and adds the grievance queue. Do not put real personal data in the demo environment.
3. Deploy Next.js with a server runtime such as the Vercel Next.js preset. Static export and `wrangler.jsonc` asset hosting do not serve these APIs.
4. Set `NEXT_PUBLIC_MEHFIL_MODE=production`, `MEHFIL_SITE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` in the server deployment. Set a verified `MEHFIL_GRIEVANCE_EMAIL` and `MEHFIL_GRIEVANCE_ADDRESS` before public launch. `MEHFIL_SITE_URL` is the public origin used for share metadata. Never expose the service key to the browser.
5. Check `/api/v1/health`; it returns 503 if the production database cannot be reached. Run the authorization and last-seat concurrency tests against staging before enabling public access.

The production frontend signs users in through Supabase phone OTP. Every private API call sends the Supabase access token; the server verifies it with Supabase Auth and derives the user ID. The API uses the service role only after this check. Direct browser access to application tables is revoked by the second migration.

## Host approval

Users can submit a host application in Host studio. An operator must review the person, venue permission, and safety information outside the app. The application cannot approve itself. After a successful review, an operator with direct database access updates `public.host_applications.status` to `approved` and `public.users.host_verified` to `true` for the same `user_id`. Record the decision and reviewer in an operational audit system before launch; the current schema does not yet provide that audit trail.

The public app accepts only free events. Paid creation and checkout are deliberately rejected until a real payment provider, settlement verification, refunds, and reconciliation exist.

## Safety reports

Authenticated users can submit event reports through `/api/v1/events/:id/reports`. Reports are private database rows. An operator must monitor `public.reports` and record resolution. There is no automated alert or moderation dashboard yet; do not claim active monitoring until an operational responder and alert path are in place.

## Complaints

The grievance form accepts reports without sign-in and stores them in the private `public.grievances` queue. It returns a reference number on screen. The server limits one email address to five submissions per 24 hours, but this is only a basic abuse control. Assign a named operator to check new complaints every day, acknowledge by email, investigate, log the decision, and update `status`, `acknowledged_at`, and `resolved_at`. Handle urgent safety and removal requests first. The application does not yet send queue alerts or acknowledgement emails. These operational steps and verified public contact details are launch gates, not features provided by the form itself.

The current page identifies Aman Vaibhav as a contact person. Confirm whether he is the formally appointed grievance officer, and provide the contact email and postal address before describing the page as a statutory grievance mechanism. Have local counsel review the legal copy and the current rules before launch.

The [official rules updated 10 February 2026](https://www.meity.gov.in/static/uploads/2026/02/550681ab908f8afb135b0ad42816a1c9.pdf) list, for intermediaries to which Rule 3(2) applies, acknowledgment within 24 hours and ordinary resolution within seven days, with a 36-hour window for specified removal complaints and a two-hour response for specified intimate imagery or impersonation complaints. Do not use the older 15-day/72-hour figures in an operating procedure. The complaint form has an explicit `urgent_privacy` type, but no alerting or on-call response; counsel must confirm which duties apply and an operator must be able to meet the applicable deadlines before launch.

## Current technical limits

- SQL functions have passed local PostgreSQL smoke and concurrency checks, but have not been executed against a live staging Supabase project. Apply and test the migration there before deployment.
- Discovery currently returns at most 100 upcoming free events. Add cursor pagination for larger volume.
- User profile updates are limited to name, email, and date of birth. Host verification is manual.
- Only the event day in Asia/Kolkata reveals the address to approved guests; hosts can see their own address earlier.
- Check-in is available from two hours before the event start until its end on the event date in Asia/Kolkata. A checked-in pass cannot be used again; a host cannot cancel an event after a guest has checked in.
- Existing static share pages are generated only for demo mode. Production share pages are rendered by the Next.js server.

## Release verification

Run `npm test`, `npx tsc --noEmit`, and `NEXT_PUBLIC_MEHFIL_MODE=production npm run build`. Then use a staging Supabase project to verify: two hosts cannot act on each other's events; unrelated guests cannot read passes, rooms, addresses, or reports; 100 concurrent requests for the last seat produce one confirmed guest; cancellation promotes the earliest eligible waitlisted guest; repeated scans check in once; a database outage never confirms a booking in the UI. Set up backups, alerts, and report response before public launch.

The repository also includes disposable local PostgreSQL fixtures in `scripts/local-supabase-bootstrap.sql`, `scripts/local-reservation-smoke.sql`, `scripts/local-reservation-race.sql`, and `scripts/local-reservation-race.pgbench`. Apply all four migrations to a fresh local database, then run the smoke file. For the race check, load the race fixture and run `pgbench -n -c 25 -j 4 -t 4 -f scripts/local-reservation-race.pgbench`; assert that the count of approved requests is exactly one. The 100 attempts include idempotent retries because the fixture samples 100 guest IDs.
