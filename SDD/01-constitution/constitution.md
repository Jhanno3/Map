<!--
SYNC IMPACT REPORT
Version change: 2.0.0 → 2.1.0 (MINOR: SonarCloud quality gate added to the workflow)
Previous: 1.1.0 → 2.0.0 (MAJOR: the stateless/no-database constraint is removed)
Modified principles:
  - I.d — No Travel is a hard block (v1.1.0).
  - VII — the Pause / Resume driving feature is allowed beyond the brief.
Added principles: VIII — Layered Clean Architecture (entity / repository / domain / adapter /
  service / DTO / controller / mapper; frontend api / mappers / hooks / features / components / pages).
Changed constraints: the stateless API is replaced by persisted trips (PostgreSQL); Pause/Resume is added.
Added sections: Core Principles (I–VII), Technology & Domain Constraints, Development Workflow & Quality Gates, Governance
Removed sections: none
Templates requiring updates: spec/plan/tasks templates not yet generated — when created, their
  "Constitution Check" gates MUST reference principles I–VIII below.
Follow-up TODOs (resolve during /specify + /clarify, not here):
  - Exact handling of shared range boundaries in the risk table (see Principle I.b).
  - RESOLVED: sampling interval (10/25/50 mi) is picked automatically from route length
    (exact distance cut-offs to be set in the spec).
  - RESOLVED: No Travel = route ineligible (Principle I.d).
  - RESOLVED: checkpoints are weather-sampling points, not stops. ETAs use the routing API's
    continuous drive time; rest breaks and hours-of-service limits are out of scope.
  - DEFAULT (unchanged by user): range edges are lower-inclusive/upper-exclusive; the brief's
    strict ">" / "≥" for No Travel is kept as written.
  - RESOLVED: "average risk" uses the brief's 5 levels as 1–5
    (Low=1, Moderate=2, High=3, Severe=4, No Travel=5).
-->

# Weather-Aware Truck Routing — Constitution

Source of truth for the product: `fs-assessment-spotter.pdf` (Spotter Full Stack Developer assessment).
Evaluation weights that drive every trade-off in this document:
**40 %** routing, weather, risk & recommendation logic · **40 %** UI, map & heatmap smoothness/performance ·
**15 %** code quality · **5 %** documentation & walkthrough.
Guiding sentence from the brief: *"Prioritize correctness and clarity over extra features."*

## Core Principles

### I. Domain Rules Are Law (NON-NEGOTIABLE)

The risk thresholds, load rules and recommendation order from the brief are encoded **exactly**,
in one place, as pure, framework-free code (no Django, no HTTP, no I/O).

a. **Single source of truth.** Thresholds live in one declarative table (data, not scattered `if`s).
   Both the backend and anything shown in the UI (legends, tooltips) derive from it.
b. **Explicit boundaries.** The brief's ranges share edges (e.g. rain `0.10–0.25` / `0.25–0.50`).
   Every edge MUST have a documented, tested rule (default: lower bound inclusive, upper bound
   exclusive, and "No Travel" uses the brief's strict `>` / `≥` exactly as written). Ambiguity is
   resolved in the spec, never silently in code.
c. **Load rules override the weather level and can only raise it, never lower it:**
   wind ≥ 55 mph → No Travel (any load); 45–54 mph with load > 30,000 lb → No Travel;
   35–44 mph with load > 40,000 lb → Severe.
   A checkpoint's level = the worst of wind, rain, snow, then the load rules.
d. **No Travel is a hard block.** A route with any No Travel checkpoint is *not eligible* to be
   recommended. It is still shown on the map, marked "No Travel" with its blocking segments.
   Only eligible routes are ranked, lexicographically as given: (1) fewest Severe miles,
   (2) fewest High miles, (3) lowest average risk, (4) shortest travel time.
   If **no** route is eligible, the app recommends no route. It tells the driver not to travel
   and to find a safe place to stay (for example, a hotel or truck stop) until the weather improves.
e. **Units are imperial everywhere in the domain** (miles, mph, in/hr, lb, hours). Unit conversion
   from third-party APIs happens at the adapter boundary, once, and is tested.

### II. Test-First for Domain Logic

All logic in the 40 % "routes, weather, risk & recommendation" bucket is written test-first
(Red → Green → Refactor). Required test coverage before a feature is considered done:

- Every threshold edge for wind, rain and snow, plus every load-rule combination.
- Checkpoint sampling along a polyline at 10 / 25 / 50-mile spacing (including start/end handling).
- ETA interpolation at each checkpoint from departure time + route duration profile.
- Recommendation ordering, including ties at every level of the ordering.
- Adapters are tested against recorded fixtures; **no test hits a live third-party API.**

UI work is verified with component tests where logic exists and manual/visual checks for rendering.

### III. Time-Correct Weather

Weather at a checkpoint is the forecast **for the truck's estimated arrival time at that checkpoint**,
not "weather now" and not "weather at departure". Times are handled as timezone-aware UTC internally
and shown in the user's local time. If an ETA is outside the available forecast horizon, the
checkpoint is marked as having unknown weather; it is never silently filled with another hour's data.

### IV. Smooth, Fast Map & Heatmap

The UI counts as much as the logic. Rules:

- The 0–48 h heatmap slider MUST scrub with **no network request per tick**: the forecast grid for the
  trip region is fetched once (per weather update) and the frames are swapped client-side.
- Map layers (routes, checkpoints, heatmap) render on GPU/canvas layers, never as thousands of DOM nodes.
- Target: slider interaction stays visually smooth (~60 fps target, no long main-thread tasks during scrubbing).
- Heavy work (geometry, sampling, risk) happens on the backend; the frontend renders and interacts.
- Loading, empty and error states are always visible. The UI never shows a blank map with no explanation.

### V. Explainable Results

The driver must be able to see *why*. Every checkpoint exposes its ETA, its raw weather values, its
risk level and **which rule produced that level** (wind / rain / snow / load). Every route shows its
summary (distance, duration, Severe miles, High miles, average risk), and the recommended route
states the deciding criterion (for example, "chosen: fewer High miles than Route B").

### VI. Isolated, Replaceable Integrations

Routing, geocoding and weather providers sit behind small adapter interfaces owned by the backend.

- API keys live only on the server (environment variables) and are never shipped to the browser
  (the only exception is a map-tile key that is public by design).
- Responses are cached (weather by rounded lat/lon + hour; geocoding by query) to protect rate
  limits and keep demos fast.
- Provider failures produce clear, typed errors that reach the UI. They never produce a fake "Low risk".
- Swapping a provider must only touch its adapter.

### VII. Simplicity & Scope Discipline

Build what the brief asks for, done well, before anything else. The only feature added beyond the
brief is **Pause / Resume driving** (see Technology & Domain Constraints). No auth, user accounts or
other extra features unless a spec explicitly justifies them. Prefer boring, well-known libraries.
Every added dependency or abstraction must answer "which evaluation criterion does this serve?".

### VIII. Layered Clean Architecture (NON-NEGOTIABLE)

Each layer has one job, and dependencies point **inward only**:
controllers → services → domain, with repositories and adapters behind interfaces.
A layer never skips another layer or reaches outward.

**Backend (Django):**

| Layer | Folder | Responsibility | May NOT |
|---|---|---|---|
| Entity | `entities/` | Django ORM models: **database schema only** (fields, relations, Meta, indexes). | Contain business logic, be returned by a service, or reach a controller. |
| Repository | `repositories/` | The **only** code that queries the ORM. Takes and returns domain objects, mapping them to and from entities. | Contain business rules or call third-party APIs. |
| Domain | `domain/` | Pure Python dataclasses, enums and rules (RiskLevel, Checkpoint, RouteOption, the risk classifier, sampler, ETA calculator, ranker). | Import Django, DRF, `requests` or anything that does I/O. |
| Adapter | `adapters/` | Clients for routing, geocoding and weather. They convert units and payloads into domain objects. | Leak provider-specific shapes past their boundary. |
| Service | `services/` | Use cases (plan trip, pause trip, resume trip, heatmap grid). They orchestrate domain + repositories + adapters through interfaces (`typing.Protocol`). | Know about HTTP, requests/responses or ORM models. |
| DTO | `dtos/` | Typed request/response contracts (dataclasses) between controller and service. | Contain logic beyond simple construction. |
| Controller | `controllers/` | DRF views: validate input (serializer), build the DTO, call one service, return the response DTO. | Contain business logic or touch repositories/ORM directly. |
| Mapper | `mappers/` | Explicit conversions: entity ↔ domain, domain ↔ DTO. | Make decisions. |

Naming note: in this project, **"entity" means the database model only**. Business objects are
called *domain models*.
Wiring (which implementation backs each interface) lives in one composition module. Services get
their dependencies through the constructor, so tests can pass in fakes.

**Frontend (React + TypeScript):**

| Layer | Folder | Responsibility |
|---|---|---|
| API | `api/` | HTTP client and DTO types that mirror the backend contracts. The only place that calls `fetch`/axios. |
| Mapper | `mappers/` | API DTO → view model (formatting, units for display). |
| State/hooks | `hooks/` | Server state (query/cache) and UI state. Components never fetch directly. |
| Features | `features/` | Trip form, route list, map, heatmap, pause control: each composes hooks + components. |
| Components | `components/` | Presentational, props-in / UI-out, with no data fetching. |
| Pages | `pages/` | Composition of features per screen. |

## Technology & Domain Constraints

- **Mandated stack:** Django (REST API via Django REST Framework) backend + React frontend
  (TypeScript, Vite). Specific map, routing, geocoding and weather providers are chosen in the plan,
  with free tiers sufficient for a hosted demo.
- **Required capabilities:** inputs are origin, destination, departure date/time and load weight.
  The app produces **3 route options**, checkpoint sampling at **10 / 25 / 50 miles**, per-checkpoint
  risk, a recommended route, and a map showing all routes, checkpoints, risk levels, ETAs and
  summaries, plus a **0–48 h regional weather heatmap with a slider**.
- **Pause / Resume driving (added requirement):**
  - *Pause triggers:* the driver presses **Pause**, **or** the truck's GPS position stays inside
    the same ~1-mile range for more than 1 hour (auto-pause). The truck's position comes from
    device GPS. A simulated-position mode exists for demos and tests.
  - *On resume:* ETAs for the rest of the **current** route are recalculated from the resume time and
    current position, and weather and risk are reloaded for those ETAs. If the remainder now contains
    High, Severe or No Travel, the app also offers 3 new route options from the current position to the destination.
  - *No Travel on resume:* the same hard block as Principle I.d applies. The route can't continue,
    and the driver is advised to find a safe place to stay until the weather improves.
  - Exact thresholds and auto-resume behaviour are defined in the spec.
- **Persistence:** trips (inputs, chosen route, checkpoints, status and pause history) are stored in a
  relational database (PostgreSQL in hosting) through the Entity + Repository layers (Principle VIII).
  Route planning results are deterministic and can be recomputed. The database stores state, not business rules.
- **Deployable:** the app runs from a clean clone with documented env vars, and deploys to a public host.

## Development Workflow & Quality Gates

- **SDD flow:** constitution → specify → clarify → plan → tasks → implement. Each plan includes a
  *Constitution Check* against principles I–VIII. Any violation is listed with a justification or removed.
- **Code quality (15 %):** typed code (Python type hints + mypy-friendly; TypeScript `strict`),
  formatters/linters enforced (ruff + black/ruff-format; ESLint + Prettier), small functions, and
  names from the domain vocabulary (Checkpoint, RiskLevel, RouteOption, Recommendation).
- **Static analysis (SonarCloud / SonarQube Cloud):** every push and pull request is analysed in CI,
  together with backend and frontend test coverage. The **quality gate MUST pass** before merging to
  `main`: no new bugs or vulnerabilities, security hotspots reviewed, maintainability rating A,
  coverage on new code ≥ 80 %, and duplication on new code ≤ 3 %.
  The domain layer is expected to stay close to 100 % coverage (Principle II).
- **Git:** small, meaningful commits; `main` is always runnable.
- **Definition of done for a feature:** tests green, lint clean, SonarCloud quality gate passed, behaviour visible in the UI,
  and README updated if setup or behaviour changed.
- **Deliverables:** public GitHub repository, hosted application URL, a README (setup, architecture,
  rule interpretations and assumptions, provider choices) and a 5–10 min Loom walkthrough.

## Governance

This constitution supersedes ad-hoc decisions. Any spec, plan or task that conflicts with it MUST
either be changed, or the constitution is amended first.
Amendments: edit this file, update the Sync Impact Report, and bump the version using semver. MAJOR is
for a removed or redefined principle, MINOR for an added principle or section, and PATCH for clarifications.
Every plan and review checks compliance with principles I–VIII. Unjustified complexity is rejected.

**Version**: 2.1.0 | **Ratified**: 2026-12-07 | **Last Amended**: 2026-12-07
