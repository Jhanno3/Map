# Weather-Aware Truck Routing

[![CI](https://github.com/Jhanno3/Map/actions/workflows/ci.yml/badge.svg)](https://github.com/Jhanno3/Map/actions/workflows/ci.yml)
[![Quality Gate](https://sonarcloud.io/api/project_badges/measure?project=Jhanno3_Map&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=Jhanno3_Map)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=Jhanno3_Map&metric=coverage)](https://sonarcloud.io/summary/new_code?id=Jhanno3_Map)
[![Maintainability](https://sonarcloud.io/api/project_badges/measure?project=Jhanno3_Map&metric=sqale_rating)](https://sonarcloud.io/summary/new_code?id=Jhanno3_Map)

A React + Django web app that helps a truck driver pick the safest route, using the weather the truck will
meet **when it reaches each point**, its load weight and the travel time.

**Live app:** _link added after deployment_ · **Walkthrough video:** _link added after recording_

## What it does

- **Plans 3 routes** between two US places and samples the weather every 10, 25 or 50 miles at the truck's
  ETA for each point (hourly forecasts for 48 h).
- **Rates each checkpoint** Low → No Travel from sustained wind, rain and snow, with the load-weight rules for
  wind. Each segment takes the worse of its two ends, so every mile has a level.
- **Recommends one route** by fewest Severe miles, then High miles, then average risk, then travel time. A
  route with any No Travel mile is never recommended; if all are blocked, the driver is told to find a safe
  place.
- **Shows it on a map**: routes colored by risk, checkpoint popups with the reason, and a heatmap of risk,
  wind, rain or snow over the whole region.
- **Whole-trip timeline**: grey for time gone, blue while a forecast exists, hatched after it. Dragging
  moves a "shadow truck" to where the truck will be at that time and the heatmap follows, with no network
  requests.
- **On the road** (extra feature): Start, Pause and Resume, auto-pause after an hour within 1 mile, an
  hourly weather refresh, re-evaluation on resume with 3 alternatives when High risk or worse lies ahead, and
  a Blocked state with **Check again**. A simulated mode (clock speed, +1 h, park or drag the truck) makes
  all of this demonstrable without driving.

## How the brief's rules were interpreted

The brief leaves some cases open. Every decision is recorded in
[`SDD/03-clarify/clarifications.md`](SDD/03-clarify/clarifications.md); the main ones:

| Question | Decision |
|---|---|
| Shared range edges (rain 0.25 is in two rows) | A range includes its lower number, excludes the upper. The brief's `>` for No Travel is kept exactly. |
| Sampling interval | Automatic from trip length: < 300 mi → 10, up to 1,000 mi → 25, above → 50. |
| No Travel miles in the ranking | Hard block: never recommended. All blocked → "find a safe place" advice. |
| "Average risk" scale | Low = 1 … No Travel = 5, weighted by distance. |
| Wind speed or gusts | Sustained speed decides; gusts are shown for information. |
| Trips longer than the 48 h forecast | The remaining miles are "no forecast yet": unknown, never shown as Low. |
| Checkpoints | Weather-sampling points, not stops. ETAs use continuous driving time. |

## Architecture

```mermaid
flowchart LR
  subgraph Browser["Frontend · React 19 + TypeScript"]
    pages[pages] --> features[features] --> hooks[hooks] --> api[api]
    hooks --> state[state · Zustand]
    features --> lib[lib · pure math]
    hooks --> mappers[mappers]
  end
  subgraph Server["Backend · Django 5 + DRF"]
    controllers[controllers] --> services[services]
    services --> domain[domain · pure rules]
    services -. ports .-> adapters[adapters]
    services -. ports .-> repositories[repositories]
    repositories --> entities[entities · ORM]
    controllers --> dtos[dtos]
  end
  api -- JSON /api/v1 --> controllers
  adapters --> Mapbox[(Mapbox<br/>routing + geocoding)]
  adapters --> OpenMeteo[(Open-Meteo<br/>forecasts)]
  entities --> Postgres[(Postgres · Neon)]
```

- **Layers point inward.** The domain is plain Python with no Django or I/O, so every rule is unit-tested
  on its own. Services depend on ports (protocols), never on the ORM or HTTP clients. Seven
  [import-linter](backend/pyproject.toml) contracts enforce this in CI.
- **The server computes, the browser draws.** Risk, ETAs and the heatmap grid are calculated once per
  weather update. The browser keeps every hour's frames, so dragging the timeline costs no requests.
- **Overlapping commands are safe.** Each trip has a revision number: a save made from an older read is
  refused, and the command is run again on the current state.

## Providers

| Need | Provider | Why |
|---|---|---|
| Routes | Mapbox Directions | Real road geometry with alternatives; a via-point fallback finds a 3rd route when needed. |
| Place search | Mapbox Geocoding | Autocomplete limited to the US. |
| Weather | Open-Meteo | Free hourly wind, gusts, rain and snow for 48 h, many points per request. |
| Map tiles | OpenFreeMap + MapLibre, deck.gl layers | No key in the browser: the Mapbox token stays on the server. |

The app never invents data: if a provider fails, the request fails with a clear error. Provider answers
are cached in the database to stay within free limits.

## Run it locally

Requirements: Python 3.12, Node 24, Docker (for Postgres) and a Mapbox token.

```bash
# Database
docker compose up -d db

# Backend  →  http://localhost:8000/api/v1/health
cd backend
python -m venv .venv
.venv/Scripts/activate            # Windows (macOS/Linux: source .venv/bin/activate)
pip install -e ".[dev]"
cp .env.example .env              # then set MAPBOX_TOKEN
python manage.py migrate
python manage.py createcachetable
python manage.py runserver

# Frontend  →  http://localhost:5173
cd frontend
npm install
cp .env.example .env
npm run dev
```

Set `VITE_USE_MOCK_API=true` in `frontend/.env` to run the UI on sample data, without the backend.

## Tests and checks

```bash
# backend/
ruff check . && ruff format --check . && mypy . && lint-imports && pytest --cov
# frontend/
npm run lint && npm run typecheck && npm run test
```

CI runs all of them, then SonarCloud with both coverage reports. Its quality gate must pass before merging.

## Deployment

| Part | Where | Config |
|---|---|---|
| API | Render (Docker, gunicorn) | [`render.yaml`](render.yaml), [`backend/Dockerfile`](backend/Dockerfile) |
| Database | Neon Postgres | `DATABASE_URL` with `?sslmode=require` |
| Frontend | Vercel (static Vite build) | [`frontend/vercel.json`](frontend/vercel.json), `VITE_API_BASE_URL` |

API environment: `DJANGO_SECRET_KEY` (generated by Render), `DATABASE_URL`, `MAPBOX_TOKEN` and
`CORS_ALLOWED_ORIGINS` (the Vercel URL). The container migrates the database on start.

## Known limits

- **GPS only works while the page is open.** It is a web app: auto-pause needs the page running on the
  driver's device. Simulated mode shows the same behaviour.
- **Forecasts reach 48 hours.** Later miles are "no forecast yet" until the hourly refresh moves the limit
  forward.
- **No driving-hour rules.** ETAs assume continuous driving; rest breaks and hours-of-service limits are
  out of scope.
- **US only**, and no sign-in: anyone who knows a trip's id can open and drive it.
- **Free hosting sleeps.** The first request after a quiet period can take about a minute.

## How it was built

Spec-Driven Development: [`SDD/`](SDD/) holds the constitution, the spec, the clarifications, the plan
(research, data model, API contract) and the task list, phase by phase.
