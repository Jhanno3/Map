# Tasks: Weather-Aware Truck Routing

**Phase**: 05 — Tasks · **Date**: 2026-12-07
**Inputs**: `SDD/04-plan/plan.md`, `research.md`, `data-model.md`, `contracts/api.md` · `SDD/02-specify/spec.md`

## How to read this list

- `T###` is the task id, in execution order.
- **[P]** means it can run in parallel with the other [P] tasks around it (different files, no dependency).
- **[US1]–[US4]** link the task to its user story in the spec. Setup, foundation and polish tasks have no label.
- **🧪 TEST FIRST**: write the test, watch it **fail**, then implement (Constitution II).
  Each test task comes right before the implementation task it covers.
- Paths are relative to the repository root. `be/` = `backend/trips/`, `fe/` = `frontend/src/`.
- Each phase ends with a **Checkpoint**: what must work before moving on.

---

## Phase 1 — Setup

- [x] T001 Create the repo layout (`backend/`, `frontend/`, `SDD/` already exists), a root `README.md` stub, `.gitignore`, `.editorconfig`, and `git init` on `main`
- [x] T002 Create the Django project `backend/config/` with split settings `base/dev/prod/test`, env loading (`django-environ`), and the `trips` app with all layer folders from plan.md (empty `__init__.py`)
- [x] T003 [P] `backend/pyproject.toml`: dependencies (django, djangorestframework, psycopg[binary], httpx, django-environ, django-cors-headers, whitenoise, gunicorn) + dev (pytest, pytest-django, respx, ruff, mypy, django-stubs, djangorestframework-stubs, import-linter)
- [x] T004 [P] Configure ruff, mypy (strict for `trips/domain`, `trips/services`), and pytest (`DJANGO_SETTINGS_MODULE=config.settings.test`) in `pyproject.toml`
- [x] T005 [P] Write the `import-linter` contracts that enforce the layer rules from plan.md ("Dependency rules") in `backend/pyproject.toml`
- [x] T006 [P] `backend/.env.example`, the local Postgres setup from quickstart.md, `DATABASE_URL` wiring, and the `DatabaseCache` setting + `createcachetable`
- [x] T007 [P] Scaffold the frontend: Vite + React 19 + TS strict, Tailwind, ESLint + Prettier, Vitest + Testing Library, path alias `@/` → `src/`, and the folder layout from plan.md
- [x] T008 [P] Frontend dependencies: `@tanstack/react-query`, `zustand`, `react-map-gl`, `maplibre-gl`, `@deck.gl/react`, `@deck.gl/layers`, `@mapbox/polyline`; `frontend/.env.example` with `VITE_API_BASE_URL`
- [x] T009 [P] Add a CI workflow `.github/workflows/ci.yml` that runs on push and pull request: backend (ruff, mypy, lint-imports, `pytest --cov --cov-report=xml`) and frontend (lint, typecheck, `vitest run --coverage` with the lcov reporter)
- [x] T009a `sonar-project.properties` at the root (organization/project keys, sources, tests, exclusions, coverage report paths: see research.md R13) + a `sonarcloud` job in `ci.yml` that runs after both test jobs, downloads their coverage artifacts and runs `SonarSource/sonarqube-scan-action` with `sonar.qualitygate.wait=true`
- [x] T009b **(manual, user)** Create the SonarCloud organization + project from the GitHub repo, turn **Automatic Analysis off**, add the `SONAR_TOKEN` secret to GitHub, and set the "Sonar way" quality gate

**Checkpoint**: `pytest`, `lint-imports`, `npm run test` and `npm run lint` all run green on empty projects, and the first SonarCloud analysis appears with a passing quality gate.

---

## Phase 2 — Foundation: domain core (blocks every story)

All of this is pure Python with no Django imports. Every module is test-first.

- [x] T010 `be/domain/models.py`: enums and dataclasses from data-model.md §1 (`RiskLevel`, `RiskFactor`, `GeoPoint`, `WeatherSample`, `RiskAssessment`, `Checkpoint`, `RouteSummary`, `RouteOption`, `Recommendation`, `Trip`, …) and `be/domain/errors.py`
- [x] T011 🧪 [P] `be/tests/domain/test_geo.py`: haversine (known city pairs ±0.5 %), perpendicular offset, overlap ratio, Douglas-Peucker keeps the endpoints
- [x] T012 [P] `be/domain/geo.py`: make T011 pass
- [x] T013 🧪 `be/tests/domain/test_thresholds.py`: a parametrized table of **every edge** for wind/rain/snow from FR-011, at the edge, edge−ε and edge+ε (for example wind 24.99→1, 25→2, 34.99→2, 35→3, 54.99→4, 55→5; rain 0.0999→1, 0.10→2, 0.25→3, 0.50→4, 1.00→4, 1.0001→5; snow 0.5→2, 2.0→4, 3.0→4, 3.0001→5)
- [x] T014 `be/domain/risk/thresholds.py`: the single declarative `THRESHOLDS` table with inclusive/exclusive flags, plus `level_for(factor, value)`. Makes T013 pass
- [x] T015 🧪 `be/tests/domain/test_classifier.py`:
  - load rules: wind 45–54.99 with 30,000 lb → Severe and with 30,001 lb → No Travel; wind 35–44.99 with 40,000 lb → High and with 40,001 lb → Severe; wind ≥ 55 → No Travel at any load
  - load rules never lower the level
  - the worst factor wins, and ties report every factor
  - sustained wind is used, and gusts are ignored (FR-014)
- [x] T016 `be/domain/risk/classifier.py`: `classify(weather, load_lb) -> RiskAssessment` with `factors` and a human `reason` builder. Makes T015 pass
- [x] T017 🧪 [P] `be/tests/domain/test_progress.py` + the shared fixture `be/tests/fixtures/progress_cases.json`: meters_at_time / time_at_meters / point_at_meters, build_schedule with a start offset and with pauses (flat parts), and clamping before the start / after arrival
- [x] T018 [P] `be/domain/progress.py`: make T017 pass
- [x] T019 🧪 [P] `be/tests/domain/test_sampling.py`: `choose_interval` (299.9→10, 300→25, 1000→25, 1000.1→50); checkpoints at 0, every N, and the destination; a route shorter than N gives only origin + destination; ETAs come from the schedule
- [x] T020 [P] `be/domain/sampling.py`: make T019 pass
- [x] T021 🧪 [P] `be/tests/domain/test_scoring.py`: worse-of-two-ends miles (FR-015), Severe/High/No Travel/unknown miles, distance-weighted average risk that excludes unknown miles, eligible = no No Travel miles
- [x] T022 [P] `be/domain/scoring.py`: make T021 pass
- [x] T023 🧪 [P] `be/tests/domain/test_ranking.py`:
  - No Travel routes are never chosen; all blocked → `route_id=None` + advice
  - every tie level: Severe miles → High miles → average risk → travel time
  - the correct `DecidingCriterion` (including `only_eligible`) and its explanation text
- [x] T024 [P] `be/domain/ranking.py`: make T023 pass
- [x] T025 Expose `GET /api/v1/risk-rules` early (controller + serializer generated from `THRESHOLDS`), because the UI legend depends on it. 🧪 test in `be/tests/controllers/test_risk_rules.py`

**Checkpoint**: the entire risk, sampling, progress, scoring and ranking logic is green. The brief's 40 % logic is proven without any API or UI.

---

> **Note (2026-12-07): UI built early from the Claude Design** (`design/README.md`). The frontend of
> US1–US3 (T044–T050, T051–T056, T063–T071) already exists and runs on sample data in the contract
> shape (`frontend/src/api/mock`). Those tasks stay open until they are connected to the real
> backend: then only `frontend/src/api/*` changes (set `VITE_USE_MOCK_API=false`).

## Phase 3 — User Story 1: Plan a trip and get the safest route (P1) 🎯 MVP

**Goal**: `POST /trips` returns 3 evaluated routes + a recommendation, and the UI shows them as a list (the map comes in US2).
**Independent test**: plan a trip through the UI. The list shows 3 routes, their summaries, eligibility and the recommendation with its reason.

### Ports, adapters & persistence
- [x] T026 [US1] `be/services/ports.py`: Protocols `RoutingProvider`, `GeocodingProvider`, `WeatherProvider`, `TripRepository`, `Clock`
- [x] T027 [P] [US1] `be/adapters/http.py` (shared httpx client, timeouts, one retry on 5xx, mapping to `ProviderError`) and `be/adapters/cache.py`
- [x] T028 🧪 [P] [US1] Record fixtures (`be/tests/fixtures/mapbox_directions_*.json`, `mapbox_geocoding_*.json`, `open_meteo_*.json`) and write adapter tests: polyline6 decoding, per-segment annotations → `ProgressProfile`, Open-Meteo multi-location parsing, **unit conversion to mph and in/hr (including snowfall)**, and provider errors → `ProviderError`
- [x] T029 [P] [US1] `be/adapters/mapbox_routing.py`: Directions with alternatives + annotations → `RouteOption` candidates
- [x] T030 [P] [US1] `be/adapters/mapbox_geocoding.py`: US-only autocomplete, cached
- [x] T031 [P] [US1] `be/adapters/open_meteo_weather.py`: batched hourly forecast, the nearest hour to each ETA, `None` beyond the horizon, cached per 0.1° per hour
- [x] T032 [US1] `be/entities/*.py` (all six tables from data-model.md §2 with constraints and indexes) + `be/models.py` re-export + the first migration
- [x] T033 [US1] `be/mappers/trip_mapper.py` + `be/repositories/trip_repository.py` (`DjangoTripRepository`: save/get with the related routes, checkpoints, updates and pauses in one transaction). 🧪 test in `be/tests/repositories/test_trip_repository.py` (round trip domain → db → domain is equal)

### Use case
- [x] T034 🧪 [US1] `be/tests/services/test_route_planner.py` with a fake routing provider: 3 routes are returned as-is; with 1 or 2, the via-point fallback is used; overlapping candidates (≥ 80 %) are dropped; fewer than 3 come with a reason
- [x] T035 [US1] `be/services/route_planner.py`: make T034 pass (parallel candidate requests)
- [x] T036 🧪 [US1] `be/tests/services/test_trip_evaluator.py` with a fake weather provider: weather is requested **at each ETA hour** (never "now"), the beyond-horizon case, the classification → summary → recommendation chain, and the all-blocked advice
- [x] T037 [US1] `be/services/trip_evaluator.py`: make T036 pass (parallel per-route weather calls)
- [x] T038 🧪 [US1] `be/tests/services/test_plan_trip.py`: the full use case with fakes → the trip is saved with status PLANNED and weather update 0
- [x] T039 [US1] `be/services/plan_trip.py` + `be/services/geocode.py`

### API
- [x] T040 [P] [US1] `be/dtos/requests.py` / `responses.py` + `be/mappers/trip_dto_mapper.py` (TripResponse as in contracts/api.md, including checkpoint `reason` and the recommendation `explanation`)
- [x] T041 [US1] `be/controllers/serializers.py` (validation: load 1–80,000, departure ≥ now, lat/lon ranges) + `error_handler.py` (the error shape and status table from contracts/api.md)
- [x] T042 🧪 [US1] `be/tests/controllers/test_trips_api.py`: `POST /trips` returns 201 with the contract shape; 400 on bad input; 422 location/no route; 502 provider down. `GET /trips/{id}`, `GET /geocode`
- [x] T043 [US1] `be/controllers/trip_controller.py`, `geocode_controller.py`, `urls.py`, `be/composition.py` (wire the real adapters + repository)

### Frontend
- [x] T044 [P] [US1] `fe/api/client.ts` (base URL, `ApiError` from the error shape) + `fe/api/types.ts` (contract DTOs) + `trips.ts`, `geocode.ts`, `riskRules.ts`
- [x] T045 [P] [US1] `fe/mappers/tripMapper.ts`: DTO → view model (decoded polylines, formatted miles/times in local time zone, level names/colors from risk-rules). 🧪 `tripMapper.test.ts`
- [x] T046 [US1] `fe/hooks/usePlanTrip.ts`, `useTrip.ts`, `useRiskRules.ts` (TanStack Query) and the trip id saved in `localStorage` (FR-035)
- [x] T047 [P] [US1] `fe/components/`: `Button`, `Card`, `RiskBadge`, `Legend`, `Spinner`, `ErrorBanner`, `EmptyState`
- [x] T048 [US1] `fe/features/trip-form/`: origin/destination autocomplete (debounced), departure date/time (local), load (lb) with field errors (FR-001–FR-004). 🧪 component test for validation
- [x] T049 [US1] `fe/features/route-list/`: 3 route cards with summary, eligibility, "No Travel" badge, the recommended badge + explanation, the all-blocked advice panel, the unknown-miles warning, and a checkpoint table per route (ETA, weather, level, reason). 🧪 component test for the recommendation text and the blocked state
- [x] T050 [US1] `fe/pages/PlannerPage.tsx` + `App.tsx` layout (sidebar: form + list · main: placeholder for the map) with loading and error states (FR-037, FR-038)

**Checkpoint (MVP)**: a real trip planned from the UI shows correct routes, risks and the recommendation. Commit, tag `v0.1-mvp`.
> Status 2026-12-07: every task is done and tested end to end with recorded provider responses. The live run from the UI
> needs `MAPBOX_TOKEN` in `backend/.env` and `VITE_USE_MOCK_API=false` in `frontend/.env`.

---

## Phase 4 — User Story 2: See it all on the map (P1)

**Goal**: routes, risk-colored lines, checkpoints, popups and the selection on a GPU map.
**Independent test**: after planning, all routes are drawn and the recommended one stands out. Clicking a checkpoint shows its details, and selecting a route in the list highlights it.

- [x] T051 [US2] `fe/features/map/MapView.tsx`: react-map-gl/maplibre with the OpenFreeMap style + a `DeckGLOverlay` (interleaved), fit to the trip bounds
- [x] T052 [P] [US2] `fe/features/map/layers/routesLayer.ts`: deck.gl `PathLayer` with per-segment risk colors (built from checkpoints), the recommended route wider and on top, the others dimmed, ineligible routes with a dashed style
- [x] T053 [P] [US2] `fe/features/map/layers/checkpointsLayer.ts`: `ScatterplotLayer` colored by level, pickable, with a highlight on hover
- [x] T054 [P] [US2] `fe/features/map/CheckpointPopup.tsx`: ETA, wind/gust/rain/snow, level badge, reason (FR-021)
- [x] T055 [US2] `fe/state/mapUiStore.ts` (selected route and checkpoint, layer toggles) + list ↔ map selection sync
- [x] T056 [P] [US2] Origin/destination markers + the map `Legend` (from risk-rules)

**Checkpoint**: US1 + US2 together match the brief's "show all routes, checkpoints, risk levels, ETAs and route summaries on a map".
> Built differently from the plan (2026-12-07):
> - All layer builders live in one pure module, `fe/features/map/layers.ts`, instead of a `layers/` folder.
> - The deck.gl canvas is overlaid on the map (`interleaved: false`) rather than interleaved, so routes and dots draw above the basemap labels.
> - Hovering a checkpoint opens its popup, and leaving it falls back to the clicked one. Clicking a dimmed route on the map views it, the same as clicking its card.
> - Dashed lines use `@deck.gl/extensions`' `PathStyleExtension`.

---

## Phase 5 — User Story 3: Heatmap + whole-trip timeline (P1)

**Goal**: a regional heatmap for 48 h after each update, and a whole-trip timeline with the live point, grey/blue/no-forecast parts, a shadow truck and Back to live, all with no network per step.
**Independent test**: drag the timeline from start to end. The heatmap and shadow truck move together, with 0 network requests and no stutter.

### Backend
- [x] T057 🧪 [US3] `be/tests/domain/test_region.py`: the region around the routes (box + margin), the cell size grows until ≤ 200 cells, row-major indexing
- [x] T058 [US3] `be/domain/region.py`: make T057 pass
- [x] T059 🧪 [US3] `be/tests/services/test_heatmap_service.py` with a fake weather provider: 49 frames, `risk` computed with the **domain classifier** for the trip's load, uint8 quantization + 255 = no data, chunking of locations
- [x] T060 [US3] `be/services/heatmap_service.py` + saving the grid per weather update; call it from `plan_trip`
- [x] T061 [US3] `GET /trips/{id}/heatmap?update=` controller + base64 encoding. 🧪 API test for the shape (contracts/api.md HeatmapResponse)
- [x] T062 [US3] Add `forecast_limit {at, mile}` and `schedule.knots` to TripResponse (FR-025h). 🧪 mapper test

### Frontend
- [x] T063 🧪 [P] [US3] `fe/lib/progress.test.ts` using the **same** `progress_cases.json` fixture as T017
- [x] T064 [P] [US3] `fe/lib/progress.ts`: `metersAtTime`, `pointAtMeters` (binary search). Makes T063 pass
- [x] T065 🧪 [P] [US3] `fe/lib/heatmapFrames.test.ts`: base64 → bytes, the mask applied, the color scale per variable, 255 → transparent
- [x] T066 [P] [US3] `fe/lib/heatmapFrames.ts`: pre-render 49 `ImageBitmap`s per variable (OffscreenCanvas when available)
- [x] T067 [US3] `fe/hooks/useHeatmap.ts`: loads every weather update not yet loaded, keeps old ones, and has `frameFor(time)` = the latest update issued ≤ time (FR-023)
- [x] T068 [US3] `fe/state/timelineStore.ts`: `liveTime` (a 1 s ticker), `selectedTime`, `isLive`, `backToLive()`, using a transient subscription API for the map. 🧪 store test
- [x] T069 [US3] `fe/features/map/layers/heatmapLayer.ts`: a `BitmapLayer` whose `image` swaps from the store subscription without a React re-render, plus a variable toggle (risk/wind/rain/snow) (FR-024)
- [x] T070 [US3] `fe/features/map/layers/trucksLayer.ts`: the real truck (FR-025d) + the shadow truck (a different color, semi-transparent, only when `!isLive`) (FR-025c)
- [x] T071 [US3] `fe/features/timeline/Timeline.tsx`:
  - whole-trip range, grey up to the live point, blue up to the forecast limit, hatched "no forecast yet" after it
  - the arrival mark and the "forecast to mile X" label
  - drag anywhere (pointer events + rAF throttle), offset + absolute time label, **Back to live**
  - the "no forecast for this time yet" message (FR-025–FR-025i)
  - 🧪 component test for the colors and Back to live
- [x] T072 [US3] Performance pass (SC-003, SC-003a): Profiler/DevTools check while dragging (0 requests, no long tasks); `React.memo` / selector fixes where needed; record the result in `SDD/04-plan/quickstart.md` §6

**Checkpoint**: the whole brief (US1–US3) is done. Commit, tag `v0.2-brief-complete`.
> Built differently from the plan (2026-12-08):
> - **Region, not corridor (Q16).** The heatmap covers the routes' bounding box plus a margin (35% of
>   the trip's size, 1° to 3°), not a 30-mile band. The map fits that whole region once the heatmap loads.
> - **Cell budget 200, not 400.** Open-Meteo's free tier counts each location as one call (600 a
>   minute, 5,000 an hour). At 400 cells a plan cost ~510 calls and a second plan within a minute got
>   HTTP 429. At 200 a plan costs ~300 calls. Dallas → Denver uses 1.05° cells (195 cells).
> - The heatmap is built **in parallel** with the route evaluation, its cells fetched in chunks of
>   100 locations in parallel. A heatmap failure never fails the plan: the trip is saved without one
>   and `GET …/heatmap` answers 404.
> - Batched cache writes are one database transaction (1.8 s → 0.03 s for ~200 keys on SQLite).
> - T062 (`forecast_limit`, `schedule.knots`) already shipped in Phase 3.
> - Frames are pre-rendered to `<canvas>` elements, not `ImageBitmap`s. The layers live in
>   `features/map/layers.ts` and the frames in `lib/heatmap.ts`.
> - Quantization rounds half up. The `risk` layer comes from exact values, so it never depends on it.

---

## Phase 6 — User Story 4: Start, pause, resume (P2)

**Goal**: saved trips with the Start/Pause/Resume lifecycle, auto-pause, alternatives on resume, Blocked, and the hourly refresh.
**Independent test**: in simulated mode, start → pause → advance 3 h → resume. The ETAs shift, the weather reloads and changed checkpoints are highlighted. Standing still more than 60 min → auto-pause, and moving more than 1 mile → auto-resume.

### Domain
- [x] T073 🧪 [P] [US4] `be/tests/domain/test_lifecycle.py`: every allowed transition in data-model.md, invalid ones raise `InvalidTransition`, and `observed_at` going backwards raises `ClockRegression`
- [x] T074 [P] [US4] `be/domain/lifecycle.py`: make T073 pass
- [x] T075 🧪 [P] [US4] `be/tests/domain/test_stationary.py`: 59 min still → nothing; 61 min within 1 mile → auto-pause starting at the anchor time; > 1 mile away → the anchor moves / auto-resume; GPS jitter under 1 mile doesn't reset the anchor
- [x] T076 [P] [US4] `be/domain/stationary.py`: make T075 pass

### Services & API
- [x] T077 🧪 [US4] `be/tests/services/test_trip_lifecycle.py` with fakes + a fixed clock:
  - start rebuilds the schedule from the actual start
  - pause and resume: the remainder is re-evaluated from the resume time and position, and changed checkpoints are marked
  - High/Severe/No Travel → 3 alternatives from the current position
  - No Travel + no eligible alternative → BLOCKED + advice; check-again
  - select-route; reaching the destination → COMPLETED
- [x] T078 [US4] `be/services/trip_lifecycle.py` (start, pause, resume, check_again, select_route, observe_position): make T077 pass, reusing `route_planner` + `trip_evaluator` + `heatmap_service`
- [x] T079 🧪 [US4] `be/tests/services/test_weather_refresh.py`: does nothing if the last update is < 55 min old; otherwise a new update, the remaining route re-evaluated, the forecast limit moved forward
- [x] T080 [US4] `be/services/weather_refresh.py`: make T079 pass
- [x] T081 [US4] `observed_at` checks per clock mode (±5 min for live, monotonic for simulated) in the service layer (R7)
- [x] T082 🧪 [US4] `be/tests/controllers/test_lifecycle_api.py`: the full simulated flow plan → start → positions → auto-pause → auto-resume → pause → resume → refresh, plus the 409s
- [x] T083 [US4] Controllers + routes for `start`, `positions`, `pause`, `resume`, `check-again`, `select-route`, `refresh` (contracts/api.md)

### Frontend
- [x] T084 [US4] `fe/hooks/useTripCommands.ts`: mutations for every lifecycle command, updating the trip query cache from the response
- [x] T085 [P] [US4] `fe/lib/simulator.ts` (a simulated clock with speed control and a position moved along the route) + 🧪 `simulator.test.ts`
- [x] T086 [US4] `fe/hooks/usePositionFeed.ts`: GPS (`watchPosition`) or the simulator → `POST /positions` every 60 s while Driving/auto-paused; GPS denied → a message, and auto-pause turned off (spec edge case)
- [x] T087 [US4] `fe/hooks/useHourlyRefresh.ts`: every 60 min while Driving, and on page open if the last update is > 60 min old (FR-025j)
- [x] T088 [US4] `fe/features/trip-control/`:
  - Start (choose a route) / Pause / Resume / Check again buttons following the status
  - status banner (Driving, Paused (manual/auto), Blocked + safe-place advice, Completed)
  - alternatives dialog after a resume (keep or switch)
  - simulator panel (clock speed, "+1 h", drag the truck)
- [x] T089 [US4] Highlight changed checkpoints on the map and in the list after any update (FR-025j); pause segments shown on the timeline
- [x] T090 [US4] Restore the active trip on reload (FR-035) and the live/simulated mode selector in the trip form

**Checkpoint**: the full spec is done.

> **Phase 6 notes (2026-12-08):**
> - **Alternatives cover the whole trip.** Each one is routed from the truck's position, then joined
>   onto the road already driven (`splice_profile`), so it is a full origin → destination route. It
>   is ranked on what is left to drive only. Offered routes are stored with `offered = true` until
>   the driver picks one.
> - **One re-evaluation for every case.** Start, resume, check-again and the hourly refresh all go
>   through `services/reevaluation.py`. It keeps passed checkpoints as they were driven, holds the
>   schedule still during the pause, and re-forecasts the rest. Alternatives are only offered after
>   a resume or check-again.
> - **Live clock check.** A live trip's `observed_at` must be within 5 min of the server clock
>   (409 `clock_out_of_sync`). A simulated trip's only has to move forward.
> - **Overlapping commands.** A resume re-forecasts for seconds while the positions keep coming.
>   Trips carry a `revision`, and the repository refuses a stale save (`TripChanged`). The command
>   then reloads the trip and runs again, up to 3 times (409 `trip_changed` after that). On a rerun,
>   a driver command takes the trip's latest time; a stale position report is refused instead. The
>   page also holds positions back while a driver command is in flight. Local SQLite takes the
>   write lock up front (`transaction_mode = IMMEDIATE`) so requests wait instead of failing.
> - **Simulator.** It runs in the browser and is saved in localStorage. The clock runs at 1×,
>   1 min/s or 5 min/s, and "+1 h" jumps ahead. The truck moves at the route's average speed unless
>   it is parked or the trip is on hold, and reports every 5 trip minutes. Live trips report from
>   GPS every 60 s.
> - Checked end to end in the browser: plan → start → park + 1 h → auto-pause → drive on →
>   auto-resume → pause → resume.

---

## Phase 7 — Polish, deployment & deliverables

- [x] T091 [P] Accessibility pass: keyboard-operable timeline (arrow keys = ±1 h), color contrast of risk colors, text labels next to colors
- [x] T092 [P] Responsive layout (sidebar collapses on narrow screens)
- [x] T093 [P] `backend/Dockerfile` (gunicorn + whitenoise), `render.yaml`, Neon `DATABASE_URL`, production CORS/ALLOWED_HOSTS
- [ ] T094 [P] Vercel project for `frontend/` with `VITE_API_BASE_URL`
- [ ] T095 Deploy, then run the quickstart demo script against the hosted URLs and fix what breaks
- [ ] T096 `README.md`: CI + SonarCloud badges (quality gate, coverage, maintainability), overview, architecture diagram (layers), rule interpretations (link to `SDD/03-clarify/clarifications.md`), provider choices, setup, tests, known limits (GPS only while the page is open), and the hosted link
- [ ] T097 Final quality gate: ruff, mypy, lint-imports, pytest, eslint, tsc and vitest all green in CI; **SonarCloud quality gate passed** with 0 open issues on new code and the hotspots reviewed; remove dead code
- [ ] T098 Record the 5–10 min Loom following quickstart.md §5 and add the link to the README

> **Phase 7 notes (2026-12-08):**
> - **T091:** an axe-core audit (WCAG 2.1 AA) of the empty, planned and driving states, at phone and desktop
>   widths, now finds 0 violations. Fixed: the timeline hour labels' contrast (4.23 → 5.07:1), a scrolling
>   checkpoint list that keyboard users could not reach, a landmark named like MapLibre's own "Map", and no
>   visible focus on the (invisible) timeline input. The arrow keys (±1 h) were already there and tested.
> - **T092:** a grid layout. Phones stack everything and fold the route cards behind "Show 3 routes and
>   why", so the map follows the trip controls. From 768 px the sidebar and map sit side by side.
> - **T093:** a two-stage Dockerfile that runs as a non-root user; `start.sh` migrates, creates the cache
>   table, then starts gunicorn (Render's free plan has no pre-deploy step). `manage.py check --deploy` is
>   clean; three checks are silenced with reasons (no CSRF surface; `*.onrender.com` subdomains are not
>   ours). Tested in Docker against Postgres 16 with the real providers: plan, heatmap and start work.
> - **Found while testing T093:** with production logging at INFO, httpx logged provider URLs with the
>   Mapbox token. httpx now logs warnings only, and a filter masks `access_token=` in every log line.
> - **T094 prepared:** `frontend/vercel.json`. The mock API is now opt-in (`VITE_USE_MOCK_API=true`), so a
>   build without that variable calls the real API.

---

## Dependencies & order

```text
Phase 1 Setup ─▶ Phase 2 Domain core ─▶ Phase 3 US1 (MVP) ─▶ Phase 4 US2 ─▶ Phase 5 US3 ─▶ Phase 6 US4 ─▶ Phase 7
                                             │
                                             └─ US2 and US3's frontend lib tasks (T063–T066) can start once T044/T045 are done
```

- Inside a phase: the 🧪 test task → its implementation task → the next pair.
- From T009b on, every push is checked by SonarCloud. Fix new issues in the same phase they appear, not at the end.
- US4 depends on US1 (trips saved) and US3 (timeline, heatmap per update).
- **Suggested commits**: one per finished test+implementation pair, and a tag at each checkpoint.

## Parallel examples

- **Phase 2**: T011/T012 (geo), T017/T018 (progress), T019/T020 (sampling), T021/T022 (scoring) and T023/T024 (ranking) are independent files and can be done in any order after T014/T016.
- **Phase 3**: the adapters T029, T030 and T031 are parallel once T026–T028 exist. The frontend tasks T044–T047 are parallel with the backend use-case tasks.
- **Phase 5**: T063–T066 (frontend pure libs) are parallel with T057–T061 (backend heatmap).

## Totals

100 tasks · Setup 11 · Domain core 16 · US1 25 · US2 6 · US3 16 · US4 18 · Polish 8
