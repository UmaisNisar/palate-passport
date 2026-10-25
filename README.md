# Palate Passport

**Eat your way around the world, one stamp at a time.** A location-aware restaurant discovery app with a collectible culinary passport and a private food journal. It syncs across every device you sign in on.

Live: **https://palate-passport-app.vercel.app**

It grew out of the *Toronto Food Passport* page (kept in [`reference/`](reference/toronto-food-passport.html)). Its 47 hand-checked Toronto restaurants, their pork-free orders and halal notes are the editor's picks here.

## What it does

- **Discover:** a home screen that answers "what should I eat next?". It shows a ranked next stamp with its reasons spelled out, a cuisine of the day with classic dishes and nearby places, a passport summary, saved places and recent visits.
- **Explore:** search plus filters for cuisine (parent cuisines include their regional traditions), region, country of origin, distance, budget, dietary needs, open now, new stamps only, editor's picks and saved. There is a list view and a MapLibre map, with server-side pagination.
- **Passport:** a passport-style holder page (with an MRZ line), progress across 10 regions and 90 culinary traditions, and visa pages of custom SVG stamps. Each region has its own die shape and ink, and each cuisine has its own motif.
- **Stamping:** confirm the restaurant, date and dishes, then press the stamp. It lands with an ink animation and a haptic tick. Undo is available both in the sheet and in a toast. An optional journal review follows.
- **Journal:** a timeline of visits grouped by month. It supports filters (cuisine, rating, year, search, shared only), edits to visits and reviews, private photos and deletion.
- **Restaurant pages:** "what to order" is split by source: editor-checked, ordered by members, and cuisine classics that aren't confirmed on this menu. They also show hours parsed from OpenStreetMap, directions, your visits, and public member reviews.
- **Accounts:** email and password, optional Google sign-in, password reset (when SMTP is configured), and guest passports. A guest can upgrade in place, or sign in and have their guest passport merged in.
- **Settings:** discovery radius, home area, budget, dietary preferences (halal, no pork, vegetarian, vegan, gluten-free), day/night/auto theme, default review visibility, device-location use, JSON data export, sign out (here or everywhere), and account deletion.

## How data stays honest

| Data | Source | Notes |
|---|---|---|
| Editor's picks (47) | Original Toronto Food Passport, checked October 2026 | Coordinates verified against OSM/Nominatim (35 matched to OSM records) |
| All other restaurants | OpenStreetMap via Overpass | ODbL, attributed wherever shown; only places whose `cuisine` tag maps to a tradition; chains are down-ranked |
| Opening hours | OSM `opening_hours` | Parsed conservatively; anything unusual is shown as "Hours not listed", never guessed |
| Ratings | Members' **public** reviews only | OSM publishes no ratings, and none are invented |
| Dishes | Labelled by source | Editor-checked, member-reported, or "classics of the cuisine, not confirmed on this menu" |
| Cuisine traditions | Written for the app | Cuisine ≠ nationality: traditions have parents (Sichuan → Chinese), regions and many countries (Balkan, West & Central African) |

Cuisine is never inferred from a restaurant's name. If OSM only says "chinese", the place is Chinese, and the Sichuan page points you to Chinese places to check.

## Architecture

```
web/      React 19 · TypeScript · Vite · Tailwind v4 · shadcn/ui (Radix, heavily restyled) · motion · TanStack Query · MapLibre
server/   ASP.NET Core 10 minimal API · EF Core 10 + Npgsql (snake_case) · PostgreSQL
```

- **Source of truth:** PostgreSQL. The browser keeps only conveniences: theme, last discovery location, and an outbox of stamps recorded offline.
- **Sessions:** a random token in an `httpOnly; Secure; SameSite=Lax` cookie, stored hashed in `sessions`. Sign out and "sign out everywhere" take effect immediately. In production the web app proxies `/api` to the API (Vercel rewrite), so cookies are first-party. CSRF protection: state-changing requests must carry `X-Requested-With: palate`.
- **Stamps can't duplicate:**
  - Every visit has a client-generated UUID, so a retried or double-tapped create returns the original (`replayed: true`).
  - Writes for one user are serialised with `pg_advisory_xact_lock`.
  - `passport_entries` has a `(user_id, tradition_slug)` primary key.
  - A stamp exists exactly while at least one visit of that tradition exists, and its date is the earliest visit.
- **No silent overwrites:** visits and reviews carry Postgres `xmin` versions, so a stale edit from another device gets `409` and the latest version is reloaded.
- **Sync:** queries refetch on focus and every 30 s while visible, and other tabs refresh instantly via `BroadcastChannel`. Stamps made offline queue in an outbox and replay idempotently when the browser comes back online.
- **Places pipeline:** discovery never waits on Overpass. Missing or stale map cells (about 3 × 3 km, refreshed weekly) are queued to a background worker. It tries several Overpass mirrors one request at a time, and the client re-polls while a search reports `updating`. On boot, the Greater Toronto Area is pre-queued centre-first.
- **Ranking:** unstamped tradition (+30), editor's pick (+24), data quality, distance decay, budget fit, matching diet tags, open now, minus chains and places you've already visited. Then a diversity pass keeps one cuisine from crowding the top. The reasons are returned to the UI.
- **Privacy:**
  - Device location is read once when you tap, never watched in the background, and rounded before it's sent.
  - Request coordinates are not stored. A saved home area is rounded to about 100 m.
  - Reviews are private by default, photos are always private and served only to their owner, and deleting an account cascades everything.

### Schema

`users`, `sessions`, `password_reset_tokens`, `user_preferences`, `regions`, `countries`, `traditions` (self-referencing parent), `restaurants` (unique `(source, external_id)`), `restaurant_cuisines`, `place_cells`, `visits`, `reviews` (1:0..1 with a visit), `passport_entries`, `saved_restaurants`, `visit_photos` + `visit_photo_blobs` (bytes kept apart so listings never load them). See [`server/src/PalatePassport.Api/Data`](server/src/PalatePassport.Api/Data).

## Running locally

Requirements: .NET 10 SDK, Node 22+, and a PostgreSQL 15+ database.

```bash
# 1. Database: either Docker…
docker compose up -d db            # Postgres on localhost:5433 (the API's default connection)
# …or any Postgres, e.g. a Neon branch:
dotnet user-secrets --project server/src/PalatePassport.Api set ConnectionStrings:Postgres "postgresql://…"

# 2. API on http://localhost:5180 (applies migrations and seeds on start)
dotnet run --project server/src/PalatePassport.Api --launch-profile http

# 3. Web on http://localhost:5173 (proxies /api to the API)
cd web && npm install && npm run dev
```

On first start the API seeds the 90 traditions and 47 editor's picks, then starts importing OpenStreetMap places for the GTA in the background. Explore fills in over the first few minutes.

In development, password-reset emails are printed to the API console instead of being sent.

## Tests

```bash
# Backend: 41 tests (integration against real Postgres + unit). Uses TEST_DATABASE_URL, or Testcontainers if Docker is running.
TEST_DATABASE_URL="postgresql://…disposable db…" dotnet test server/PalatePassport.slnx

# Frontend unit tests (Vitest): outbox idempotency, review privacy default, stamp rendering, formatting
cd web && npm test

# End-to-end (Playwright, bundled headless Chromium). Starts the API and web if they aren't running.
cd web && npx playwright test
E2E_BASE_URL=https://palate-passport-app.vercel.app npx playwright test   # against a deployment
```

The integration tests cover:
- the same account on two devices
- retried and simultaneous duplicate stamps
- exact visit counts under concurrent writes
- repeat visits, and the stamp being removed only with the last visit
- review visibility and conflict detection on stale edits
- cross-user isolation (visits, reviews and photos)
- guest upgrade and guest-to-account merge with de-duplication
- server-side pagination and radius
- parent-cuisine filtering
- account deletion
- the CSRF header requirement

The e2e suite drives the real UI:
- stamping and reviewing on a laptop, then seeing and editing it on a phone, with the edit reaching the laptop
- persistence across reloads
- undo
- a refused location falling back to a manual neighbourhood
- a guest's stamps carrying over into a new account

CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs the backend tests against a Postgres service container, plus the web typecheck, unit tests and build, and a Docker build.

## Deployment (current)

| Piece | Where |
|---|---|
| Web | Vercel project `palate-passport` → https://palate-passport-app.vercel.app (also `palate-passport-lac.vercel.app`). Deploy with `cd web && vercel deploy --prod`. |
| API | Render web service `palate-passport-api` (Docker, free plan, Ohio) → https://palate-passport-api.onrender.com. Auto-deploys on push to `main`. Health: `/health`, `/api/health`. |
| Database | Neon project `palate-passport` (`soft-haze-04007117`, us-east-2). Branches: `main` (production), `dev`, `test`. Migrations run automatically on API start. |

The free Render plan sleeps after about 15 minutes idle. The first request afterwards takes 30–60 s, and the app shows a "warming up the kitchen" notice instead of looking frozen. Any always-on host (paid Render, Fly, a VM with `docker compose --profile full up`) removes this.

Environment variables are documented in [`.env.example`](.env.example).

## Needs external configuration

- **Google sign-in:** create an OAuth 2.0 *Web application* client in Google Cloud Console, add `https://palate-passport-app.vercel.app` to *Authorized JavaScript origins*, and set `Google__ClientId` on the API. The button appears automatically once it's set.
- **Password-reset email:** set `Email__SmtpHost`, `Email__SmtpUser`, `Email__SmtpPassword` and `Email__From` (any SMTP provider). Until then the sign-in page hides "Forgot your password?" and the reset endpoint says it's unavailable.

## Known limitations

- OpenStreetMap coverage decides which places exist and how specifically they're tagged. Prices are rarely tagged, so the budget filter keeps places with no price listed.
- "Open now" uses the viewer's local clock, which is right near the user but approximate for a manually chosen city in another time zone.
- Offline support covers stamping (queued and replayed safely). Editing reviews needs a connection.
