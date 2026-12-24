# Mehfil

A Next.js event platform with a live, free-event backend path and a separate browser-local demo. Working name for the Events + District concept, not a cleared trademark.

## Live backend work

The repository now has a production mode for authenticated free gatherings, database-backed reservations, host review, room messages, reports, and one-use check-in. Follow [backend operations](docs/backend-operations.md) before deployment. Development defaults to the demo; production builds default to the live path unless `NEXT_PUBLIC_MEHFIL_MODE=demo` is explicitly set. The release plan and remaining launch gates are in [backend production readiness](docs/backend-production-readiness.md).

Production mode needs a Next.js server runtime. Online payments and automated host KYC remain disabled in production mode. The historical static deployment notes further down are retained for reference and are not valid deployment instructions for the current app.

### Live website flow

1. A guest browses meetups at `/events` with search, category, and date filters. Events use `/r/:id?join=1` invitation links.
2. To request a place, the guest signs in with a phone code and completes their name, email, and date of birth. The site returns them to the gathering.
3. An open gathering confirms a free place while seats remain. A host-reviewed gathering starts in the host queue; a full gathering uses the waitlist. My gatherings shows the current status, room, and entry pass.
4. `/create` leads a prospective host through profile completion and a venue plan. A human operator reviews it before hosting is enabled. Approved hosts use a three-step free-meetup form for details, venue and time, then review before publishing. They can review requests and check guests in during the event window.
5. Confirmed guests and hosts use the room. Feedback opens after the event day for checked-in guests and their host. Safety reports are stored privately for operator review.

The browser flow is covered with mocked live API responses in `tests/live-flow.spec.ts`. Set `NEXT_PUBLIC_MEHFIL_MODE=production`, `NEXT_PUBLIC_SUPABASE_URL=https://mock.supabase.co`, and `NEXT_PUBLIC_SUPABASE_ANON_KEY=mock-public-anon-key` for the test build and server, then run `npx playwright test tests/live-flow.spec.ts`. It does not replace the staging Supabase checks in [backend operations](docs/backend-operations.md).

## Run the demo locally

Requires Node.js 22+ and npm.

```sh
npm ci
NEXT_PUBLIC_MEHFIL_MODE=demo npm run dev
```

Open http://127.0.0.1:3000 in your own browser. No account, API key or paid service needed.

```sh
npm test
NEXT_PUBLIC_MEHFIL_MODE=production npm run build
```

Browser tests use Playwright and a Chrome executable. Set `CHROME_BIN` if Chrome is not at the default Linux path, or install Playwright Chromium and point it there.

```sh
npm run test:e2e
```

## Historical demo notes

The following sections document the original browser-local prototype. They describe simulated authentication, local storage, and static hosting. Use [backend operations](docs/backend-operations.md) for the live deployment.

### Try the full demo flow

1. Browse a gathering, sign in using any fictional ten-digit phone and OTP 123456, optionally add an introduction and join an open gathering or request host approval. Age/eligibility answers appear only when the host sets conditions.
2. In Profile, log out and sign in with the matching fictional host number (Mira: 9000000002 for the board-game gathering). Open Host studio and approve the request.
3. Switch back to the guest profile, open My gatherings, then the room.
4. Use the explicit demo clock to reveal the fictional address on gathering day.
5. Send a message, open the entry pass, then copy its entry code.
6. Switch to host, open Door check-in, and enter the code or scan the QR with a camera. Used passes are rejected.
7. Open Feedback and set the demo clock to after the event. Submit as host and guest. Each review stays hidden until both submit.
8. Remove the guest in the host dashboard to revoke room/pass access.

All data stays in your browser's localStorage. Reset activity clears it. Tabs on the same origin share changes. This is not multi-user live chat.

## Safety boundaries

Fictional people and addresses only. Do not enter real personal data. All events are alcohol-free. Paid examples record pay-at-venue status only: the host collects the displayed INR price. No charge, hold, balance or real payment is created. No Aadhaar, PAN, DigiLocker, payment or SMS service is connected. Age and eligibility are self-declared, not verified. Reports are saved locally and are not monitored.

Role switching, room visibility, address timing, blind reviews and passes are UI simulations, not production security. The full demo state is available in the browser. Random QR tokens are not cryptographically signed tickets. The camera decoder is real, but physical camera hardware needs testing on a real phone.

Before launch: server-side authentication and authorisation, a database, secure ticket validation, moderation and report response, host checks, data deletion/export policies, venue permission and local legal/privacy review. Address revocation cannot erase screenshots or facts already seen. No launch-readiness claim is made.

## Design

Local optimized reference photographs, system fonts, no remote assets. Photo sources and licence notes are in PHOTO_CREDITS.md. No paid infrastructure, tracking scripts or third-party API requests in the product.

## Temporary Cloudflare tunnel on your machine

Install the free `cloudflared` CLI from Cloudflare, then run `npm run tunnel`. It builds the real Next.js static export, starts a loopback-only static server, and opens an anonymous quick tunnel. No account or card is used. Keep the terminal running; Ctrl+C closes it. Treat the generated link as public. Availability and rate limits are controlled by Cloudflare. Stop and rerun after code changes. Requires Python 3 as well as Node/npm.

## Current deployment

The user chose Vercel: https://events-district-olive.vercel.app/ . Connect the private GitHub repo with the Next.js preset, use `npm run build`, and Node.js 22. The project exports static assets. No server, database or production authentication is implied.

## Alternative: deploy to Cloudflare Pages

Connect `bsrinivas-reddy/events-district` and use:

| Setting                       | Value                         |
| ----------------------------- | ----------------------------- |
| Production branch             | `main`                        |
| Framework preset              | Next.js (Static HTML Export)  |
| Root directory                | Leave blank (repository root) |
| Build command                 | `npm run build`               |
| Build output directory        | `out`                         |
| Environment variable          | `NODE_VERSION=22`             |
| Optional environment variable | `NEXT_TELEMETRY_DISABLED=1`   |

No API secrets, Cloudflare token, server adapter or database are needed. Do not add `@cloudflare/next-on-pages`. `output: "export"` is already configured. Views use URL hashes on the single exported `/` entry; refresh and back/forward work without `_redirects` or trailing-slash rules. Unknown non-root paths show the exported 404 page. Camera access requires HTTPS (Pages provides it) and permission on the device.

This deploys the actual Next.js static export with QR rendering/decoding. Data stays in each visitor's browser, not a shared backend. No actual authentication, identity checks, payment processing or monitored reports. Never enter real addresses or personal data into the demo.

Cloudflare guide: https://developers.cloudflare.com/pages/framework-guides/nextjs/deploy-a-static-nextjs-site/

## Deploy to Cloudflare Workers (static assets)

If you already created a git-connected **Workers** project rather than Pages, keep it. The checked-in `wrangler.jsonc` explicitly serves the same Next.js static export:

| Setting             | Value                                      |
| ------------------- | ------------------------------------------ |
| Worker name         | `events-district`                          |
| Repository / branch | `bsrinivas-reddy/events-district` / `main` |
| Root directory      | Repository root (blank or `/`)             |
| Build command       | `npm run build`                            |
| Deploy command      | `npx wrangler deploy`                      |
| Node version        | 22 (`.node-version`), or `NODE_VERSION=22` |
| Assets directory    | `./out`, set in `wrangler.jsonc`           |

There is no Worker `main`, server adapter or OpenNext migration. An existing Wrangler config stops the missing-config framework autoconfiguration that previously chose `.next` and tried to install OpenNext. Do not use `.next` as the asset directory and do not add `opennextjs-cloudflare build`. No app secrets or runtime bindings are needed. The Git-connected Workers integration supplies its deployment credentials; do not commit tokens.

To check the exact deploy path locally without publishing:

```sh
npm ci
npm run build
WRANGLER_SEND_METRICS=false npx wrangler deploy --dry-run
```

Expected: Wrangler reads assets from `out`, reports no bindings, then exits without uploading. It must not run OpenNext, rewrite `next.config.ts`, or generate `.dev.vars` / `public/_headers`. Wrangler is a locked dev dependency so `npx` uses the tested version. The Pages settings above remain an alternative; do not mix a Pages output setting with a Workers server-adapter setup.

## Demo authentication

Use **Sign in**, enter any fictional ten-digit number and fixed code **123456**. No SMS is sent. Seeded profiles: Aanya 9000000001, Mira 9000000002, Dev 9000000003, Arjun 9000000004, Neha 9000000005. Log out and sign in with another number to test both sides. Other numbers open signup; use made-up details. Normal email domains are accepted, with format validation only. No email is sent or verified. No DOB is collected.

Profile completion and host setup are local checkboxes, not identity or venue verification. No documents, Aadhaar/PAN or government services are involved. Host tools check the current local profile against gathering ownership; another host cannot approve its requests through the UI. These are browser-only UI guards, not secure authorisation: localStorage can be edited. Updates are local request states; no push notifications or email are sent.

## Sharing

Gathering details and approved rooms have share buttons. Native sharing is used when available, otherwise clipboard copy, with a selectable link if clipboard permission fails. Cancelling the share sheet does nothing. Six static share pages for the seeded gatherings and rooms include event-specific Open Graph/Twitter title, public area/category, and local 1200x630 JPEG preview image. They open the matching app view. Preview pages never include addresses, tokens, messages, profiles or guest lists. Actual rendering/cache behavior in social apps has not been verified.

Room links do not grant approval or bypass sign-in. Local-created gatherings have hash links only and resolve only in browsers where the gathering is already saved. User state, approvals and messages are not synced between devices. Share buttons do not send anything automatically.

## Product presentation and simulation boundary

Visible screens use product-style copy at the owner's request. This remains a fictional, browser-local prototype, not a live service. All seeded names, numbers, profiles, venues and events are made up; stock images are illustrative. Phone entry accepts any 10 digits. Seeded numbers open existing profiles; other numbers open signup. Numbers are stored locally only after signup. Use made-up details when testing. Login code is always **123456**. No SMS or email is sent, including resend. No payment, identity, government or moderation service is connected. Profile/host setup badges indicate local completion, not real identity verification. Accounts and requests are not shared between devices. Reports are only saved on the current device and do not alert a moderator. Do not enter real personal information. No inflated attendance, reviews or fake notification activity is added to suggest real usage.

Age is not a platform-wide restriction. Hosts can mark a gathering **18+ only**; this adds a listing/detail badge and an age declaration when requesting that gathering. This is self-declaration, not age verification. Signup no longer collects date of birth. Listening-room seed is restricted; other seeded gatherings are not.

## Nearby discovery

Discovery requests browser geolocation once on entry. Permission denial, unavailable location or expiry leaves a typed city fallback; choose a listed Indian city using the searchable combobox. New seeded activity covers Bengaluru, Mumbai and Hyderabad; hosts select a listed Indian city on creation. Existing saved seeded events without a city migrate to Bengaluru to preserve their old public location.

Nearby mode defaults to 50 km and lets users choose 5, 10, 25, 50 or 100 km, or Anywhere. It sorts by approximate distance to a public city centre, not a private venue. Public city-centre coordinates come from the bundled GeoNames extract documented below. No private venue coordinates are collected. The user's fix stays only in memory, expires after 15 minutes and is never sent to a server, stored or included in share links. Bundled city coordinates support nearby distance for all listed cities. The app does not pretend to have worldwide geocoding or real venue-level routing. Events still use IST times; worldwide timezone-aware hosting is not implemented.

## Host photos

Optional host photo selection is local only: JPG/PNG/WebP under10MB,4:3crop with an adjustment slider,960x720JPEG compression, maximum360kBdataURL. Canvas re-encoding removes original EXIF metadata. Cropped photo persists with the draft and created gathering; original is not saved. After refresh choose the file again to change the crop. Missing photos have an explicit placeholder, not unrelated stock. Local storage quota can still block creation; the existing save-error path preserves the draft. No server upload or cross-device image sharing is added.

## Indian city data

City selection uses a bundled India-only extract of GeoNames cities15000: 3,787 populated places (cities over 15,000 population or capitals in this dataset), not every Indian village. Names, state, aliases and public city-centre coordinates are local. Type a city or state, then choose a result; unlisted/foreign text cannot create a gathering. Duplicate names include state in the saved selection; same-state duplicates also carry their GeoNames ID and show coordinates. Feed retains All Indian cities and location mode. No external geocoder/API call.

Sources: https://download.geonames.org/export/dump/cities15000.zip and https://download.geonames.org/export/dump/admin1CodesASCII.txt . Definition/format: https://download.geonames.org/export/dump/readme.txt . Downloaded 29 October 2026. GeoNames data © GeoNames contributors, CC BY 4.0 https://creativecommons.org/licenses/by/4.0/ . Filtered to IN, transliterated accents for search/display, population-ranked. Provided as-is; administrative names may differ from current local usage. Rebuild with `python3 scripts/update-cities.py`. Attribution is reachable from city results and footer.

City search opens a focus-contained dialog: a bottom sheet on phones and a centred dialog on desktop. It starts with population-ranked popular cities, prioritises city-name prefixes, highlights city/state matches, and offers a location action in discovery. Escape/close return focus to the trigger; arrow keys scroll the active result. Motion respects reduced-motion settings. Real device keyboard/viewport behavior still needs hardware testing.

## Indian reference photographs

Gathering reference images now use carrom in Mumbai (Madhav Pai, CC BY 2.0, face-free crop), chai in clay cups in Agra (Amit Sharma, Pexels), and a Lenovo-phone garden snapshot in Bengaluru (Amol.Gaitonde, CC BY-SA 4.0). Exact source/licence/change details are in PHOTO_CREDITS.md and the footer. Garden WebP/JPEG derivatives remain CC BY-SA 4.0. These are illustrative social settings, not actual gathering venues, guests or member uploads. No AI images or synthetic authenticity filters. Mobile two-column photographs use 4:3 rather than tall cropped strips, making titles and locality easier to reach.

## Pune / AIT-area seeded gatherings

Seven fictional Pune gatherings cover Dighi (carrom and coding), Vishrantwadi (chai walk), Bhosari (badminton), Yerwada (chess), Viman Nagar (songs), Kalyani Nagar (walk). Hosts, requests, room welcome messages, capacities and meeting descriptions are fictional; no institution/venue endorsement, booking or real venue claim. Source-grounded public neighbourhood centres enable approximate nearby sorting, not private venue coordinates. AIT contact page identifies Dighi Hills/Alandi Road: https://www.aitpune.com/Contact-Us.aspx . AIT coordinate reference: https://www.wikidata.org/wiki/Q4794163 . Neighbourhood coordinate references: https://en.wikipedia.org/wiki/Vishrantwadi ; https://www.latlong.net/place/yerawada-maharashtra-india-16552.html ; https://www.latlong.net/place/viman-nagar-pune-maharashtra-india-19031.html ; https://latitude.to/articles-by-country/in/india/65982/kalyani-nagar ; http://wikimapia.org/street/16491550/Dighi-Road-Near-Gangotri-Park-Garden-Bhosari-Pune-411039 . Dighi activity uses AIT-area centre, not the campus as a venue. Existing local state receives missing Pune gatherings/hosts once without clearing user events/requests. Static event/room share pages are generated for all ten seed gatherings. Existing licensed Indian reference photos are reused as category illustrations, not actual Pune venues, coding equipment or sports courts. Credits remain in PHOTO_CREDITS.md and footer.

## Joining modes and conditions

Hosts choose Open to all (immediate joined status/pass/room) or Host approves. Capacity always applies. Hosts can set all ages/18+/21+, students-only, women-only, completed-profile, friends-welcome and a joining note. Age/student/women answers are self-declared, never identity-verified; completed profile means local name/email only. Friends each request their own place. Capacity is the total group limit, not a party booking. Visible optional introductions and answers go to the host queue. House rules remain readable, without consent checkboxes. These are browser-local simulations, not server access controls.

## Paid gatherings

Hosts choose Free or Paid, whole-rupee INR price and optional inclusions. Four seeded paid references: coding Rs 150, listening room Rs 250, jam Rs 300, badminton Rs 350. Paid open joining or host approval creates only a browser-local pay-at-venue record. No card, UPI, gateway, online collection or refund is implemented. Cancelling releases the local place and charges nothing. A real paid service needs a backend, payment gateway, receipts, cancellation/refund policy and operational checks before launch.
