# Quickstart

**Phase**: 04 — Plan · How to run, test and demo the project once it is built.

## Prerequisites
- Python 3.12, Node 20+, Docker (for local PostgreSQL)
- A Mapbox access token (free account) with Directions and Geocoding enabled

## 1. Database
```bash
docker run -d --name truck-pg -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=truck -p 5432:5432 postgres:16
```

## 2. Backend
```bash
cd backend
python -m venv .venv && source .venv/Scripts/activate   # Windows Git Bash
pip install -e ".[dev]"
cp .env.example .env    # set MAPBOX_TOKEN, DATABASE_URL=postgres://postgres:postgres@localhost:5432/truck
                        # tests ignore DATABASE_URL: they use in-memory SQLite, or TEST_DATABASE_URL if set (CI)
python manage.py migrate
python manage.py createcachetable
python manage.py runserver            # http://localhost:8000/api/v1/
```

## 3. Frontend
```bash
cd frontend
npm install
cp .env.example .env    # VITE_API_BASE_URL=http://localhost:8000/api/v1
npm run dev             # http://localhost:5173
```

## 4. Tests & quality
```bash
# backend
pytest                      # domain, services, adapters (fixtures), API
ruff check . && ruff format --check . && mypy . && lint-imports
# frontend
npm run test && npm run lint && npm run typecheck
```

## 5. Demo script (matches the Loom walkthrough)
1. Plan **Chicago, IL → Denver, CO**, departing in 2 hours with a 42,000 lb load.
   Show the 3 routes, the risk-colored lines, a checkpoint popup with its reason, and the recommendation explanation.
2. Turn on the heatmap and drag the timeline: the grey/blue parts, the shadow truck, and the heatmap changing
   with **no network requests** (DevTools Network tab).
3. Plan a long trip (for example **Seattle → Miami**) to show the "no forecast yet" part and the forecast-limit mile.
4. Switch to **simulated mode** → Start → move the truck → Pause → advance the clock 3 h → Resume. Show the
   shifted ETAs, highlighted changed checkpoints, and alternatives if offered.
5. Simulated auto-pause: keep the truck still and advance the clock past 60 min → auto-paused. Move it more
   than 1 mile → auto-resumed.
6. Show a blocked case (a load > 30,000 lb with strong wind, or a recorded fixture scenario) → "find a safe place" advice.

## 6. Verify performance (SC-003)
DevTools → Performance → record while dragging the timeline from start to end. Expect no network
requests and no long tasks (> 50 ms) during the drag.

Recorded 2026-12-08 (T072):
- `MapView.test.tsx` "steps through all 49 hours…": 49 timeline steps → **0 `fetch` calls, 0 React
  re-renders** of the map, exactly one deck.gl `setProps` per step (the map reads the timeline store
  through `subscribe`, Constitution IV).
- Building all layers for one step takes **~0.01 ms** (2,000 steps over the sample trip, 347 heatmap
  cells). Hourly frames are pre-rendered once per update and variable, so a step only swaps the
  `BitmapLayer` image and moves the trucks. deck.gl re-uploads only what changed.
- No `React.memo`/selector fixes were needed.
