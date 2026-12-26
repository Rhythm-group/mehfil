# Supabase database setup

The migration sequence is:

1. `migrations/20261106_init.sql` — original schema and fictional demo seed.
2. `migrations/20261123_production_backend.sql` — production reservation functions, access restrictions, host applications, and removal of the fictional seed.
3. `migrations/20261130_checkin_window.sql` — bounded check-in window and cancellation protection after check-in.
4. `migrations/20261201_categories_grievances.sql` — expanded category taxonomy and private grievance queue.
5. `migrations/20261225_host_identity_and_listings.sql` — DigiLocker verification sessions and records, event drafts, the `event-covers` storage bucket, meeting point and guest questions, and pay-at-venue prices. Safe to run more than once.
6. `migrations/20261226_room_chat.sql` — room chat: pinned and removed messages, and change tracking for fast message updates. Safe to run more than once.
7. `migrations/20261227_realtime_rooms.sql` — live room updates over Supabase Realtime: a membership check, the access policy for private `room:<id>` channels, and triggers that announce changes (without message text). Safe to run more than once.
8. `migrations/20261228_fewer_round_trips.sql` — one-call room access (`mehfil_room_access`), one-call message sending with an atomic rate limit (`mehfil_send_message`), and an index for the paged public feed. Safe to run more than once.
9. `migrations/20261229_guest_trust.sql` — public listing facts in one call (`mehfil_listing_facts`: places taken, host name, verification, gatherings hosted, rating) and the cities that have gatherings (`mehfil_feed_cities`). Safe to run more than once.
10. `migrations/20261230_notifications.sql` — the notification outbox (`public.notifications`) filled by a trigger on request changes, reminders and feedback requests on a schedule, email settings on `users`, and a pg_cron job every five minutes. Enable **pg_cron** and **pg_net** (Database → Extensions) first, or run it again after enabling them. Safe to run more than once.
11. `migrations/20261231_push.sql` — phone notifications: one row per phone or browser that turned them on (`public.push_subscriptions`). Safe to run more than once.
12. `migrations/20270101_people.sql` — profile photos (public `avatars` bucket), "about me" and interests, following hosts (`follows`) with a notice to followers when a host publishes, blocking (`blocks`), reporting a person, attendance counts and the host photo on listings. Safe to run more than once.
13. `migrations/20270102_plus_one.sql` — bringing a friend: requests hold seats (2 for a guest with a friend), the friend joins with their own account through a link and follows the guest's status; joining, deciding, cancelling and the waitlist count seats. Replaces `mehfil_reserve` with a version that takes a party size. Safe to run more than once.
14. `migrations/20270103_account_and_edits.sql` — editing a published gathering (`mehfil_edit_event`, with limits once guests have joined and a notice to guests when the date, time or place changes) and deleting an account (`mehfil_delete_account`): upcoming gatherings cancelled, places given up, safety reports and notices kept without the account, a host's identity code retired for 180 days. Safe to run more than once.
15. `migrations/20270104_room_retention.sql` — room messages are deleted 3 days after the gathering (`mehfil_purge_room_messages`, run by the five-minute schedule), except while a pending safety report concerns the room; a cleared room takes no new messages. Safe to run more than once.
16. `migrations/20270105_limits_and_cleanup.sql` — rate limits for reports, follows, blocks, uploads and data downloads (`mehfil_take_action`, `public.action_log`), a shared wake-up for scheduled routes (`mehfil_wake`), and a daily job that has the app delete unused cover photos. Safe to run more than once.
17. `migrations/20270106_upi_payments.sql` — guests pay hosts directly by UPI: the host's UPI ID (`public.host_payment_details`, server-only), payment fields on requests, a trigger that makes payment due when a place is confirmed and works out refunds when it ends, the guest's "I've paid" (`mehfil_mark_paid`) and the host's confirmations (`mehfil_settle_payment`), and reminders and release of unpaid places in the scheduled job. Safe to run more than once.
18. `migrations/20270107_profile_socials.sql` — optional Instagram, Snapchat, LinkedIn and X usernames on profiles (`users.social_*`), with format checks so only usernames (never arbitrary links) are stored. Safe to run more than once.
19. `migrations/20270108_payment_review_fixes.sql` — a UPI reference can be used for one booking only, and lowering a gathering's price re-prices unpaid places and tells the host about guests who paid the old price (making it free cancels what's owed). Safe to run more than once.

Apply all sixteen migrations to a **staging** project first. The second migration removes the original seed accounts and their linked events. It restricts database tables to the server service role; the browser uses Supabase only for phone authentication and sends its access token to the Next.js API.

See [backend operations](../docs/backend-operations.md) for environment variables, host approval, reports, deployment, and verification.
