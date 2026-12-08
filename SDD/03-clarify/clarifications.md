# Clarifications — Weather-Aware Truck Routing

**Phase**: 03 — Clarify
**Spec**: `SDD/02-specify/spec.md`
**Constitution**: `SDD/01-constitution/constitution.md` (v2.0.0)
**Date**: 2026-12-07

This is the record of every question that came up while writing the spec, and the answer agreed with
the product owner. The spec and constitution already include these answers. This file explains *why*.

## Session 2026-12-07

| # | Question | Answer | Where applied |
|---|---|---|---|
| Q1 | How are shared range edges in the risk table handled (for example, rain 0.25 is in both "0.10–0.25" and "0.25–0.50")? | A range includes its lower number and excludes its upper number. The brief's `>` / `≥` for No Travel is kept exactly (so rain 1.00 and snow 3.0 are Severe, and wind 55 is No Travel). | Constitution I.b · FR-011 |
| Q2 | Is the 10 / 25 / 50-mile sampling interval chosen by the user or picked automatically? | Picked automatically from trip length: < 300 mi → 10 · 300–1,000 mi → 25 · > 1,000 mi → 50, based on the shortest route and used for all 3 routes. | FR-006 |
| Q3 | How do "No Travel" miles affect the recommendation (the brief's ranking doesn't mention them)? | **Hard block**: a route with any No Travel mile is never recommended. If all routes are blocked, no route is recommended and the driver is told to find a safe place (hotel or truck stop) until the weather improves. | Constitution I.d · FR-017, FR-020 |
| Q4 | What numeric scale is used for "average risk"? | The brief's 5 levels as 1–5: Low=1, Moderate=2, High=3, Severe=4, No Travel=5, distance-weighted. | FR-016 |
| Q5 | Is a checkpoint a stop? | No. It is a weather-sampling point. The truck keeps driving. ETAs use continuous driving time; rest breaks and driving-hour limits are out of scope. | FR-008, FR-009 |
| Q6 | (New feature) How does the driver pause driving? | A manual **Pause** button, **or** auto-pause when the truck stays within ~1 mile of the same point for more than 1 hour. The position comes from GPS, and a simulated mode exists for demos. | Constitution · FR-028–FR-030, FR-034 |
| Q7 | What happens on resume? | The rest of the current route is recalculated from the resume time and position, and weather and risk are reloaded. If it now has High, Severe or No Travel, the app also offers 3 new routes from the current position. | FR-031, FR-032 |
| Q8 | What if the rest of the route has No Travel on resume? | The same hard block as Q3: the trip is *Blocked*, the "find a safe place" advice is shown, and a **Check again** action is offered. | FR-033 |
| Q9 | Architecture style? | Layered clean architecture: entity (database only) / repository / domain / adapter / service / DTO / controller / mapper on the backend, and api / mappers / hooks / features / components / pages on the frontend. | Constitution VIII |
| Q10 | How does the forecast slider behave? | It is a **timeline of the whole trip** with a live point that moves with time. Grey = past, blue = future with a forecast. Dragging it moves a **shadow truck** (another color) to the expected position at that time, and the heatmap shows that hour. **Back to live** returns to now. | US3 · FR-025–FR-025g |
| Q11 | What about trips longer than 48 h? | Weather covers 48 h after the last update. The blue part ends there (labelled with the mile reached), and the rest is "no forecast yet" (unknown miles, never shown as Low). | FR-019, FR-022, FR-025a, FR-025h, FR-025i |
| Q12 | How often is weather updated? | At trip start, on every resume, and **every hour while Driving**. Each update moves the forecast limit forward. | FR-025j |
| Q13 | What does the heatmap show for past (grey) times? | The forecast that was in use at that time (saved frames from earlier updates), not the weather that actually happened. | FR-023 |
| Q14 | Is wind classified by sustained speed or gusts? | **Sustained speed**. Gusts are shown for information only. | FR-014 |
| Q15 | Static code analysis? | **SonarCloud** in CI, with backend and frontend coverage. Its quality gate must pass before merging. | Constitution (workflow) · research R13 · T009a/T009b |
| Q16 | (2026-12-08, after Phase 5) How much of the map does the heatmap cover? | **The whole region of the trip**, not only a band along the routes: the routes' bounding box plus a margin of 35% of the trip's size (1° to 3°). Dallas → Denver covers north Texas, Oklahoma, New Mexico and Colorado. Cells grow (up to 2°) to stay within the Open-Meteo budget of 200 points. | FR-022 · research R6 |

## Open items

None. The spec has no `[NEEDS CLARIFICATION]` markers left, so it is ready for the plan phase.
