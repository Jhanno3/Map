# Feature Specification: Weather-Aware Truck Routing

**Feature Branch**: `001-weather-aware-routing`
**Created**: 2026-12-07
**Status**: Clarified (see `SDD/03-clarify/clarifications.md`)
**Input**: Spotter assessment brief (`fs-assessment-spotter.pdf`) + decisions recorded in the constitution v2.0.0.

---

## User Scenarios & Testing *(mandatory)*

### User Story 1 — Plan a trip and get the safest route (Priority: P1)

A truck driver enters origin, destination, departure date/time and load weight. The app returns
3 route options. Each one is checked for weather at the time the truck will actually reach each
point. The app then recommends the best route.

**Why this priority**: This is the core of the brief and 40 % of the grade. Without it nothing else matters.

**Independent Test**: Submit a trip, then check that 3 routes come back, each with checkpoints, ETAs, risk
levels and a summary, and that exactly one route is recommended (or none, if all are blocked) with a stated reason.

**Acceptance Scenarios**:

1. **Given** a valid origin, destination, departure time and load, **When** the driver submits,
   **Then** 3 distinct route options are shown, each with distance, travel time, Severe miles, High miles,
   average risk and an eligibility status.
2. **Given** the routes are calculated, **When** results are shown, **Then** every checkpoint shows its
   mile marker, ETA, weather values (wind, rain, snow), risk level and the rule that caused that level.
3. **Given** two or more eligible routes, **When** the recommendation is made, **Then** it follows the
   order: fewest Severe miles → fewest High miles → lowest average risk → shortest travel time, and the UI
   states which criterion decided it.
4. **Given** a route with at least one No Travel checkpoint, **When** results are shown, **Then** that
   route is marked "No Travel", its blocked stretch is highlighted, and it is never recommended.
5. **Given** all 3 routes contain No Travel, **When** results are shown, **Then** no route is recommended,
   and the driver is told not to travel and to find a safe place to stay (for example, a hotel or truck stop) until the weather improves.

---

### User Story 2 — See it all on a map (Priority: P1)

The driver sees all routes, checkpoints, risk levels, ETAs and summaries on an interactive map.

**Why this priority**: The UI and map make up the other 40 % of the grade. Results are useless if the driver can't read them.

**Independent Test**: After planning, all 3 routes are drawn and can be told apart. The recommended route
stands out. Clicking a checkpoint shows its details, and selecting a route highlights it and shows its summary.

**Acceptance Scenarios**:

1. **Given** planned results, **When** the map loads, **Then** all 3 routes are drawn, the recommended one is
   visually emphasized, and the map zooms to fit the whole trip.
2. **Given** a route on the map, **When** the driver views it, **Then** its line is colored by risk level
   along its length, using one fixed color per level with a legend.
3. **Given** a checkpoint marker, **When** the driver hovers or taps it, **Then** a popup shows its ETA,
   weather values, risk level and the reason for it.
4. **Given** the route list, **When** the driver selects a route, **Then** the map highlights it and its summary is shown.

---

### User Story 3 — Weather heatmap with a 0–48 h slider (Priority: P1)

The driver sees a weather heatmap over the region of the trip and moves a slider from hour 0 to hour 48
to see how conditions change.

**Why this priority**: The brief requires it, and it is the main test of "smoothness and performance".

**Independent Test**: Move the slider from 0 to 48 quickly. The heatmap updates on every step with no
loading spinner, no network call and no visible stutter.

**Acceptance Scenarios**:

1. **Given** a planned trip, **When** the heatmap is turned on, **Then** a heatmap covers the whole region
   of the trip (the states its routes cross, around all 3 routes) for the selected hour (Q16).
2. **Given** the slider, **When** the driver drags it, **Then** the heatmap updates continuously and
   immediately, with no new data request per step.
3. **Given** a slider position, **When** it changes, **Then** the label shows both the offset (for example "+14 h") and
   the absolute date/time.
4. **Given** the heatmap, **When** it is shown, **Then** by default it represents the combined risk level
   for the trip's load weight, and the driver can switch it to show wind, rain or snow alone.

#### The trip timeline (the slider is a timeline)

The slider is a **timeline of the whole trip**. Hour 0 is the departure time, and the end is the expected
arrival, so the timeline is as long as the trip. It has a **live point** (the current time) that moves
forward by itself while the truck drives.

Weather is only known for **48 hours after the last weather update**. This is the brief's 0–48 h forecast window.

- The part of the timeline **before** the live point (time already gone) is **grey**.
- The part **after** the live point, up to the end of the forecast (last update + 48 h), is **blue**. The
  timeline shows how far that reaches on the route (for example "forecast to mile 1,240").
- If the trip lasts longer than the forecast, the part **after** the forecast limit is shown as
  **no forecast yet** (neutral/hatched). It turns blue as new weather updates extend the forecast.
- The **real truck** marker shows where the truck is now.
- The driver can drag the timeline **anywhere**, into the grey past or the blue future. While dragging, a
  **shadow truck** (a different color, semi-transparent) moves along the route to where the truck is or was
  expected to be at that time. The heatmap shows that hour. The real truck marker doesn't move.
- A **Back to live** control snaps the timeline (and the heatmap) back to the live point. The shadow truck then disappears.

5. **Given** a trip that is *Driving*, **When** time passes, **Then** the live point moves forward, the grey
   part grows, and the real truck marker follows the truck's position.
6. **Given** any trip, **When** the driver drags the timeline to a time, **Then** a shadow truck appears in a
   different color at the expected position for that time, and the heatmap shows that hour.
7. **Given** the driver dragged into the grey (past) part, **When** viewing, **Then** the shadow truck shows where
   the truck was expected to be at that time, and the heatmap shows that hour's forecast.
8. **Given** the timeline was moved away from live, **When** the driver presses **Back to live**, **Then** the timeline
   returns to the live point, the heatmap shows the current hour, and the shadow truck is hidden.
9. **Given** a trip that is *Planned* (not started) or *Paused*, **When** time passes, **Then** the live point
   keeps showing the current time, but the real truck marker stays where the truck is (at the origin, or at the pause point).
10. **Given** a trip of any length, **When** the timeline is shown, **Then** it runs from departure to expected
    arrival, and the arrival time is marked at its end.
11. **Given** a trip longer than the forecast, **When** the timeline is shown, **Then** the blue part ends at
    last update + 48 h. The mile reached at that time is labelled, and the rest is shown as "no forecast yet".
12. **Given** the driver drags into the "no forecast yet" part, **When** viewing, **Then** the shadow truck still
    moves along the route, but the heatmap is hidden with the message "no forecast for this time yet".
13. **Given** a new weather update (start, resume or the periodic refresh), **When** it finishes, **Then** the
    forecast limit moves forward to the new update + 48 h, and the blue part grows to match.

---

### User Story 4 — Start, pause and resume a trip (Priority: P2)

Once on the road, the driver can pause driving (rest or waiting out weather). When the trip resumes,
the app reloads the weather for the rest of the route, using the new ETAs.

**Why this priority**: The user added this requirement. It is valuable, but the brief's core (stories 1–3) comes first.

**Independent Test**: Start a trip in simulated-position mode. Pause it manually, advance time,
resume, and check that the ETAs have shifted and the weather and risk were reloaded. Repeat with auto-pause.

**Acceptance Scenarios**:

1. **Given** a planned trip, **When** the driver chooses a route and presses **Start trip**, **Then** the trip
   becomes *Driving*, is saved, and ETAs are recalculated from the actual start time.
2. **Given** a driving trip, **When** the driver presses **Pause**, **Then** the trip becomes *Paused*, and the
   pause time and position are recorded.
3. **Given** a driving trip, **When** the truck's position stays within 1 mile of the same point for more than
   60 minutes, **Then** the trip is automatically paused, starting from when the truck first stopped there.
4. **Given** a manually paused trip, **When** the driver presses **Resume**, **Then** ETAs for the remaining
   route are recalculated from the resume time and current position, and weather and risk are reloaded for those ETAs.
5. **Given** an auto-paused trip, **When** the truck moves more than 1 mile from the pause point (or the
   driver presses Resume), **Then** the same recalculation as scenario 4 happens.
6. **Given** a resume, **When** the remaining route now contains High, Severe or No Travel, **Then** the app
   also offers 3 new route options from the current position to the destination, ranked and recommended
   with the same rules, and the driver may keep the current route or switch.
7. **Given** a resume, **When** the remaining current route contains No Travel and no new option is eligible,
   **Then** the trip cannot continue. The driver is told to find a safe place to stay, and a
   **Check again** action repeats the recalculation later.
8. **Given** a saved active trip, **When** the driver reloads the app on the same device, **Then** the trip
   is restored with its current status.

---

### Edge Cases

- **Origin/destination not found or ambiguous** → show suggestions or a clear "location not found" message; nothing is calculated.
- **Origin equals destination, or the route is shorter than one sampling interval** → still produce a checkpoint at
  origin and destination; risk is calculated from those.
- **Fewer than 3 distinct routes exist** (for example, a short trip with only one sensible road) → show the ones found and
  state why there are fewer than 3.
- **A checkpoint ETA beyond the forecast limit (last weather update + 48 h)** → the checkpoint shows
  "no forecast yet". Its miles are reported separately as *unknown miles* and never shown as Low. They get
  real weather when a later update covers them. See FR-019 and FR-025j.
- **A weather or routing provider is down or rate-limited** → show a clear error for that part. A route is never
  shown with invented weather.
- **Departure time in the past** → rejected with a message (except when starting or resuming a trip, which always uses the current time).
- **GPS unavailable or permission denied** → manual Pause/Resume still works, auto-pause is disabled, and the
  driver is told why. Resume then uses the last known position.
- **Driver goes off the selected route** → position is snapped to the nearest point on the route for the
  remaining-route calculation. Re-routing because of a deviation is out of scope.
- **Trip completed** (within 1 mile of destination) → trip becomes *Completed*; pause and auto-pause stop.

---

## Requirements *(mandatory)*

### Functional Requirements — Trip input

- **FR-001**: The driver MUST be able to enter origin and destination as free text with address suggestions.
- **FR-002**: The driver MUST enter a departure date/time (local time zone shown). It MUST be "now" or later.
- **FR-003**: The driver MUST enter a load weight in pounds, an integer from 1 to 80,000 lb.
- **FR-004**: Invalid input MUST be rejected with a message next to the field. No calculation runs on invalid input.

### Functional Requirements — Routes & checkpoints

- **FR-005**: The system MUST generate 3 distinct route options between origin and destination (see the edge case for fewer).
- **FR-006**: The checkpoint sampling interval MUST be chosen automatically from trip length, using the
  **shortest** route's distance, and applied to all 3 routes so they can be compared fairly:
  - shorter than 300 miles → every **10 miles**
  - 300 to 1,000 miles → every **25 miles**
  - longer than 1,000 miles → every **50 miles**
- **FR-007**: Each route MUST have a checkpoint at the origin (mile 0), at every interval along the route, and
  at the destination.
- **FR-008**: Each checkpoint's ETA MUST be the departure time plus the routing provider's estimated driving
  time to that point along the route (continuous driving; no rest breaks are added).
- **FR-009**: Checkpoints are weather-sampling points, **not stops**.

### Functional Requirements — Weather & risk

- **FR-010**: Weather for a checkpoint MUST be the forecast for that location at the checkpoint's ETA
  (the forecast hour nearest the ETA). Current weather MUST NOT be used.
- **FR-011**: Each checkpoint MUST be classified for wind, rain and snow separately using these thresholds
  (a range includes its lower number and excludes its upper number; the "No Travel" bounds are exactly as in the brief):

  | Level (score) | Wind (mph) | Rain (in/hr) | Snow (in/hr) |
  |---|---|---|---|
  | Low (1) | < 25 | < 0.10 | < 0.5 |
  | Moderate (2) | 25 – < 35 | 0.10 – < 0.25 | 0.5 – < 1.0 |
  | High (3) | 35 – < 45 | 0.25 – < 0.50 | 1.0 – < 2.0 |
  | Severe (4) | 45 – < 55 | 0.50 – ≤ 1.00 | 2.0 – ≤ 3.0 |
  | No Travel (5) | ≥ 55 | > 1.00 | > 3.0 |

- **FR-012**: The load rules MUST then be applied; they can only raise the level, never lower it:
  - wind ≥ 55 mph → No Travel for any load (already covered by the table)
  - wind 45 – < 55 mph **and** load > 30,000 lb → No Travel
  - wind 35 – < 45 mph **and** load > 40,000 lb → Severe
- **FR-013**: A checkpoint's final level MUST be the worst of: wind level, rain level, snow level, and load-rule result.
  The checkpoint MUST record which factor(s) produced the final level.
- **FR-014**: The wind value used for classification (FR-011 and FR-012) MUST be the **sustained wind speed**.
  Wind gusts MUST be shown for information only and never change the risk level.

### Functional Requirements — Route scoring & recommendation

- **FR-015**: The miles between two consecutive checkpoints MUST be counted at the **worse** of the two
  checkpoints' levels (a cautious choice: a stretch is never reported safer than either end).
- **FR-016**: Each route MUST report: total miles, total travel time, Severe miles, High miles, No Travel miles,
  unknown miles, and average risk (the distance-weighted mean of level scores 1–5 over miles with known weather).
- **FR-017**: A route with **any** No Travel miles MUST be *ineligible*. It is shown but never recommended.
- **FR-018**: Among eligible routes, the recommended route MUST be the first after sorting by:
  (1) fewest Severe miles, (2) fewest High miles, (3) lowest average risk, (4) shortest travel time.
  The UI MUST state the deciding criterion.
- **FR-019**: Unknown miles MUST NOT count as risk in the ranking, but a route with unknown miles MUST show a
  warning stating how many miles lack forecast data.
- **FR-020**: If no route is eligible, the system MUST recommend none and show the "do not travel — find a
  safe place to stay until the weather improves" advice.

### Functional Requirements — Map & heatmap

- **FR-021**: The map MUST show all routes (recommended emphasized), risk-colored route lines, checkpoint
  markers with ETA/weather/risk/reason popups, origin/destination markers, a legend and route summaries.
- **FR-022**: The heatmap MUST cover the region of the trip (the bounding box of all 3 routes plus a margin, Q16) and offer hourly frames for the
  **48 hours after the last weather update**. At planning time, the update time is the departure time.
- **FR-023**: All 49 hourly heatmap frames (hours 0–48 after the update) MUST be loaded together once per weather
  update, so moving the timeline never waits on the network. Frames from earlier updates are kept, so the grey (past)
  part can still show the forecast that was used at that time.
- **FR-024**: The heatmap MUST default to combined risk (using the trip's load weight) and offer wind, rain and snow views.
- **FR-025**: The slider MUST be a **timeline of the whole trip**, from departure (hour 0) to expected arrival,
  showing the offset and the absolute time of the selected position.
- **FR-025a**: The timeline MUST have a **live point** at the current time, moving forward on its own. Time before
  the live point MUST be drawn **grey**. Time from the live point to the forecast limit (last weather update
  + 48 h) MUST be drawn **blue**. Time after the forecast limit MUST be drawn as **no forecast yet**.
  Before departure, the live point stays at hour 0.
- **FR-025b**: The driver MUST be able to drag the timeline to any point of the trip, in the past or the future.
- **FR-025c**: While the timeline is away from live, a **shadow truck** (a different color from the real truck) MUST show
  the truck's expected position on the selected route at that time. The expected position follows the
  current plan, including pauses already taken and any recalculation on resume. The heatmap MUST show the same hour.
- **FR-025d**: The real truck marker MUST always show the truck's current position (origin before start, and the pause point while paused).
- **FR-025e**: A **Back to live** control MUST return the timeline and heatmap to the live point and hide the shadow truck.
- **FR-025f**: Moving the timeline and the shadow truck MUST stay smooth, with no network request per step (the same rule as FR-023).
- **FR-025g**: The expected arrival time MUST be marked at the end of the timeline.
- **FR-025h**: The timeline MUST label the route mile the truck is expected to reach at the forecast limit
  (for example "forecast to mile 1,240").
- **FR-025i**: In the "no forecast yet" part, the shadow truck MUST still move along the route, but the heatmap
  MUST be hidden with the message "no forecast for this time yet".
- **FR-025j**: Weather MUST be updated at trip start, on every resume, and **every hour while Driving**. Each
  update reloads checkpoint weather and risk for the remaining route and moves the forecast limit forward.
  Checkpoints whose risk level changes MUST be highlighted to the driver.

### Functional Requirements — Trip lifecycle (Pause / Resume)

- **FR-026**: A trip MUST have one status: *Planned*, *Driving*, *Paused*, *Blocked* or *Completed*.
- **FR-027**: **Start trip** MUST recalculate ETAs and weather from the actual start time (the same calculation as a resume from the origin).
- **FR-028**: The driver MUST be able to pause manually at any time while *Driving*.
- **FR-029**: The system MUST auto-pause when the truck stays within 1 mile of the same point for more than 60 minutes.
- **FR-030**: A manual pause MUST be resumed by the driver. An auto-pause MUST resume when the truck moves more than 1 mile
  from the pause point, or when the driver presses Resume.
- **FR-031**: On resume, the system MUST recalculate the remaining route from the current position and resume time
  (checkpoints, ETAs, weather, risk and summary).
- **FR-032**: If the remaining route contains High, Severe or No Travel after a resume, the system MUST also offer 3 new
  route options from the current position, ranked with FR-015 to FR-020. The driver chooses to keep or switch.
- **FR-033**: If the remaining route contains No Travel and no new option is eligible, the trip MUST become *Blocked*
  with the "find a safe place" advice and a **Check again** action.
- **FR-034**: The truck's position MUST come from device GPS. A **simulated-position mode** MUST exist so the driver
  can move the truck along the route and advance the clock, for demos and testing.
- **FR-035**: Trips (inputs, chosen route, checkpoints, status, pause history) MUST be saved and restored on reload on the same device.
- **FR-036**: Every pause MUST be recorded with its start time, end time, position and trigger (manual or automatic).

### Functional Requirements — Errors & transparency

- **FR-037**: Provider failures MUST show a clear message saying what failed. The system MUST NOT fill in missing data with defaults.
- **FR-038**: Every long operation (planning, heatmap load, resume) MUST show a visible loading state.

### Key Entities

- **Trip**: one planning request and its lifecycle. It holds origin, destination, departure time, load weight, status,
  chosen route and pause history.
- **Location**: a place found from text (label, latitude, longitude).
- **RouteOption**: one of the alternatives: path, distance, duration, sampling interval, checkpoints, summary, eligibility.
- **Checkpoint**: a weather-sampling point on a route: mile marker, position, ETA, weather values, per-factor
  levels, final risk level and the reason for it.
- **WeatherSample**: forecast values for a place and hour: wind speed, wind gust, rain rate, snow rate.
- **RiskLevel**: Low(1), Moderate(2), High(3), Severe(4), No Travel(5).
- **RouteSummary**: total miles, travel time, Severe/High/No Travel/unknown miles, average risk, eligible yes/no.
- **Recommendation**: the chosen route (or none), the deciding criterion, and advice text when blocked.
- **PauseEvent**: start time, end time, position, trigger (manual or automatic).
- **TimelineState** *(UI only)*: departure time, live time, selected time, expected arrival time,
  live/away mode. It is not stored.
- **HeatmapGrid**: region bounds, cell size and 49 hourly frames of values per cell.

---

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100 % of the threshold edges in FR-011 and every load-rule combination in FR-012 are covered by automated
  tests that pass.
- **SC-002**: For a trip up to 1,500 miles, results (3 routes, checkpoints, risk and recommendation) appear within
  **15 seconds** the first time and within **3 seconds** when the same trip is planned again.
- **SC-003**: Moving the heatmap slider through all 49 hours makes **zero** network requests and updates the visible frame
  in under **100 ms** per step.
- **SC-003a**: While the timeline is dragged, the shadow truck and the heatmap move together, with no visible lag between them.
- **SC-004**: The map stays smooth to pan and zoom (no visible stutter) with 3 routes, all checkpoints and the heatmap
  on screen, on a standard laptop.
- **SC-005**: For each recommendation, a reviewer can tell from the screen alone *why* that route won (the
  deciding criterion is shown).
- **SC-006**: A resume (from pressing the button or auto-resume to updated results) finishes within **10 seconds**.
- **SC-007**: In simulated mode, an auto-pause happens within 1 minute after the 60-minute threshold is reached.
- **SC-008**: A new reviewer can run the project locally from the README in under 15 minutes.

---

## Assumptions

- Trips are within the **contiguous United States**, and all units are imperial.
- Load weight is the cargo weight the brief refers to. 80,000 lb is used as the upper input limit (the US federal gross limit).
- The routing provider's driving times are trusted. Rest breaks and legal driving-hour limits are out of scope.
- Weather forecasts are hourly. The nearest forecast hour to an ETA is used, with no interpolation.
- No user accounts. A trip belongs to the device that created it (identified by a trip ID stored on the device).
- "Same mile range" for auto-pause means within 1 mile of the point where the truck stopped.
- The heatmap is a visual aid. Route risk always comes from checkpoint weather (FR-010), not from heatmap cells.

## Out of Scope

- User accounts, authentication, fleet/multi-driver views.
- Hours-of-service rules, rest-stop planning, fuel stops.
- Turn-by-turn navigation and re-routing when the driver leaves the route.
- Suggesting a better departure time (possible future idea).
