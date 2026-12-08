# Research & Technical Decisions

**Phase**: 04 — Plan · **Spec**: `SDD/02-specify/spec.md` · **Date**: 2026-12-07

Each decision lists what was chosen, why, and what was rejected.

---

## R1. Routing provider: **Mapbox Directions API** (with a "via-point" fallback for the 3rd route)

- **Chosen**: Mapbox Directions, `driving` profile, `alternatives=true`, `geometries=polyline6`,
  `overview=full`, `annotations=distance,duration`.
  - Returns up to 3 routes (1 main + 2 alternatives) in one call.
  - `annotations` gives distance and duration **per geometry segment**. That is exactly what FR-008
    needs: the ETA at any mile comes from the provider's own speed profile, not an average speed.
  - Has a generous free tier, and the same account also provides geocoding (R2).
- **Fallback when fewer than 3 routes come back** (FR-005): build extra candidates by adding a **via point**.
  Take the main route's midpoint, move it sideways (perpendicular) by ±15 % of the straight-line distance,
  and request origin → via → destination. Keep a candidate only if it overlaps the routes already kept
  by less than 80 %. If 3 are still not reached, show fewer and explain why (spec edge case).
- **Rejected**:
  - *openrouteservice*: the hosted API limits alternative routes to **100 km**. Unusable for interstate trips.
  - *GraphHopper*: supports alternatives (`algorithm=alternative_route`, `max_paths`), but the free plan is
    500 credits/day and non-commercial only, and alternatives cost extra credits. Too tight for planning +
    resume + demo. It stays possible as a second adapter behind the same interface (Constitution VI).
  - *OSRM public demo server*: no SLA and not allowed for production use.

## R2. Geocoding: **Mapbox Geocoding API** (forward + autocomplete, `country=us`)

- Same token and account as routing, with good US address coverage and autocomplete (FR-001).
- Results are cached by normalized query text (Constitution VI).

## R3. Weather provider: **Open-Meteo Forecast API**

- **Chosen** because:
  - Free, with no API key for non-commercial use, and hourly forecast data covers 0–48 h and beyond.
  - Accepts **many coordinates in one request** (lists of latitudes and longitudes), so one call can
    fetch all checkpoints of a route, or a chunk of heatmap grid cells.
  - Supports `wind_speed_unit=mph` and `precipitation_unit=inch`.
- **Variables**: `wind_speed_10m` (sustained, used for risk; FR-014), `wind_gusts_10m` (shown only),
  `rain` (in/hr, liquid rain), `snowfall` (snow per hour).
- **Must verify in the adapter tests**: the unit of `snowfall` when `precipitation_unit=inch`.
  The adapter converts to inches/hour explicitly and has a fixture test for it (Constitution I.e).
- **Budget**: the free tier counts each location as part of the usage. The heatmap grid is **capped at
  200 cells** (R6), and results are cached by `(lat rounded to 0.1°, lon rounded to 0.1°, forecast hour)`.
- **Rejected**: OpenWeatherMap (hourly forecast for many points needs many calls or paid plans),
  NWS api.weather.gov (US-only gridpoints, a 2-step lookup per point, and harder unit handling).

## R4. Map rendering: **MapLibre GL JS + deck.gl**, basemap from **OpenFreeMap** (no key)

- MapLibre is open source and needs no token for vector basemaps.
- **deck.gl** draws every dynamic layer on the GPU (Constitution IV):
  - `PathLayer`: routes, colored per segment by risk level, with the recommended route wider and on top.
  - `ScatterplotLayer`: checkpoints, colored by level, clickable.
  - `IconLayer`: the real truck and the shadow truck (semi-transparent, a different color).
  - `BitmapLayer`: the heatmap. See R6.
- Moving the timeline only changes **layer props** (the image and the shadow-truck position), never the map
  or React tree. React state for the selected time lives in a store with direct subscription, so the
  map doesn't re-render through React on every frame.
- **Rejected**: Leaflet + DOM markers (too slow with many markers and per-frame updates) and Mapbox GL JS v2+
  (needs a token and its license is not open).

## R5. ETA, position and "shadow truck" math

- The backend turns the route's per-segment `duration` / `distance` into a **progress profile**: matching arrays of
  `cum_seconds[]` and `cum_meters[]` (thinned to ≤ 1,500 points with Douglas-Peucker, always keeping the endpoints).
- **Checkpoint ETA** = time of the active schedule at the checkpoint's mile, found by interpolating along the profile.
- **Schedule** = the profile shifted to start at the departure (or resume) time, with pauses inserted as flat parts
  where time moves on and miles don't. The client gets the schedule as knots `(t, meters)`.
- **Shadow truck** (FR-025c): the client finds meters at the selected time t (binary search in the knots), then finds
  the coordinate at those meters on the route line. This is O(log n) per frame, with no network.
- These pure functions exist twice, in Python (`domain/progress.py`) and TypeScript (`lib/progress.ts`). Both are
  tested against the **same JSON fixture** so they can't drift apart.

## R6. Heatmap data: backend-computed grid → client-rendered frames

- **Region** (Q16): the bounding box of all 3 routes plus a margin of 35% of the trip's larger side (1° to 3°),
  so the heatmap shows the weather of the states the trip crosses. The grid is regular in lat/lon, aligned to
  its cell size, and the cell size (0.1° to 2.0° in 0.05° steps) is the finest giving **≤ 200 cells**.
  Dallas → Denver: 1.05° cells, 13 × 15. The budget was first ≤ ~400 cells. It was lowered because
  Open-Meteo's free tier counts each location as one call (600 a minute), and 400 cells plus the
  checkpoints let only one plan a minute through. The heatmap first covered a 30-mile corridor around
  the routes; it was widened at the user's request.
- **Per weather update**, the backend fetches the 49 hourly frames for all cells (in chunks of locations) and returns
  them as **compact arrays**: for each variable (`risk`, `wind`, `rain`, `snow`), a base64 `Uint8Array` of length
  `49 × cells`.
  - `risk` holds the combined level 1–5 for the trip's load, **computed on the backend with the same domain rules**
    (Constitution I.a: there is no second copy of the risk rules in the frontend).
  - Wind/rain/snow are quantized to uint8 with a scale and offset given in the payload.
  - Typical payload is about 40–80 KB before gzip (78 KB measured at 305 cells).
- **Client**: when the heatmap data arrives, it pre-renders **all 49 frames × the active variable** into
  `ImageBitmap`s (a small canvas, one pixel per cell, smoothed when scaled up, with a mask of the cells with data). Moving the
  timeline then only swaps which image the `BitmapLayer` shows. There is **no computation and no network per step**
  (FR-023, SC-003).
- **Frames from earlier updates are kept** (FR-023): the frame used for time *t* comes from the latest update issued
  **before or at** *t*. For future times it is the newest update.
- The legend colors and thresholds come from `GET /api/risk-rules`, which is generated from the domain threshold table.

## R7. Time & clock

- Everything is UTC internally (`timezone-aware datetime`). The browser shows local time.
- Every lifecycle command (start, pause, resume, position, refresh) carries an **`observed_at`** timestamp.
  - `live` trips: the server checks that `observed_at` is within ±5 min of server time.
  - `simulated` trips (FR-034): the client controls a simulated clock, and the server only checks that time never
    goes backwards. This makes the demo (auto-pause after 60 min) and tests deterministic.
- *Built (Phase 6)*: the simulator lives in the browser (`lib/simulator.ts`, saved in localStorage). Its clock
  runs at 1×, 1 min/s or 5 min/s, with a "+1 h" jump. The truck moves at the route's average speed unless parked
  or on hold, and reports a position every 5 trip minutes.
- *Built (Phase 6)*: commands on one trip can overlap (a resume re-forecasts while positions keep arriving).
  Each trip has a `revision`. A save from an older read is refused, and the command reloads and runs again
  (up to 3 times). A driver command that runs again takes the trip's latest time; a stale position is refused
  with `clock_regression`.

## R8. Auto-pause / auto-resume detection (FR-029, FR-030)

- This is a pure domain rule in `domain/stationary.py`. The trip keeps one **anchor** (position + time):
  - A new position within 1 mile of the anchor and `observed_at − anchor_time > 60 min` → auto-pause, starting
    at `anchor_time`.
  - A new position more than 1 mile away → the anchor moves to the new position (and auto-resumes if auto-paused).
- The client sends positions every 60 s while *Driving* or *auto-Paused* (from GPS or the simulator).
- **Known limit**: as a web app, GPS only runs while the page is open. This is documented in the README.
- *Built (Phase 6)*: alternatives (FR-032) are routed from the truck's position and joined onto the road
  already driven, so each is a full origin → destination route. They are ranked on the remaining part only.

## R9. Hourly refresh (FR-025j)

- No background worker (Constitution VII). The **client** calls `POST /trips/{id}/refresh` every 60 min while
  *Driving* and the page is open. When the page opens, it also refreshes if the last update is older than 60 min.
- The server makes the call **idempotent**: it does nothing if the latest update is less than 55 min old.

## R10. Backend stack

- Python 3.12, Django 5.x, Django REST Framework, psycopg 3, PostgreSQL 16.
- `httpx` for providers, with **parallel calls through `concurrent.futures.ThreadPoolExecutor`**: per-route weather,
  heatmap chunks and fallback route candidates.
- Validation at the edge uses DRF serializers. DTOs are `@dataclass(frozen=True)`.
- Caching uses Django's **database cache** backend (it survives restarts, and needs no Redis).
- Quality: `ruff` (lint + format), `mypy` + `django-stubs`, `pytest` + `pytest-django`, and `respx` with
  recorded JSON fixtures for providers.

## R11. Frontend stack

- React 19 + TypeScript (`strict`) + Vite.
- **TanStack Query** for server state, and **Zustand** for UI state (timeline, layer toggles, selection).
- `react-map-gl/maplibre` + `@deck.gl/react` / `@deck.gl/layers`.
- Tailwind CSS for styling. `@mapbox/polyline` to decode geometry.
- Quality: ESLint + Prettier, and Vitest + Testing Library.

## R12. Hosting

- **Backend**: Render web service (gunicorn + whitenoise) built from a Dockerfile.
- **Database**: Neon free Postgres, which doesn't expire like Render's free Postgres does.
- **Frontend**: Vercel (static Vite build), with `VITE_API_BASE_URL` pointing to the backend.
- Env vars: `MAPBOX_TOKEN`, `DATABASE_URL`, `DJANGO_SECRET_KEY`, `ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS`.
  The browser never sees the Mapbox token, because the map tiles come from OpenFreeMap.

## R13. Static analysis: **SonarCloud** (SonarQube Cloud)

- **Chosen**: free for public repositories, has native GitHub integration (comments on pull requests,
  checks on commits), and supports both Python and TypeScript in one project. It makes code quality
  (15 % of the grade) visible with a badge in the README.
- **Analysis mode**: **CI-based** (the GitHub Action `SonarSource/sonarqube-scan-action`), not
  "Automatic Analysis", because automatic analysis can't import coverage reports. Automatic Analysis
  must be **turned off** in the SonarCloud project settings.
- **Coverage**: backend `pytest --cov --cov-report=xml` → `backend/coverage.xml`; frontend `vitest --coverage`
  (v8, lcov) → `frontend/coverage/lcov.info`.
- **Config** (`sonar-project.properties` at the root): `sonar.sources=backend/trips,backend/config,frontend/src`,
  `sonar.tests` = the test folders, exclusions for migrations, `*.test.ts(x)`, generated files and fixtures,
  `sonar.python.coverage.reportPaths`, `sonar.javascript.lcov.reportPaths`, `sonar.python.version=3.12`.
- **Quality gate**: "Sonar way" (no new bugs or vulnerabilities, hotspots reviewed, maintainability A,
  new-code coverage ≥ 80 %, new-code duplication ≤ 3 %). `sonar.qualitygate.wait=true` makes CI fail when the gate fails.
- **Needs (manual, one-time)**: a SonarCloud account linked to GitHub, the organization + project
  imported, and the `SONAR_TOKEN` repository secret. Organization and project keys go in `sonar-project.properties`.

## Sources

- openrouteservice restrictions (100 km limit for alternative routes): https://openrouteservice.org/restrictions/
- GraphHopper routing API (`alternative_route`, `max_paths`): https://docs.graphhopper.com/openapi/route
- GraphHopper plans & rate limits: https://docs.graphhopper.com/openapi/section/plans-and-rate-limits
- Open-Meteo forecast docs: https://open-meteo.com/en/docs
- Open-Meteo multiple locations in one call: https://openmeteo.substack.com/p/weather-data-for-multiple-locations
