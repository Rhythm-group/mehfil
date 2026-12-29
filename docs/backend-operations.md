# Live backend operations

The backend is an initial free-event release path. The browser-local demo was removed on 25 December 2026; the app now has a single production path. Online payment, automated government identity checks, image upload, automated moderation alerts, and full production load testing are still release gates.

## Setup

1. Create separate staging and production Supabase projects. Enable phone OTP with an SMS provider in Supabase Auth.
2. Apply `supabase/migrations/20261106_init.sql`, `supabase/migrations/20261123_production_backend.sql`, `supabase/migrations/20261130_checkin_window.sql`, `supabase/migrations/20261201_categories_grievances.sql`, `supabase/migrations/20261225_host_identity_and_listings.sql`, `supabase/migrations/20261226_room_chat.sql`, `supabase/migrations/20261227_realtime_rooms.sql`, `supabase/migrations/20261228_fewer_round_trips.sql`, `supabase/migrations/20261229_guest_trust.sql`, `supabase/migrations/20261230_notifications.sql`, `supabase/migrations/20261231_push.sql`, `supabase/migrations/20270101_people.sql`, `supabase/migrations/20270102_plus_one.sql`, `supabase/migrations/20270103_account_and_edits.sql`, `supabase/migrations/20270104_room_retention.sql`, `supabase/migrations/20270105_limits_and_cleanup.sql`, `supabase/migrations/20270106_upi_payments.sql`, `supabase/migrations/20270107_profile_socials.sql`, `supabase/migrations/20270108_feed_and_reminder_fixes.sql`, `supabase/migrations/20270109_payment_review_fixes.sql`, `supabase/migrations/20270110_razorpay_gateway.sql`, `supabase/migrations/20270111_security_hardening.sql`, `supabase/migrations/20270112_deposit_reminder.sql`, then `supabase/migrations/20270113_any_group_size.sql` in order. The second migration removes the fictional seed rows; the third narrows the check-in window and prevents cancellation after check-in; the fourth expands the category list and adds the grievance queue; the fifth adds host identity verification, drafts, cover photos, guest questions and pay-at-venue prices. Do not put real personal data in the demo environment.
3. Deploy Next.js with a server runtime such as the Vercel Next.js preset. Static hosting cannot serve these APIs.
4. Set `MEHFIL_SITE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` in the server deployment. Set a verified `MEHFIL_GRIEVANCE_EMAIL` and `MEHFIL_GRIEVANCE_ADDRESS` before public launch. `MEHFIL_SITE_URL` is the public origin used for share metadata. Never expose the service key to the browser.
5. Check `/api/v1/health`; it returns 503 if the production database cannot be reached. Run the authorization and last-seat concurrency tests against staging before enabling public access.

The production frontend signs users in through Supabase phone OTP. Every private API call sends the Supabase access token; the server verifies it with Supabase Auth and derives the user ID. The API uses the service role only after this check. Direct browser access to application tables is revoked by the second migration.

## Host approval

Hosts verify their identity with Aadhaar through DigiLocker (see "Host identity verification" below); a successful check sets `public.users.host_verified`. The older manual flow (`public.host_applications`, approved by an operator in the database) is no longer used by the app.

Free and priced gatherings are both supported. Priced ones are paid at the venue or online through Razorpay into the host's own account. See "Payments (Razorpay)" below.

## Safety reports

Authenticated users can submit event reports through `/api/v1/events/:id/reports`. Reports are private database rows. An operator must monitor `public.reports` and record resolution. There is no automated alert or moderation dashboard yet; do not claim active monitoring until an operational responder and alert path are in place.

## Host identity verification

A person becomes a host by verifying their Aadhaar through DigiLocker; there is no separate manual review. The flow is OAuth 2.0 with PKCE: `/host` starts a short-lived, single-use session (`public.verification_sessions`), the browser goes to DigiLocker, and DigiLocker returns to `/api/v1/host/verification/callback/`. The session is bound to the starting browser with an HttpOnly cookie, expires after 10 minutes and is limited to five attempts an hour per account.

On success the server stores, in `public.host_verifications`: the name as on Aadhaar, the last four digits of the Aadhaar number (when the e-Aadhaar endpoint is configured), and an HMAC of the DigiLocker account id keyed by `MEHFIL_IDENTITY_HASH_SECRET`. A unique index on that hash stops one Aadhaar backing two host accounts. The full Aadhaar number, the e-Aadhaar document and access tokens are never stored or logged.

To switch it on, obtain DigiLocker requester credentials (directly through API Setu or through a KYC provider that exposes DigiLocker's OAuth flow), register `https://<your-domain>/api/v1/host/verification/callback/` (with the final slash) as the redirect URI, and set the `DIGILOCKER_*` variables and `MEHFIL_IDENTITY_HASH_SECRET` listed in `.env.example`. The connector in `server/production/identity.ts` reads `digilockerid`, `name` and `eaadhaar` from the token response; confirm these against your provider's sandbox before launch, because it has not yet run against a live DigiLocker endpoint. For local development, `MEHFIL_IDENTITY_PROVIDER=mock` simulates approval; it is disabled when `NODE_ENV=production`.

To revoke a host, set `users.host_verified = false` and delete their `host_verifications` row.

## Listings, prices and photos

Hosts can save drafts (`public.event_drafts`, up to 20 each), upload a cover photo (JPEG, PNG or WebP up to 2 MB, checked by file signature, stored in the public `event-covers` bucket) and ask guests up to three questions. A price is shown on the listing and paid to the host directly by UPI (see "Payments by UPI"). A host with no UPI ID on file can't publish a priced gathering; older priced gatherings from such a host are marked `pay-at-venue`. "Students only" and "women only" are self-declared by guests and not verified.

## Gathering rooms

Each gathering has a private chat room for the host and confirmed guests (`/api/v1/events/:id/messages` and `/room`). Messages are always sent and read through the API, which checks membership, applies the sending limit (20 a minute per person per room) and never returns the text of removed messages. Hosts can pin one message (a partial unique index enforces this) and remove any message; authors can delete their own.

Live updates use Supabase Realtime Broadcast on a private channel per room, `room:<event id>`. Database triggers announce that a message changed (only its id and `updated_at`), that members changed, or that the gathering was cancelled. Clients then fetch the change through the API, skipping changes they already have. A policy on `realtime.messages` lets only the host and confirmed guests subscribe, and clients cannot send on these channels. Because notices carry no text, Realtime's short-term message store never holds chat content. While connected, a client checks the API once a minute as a safety net, and catches up whenever it reconnects or the tab regains focus. If Realtime is unavailable or not enabled, the room falls back to checking every four seconds automatically.

To verify after deploying: apply `20261227_realtime_rooms.sql`, open the same room in two browsers as two members, and confirm the header shows "Live" and messages appear in the other window within a second.

## Notifications and email

**How it works.** A trigger on `requests` queues a row in `public.notifications` for every change that someone should hear about: request received, accepted, declined, removed, waitlisted, promoted, and gatherings cancelled; and for hosts, new requests (bundled for ten minutes), a guest cancelling, and the gathering filling up. A pg_cron job (`mehfil-notifications`, every five minutes) queues reminders (19:00 IST the evening before, 09:00 on the day for gatherings after 11:00 IST and 2 hours before start for earlier gatherings), the host's summary the evening before, and feedback requests at 10:00 the day after. The bell in the app reads the same rows.

Emails are sent by the app through Gmail (SMTP) or Resend, whichever is configured (Resend wins if both are): right after an action, and by the five-minute job for reminders and retries. An email is skipped when the address is unconfirmed, has bounced or reported spam, the person turned that kind off, or the notice is out of date (a reminder for a gathering that started or was cancelled, or for a guest who left). Failed sends retry with backoff, up to five times. Exact addresses are never put in emails.

**Switching email on with Gmail (quickest start)**

1. Use a Google account for Mehfil (e.g. a new `mehfil…@gmail.com`). Turn on 2-Step Verification, then create an app password at myaccount.google.com/apppasswords.
2. Set `SMTP_USER` (the address), `SMTP_PASSWORD` (the 16-letter app password), `MEHFIL_EMAIL_SECRET`, `MEHFIL_CRON_SECRET` and `MEHFIL_SITE_URL`, and redeploy. Optionally `MEHFIL_EMAIL_FROM` for the display name (`Mehfil <address>`).
3. Do steps 3 and 5 below.

Gmail's limits: about 500 emails a day for a personal account (2,000 with Google Workspace), and Google may pause an account that looks automated. There are no bounce webhooks, so bounced addresses keep being tried (bounces land in the account's inbox). Move to Resend with your own domain before volume grows; only the settings change.

**Switching email on with Resend**

1. In Resend, add and verify your sending domain. Resend shows the DNS records to add (SPF and DKIM); also add a DMARC record such as `_dmarc  TXT  v=DMARC1; p=none; rua=mailto:you@yourdomain`.
2. Set `RESEND_API_KEY`, `MEHFIL_EMAIL_FROM` (e.g. `Mehfil <updates@yourdomain>`), `MEHFIL_EMAIL_SECRET` and `MEHFIL_CRON_SECRET` (each `openssl rand -base64 48`), and `MEHFIL_SITE_URL` in the deployment, and redeploy.
3. In Supabase, enable the **pg_cron** and **pg_net** extensions, run migration 10 (again, if it ran before they were enabled), and store the site address and cron secret in Vault so the job can wake the sender:
   ```sql
   select vault.create_secret('https://your-site.example', 'mehfil_site_url');
   select vault.create_secret('<the MEHFIL_CRON_SECRET value>', 'mehfil_cron_secret');
   ```
4. In Resend → Webhooks, add `https://your-site.example/api/v1/email/webhook/` (with the final slash: the site redirects addresses without one, and webhooks don't follow redirects) for `email.bounced` and `email.complained`, and set its signing secret as `RESEND_WEBHOOK_SECRET`.
5. Check: confirm your own email from the profile, request a place at a test gathering, and look at `select kind, email_status, email_error from notifications order by created_at desc limit 10;`.

Without these settings the app works normally: notices appear in the bell and emails are marked `skipped`. They are not kept for later, so switching email on never sends a backlog.

**Local checks.** `scripts/local-notifications-smoke.sql` runs the queue end to end against a disposable PostgreSQL: apply `scripts/local-supabase-bootstrap.sql`, then every migration in order, then the smoke file.

## The gathering day: offline, passes and phone notifications

**Offline.** A service worker (`public/sw.js`, production builds only) keeps the app's own files (scripts, styles, fonts, icons) on the phone and the last copy of each page, so Mehfil opens without signal. It never stores API responses. The app separately keeps a copy of the signed-in person's upcoming confirmed gatherings and passes in the browser (`lib/offline.ts`), drops them the day after, and removes everything on sign-out. With no connection the app shows that copy under an "offline" banner. `app/manifest.ts` and `public/icons/` let people add Mehfil to their home screen; there is no install prompt.

**Door check-in.** Hosts can scan a pass, type its code, or check a guest in by name. On the day before and the day of a gathering, the host's guest list includes SHA-256 fingerprints of each pass, so a scanned pass is checked on the phone without signal; check-ins made offline are queued and sent when the phone is back online. A pass used twice while offline is reported to the host by name after syncing.

**Passes and sharing.** The entry pass can be saved as an image and works offline. The separate "I'm going" / "I'm hosting" card (story 1080×1920 inside Instagram's safe area, or post 1080×1350) shows the gathering, date, neighbourhood and a QR to the public invite page, never the entry code or the exact address. Both images are drawn in the browser. Confirmed guests can give up their place in two taps until the gathering starts; the waitlist moves up and the host is told.

**Phone notifications.** Web Push, implemented with Node's crypto (`server/production/push.ts`): payloads are encrypted for each phone (RFC 8291) and signed with VAPID (RFC 8292). Only the browsers' push services are accepted as delivery addresses. Each notice in the outbox is pushed once, to phones whose owner allows that kind of notice, whether or not email is set up. Signing out turns notifications off for that phone. On iPhone they work once Mehfil is added to the Home Screen.

To switch phone notifications on: make a key pair (the command is in `.env.example`), set `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` (e.g. `mailto:you@yourdomain`), run migration 11, and redeploy. The public key is built into the app, so changing it needs a new build, and phones must turn notifications on again.

## People: profiles, following, blocking, +1

**Profiles.** Photos (cropped to 512 px in the browser, at most 1 MB, stored in the public `avatars` bucket), an "about me" line (160 characters) and up to five interests from the categories. Every photo on the site is drawn by `components/live/Avatar.tsx`, so limiting who may see photos later is a change in one place. Profile pages are at `/u/<id>` and are not indexed by search engines.

**Following and blocking.** Anyone can follow a verified host; followers get a `host_new_gathering` notice (bell, email, phone) when that host publishes, under the "Hosts I follow" setting. Blocking is one-way and private: the blocked person can't ask to join the blocker's gatherings (checked when joining and when accepting a +1), the blocker no longer sees their messages or (as a guest) their gatherings, and any follow between them ends. Hosts see how many people follow them, not who. Reports about a person go to `public.reports` with `target_user_id`.

**+1.** A gathering can welcome friends (`events.friends_welcome`). A guest bringing a friend holds two seats on their own request; places left, the waitlist, "full" and quota all count seats (`mehfil_taken`). The friend accepts a link (`?friend=<code>`) with their own account and gets a request with no seats of their own that follows the guest's status (accepted, waitlisted, declined, removed, cancelled). The host decides once, on the guest. If the friend cancels or is removed, one seat frees and the waitlist moves; if the guest cancels or is removed, the friend's place ends and they are told. A party is never split: if only one place is free, the earliest request that fits moves up instead.

**Local checks.** `scripts/local-people-smoke.sql`, `scripts/local-plus-one-smoke.sql`, `scripts/local-account-smoke.sql`, `scripts/local-room-retention-smoke.sql` and `scripts/local-payments-smoke.sql` run against a disposable PostgreSQL after the bootstrap and every migration, alongside the reservation, race and notification checks.

## Payments (Razorpay)

Priced gatherings are paid **at the venue**, **online** (in full) or as a **deposit** (half online, the rest at the venue), chosen by the host. Online payments go into the **host's own Razorpay account**: Mehfil is a Razorpay technology partner, hosts connect their account through OAuth, and Mehfil creates payment links and refunds on it with the host's token. Mehfil never holds the money. Migration 21.

**Setting it up**
1. Create Mehfil's Razorpay account (KYC), then switch it to a **Technology Partner** (Partner dashboard; reviewed in about 2–3 weeks) and ask Razorpay support to enable OAuth.
2. Partner dashboard → Applications → create the Mehfil app. Add the redirect URI `https://<domain>/api/v1/host/payments/callback/` (with the final slash). Use the development client for test mode.
3. Manage webhook on the app: `https://<domain>/api/v1/payments/webhook/` with events `payment_link.paid`, `refund.processed`, `refund.failed`, `account.app.authorization_revoked`, and a secret.
4. Set `RAZORPAY_CLIENT_ID`, `RAZORPAY_CLIENT_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RAZORPAY_MODE` (`test` or `live`), `MEHFIL_GATEWAY_SECRET` (`openssl rand -base64 48`; never change it once hosts connect) and optionally `MEHFIL_PAYMENT_FEE_PERCENT` (default 2.36), then redeploy.
5. Test with Razorpay's test cards and netbanking (UPI links don't work in test mode).

**How it works**
- **Hosts** connect Razorpay in Host studio (or the price step). Tokens are encrypted with AES-256-GCM (`MEHFIL_GATEWAY_SECRET`), refreshed before they expire, and never sent to the browser. One Razorpay account backs one host. Disconnecting is refused while guests' online payments or refunds are in progress.
- **When a place is confirmed** (approval, open joining or the waitlist), the trigger makes it `due` for the online part (all, or half for a deposit) with the usual deadline. Hosts without a connected account fall back to pay at the venue.
- **Paying:** the guest's Pay button (`POST /api/v1/events/:id/checkout/`) or the button in their email (`/api/v1/pay/<signed token>/`, no sign-in needed) creates a Razorpay payment link on the host's account for the online amount plus the payment fee, expiring at the deadline, and opens it. One link per place at a time; a changed amount replaces the link.
- **Confirmation:** the webhook (signature checked on the raw body, deduplicated by event id) calls `mehfil_gateway_paid`, which checks the link, the host's account and the amount, then marks the place `received`. A second payment on a paid place is refunded straight away; a payment after release restores the place if it's free, otherwise it's refunded in full.
- **Refunds:** the trigger sets `refund_due` with the amount (everything when the host cancels or removes the guest; the place amount without the fee when the guest leaves 24h+ ahead). The payments job sends it from the host's account (`refund_pending`); the webhook marks it `refunded` or `refund_failed`. A refund already made but not recorded is adopted, never sent twice. Failed refunds are the host's to send, and they're told.
- **Every 5 minutes** the schedule releases unpaid places and, when there's work, wakes `POST /api/v1/payments/sync/` (cron secret) to cancel links nobody should pay, send refunds, and refresh tokens expiring within a week.
- **Venue payments:** the host marks them received in Host studio, and marks cash refunds as sent.

Only the guest who pays and the host see a payment. **Local checks:** `scripts/local-payments-smoke.sql` (lifecycle), and `scripts/local-payments-race.sql` with `pgbench -n -c 25 -j 4 -t 200 --failures-detailed -f scripts/local-payments-race.pgbench` (expect 0 failures and `mehfil_taken('pay-race') <= 3`).

## Limits, clean-up and error tracking

**Rate limits.** Actions that could be repeated to harm others or run up costs are limited per person, checked and recorded atomically by `mehfil_take_action`: reports (about gatherings and people together) 10 a day, follows 60 an hour, blocks 30 an hour, photo changes 10 an hour, cover uploads 30 a day, data downloads 5 an hour, email changes 5 an hour, and email verification resends 5 an hour (alongside the 60-second cooldown). Anonymous or recipient-keyed limits are checked atomically with HMAC-hashed keys by `mehfil_take_keyed_action`: grievances (10 an hour and 20 a day per IP or IPv6 `/64`, 10 an hour shared fallback if no valid IP header is present, and 5 a day per email) and verification emails (5 an hour per recipient address). Unfollowing and unblocking are never limited. Messages (20 a minute), sign-in codes (Supabase), and verification attempts (5 an hour) have their own limits. The limits are in `server/production/limits.ts` and `server/production/grievances.ts`.

**Unused cover photos and avatars.** A daily job (`mehfil-maintenance`, 03:30 IST) wakes `POST /api/v1/maintenance/` with the cron secret; it keyset-paginates all database references (`events.photo_url`, `event_drafts.data->>'photo'`, `users.avatar_url`) and paginates storage listings (safe past 1,000 rows or lowered `db-max-rows`), fails closed if any reference query or bucket URL fails to load/decode, and deletes orphaned `event-covers` (with their `-thumb.jpg` copies) and orphaned `avatars` older than two days. Pass `{ "dryRun": true }` in the request body to preview `wouldRemoveCovers` / `wouldRemoveAvatars` without deleting files.

**Error tracking.** Sentry project `gather-f1/mehfil`. Set `NEXT_PUBLIC_SENTRY_DSN` to send errors to Sentry: errors Next catches, unexpected API and database errors, and failures sending notifications or verifying identity. The server also sends traces (every request in development, 1 in 10 in production) and its own `console.warn`/`console.error` lines as Sentry logs, with values quoted by database errors removed. The browser stays errors-only and downloads Sentry only after an error happens. Collection of user details, cookies, headers, request and response bodies and query strings is switched off (`lib/sentry-privacy.ts`), since requests carry sign-in tokens, personal details and link codes. Without a DSN nothing is loaded. Set `SENTRY_AUTH_TOKEN` on Vercel so builds upload source maps (`withSentryConfig` in `next.config.ts`) and stack traces show the real source; browser maps are deleted from the output after upload. Releases are the Vercel commit SHA.

## Room message retention

A gathering's room messages are deleted 3 days after its date (IST), cancelled gatherings included, by `mehfil_purge_room_messages` in the five-minute schedule. Messages a host removed or an author deleted are hidden in the app but kept until then, so they remain available as evidence. A room is kept while a pending report concerns it: a report about the gathering, or a report about a person where the reporter and the person reported were both in that room (the host or a confirmed guest). Once the report is resolved or dismissed, the next run deletes the room's messages. Keep the report queue moving: an unresolved report holds its room indefinitely.

A cleared room is marked (`events.messages_deleted_at`), shows when its messages were deleted, and takes no new messages. Before that, the room tells members the deletion date so they can swap contact details. Feedback and ratings are stored separately and are not affected. Database backups keep deleted messages until those backups expire; the privacy notice says so.

## Editing gatherings, data download and account deletion

**Editing.** Hosts edit a published gathering from Host studio until it starts (`PATCH /api/v1/events/:id`, `mehfil_edit_event`). Once anyone has asked to join, places can't go below the seats taken, the price can't go up, and who can join and the questions stay as they were; everything else can change. A new date, time or place sends a `gathering_changed` notice, with the previous values, to everyone with a pending, confirmed or waitlisted request. Guests keep their places. More places move the waitlist up.

**Download.** `GET /api/v1/users/me/export` returns a JSON file of everything held about the signed-in person. Other people appear by first name only.

**Deletion.** `POST /api/v1/users/me/delete` with `{ "confirm": "DELETE" }` runs `mehfil_delete_account` in one transaction: upcoming gatherings the person hosts are cancelled (refused while a guest is already checked in), their own places and requests are given up (waitlists move up and hosts are told), safety reports they made or that mention them are kept without the account and with a short note, a host's DigiLocker identity code moves to `retired_identities` for 180 days (verification refuses it meanwhile), and then the account and everything that belongs to it are deleted. Notices already queued for other people survive their gathering's deletion and lead to Discover. Afterwards the server removes the person's photos and cover images and their Supabase sign-in.

## Host trust on listings

Listings and gathering pages show the host as first name and last initial, whether they verified with DigiLocker, how many past gatherings they hosted, places left, and their average rating. A rating counts towards the public average only once both people have reviewed each other or a week has passed since the gathering, and the average appears only from three ratings, so a host cannot trace a rating to one guest. Without migration 9 the listings still load, without these facts, and the server logs `listing facts unavailable` once.

## Venue pins (Google Maps)

Hosts can pin the venue in the "Schedule and venue" step. The pin is stored in `events.latitude` / `events.longitude` (`venuePoint` in the API) and follows the address rule: only the host, and confirmed guests on the gathering day, receive it. Guests then see a small embedded map and a "Get directions" link.

Set `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` to show maps. In Google Cloud, enable Maps JavaScript API (the host's picker), Geocoding API ("Find the address on the map") and Maps Embed API (the guest map), and restrict the key to the site's addresses and to those three APIs; the key is visible in the browser. The picker's script loads only when a host opens the venue step. Without a key, or if Google rejects it, hosts can still pin their current location and guests still get the directions link.

## API efficiency

- Access tokens are verified locally against Supabase's published signing keys (`auth.getClaims`), so most requests no longer call Supabase Auth. Projects still on the legacy shared JWT secret fall back to a network check. A signed-out session remains usable until its access token expires (one hour by default).
- The public feed is `GET /api/v1/events?category=&when=today|week&q=&cursor=`: filtered on the server, 24 gatherings per page, paged by a `(date, time, id)` cursor. The browser requests it without the sign-in token, so the CDN serves one cached copy (30 seconds) to everyone.
- `/events` is regenerated at most every 30 seconds with the first page of the feed in its HTML. If the database is unreachable at build time the page loads the feed in the browser instead.
- `/api/v1/state` carries only the signed-in user's own data (gatherings they host, with requests and guest names, and gatherings they asked to join) in two parallel queries. Signed-out visitors don't call it.
- Room requests check access in one call (`mehfil_room_access`); sending a message is one call (`mehfil_send_message`) covering access, the 20-per-minute limit and the insert. Sender names are joined into message queries.
- Cover uploads also store an 800 px `<name>-thumb.jpg`, used on listing and Host studio cards. Older covers without one fall back to the full image.
- The app reloads its data when a tab regains focus at most every 30 seconds.

## Complaints

The grievance form accepts reports without sign-in and stores them in the private `public.grievances` queue. It returns a reference number on screen. The server enforces atomic DB-backed limits of 10 submissions per hour and 20 per 24 hours per IP (IPv6 `/64`, or 10 per hour shared fallback when no valid IP header is present) plus five per 24 hours per email address, but this is only a basic abuse control. Assign a named operator to check new complaints every day, acknowledge by email, investigate, log the decision, and update `status`, `acknowledged_at`, and `resolved_at`. Handle urgent safety and removal requests first. The application does not yet send queue alerts or acknowledgement emails. These operational steps and verified public contact details are launch gates, not features provided by the form itself.

The current page identifies Aman Vaibhav as a contact person. Confirm whether he is the formally appointed grievance officer, and provide the contact email and postal address before describing the page as a statutory grievance mechanism. Have local counsel review the legal copy and the current rules before launch.

The [official rules updated 10 February 2026](https://www.meity.gov.in/static/uploads/2026/02/550681ab908f8afb135b0ad42816a1c9.pdf) list, for intermediaries to which Rule 3(2) applies, acknowledgment within 24 hours and ordinary resolution within seven days, with a 36-hour window for specified removal complaints and a two-hour response for specified intimate imagery or impersonation complaints. Do not use the older 15-day/72-hour figures in an operating procedure. The complaint form has an explicit `urgent_privacy` type, but no alerting or on-call response; counsel must confirm which duties apply and an operator must be able to meet the applicable deadlines before launch.

## Current technical limits

- SQL functions have passed local PostgreSQL smoke and concurrency checks, but have not been executed against a live staging Supabase project. Apply and test the migration there before deployment.
- Feed search is a case-insensitive substring match on title, description, area and city. Add a full-text index if listings grow into the thousands.
- User profile updates are limited to name, email, and date of birth. Host verification is manual.
- Only the event day in Asia/Kolkata reveals the address to approved guests; hosts can see their own address earlier.
- Check-in is available from two hours before the event start until its end on the event date in Asia/Kolkata. A checked-in pass cannot be used again; a host cannot cancel an event after a guest has checked in.
- Share previews for `/r/:id` invite links are rendered by the Next.js server.

## Release verification

Run `npm test`, `npx tsc --noEmit`, and `npm run build`. Then use a staging Supabase project to verify: two hosts cannot act on each other's events; unrelated guests cannot read passes, rooms, addresses, or reports; 100 concurrent requests for the last seat produce one confirmed guest; cancellation promotes the earliest eligible waitlisted guest; repeated scans check in once; a database outage never confirms a booking in the UI. Set up backups, alerts, and report response before public launch.

The repository also includes disposable local PostgreSQL fixtures in `scripts/local-supabase-bootstrap.sql`, `scripts/local-reservation-smoke.sql`, `scripts/local-reservation-race.sql`, and `scripts/local-reservation-race.pgbench`. Apply the bootstrap file and then every migration in order to a fresh local database, then run the smoke file. For the race check, load the race fixture and run `pgbench -n -c 25 -j 4 -t 4 -f scripts/local-reservation-race.pgbench`; assert that the count of approved requests is exactly one. The 100 attempts include idempotent retries because the fixture samples 100 guest IDs.
