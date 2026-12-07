# Implementation Plan: Weather-Aware Truck Routing

**Phase**: 04 — Plan · **Date**: 2026-12-07
**Inputs**: `SDD/01-constitution/constitution.md` (v2.1.0) · `SDD/02-specify/spec.md` · `SDD/03-clarify/clarifications.md`
**Companion files**: `research.md` (decisions R1–R12) · `data-model.md` · `contracts/api.md` · `quickstart.md`

## Summary

A Django REST backend plans truck trips: 3 routes from Mapbox, checkpoints every 10, 25 or 50 miles,
an Open-Meteo forecast at each checkpoint's ETA, risk from the brief's tables plus the load rules, and a
recommendation that treats No Travel as a hard block. It stores trips in PostgreSQL so they can be
started, paused (manually or automatically), resumed and refreshed every hour. A React + TypeScript
frontend draws routes, checkpoints, a real and a shadow truck, and a corridor weather heatmap on
MapLibre + deck.gl. A whole-trip timeline lets the driver move through time with no network calls.

## Technical Context

| Item | Choice |
|---|---|
| Backend | Python 3.12 · Django 5 · Django REST Framework · psycopg 3 · httpx |
| Frontend | React 19 · TypeScript strict · Vite · TanStack Query · Zustand · react-map-gl (MapLibre) · deck.gl · Tailwind |
| Storage | PostgreSQL 16 (Neon in hosting, Docker locally) · Django DB cache for provider responses |
| Providers | Mapbox Directions + Geocoding (server-side token) · Open-Meteo forecast (no key) · OpenFreeMap tiles (no key) |
| Testing | pytest · pytest-django · respx (recorded fixtures) · Vitest · Testing Library |
| Quality | ruff (lint + format) · mypy + django-stubs · ESLint · Prettier · **SonarCloud** (quality gate + coverage from pytest-cov and Vitest/lcov) |
| Hosting | Render (backend, Docker) · Neon (Postgres) · Vercel (frontend) |
| Performance goals | Plan ≤ 15 s cold / ≤ 3 s cached (SC-002) · timeline frame swap < 100 ms with 0 requests (SC-003) · resume ≤ 10 s (SC-006) |
| Scale | Demo / assessment: one user at a time, trips ≤ ~3,000 mi, ≤ 400 heatmap cells |

## Constitution Check

| Principle | How this plan complies | Status |
|---|---|---|
| I. Domain rules are law | One declarative `THRESHOLDS` table in `domain/risk/thresholds.py`. The edge semantics are in the table itself. `GET /risk-rules` exposes it to the UI. The heatmap risk is computed by the same classifier. Units are converted only in adapters. | ✅ |
| II. Test-first domain | Domain modules are written test-first. Edge tables for every threshold and load rule. Shared JSON fixtures for progress math in Python and TS. Providers are tested only against recorded fixtures. | ✅ |
| III. Time-correct weather | Checkpoint weather = the forecast hour nearest the ETA from the active schedule. UTC everywhere. Beyond the forecast limit → `weather: null` (no forecast yet). | ✅ |
| IV. Smooth map & heatmap | deck.gl GPU layers. 49 frames pre-rendered to `ImageBitmap`. The timeline only swaps layer props, through a store subscription that bypasses React re-renders. No network per tick. | ✅ |
| V. Explainable results | Each checkpoint has `factors` + a `reason` string. The recommendation has a `criterion` + an `explanation`. Changed checkpoints are highlighted after a refresh. | ✅ |
| VI. Isolated integrations | `RoutingProvider`, `GeocodingProvider`, `WeatherProvider` Protocols. Mapbox/Open-Meteo adapters. Token only on the server. DB cache. Typed `ProviderError` → 502. | ✅ |
| VII. Simplicity | No auth, no Celery/Redis, no background workers (hourly refresh is client-triggered and idempotent). The only addition beyond the brief is Pause/Resume, which the user asked for. | ✅ |
| VIII. Layered architecture | The folder layout below matches the constitution's tables exactly. Import rules are enforced by `import-linter` contracts in CI. | ✅ |

**Justified complexity** (VII):
- **Python + TypeScript progress math**: kept in two languages because the shadow truck must move with no network (IV).
  Drift is prevented with shared fixtures.
- **Via-point fallback for the 3rd route**: needed because Mapbox can return fewer than 3 routes (FR-005).

## Project Structure

### SDD documents
```text
SDD/
├── 01-constitution/constitution.md
├── 02-specify/spec.md
├── 03-clarify/clarifications.md
├── 04-plan/{plan.md, research.md, data-model.md, quickstart.md, contracts/api.md}
└── 05-tasks/tasks.md            ← next phase
```

### Source code
```text
.github/workflows/ci.yml           # lint + typecheck + tests (with coverage) → SonarCloud scan + quality gate
sonar-project.properties           # SonarCloud config for the whole repository (backend + frontend)

backend/
├── manage.py
├── pyproject.toml                 # ruff, mypy, pytest, import-linter config
├── Dockerfile
├── config/
│   ├── settings/{base.py, dev.py, prod.py, test.py}
│   ├── urls.py                    # mounts /api/v1/ → trips.controllers.urls
│   └── wsgi.py
└── trips/                         # the single Django app
    ├── apps.py
    ├── models.py                  # only re-exports entities so Django finds them
    ├── migrations/
    ├── entities/                  # ORM models: DATABASE ONLY
    │   ├── trip.py  route_option.py  checkpoint.py
    │   └── weather_update.py  heatmap_grid.py  pause_event.py
    ├── repositories/              # the ONLY code that uses the ORM
    │   └── trip_repository.py     # DjangoTripRepository implements services.ports.TripRepository
    ├── domain/                    # pure Python: no Django, no I/O
    │   ├── models.py              # dataclasses + enums (data-model.md §1)
    │   ├── risk/{thresholds.py, classifier.py}
    │   ├── sampling.py  progress.py  scoring.py  ranking.py
    │   ├── stationary.py  lifecycle.py  corridor.py  geo.py
    │   └── errors.py              # InvalidTransition, ClockRegression, ...
    ├── adapters/                  # third-party clients → domain objects
    │   ├── http.py                # shared httpx client, timeouts, retry
    │   ├── cache.py               # DB-cache wrapper
    │   ├── mapbox_routing.py  mapbox_geocoding.py
    │   └── open_meteo_weather.py
    ├── services/                  # use cases
    │   ├── ports.py               # Protocols: TripRepository, RoutingProvider, GeocodingProvider, WeatherProvider, Clock
    │   ├── route_planner.py       # 3 routes + via-point fallback
    │   ├── trip_evaluator.py      # checkpoints → weather → risk → summary → recommendation
    │   ├── heatmap_service.py     # corridor grid + 49 frames
    │   ├── plan_trip.py           # use case: POST /trips
    │   ├── trip_lifecycle.py      # start / pause / resume / check-again / select-route / positions
    │   ├── weather_refresh.py     # hourly refresh
    │   └── geocode.py
    ├── dtos/                      # frozen dataclasses: requests and responses
    │   ├── requests.py  responses.py
    ├── mappers/
    │   ├── trip_mapper.py         # entity ↔ domain (repositories only)
    │   └── trip_dto_mapper.py     # domain → response DTO
    ├── controllers/               # DRF views: validate → DTO → service → response
    │   ├── serializers.py         # input validation + output rendering only
    │   ├── trip_controller.py  geocode_controller.py  risk_rules_controller.py
    │   ├── error_handler.py       # domain/provider errors → error JSON (contracts/api.md)
    │   └── urls.py
    ├── composition.py             # wiring: which adapter/repository backs which port
    └── tests/
        ├── domain/                # unit, test-first (most tests live here)
        ├── services/              # use cases with in-memory fakes for every port
        ├── adapters/              # respx + recorded fixtures in tests/fixtures/
        ├── controllers/           # API tests (DRF APIClient + test DB)
        └── fixtures/              # provider JSON + shared progress fixtures (also used by frontend)

frontend/
├── package.json  vite.config.ts  tsconfig.json  tailwind.config.ts
└── src/
    ├── api/                       # the ONLY place that calls fetch
    │   ├── client.ts              # base URL, error parsing → ApiError
    │   ├── types.ts               # DTOs mirroring contracts/api.md
    │   └── trips.ts  geocode.ts  riskRules.ts  heatmap.ts
    ├── mappers/                   # DTO → view models (decode polyline, format units/times, decode heatmap bytes)
    ├── hooks/                     # TanStack Query hooks + feature hooks
    │   ├── useTrip.ts  usePlanTrip.ts  useTripCommands.ts  useHeatmap.ts  useRiskRules.ts
    │   ├── usePositionFeed.ts     # GPS or simulator → POST /positions every 60 s
    │   └── useHourlyRefresh.ts
    ├── state/                     # Zustand stores (UI only)
    │   ├── timelineStore.ts       # selectedTime, isLive, liveTime (transient subscription for the map)
    │   └── mapUiStore.ts          # heatmap variable, layer toggles, selected route/checkpoint
    ├── lib/                       # pure TS, unit tested
    │   ├── progress.ts            # metersAtTime / pointAtMeters (same fixtures as Python)
    │   ├── heatmapFrames.ts       # bytes → ImageBitmap[] per variable
    │   └── simulator.ts           # simulated clock + position along the route
    ├── features/
    │   ├── trip-form/             # origin/destination autocomplete, departure, load
    │   ├── route-list/            # summaries, eligibility, recommendation + explanation
    │   ├── map/                   # MapView + deck.gl layers (routes, checkpoints, trucks, heatmap)
    │   ├── timeline/              # grey/blue/no-forecast bar, live point, drag, Back to live, arrival + forecast-limit marks
    │   └── trip-control/          # Start / Pause / Resume / Check again, alternatives dialog, simulator panel
    ├── components/                # presentational: Button, Card, RiskBadge, Legend, Spinner, ErrorBanner...
    ├── pages/
    │   └── PlannerPage.tsx
    └── main.tsx  App.tsx
```

**Structure decision**: a web application with two top-level projects (`backend/`, `frontend/`).
One Django app (`trips`) holds every layer, because there is one bounded context. Splitting it into
several apps would add wiring and no clarity (VII).

### Dependency rules (enforced with `import-linter`)
```text
controllers → services, dtos, mappers(dto)          (never entities, repositories, adapters)
services    → domain, dtos, mappers(dto), ports     (never entities, django.db, httpx)
repositories→ entities, domain, mappers(entity)
adapters    → domain, httpx, cache                  (never entities, services)
domain      → stdlib only
composition → everything (the only place that wires concrete classes)
```

## Key Flows

### Plan a trip (`POST /trips`)
1. Controller validates → `PlanTripRequest` DTO → `PlanTrip.execute()`.
2. `RoutePlanner`: Mapbox with alternatives → if fewer than 3, via-point candidates in parallel → keep up to 3 distinct routes.
3. `choose_interval(shortest)` → `sample_checkpoints` per route → `build_schedule(profile, departure)` → ETAs.
4. `WeatherProvider.hourly(points, hours)`: one batched call per route, in parallel, cached. Pick the hour nearest each ETA. ETAs past the horizon → `None`.
5. `classify` → `summarize` → `recommend`.
6. Save the trip and weather update 0. Build the heatmap grid (`HeatmapService`) and save it.
7. Return TripResponse. The client then GETs `/heatmap` (kept separate so the route list appears first).

### Resume (`POST /trips/{id}/resume`)
1. Load the trip → `lifecycle.resume()` checks the transition → close the pause event.
2. Snap the position to the selected route → `from_meters`. `build_schedule` from `observed_at` for the remainder.
3. New weather update (`resume`) → re-evaluate the remaining checkpoints → mark the changed ones.
4. If the remainder has High, Severe or No Travel → plan 3 new routes from the current position → `alternatives`.
5. If the remainder has No Travel and no alternative is eligible → BLOCKED + advice. Otherwise DRIVING.
6. Save → TripResponse.

### Timeline tick (frontend only)
- The map subscribes to `timelineStore.selectedTime`. On change: `frameIndex = hour(selectedTime − frames_start)` →
  swap the BitmapLayer image. `metersAtTime(schedule)` → `pointAtMeters(line)` → shadow truck position.
- It is drawn with `requestAnimationFrame`, at most once per frame. React components outside the timeline don't re-render.

## Testing Strategy

| Level | What | Tool |
|---|---|---|
| Domain unit | Thresholds (each edge ±ε), load rules, classifier, sampling, progress, scoring, ranking (every tie level), stationary, lifecycle, corridor | pytest (parametrized tables) |
| Service | Use cases with in-memory fakes for the repository and providers, plus a fixed clock | pytest |
| Adapter | Mapbox and Open-Meteo parsing and unit conversion, against recorded JSON | pytest + respx |
| API | Contracts: status codes, error shape, full plan → start → pause → resume flow (simulated clock) | pytest-django + APIClient |
| Frontend unit | `progress.ts` (shared fixtures), `heatmapFrames.ts`, mappers, timeline store | Vitest |
| Frontend component | Trip form validation, route list recommendation text, timeline colors and Back to live | Testing Library |
| Coverage & static analysis | `coverage.xml` (pytest-cov) + `lcov.info` (Vitest), sent to SonarCloud. The quality gate blocks the merge | SonarCloud |
| Manual / perf | Drag the timeline 0 → end with DevTools: 0 requests, no long tasks | Chrome DevTools (documented in quickstart) |

## Risks & Mitigations

| Risk | Mitigation |
|---|---|
| Mapbox returns fewer than 3 routes | Via-point fallback (R1). The UI explains when fewer than 3 are shown. |
| Open-Meteo free usage limits | Cell cap ≤ 400, 0.1° cache keys, idempotent hourly refresh |
| `snowfall` unit ambiguity | Adapter fixture test pins the conversion (R3) |
| Large payloads slow the map | Heatmap uses compact uint8 arrays, profiles are thinned, and the heatmap is fetched separately |
| GPS only while the page is open | Documented. Simulated mode is used for the demo (R8). |

## Phase Outputs

- [x] `research.md`: provider and technique decisions with sources
- [x] `data-model.md`: domain models + entities + transitions
- [x] `contracts/api.md`: endpoints and JSON shapes
- [x] `quickstart.md`: run, test and demo locally
- [ ] `SDD/05-tasks/tasks.md`: next phase
