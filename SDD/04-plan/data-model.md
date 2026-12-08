# Data Model

**Phase**: 04 — Plan · **Date**: 2026-12-07

There are two separate models (Constitution VIII):

1. **Domain models** (`trips/domain/`): pure Python dataclasses where all the rules live.
2. **Entities** (`trips/entities/`): Django ORM tables, **database schema only**. Only repositories touch them,
   and mappers convert between the two.

---

## 1. Domain models (pure Python)

```text
RiskLevel(IntEnum)        LOW=1 MODERATE=2 HIGH=3 SEVERE=4 NO_TRAVEL=5
RiskFactor(Enum)          WIND | RAIN | SNOW | LOAD
TripStatus(Enum)          PLANNED | DRIVING | PAUSED | BLOCKED | COMPLETED
PauseTrigger(Enum)        MANUAL | AUTO
ClockMode(Enum)           LIVE | SIMULATED
DecidingCriterion(Enum)   ONLY_ELIGIBLE | SEVERE_MILES | HIGH_MILES | AVERAGE_RISK | TRAVEL_TIME

GeoPoint                  lat: float, lon: float
Location                  label: str, point: GeoPoint
WeatherSample             wind_mph, gust_mph, rain_in_hr, snow_in_hr: float, valid_hour: datetime
RiskAssessment            level: RiskLevel, factors: frozenset[RiskFactor],   # the factor(s) that set the level
                          per_factor: dict[RiskFactor, RiskLevel]
ProgressProfile           cum_seconds: tuple[float, ...], cum_meters: tuple[float, ...], line: tuple[GeoPoint, ...]
Schedule                  knots: tuple[(datetime, meters), ...]               # includes flat parts for pauses
Checkpoint                index, mile: float, point: GeoPoint, eta: datetime,
                          weather: WeatherSample | None,                     # None = no forecast yet
                          risk: RiskAssessment | None
RouteSummary              total_miles, travel_seconds, severe_miles, high_miles, no_travel_miles,
                          unknown_miles, average_risk: float | None, eligible: bool
RouteOption               id, label, geometry (polyline6), profile: ProgressProfile, interval_miles: int,
                          checkpoints: tuple[Checkpoint, ...], summary: RouteSummary
Recommendation            route_id | None, criterion: DecidingCriterion | None, blocked: bool, advice: str | None
PauseEvent                started_at, ended_at | None, point: GeoPoint, trigger: PauseTrigger
StationaryAnchor          point: GeoPoint, since: datetime
WeatherUpdate             id, issued_at, horizon_end (= issued_at + 48 h)
HeatmapGrid               bbox, rows, cols, cell_deg, mask (cells with data), frames_start, hours=49,
                          risk/wind/rain/snow: bytes (uint8, hours × cells), scales/offsets
Trip                      id, origin, destination, departure_at, load_lb, clock_mode, status,
                          routes, selected_route_id, recommendation, schedule, pauses, anchor,
                          weather_updates, alternatives_offered: tuple[RouteOption, ...],
                          alternatives_ranking, progress_meters, last_observed_at,
                          changed_checkpoints: tuple["route_id:index", ...], revision: int
```

### Domain functions (all pure and fully unit-tested)

| Module | Function | Spec |
|---|---|---|
| `risk/thresholds.py` | `THRESHOLDS`: the one declarative table (level bounds per factor, with inclusive/exclusive flags) | FR-011 |
| `risk/classifier.py` | `classify(weather, load_lb) -> RiskAssessment` (a Low result has no factors and an empty reason) | FR-011–FR-014 |
| `sampling.py` | `choose_interval(shortest_route_miles) -> 10/25/50` · `sample_checkpoints(profile, interval) -> list[(mile, point)]` | FR-006, FR-007 |
| `progress.py` | `meters_at_time(schedule, t)` · `time_at_meters(schedule, m)` · `point_at_meters(profile, m)` · `build_schedule(profile, start_at, pauses, from_meters)` | FR-008, FR-025c, FR-031 |
| `scoring.py` | `build_segments(checkpoints)` · `summarize(checkpoints, travel_seconds) -> RouteSummary` (worse-of-two-ends rule; when only one end has a forecast the stretch takes that end's level, so a known risk is never dropped; distance-weighted average) | FR-015, FR-016, FR-019 |
| `ranking.py` | `recommend(routes) -> Recommendation` (No Travel block + 4-step order + deciding criterion; a route with no forecast at all sorts after known averages; full ties keep input order) | FR-017, FR-018, FR-020 |
| `stationary.py` | `observe(anchor, point, at) -> (new_anchor, AutoPause | AutoResume | None)` | FR-029, FR-030 |
| `lifecycle.py` | Trip status transitions (allowed moves, and errors for invalid ones) | FR-026–FR-033 |
| `geo.py` | `haversine_miles`, `perpendicular_offset`, `overlap_ratio`, `douglas_peucker` | R1, R5 |
| `region.py` | `build_region(route_lines, max_cells) -> RegionGrid` (bounding box + margin, Q16) | R6 |

### Trip status transitions

```text
PLANNED ──start──▶ DRIVING ──pause / auto-pause──▶ PAUSED ──resume / auto-resume──▶ DRIVING
                      │                              │
                      │                              └─resume finds No Travel and no eligible option─▶ BLOCKED
                      │                                                                       │
                      │                                              check-again finds a way ─┘──▶ DRIVING
                      └──within 1 mile of destination──▶ COMPLETED
```

Invalid transitions (for example pausing a PLANNED trip) raise `InvalidTransition`. The controller maps it to HTTP 409.

---

## 2. Entities (Django ORM, database only)

All ids are UUIDs and all times are `timestamptz` (UTC). The entities contain no methods except `__str__` and `Meta`.

### `TripEntity`  (`trips_trip`)
| Field | Type | Notes |
|---|---|---|
| id | UUID PK | |
| origin_label, destination_label | varchar(255) | |
| origin_lat, origin_lon, destination_lat, destination_lon | double | |
| departure_at | timestamptz | |
| load_lb | integer | 1–80,000 (check constraint) |
| clock_mode | varchar(10) | `live` / `simulated` |
| status | varchar(10) | `planned` / `driving` / `paused` / `blocked` / `completed`, indexed |
| selected_route | FK → RouteOptionEntity, null | |
| recommended_route | FK → RouteOptionEntity, null | |
| recommendation_criterion | varchar(20) | empty = none |
| recommendation_blocked | boolean | |
| recommendation_explanation, recommendation_advice | text | the recommendation text as shown (advice empty unless blocked) |
| route_notice | text | why fewer than 3 routes were found; empty otherwise |
| schedule_knots | jsonb | `[[iso_time, meters], ...]` |
| progress_meters | double | last known distance along the selected route |
| anchor_lat, anchor_lon, anchor_since | double / timestamptz, null | auto-pause anchor |
| last_observed_at | timestamptz, null | keeps time moving only forward |
| changed_checkpoints | jsonb | `["route_id:index", ...]` whose risk level changed in the last update (FR-025j) |
| revision | int | optimistic concurrency: +1 on every save; a save from an older read is refused (`TripChanged`) |
| created_at, updated_at | timestamptz | |

### `RouteOptionEntity`  (`trips_route_option`)
| Field | Type | Notes |
|---|---|---|
| id | UUID PK | |
| trip | FK → TripEntity (cascade) | indexed |
| generation | smallint | 0 = initial plan; n = alternatives offered at the n-th resume |
| offered | boolean | true while an alternative waits for the driver's choice; false once adopted (or for the planned routes) |
| label | varchar(40) | for example "Route A · via I-80" |
| geometry | text | polyline6 |
| position | smallint | order inside its generation |
| profile | jsonb | `{cum_seconds: [], cum_meters: [], line: [[lat, lon], ...]}` (thinned to ≤ 1,500 points) |
| interval_miles | smallint | 10 / 25 / 50 |
| total_miles, travel_seconds | double | |
| severe_miles, high_miles, no_travel_miles, unknown_miles | double | |
| average_risk | double, null | |
| eligible | boolean | |
| rank | smallint, null | 1..n among eligible routes of generation 0 |

### `CheckpointEntity`  (`trips_checkpoint`)
| Field | Type | Notes |
|---|---|---|
| id | bigserial PK | |
| route | FK → RouteOptionEntity (cascade) | indexed (route, index) unique |
| index | integer | |
| mile | double | |
| lat, lon | double | |
| eta | timestamptz | |
| weather_update | FK → WeatherUpdateEntity, null | which update produced the values |
| wind_mph, gust_mph, rain_in_hr, snow_in_hr | double, null | null = no forecast yet |
| valid_hour | timestamptz, null | the forecast hour used |
| wind_level, rain_level, snow_level, load_level, level | smallint, null | 1–5 |
| factors | varchar(40) | for example `wind,load` |
| reason | varchar(200) | the human reason text |

### `WeatherUpdateEntity`  (`trips_weather_update`)
| Field | Type | Notes |
|---|---|---|
| id | UUID PK | |
| trip | FK → TripEntity (cascade) | indexed (trip, issued_at) |
| issued_at | timestamptz | |
| horizon_end | timestamptz | issued_at + 48 h |
| reason | varchar(10) | `plan` / `start` / `resume` / `hourly` / `check` |

### `HeatmapGridEntity`  (`trips_heatmap_grid`)
| Field | Type | Notes |
|---|---|---|
| weather_update | OneToOne → WeatherUpdateEntity (cascade), PK | |
| meta | jsonb | bbox, rows, cols, cell_deg, frames_start, hours, scales/offsets |
| mask | bytea | bitset of the cells with data (all of the region today) |
| risk, wind, rain, snow | bytea | uint8, hours × cells |

### `PauseEventEntity`  (`trips_pause_event`)
| Field | Type | Notes |
|---|---|---|
| id | UUID PK | |
| trip | FK → TripEntity (cascade) | indexed |
| started_at | timestamptz | |
| ended_at | timestamptz, null | null = still paused |
| lat, lon | double | |
| trigger | varchar(6) | `manual` / `auto` |

### Weather cache
This is not an entity. It uses Django's `DatabaseCache` table (`django_cache`) with key
`wx:{lat0.1}:{lon0.1}:{hour_iso}` and a 30-minute TTL.

---

## 3. Mapping rules

- `mappers/trip_mapper.py`: `TripEntity` (+ related rows) ↔ `Trip`. Only repositories call these.
- `mappers/trip_dto_mapper.py`: `Trip` → `TripResponseDTO`. Only services or controllers call these.
- A Django model instance never crosses out of `repositories/`.
