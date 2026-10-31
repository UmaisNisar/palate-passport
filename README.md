# Palate Passport

**Eat your way around the world, one stamp at a time.** A location-aware restaurant discovery app with a collectible culinary passport and a private food journal. It syncs across every device you sign in on.

Live: **https://palate-passport-app.vercel.app**

It grew out of the *Toronto Food Passport* page (kept in [`reference/`](reference/toronto-food-passport.html)). Its 47 hand-checked Toronto restaurants, their pork-free orders and halal notes were the first editor's picks; other Canadian cities add theirs city by city (see [Cities](#cities)).

## What it does

- **Discover:** a home screen that answers "what should I eat next?". It shows a ranked next stamp with its reasons spelled out, a cuisine of the day with classic dishes and nearby places, a passport summary, saved places and recent visits.
- **Explore:** search plus filters for cuisine (parent cuisines include their regional traditions), region, country of origin, distance, budget, dietary needs, open now, new stamps only, editor's picks and saved. There is a list view and a MapLibre map, with server-side pagination.
- **Passport:** a passport-style holder page (with an MRZ line), progress across 10 regions and 94 culinary traditions, and visa pages of custom SVG stamps. Each region has its own die shape and ink, and each cuisine has its own motif.
- **Stamping:** confirm the restaurant, date and dishes, then press the stamp. It lands with an ink animation and a haptic tick. Undo is available both in the sheet and in a toast. An optional journal review follows.
- **Journal:** a timeline of visits grouped by month. It supports filters (cuisine, rating, year, search, shared only), edits to visits and reviews, private photos and deletion.
- **Restaurant pages:** "what to order" is split by source: editor-checked, ordered by members, and cuisine classics that aren't confirmed on this menu. They also show hours parsed from OpenStreetMap, directions, your visits, and public member reviews.
- **Accounts:** email and password, optional Google sign-in, password reset (when SMTP is configured), and guest passports. A guest can upgrade in place, or sign in and have their guest passport merged in.
- **Settings:** discovery radius, home area, budget, dietary preferences (halal, no pork, vegetarian, vegan, gluten-free), day/night/auto theme, default review visibility, device-location use, JSON data export, sign out (here or everywhere), and account deletion.

## On a phone

Phones and tablets (under 1024 px) get their own screens rather than a squeezed desktop. They share the same queries, mutations and account data, so a stamp made on a phone is on the laptop and an edit on the laptop is on the phone. The code is in [`web/src/mobile`](web/src/mobile).

- **Navigation:** a passport-cover tab bar (Discover · Explore · Passport · Journal · Profile). It moves aside on restaurant and cuisine pages, which have their own slim action bar, and while the keyboard is open.
- **Discover:** an editorial column with a greeting and location, tonight's cuisine photographed edge to edge, your journey strip, a peeking rail of nearby places, and your next stamp with the reasons for it.
- **Explore:** one search field (restaurants, cuisines, dishes, countries), a rail of cuisines, quick toggles, a filter sheet whose changes apply together, and list and map as separate full views that keep their filters in the URL.
- **Passport:** the cover with your totals, then one swipeable visa page per region.
- **Stamping:** a full-screen passport page. Press and hold to stamp, so a brush of the thumb never stamps; keyboard and screen readers activate it directly. The stamp lands, progress ticks over, and you can undo.
- **Reviews:** five short steps (rate, what you tried, how it was, the memory, privacy). Only the stars are required, and Save is one tap away once you've rated. Drafts stay on the device until saved.
- **Journal:** a month-by-month timeline. Entries with photos open into pictures, and each entry opens full screen for editing.
- **Feel:** safe areas, 44 px touch targets, press states, keyboard-aware layers sized to the visible viewport, scroll positions restored on Back, haptics where supported, and reduced-motion respected.

### Photographs

OpenStreetMap carries no restaurant photos. The imagery is the cuisine itself: the lead photographs of each cuisine's and its classic dishes' Wikipedia articles, which are freely licensed files on Wikimedia Commons.
- They're resolved at build time by [`web/scripts/cuisine-photos.mjs`](web/scripts/cuisine-photos.mjs), checked by eye, and kept in `src/data/cuisine-photos.json`. Rejected files are listed in `cuisine-photos.reject.json`.
- They are always credited (author and licence) and captioned as illustrating the cuisine, never a particular restaurant.
- Your own visit photos (private to you) take their place on restaurants you've been to.
- Cuisines without a suitable photo get a printed plate with the stamp's motif instead.

## Installable app

- **Manifest:** `web/public/manifest.webmanifest`, with maskable and Apple icons, shortcuts, and screenshots taken from the real UI (`scripts/store-shots.mjs`).
- **Service worker:** generated per build by a Vite plugin from [`web/sw/sw.js`](web/sw/sw.js). Each deploy installs a new worker and clears the last one's files.
  - The app shell and code are cached, so the app opens offline.
  - Passports, journals and photos are never cached.
  - Stamps made offline queue and replay as before.
- **Install prompt:** asked once, politely, on Discover after a first stamp or on a return visit.
  - Chrome and Android install in one tap. iPhone gets Share → Add to Home Screen steps (including Safari 26's ••• menu).
  - "Not now" lasts two weeks. Profile always has the same option.
  - Guests on iOS aren't asked, because a Home Screen app there has its own storage and their guest passport wouldn't come along.

## How data stays honest

| Data | Source | Notes |
|---|---|---|
| Editor's picks (47) | Original Toronto Food Passport, checked October 2026 | Coordinates verified against OSM/Nominatim (35 matched to OSM records) |
| Editor's picks, other cities (240) | Researched per city (`reference/picks/`), each with its source link, checked October 2026 | Imported with `scripts/import-picks.mjs`: 186 matched to OSM records (104 with hours), the rest placed at their geocoded building; 16 picks whose building couldn't be found were left out |
| All other restaurants | OpenStreetMap via Overpass | ODbL, attributed wherever shown; only places whose `cuisine` tag maps to a tradition; chains are down-ranked |
| Opening hours | OSM `opening_hours` | Parsed conservatively; anything unusual is shown as "Hours not listed", never guessed |
| Ratings | Members' **public** reviews only | OSM publishes no ratings, and none are invented |
| Dishes | Labelled by source | Editor-checked, member-reported, or "classics of the cuisine, not confirmed on this menu" |
| Cuisine traditions | Written for the app | Cuisine ≠ nationality: traditions have parents (Sichuan → Chinese), regions and many countries (Balkan, West & Central African) |

Cuisine is never inferred from a restaurant's name. If OSM only says "chinese", the place is Chinese, and the Sichuan page points you to Chinese places to check.


### Cities

Fifteen cities have presets and a background warm-up: Toronto, Montréal, Vancouver, Calgary, Edmonton, Ottawa, Winnipeg, Québec City, Hamilton, Kitchener-Waterloo, London, Halifax, Victoria, Saskatoon and Regina (`server/src/PalatePassport.Api/Seed/areas.json`). Anywhere else still works: places load on demand.

A first visit starts in the nearest of them: a city-level guess from Vercel's network-location headers (passed to the API by `web/middleware.js`, since Vercel drops them on the `/api` rewrite), or from the browser's time zone (French in the Eastern zone means Montréal). Nothing about it is stored, and any real choice replaces it.

Editor's picks for a city come from a research prompt whose JSON answer is saved in `reference/picks/<city>.json`, then:

```bash
cd web && node scripts/import-picks.mjs ../reference/picks/vancouver.json
```

To add picks to a city without replacing its list (Toronto's original 47, say), use `--add`; a file without `neighbourhoods` leaves the city's presets alone, and a pick can carry its own `municipality` (Mississauga, Vaughan) for geocoding:

```bash
cd web && node scripts/import-picks.mjs --add ../reference/picks/toronto-middle-east.json
```

The importer matches each pick to its OpenStreetMap entry near the geocoded address (exact position, OSM id, and the hours, phone and website OSM lists), turns the city's neighbourhoods into presets, and reports anything it couldn't match. Unit numbers in any of the usual forms (`#108 – 4440 …`, `123-3600 …`, `204 B, 7171 …`, `… U19`, `…, 2nd Floor`) are stripped before geocoding, and numbered streets are tried both as "2nd Avenue" and "2 Avenue". It never invents hours: a pick OSM doesn't know keeps its address position and shows "hours not listed".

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
- **Places pipeline:** discovery never waits on Overpass. Missing or stale map cells (about 3 × 3 km, refreshed weekly) are queued to a background worker. It tries several Overpass mirrors one request at a time, and the client re-polls while a search reports `updating`. Someone looking at a place goes ahead of the background warm-up, which on boot queues each city in `Seed/areas.json` centre-first (Toronto first).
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

On first start the API seeds the 94 traditions and 293 editor's picks, then starts importing OpenStreetMap places for the covered cities in the background (switched off in Development: `Osm:Warmup`). Explore fills in over the first few minutes.

In development, password-reset emails are printed to the API console instead of being sent.

## Tests

```bash
# Backend: 42 tests (integration against real Postgres + unit). Uses TEST_DATABASE_URL, or Testcontainers if Docker is running.
TEST_DATABASE_URL="postgresql://…disposable db…" dotnet test server/PalatePassport.slnx

# Frontend unit tests (Vitest): outbox idempotency, review privacy default, stamp rendering, formatting,
# install detection and timing, photo selection, hold-to-stamp, review drafts surviving a reload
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
- on a phone: the tab bar, a denied location, the keyboard hiding the tabs, hold-to-stamp, the stepped review, map and list keeping filters, the filter sheet, and no sideways scrolling
- the install card's timing on a phone; against a production build, Chrome's installability check, the service worker, and opening offline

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
