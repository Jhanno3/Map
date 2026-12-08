# API Contracts (REST, JSON)

**Base**: `/api/v1` · **Times**: ISO-8601 UTC (`2026-12-07T15:00:00Z`) · **Units**: imperial · **Ids**: UUID

Every error uses the same shape:

```json
{ "error": { "code": "provider_unavailable", "message": "Weather provider did not respond.", "details": { "provider": "weather" } } }
```

| HTTP | `code` | When |
|---|---|---|
| 400 | `validation_error` | invalid input (`details` = field → messages) |
| 404 | `not_found` | unknown trip, or a `route_id` that is not one of the trip's routes / offered alternatives |
| 409 | `invalid_transition` | for example pausing a trip that isn't driving |
| 409 | `clock_regression` | `observed_at` is earlier than the last observed time |
| 409 | `clock_out_of_sync` | a live trip's `observed_at` is more than 5 min from the server clock |
| 409 | `trip_changed` | the trip kept changing while the command ran (after 3 tries); send it again |
| 422 | `location_not_found` / `no_route` | geocoding / routing found nothing |
| 502 | `provider_unavailable` | routing, geocoding or weather failed (never replaced with fake data) |

---

## Reference data

### `GET /geocode?q=<text>`
Autocomplete for origin and destination (US only).
```json
{ "results": [ { "label": "Chicago, Illinois, United States", "lat": 41.8781, "lon": -87.6298 } ] }
```

### `GET /risk-rules`
Generated from the domain threshold table. The UI uses it for legends and colors.
```json
{
  "levels": [
    { "level": 1, "name": "Low",       "color": "#3FA672" },
    { "level": 2, "name": "Moderate",  "color": "#E3B505" },
    { "level": 3, "name": "High",      "color": "#F07B22" },
    { "level": 4, "name": "Severe",    "color": "#D93A3A" },
    { "level": 5, "name": "No Travel", "color": "#A46BE8" }
  ],
  "thresholds": {
    "wind_mph":   [ { "level": 1, "max_exclusive": 25 }, { "level": 2, "min": 25, "max_exclusive": 35 }, "...", { "level": 5, "min": 55 } ],
    "rain_in_hr": [ "...", { "level": 4, "min": 0.5, "max_inclusive": 1.0 }, { "level": 5, "min_exclusive": 1.0 } ],
    "snow_in_hr": [ "...", { "level": 4, "min": 2.0, "max_inclusive": 3.0 }, { "level": 5, "min_exclusive": 3.0 } ]
  },
  "load_rules": [
    { "wind_min": 45, "wind_max_exclusive": 55, "load_gt_lb": 30000, "level": 5 },
    { "wind_min": 35, "wind_max_exclusive": 45, "load_gt_lb": 40000, "level": 4 }
  ]
}
```
Each band uses any of `min` (≥), `min_exclusive` (>), `max_exclusive` (<) and `max_inclusive` (≤); a missing bound is open.
This expresses FR-011 exactly: rain 1.00 and snow 3.0 are Severe, and only values above them are No Travel.
The full tables are in `frontend/src/api/mock/riskRules.ts` until the backend generates them.

---

## Trips

### `POST /trips`: plan a trip (US1)
Request:
```json
{
  "origin":      { "label": "Chicago, IL", "lat": 41.8781, "lon": -87.6298 },
  "destination": { "label": "Denver, CO",  "lat": 39.7392, "lon": -104.9903 },
  "departure_at": "2026-12-08T13:00:00Z",
  "load_lb": 42000,
  "clock_mode": "live"
}
```
Response `201`: a **TripResponse** (below).

### `GET /trips/{id}` → `200` TripResponse
### `GET /trips/{id}/heatmap?update={weather_update_id}` → `200` HeatmapResponse
Without `update`, it returns the latest update. The client asks for each update id it hasn't loaded yet.

### Lifecycle commands (US4)
Every command body includes `observed_at` and, where it matters, `position`. Every command returns `200` TripResponse.

| Endpoint | Body | Effect |
|---|---|---|
| `POST /trips/{id}/start` | `{ "route_id", "observed_at", "position" }` | PLANNED → DRIVING. Rebuilds the schedule from `observed_at`, new weather update (`start`). |
| `POST /trips/{id}/positions` | `{ "observed_at", "position": {lat, lon} }` | Updates progress. May auto-pause, auto-resume or complete. The response includes `"events": ["auto_paused"]` when something happened. |
| `POST /trips/{id}/pause` | `{ "observed_at", "position" }` | DRIVING → PAUSED (manual). |
| `POST /trips/{id}/resume` | `{ "observed_at", "position" }` | PAUSED → DRIVING or BLOCKED. Recalculates the remaining route. May fill `alternatives`. |
| `POST /trips/{id}/check-again` | `{ "observed_at", "position" }` | BLOCKED → DRIVING or BLOCKED (same calculation as resume). |
| `POST /trips/{id}/select-route` | `{ "route_id", "observed_at" }` | Switches to an offered alternative (after a resume). |
| `POST /trips/{id}/refresh` | `{ "observed_at" }` | Hourly weather update. Does nothing if the latest update is < 55 min old. |

---

## Shapes

### TripResponse
```json
{
  "id": "uuid",
  "status": "planned",
  "clock_mode": "live",
  "origin": { "label": "...", "lat": 0, "lon": 0 },
  "destination": { "label": "...", "lat": 0, "lon": 0 },
  "departure_at": "...",
  "load_lb": 42000,
  "interval_miles": 25,
  "selected_route_id": null,
  "progress_miles": 0,
  "truck_position": { "lat": 0, "lon": 0 },
  "routes": [ RouteOption, RouteOption, RouteOption ],
  "alternatives": [],                         // RouteOption[] offered at the latest resume (FR-032)
  "recommendation": {
    "route_id": "uuid | null",
    "criterion": "high_miles",                // only_eligible | severe_miles | high_miles | average_risk | travel_time | null
    "explanation": "Route B has 0 High miles vs 40 on Route A.",
    "blocked": false,
    "advice": null                            // text when blocked (FR-020 / FR-033)
  },
  "schedule": { "knots": [ ["2026-12-08T13:00:00Z", 0], ["...", 1609.3] ] },   // time → meters along the selected/recommended route
  "pauses": [ { "started_at": "...", "ended_at": null, "lat": 0, "lon": 0, "trigger": "auto" } ],
  "weather_updates": [ { "id": "uuid", "issued_at": "...", "horizon_end": "...", "reason": "plan" } ],
  "forecast_limit": { "at": "...", "mile": 1240.5 },     // FR-025h
  "changed_checkpoints": [ "route_id:index" ],           // risk changed in the last update (FR-025j)
  "events": [],
  "route_notice": null                      // why fewer than 3 routes were found (spec edge case), else null
}
```

### RouteOption
```json
{
  "id": "uuid",
  "label": "Route A · via I-80",
  "generation": 0,
  "geometry": "polyline6 string",
  "profile": { "cum_seconds": [ ], "cum_meters": [ ] },
  "summary": {
    "total_miles": 1003.2, "travel_seconds": 52800,
    "severe_miles": 0, "high_miles": 40, "no_travel_miles": 0, "unknown_miles": 0,
    "average_risk": 1.42, "eligible": true,
    "rank": 1                                 // 1..n among eligible routes; null when not eligible
  },
  "segments": [                               // stretches between consecutive checkpoints (FR-015: worse of the two ends)
    { "from_mile": 50.0, "to_mile": 75.0, "level": 4 }
  ],
  "checkpoints": [
    {
      "index": 3, "mile": 75.0, "lat": 0, "lon": 0, "eta": "...",
      "weather": { "wind_mph": 38, "gust_mph": 52, "rain_in_hr": 0.02, "snow_in_hr": 0 },   // null = no forecast yet
      "levels": { "wind": 3, "rain": 1, "snow": 1 },
      "level": 4,
      "factors": [ "wind", "load" ],
      "reason": "Wind 38 mph with load 42,000 lb > 40,000 lb → Severe"
    }
  ]
}
```

### HeatmapResponse
```json
{
  "weather_update_id": "uuid",
  "frames_start": "2026-12-08T13:00:00Z",
  "hours": 49,
  "grid": { "west": -105.2, "south": 38.9, "east": -87.0, "north": 42.6, "rows": 16, "cols": 72, "cell_deg": 0.25 },
  "mask": "base64 bitset (rows*cols bits)",
  "layers": {
    "risk": { "data": "base64 uint8[hours*cells]", "scale": 1,    "offset": 0 },
    "wind": { "data": "...",                         "scale": 0.5,  "offset": 0 },
    "rain": { "data": "...",                         "scale": 0.01, "offset": 0 },
    "snow": { "data": "...",                         "scale": 0.02, "offset": 0 }
  }
}
```
`cells` = number of cells inside the mask, in row-major order (row 0 = south). The mask bit for cell `k = row * cols + col`
is bit `k & 7` (least significant first) of byte `k >> 3`. `value = byte * scale + offset`. A byte of `255` means "no data".
