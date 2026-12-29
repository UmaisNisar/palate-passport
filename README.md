# Palate Passport

A restaurant discovery app for people who want to eat their way around the world without leaving their city. Try a new cuisine, stamp your passport, and keep a private food journal that follows you across devices.

**Live:** https://palate-passport-app.vercel.app (the first load can take up to a minute while the free-tier API wakes up)

![React](https://img.shields.io/badge/React-19-20232A?logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-4-06B6D4?logo=tailwindcss&logoColor=white)
![ASP.NET Core](https://img.shields.io/badge/ASP.NET%20Core-10-512BD4?logo=dotnet&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white)

![Palate Passport](docs/screenshots/home.png)

## What it does

- **Discover:** suggests your next stamp and spells out why, alongside a cuisine of the day and places nearby.
- **Explore:** list and map views with filters for cuisine, region, distance, budget, dietary needs, open now and new stamps only.
- **Passport:** progress across 94 culinary traditions in 10 regions, with a drawn stamp for each cuisine.
- **Journal:** visits by month, with ratings, notes and photos. Reviews are private unless you share them, and photos are always private.
- **Restaurant pages:** what to order, split into editor-checked dishes, dishes members ordered, and classics that are not confirmed on that menu.
- **Accounts:** email and password, or a guest passport that can be upgraded or merged into an account later. You can export your data or delete everything.
- Phones get their own layouts, including press-and-hold stamping. The app installs as a PWA, and stamps made offline sync later.

Fifteen Canadian cities have presets, with 293 hand-picked restaurants between them. Elsewhere, places load on demand.

## How it is built

```mermaid
flowchart LR
  B[React PWA<br/>TanStack Query, MapLibre] -->|/api, same origin| A[ASP.NET Core<br/>minimal API]
  O[(Offline outbox<br/>on device)] -.replay.-> A
  B --- O
  A --> D[(PostgreSQL)]
  A -->|queue missing map cells| Q[Background worker]
  Q --> V[Overpass API<br/>OpenStreetMap]
  Q --> D
```

The web app is React 19, Vite and Tailwind CSS with shadcn/ui components. The API uses EF Core and Npgsql. PostgreSQL is the source of truth, and the browser holds only conveniences such as the theme and the offline outbox.

### Decisions worth reading

**A stamp cannot be duplicated.** Each visit has an id created on the client, so a double tap or an offline retry returns the original visit instead of making a second one. Writes for one user are serialised with a Postgres advisory lock, and the stamp is always recalculated from the visits behind it. Delete the last visit and the stamp goes too. See [PassportService.cs](server/src/PalatePassport.Api/Services/PassportService.cs) and the client's [outbox.ts](web/src/lib/outbox.ts).

**Search never waits for a slow third party.** OpenStreetMap's Overpass API can take many seconds or fail. The map is split into cells of about 3 x 3 km, stored in Postgres and refreshed weekly. A missing cell goes into a queue with two lanes, so an area someone is looking at jumps ahead of background loading. The API answers at once with what it has, and the client asks again while it is marked as updating. See [OsmPlacesService.cs](server/src/PalatePassport.Api/Services/OsmPlacesService.cs).

**Two devices cannot silently overwrite each other.** Visits and reviews carry the row version Postgres already keeps (`xmin`). An edit based on an old version gets a 409, and the app reloads the latest copy. See [PassportEndpoints.cs](server/src/PalatePassport.Api/Endpoints/PassportEndpoints.cs).

**Plain sessions instead of tokens in the browser.** The session cookie is `httpOnly` and holds a random value. The database stores only its SHA-256 hash, so "sign out everywhere" takes effect immediately. Requests that change data must also carry a custom header, which blocks cross-site form posts. See [SessionAuth.cs](server/src/PalatePassport.Api/Auth/SessionAuth.cs).

Ranking is a readable points system rather than a model: a new stamp and an editor's pick score highest, then distance, budget and diet. The reasons are sent to the screen. See [DiscoveryService.cs](server/src/PalatePassport.Api/Services/DiscoveryService.cs).

## Run it locally

Needs the .NET 10 SDK, Node 22 or later, and Docker (or any PostgreSQL database).

```bash
# 1. Postgres on localhost:5433, which is the API's default connection
docker compose up -d db

# 2. API on http://localhost:5180. Applies migrations and seeds on start.
dotnet run --project server/src/PalatePassport.Api --launch-profile http

# 3. Web on http://localhost:5173, with /api proxied to the API
cd web
npm install
npm run dev
```

To use another database:

```bash
dotnet user-secrets --project server/src/PalatePassport.Api set ConnectionStrings:Postgres "<your connection string>"
```

Nothing else is required. [`.env.example`](.env.example) documents the optional settings:

| Variable | Purpose |
|---|---|
| `ConnectionStrings__Postgres` | Database connection |
| `AllowedOrigins`, `App__PublicUrl` | Addresses of the web app |
| `Google__ClientId` | Turns on Google sign-in |
| `Email__SmtpHost`, `Email__SmtpPort`, `Email__SmtpUser`, `Email__SmtpPassword`, `Email__From` | Turns on password-reset email. In development, the email is printed to the API console. |
| `TEST_DATABASE_URL` | A disposable database for the API tests |

## Tests

```bash
dotnet test server/PalatePassport.slnx     # needs Docker, or TEST_DATABASE_URL

cd web
npm test                                   # Vitest
npm run typecheck
npm run lint
npx playwright test                        # end to end; starts the API and web if needed
```

The API tests run against a real PostgreSQL database. They cover duplicate and simultaneous stamps, stale edits, guest merging, account deletion, and keeping one user's data away from another. The end-to-end tests stamp on a laptop, edit on a phone, and check the change arrives back. CI runs the API tests, the web type check, unit tests and build, and a Docker build.

## Project layout

| Path | Contents |
|---|---|
| `web/src` | React app; phone layouts are in `web/src/mobile` |
| `web/sw` | Service worker source |
| `web/e2e` | Playwright tests |
| `server/src/PalatePassport.Api` | API, data model, seed data, background worker |
| `server/tests` | xUnit tests |
| `reference` | Research files behind the hand-picked restaurants |

## Data sources and attribution

- **Restaurants and opening hours:** © OpenStreetMap contributors, under the ODbL, fetched through Overpass. Unusual opening hours are shown as "not listed" rather than guessed.
- **Cuisine photographs:** Wikimedia Commons, under each file's own licence. The author and licence are credited in the app and stored in [cuisine-photos.json](web/src/data/cuisine-photos.json). Photos illustrate a cuisine, never a specific restaurant.
- **Editor's picks:** researched by hand, last checked in October 2026. Those for cities beyond the original Toronto list keep a source link.
- **Ratings:** only from members' public reviews. None are imported or invented.

## Status and limitations

- Live on free hosting, so the API sleeps when idle. The app shows a notice while it wakes.
- Coverage depends on OpenStreetMap. Prices are rarely tagged there, so the budget filter keeps places with no listed price.
- "Open now" uses your device's clock, which is approximate if you browse a city in another time zone.
- Stamps work offline. Editing a review needs a connection.
- Restaurant details change. Check hours and dietary information with the restaurant before you go.
