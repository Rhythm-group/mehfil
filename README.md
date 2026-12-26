# Mehfil

A Next.js platform for discovering and hosting small, free gatherings in Indian cities. Users sign in with a texted code through Supabase, and every reservation and host action goes through the server API to the database. Mehfil is a working name, not a cleared trademark.

Deployment steps and environment variables are in [backend operations](docs/backend-operations.md). Remaining launch gates are in [backend production readiness](docs/backend-production-readiness.md). The app needs a Next.js server runtime: static hosting cannot serve its API routes. Online payments and automated host identity checks are not built.

## How the site works

1. A guest browses gatherings at `/events` with search, category and date filters. Each gathering has an invite link, `/r/:id?join=1`.
2. To request a place, the guest signs in with a phone code and adds their name, email and date of birth. The site then returns them to the gathering.
3. An open gathering confirms a place while seats remain. A host-reviewed gathering puts the request in the host's queue, and a full gathering uses a waitlist. `/my-gatherings` shows each request's status, chat room and entry pass.
4. `/create` takes a prospective host through profile completion and a venue plan. A person on the team reviews the plan before hosting is enabled. Approved hosts publish in three steps (details, place and time, guests) and manage requests and door check-in from `/host`.
5. Confirmed guests and the host share a private chat room. Feedback opens after the gathering day for checked-in guests and their host. Safety reports and complaints sent through `/grievance` are stored privately for the team to review.

## Run locally

Requires Node.js 22+ and npm. Copy `.env.example` to `.env.local` and fill in a **staging** Supabase project. Never use production keys locally.

```bash
npm install
npm run dev
```

Open http://127.0.0.1:3000/. Signed-out visitors see the landing page; signed-in people are sent to `/events`.

## Checks

```bash
npm test            # unit and API tests
npx tsc --noEmit    # type check
npm run build       # production build
npm run test:e2e    # browser tests (starts a dev server on TEST_PORT, default 3000)
```

The browser tests in `tests/live-flow.spec.ts` fake the `/api/v1` responses and run the app with placeholder Supabase keys, so they never reach a real project. To run them against a server that is already running, set `TEST_URL`, for example `TEST_URL=http://localhost:3100 npx playwright test`. These tests don't replace the staging database checks in [backend operations](docs/backend-operations.md).

## Project layout

| Path | What it holds |
|---|---|
| `app/` | Pages (`/events`, `/r/[id]`, `/signin`, `/create`, `/host`, `/my-gatherings`, `/grievance`, `/legal/*`) and the `/api/v1` routes |
| `components/live/LiveApp.tsx` | The page shell: sign-in state, data loading, navigation, header and messages |
| `components/live/views/` | One file per screen: Discover, Event, Profile, My gatherings, Host studio, Create, Room, Pass, Check-in, Feedback |
| `components/live/LiveContext.tsx` | Shared state and actions that the screens read with `useLive()` |
| `components/live/routes.ts` | Mapping between screens and URLs |
| `server/production/` | Request handling, auth checks and database calls used by the API routes |
| `lib/` | Browser API client, Supabase clients, event validation, categories, city search, date formatting |
| `supabase/migrations/` | Database schema and functions. Apply them in order (see `supabase/README.md`). |
| `tests/` | Unit and API tests (`*.test.ts`) and browser tests (`*.spec.ts`) |

Styles are in `app/globals.css`. Components use the named colour roles defined in its "Live UI craft layer" section, such as `--surface-raised` and `--action-primary`, rather than raw colour values.
