"""Re-evaluate the rest of a trip from where and when the truck is (FR-025j, FR-031 to FR-033).

Start, resume, check-again and the hourly refresh all come here. A new weather update is issued
at the trip's observed time, the active route's remaining checkpoints get new ETAs and forecasts,
and the checkpoints whose level changed are listed for the driver. After a resume, a remaining
High/Severe/No Travel also brings 3 alternatives from the truck's position, each spliced onto the
road already driven so the trip keeps one continuous mileage and timeline.
"""

from __future__ import annotations

import uuid
from collections.abc import Sequence
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, replace
from datetime import datetime, timedelta

from trips.domain.errors import NoRoute
from trips.domain.heatmap import HeatmapGrid
from trips.domain.models import (
    METERS_PER_MILE,
    Checkpoint,
    GeoPoint,
    ProgressProfile,
    RiskLevel,
    RouteOption,
    RouteSummary,
    Schedule,
    Trip,
    UpdateReason,
    WeatherUpdate,
)
from trips.domain.polyline import encode_polyline6
from trips.domain.progress import (
    build_schedule,
    continue_schedule,
    seconds_at_meters,
    splice_profile,
)
from trips.domain.ranking import BLOCKED_ADVICE, recommend
from trips.domain.scoring import build_segments, summarize
from trips.services.heatmap_service import HeatmapService, heatmap_or_none
from trips.services.route_planner import RoutePlanner
from trips.services.trip_evaluator import TripEvaluator

FORECAST_HORIZON = timedelta(hours=48)


@dataclass(frozen=True, slots=True)
class Reevaluated:
    trip: Trip  # status unchanged: the caller decides it with the lifecycle rules
    heatmap: HeatmapGrid | None
    blocked: bool  # No Travel ahead and no eligible alternative (FR-033)


@dataclass(frozen=True, slots=True)
class _Remaining:
    """A route seen only from the truck onwards, for ranking alternatives (FR-032)."""

    id: str
    label: str
    summary: RouteSummary


def ahead(checkpoints: Sequence[Checkpoint], meters: float) -> list[Checkpoint]:
    return [c for c in checkpoints if c.mile * METERS_PER_MILE >= meters]


def worst_level(checkpoints: Sequence[Checkpoint]) -> RiskLevel | None:
    return max((c.risk.level for c in checkpoints if c.risk), default=None)


def remaining_summary(route: RouteOption, meters: float) -> RouteSummary | None:
    rest = ahead(route.checkpoints, meters)
    if len(rest) < 2:
        return None
    travel = route.profile.total_seconds - seconds_at_meters(route.profile, meters)
    return summarize(rest, travel_seconds=travel)


class Reevaluator:
    def __init__(
        self, planner: RoutePlanner, evaluator: TripEvaluator, heatmap: HeatmapService
    ) -> None:
        self._planner = planner
        self._evaluator = evaluator
        self._heatmap = heatmap

    def run(
        self,
        trip: Trip,
        *,
        at: datetime,
        meters: float,
        stopped_at: datetime,
        point: GeoPoint,
        reason: UpdateReason,
        offer_alternatives: bool,
    ) -> Reevaluated:
        active = trip.active_route
        assert active is not None  # a saved trip always has routes
        update = WeatherUpdate(
            id=str(uuid.uuid4()), issued_at=at, horizon_end=at + FORECAST_HORIZON, reason=reason
        )
        previous = trip.schedule or build_schedule(active.profile, trip.departure_at, [])
        schedule = continue_schedule(previous, active.profile, stopped_at, meters, at)

        with ThreadPoolExecutor(max_workers=1) as pool:
            heatmap_job = pool.submit(
                self._heatmap.build, [active.profile.line], trip.load_lb, update
            )
            route = self._rebuild(active, active.profile, schedule, meters, trip.load_lb, update)
            alternatives: tuple[RouteOption, ...] = ()
            ranking: tuple[str, ...] = ()
            worst = worst_level(ahead(route.checkpoints, meters))
            if offer_alternatives and worst is not None and worst >= RiskLevel.HIGH:
                alternatives, ranking = self._alternatives(
                    trip, route, previous, stopped_at, meters, point, at, update
                )
            heatmap = heatmap_or_none(heatmap_job)

        blocked = offer_alternatives and worst is RiskLevel.NO_TRAVEL and not ranking
        changed = _changed(active, route, meters)
        trip = replace(
            trip,
            routes=tuple(route if r.id == route.id else r for r in trip.routes),
            schedule=schedule,
            progress_meters=meters,
            weather_updates=(*trip.weather_updates, update),
            alternatives_offered=alternatives,
            alternatives_ranking=ranking,
            changed_checkpoints=changed,
        )
        if offer_alternatives:  # only a resume or check-again can block or unblock (FR-033)
            trip = replace(
                trip,
                recommendation=replace(
                    trip.recommendation,
                    blocked=blocked,
                    advice=BLOCKED_ADVICE if blocked else None,
                ),
            )
        return Reevaluated(trip=trip, heatmap=heatmap, blocked=blocked)

    def _rebuild(
        self,
        previous: RouteOption,
        profile: ProgressProfile,
        schedule: Schedule,
        meters: float,
        load_lb: int,
        update: WeatherUpdate,
    ) -> RouteOption:
        checkpoints = self._evaluator.reevaluate(
            previous, profile, schedule, meters, load_lb, update
        )
        return replace(
            previous,
            checkpoints=checkpoints,
            segments=build_segments(checkpoints),
            summary=summarize(checkpoints, travel_seconds=profile.total_seconds),
        )

    def _alternatives(
        self,
        trip: Trip,
        current: RouteOption,
        previous: Schedule,
        stopped_at: datetime,
        meters: float,
        point: GeoPoint,
        at: datetime,
        update: WeatherUpdate,
    ) -> tuple[tuple[RouteOption, ...], tuple[str, ...]]:
        """Up to 3 routes from the truck to the destination, ranked on what is left (FR-032)."""
        try:
            planned = self._planner.plan(point, trip.destination.point)
        except NoRoute:
            return (), ()
        generation = 1 + max(r.generation for r in (*trip.routes, *trip.alternatives_offered))

        def build(item: tuple[int, ProgressProfile, str]) -> RouteOption:
            index, branch, via = item
            profile = splice_profile(current.profile, meters, branch)
            shell = replace(
                current,
                id=str(uuid.uuid4()),
                label=f"Alternative {index + 1}" + (f" · via {via}" if via else ""),
                geometry=encode_polyline6(profile.line),
                profile=profile,
                generation=generation,
            )
            schedule = continue_schedule(previous, profile, stopped_at, meters, at)
            # `current` gives the passed checkpoints, which the alternative shares.
            rebuilt = self._rebuild(current, profile, schedule, meters, trip.load_lb, update)
            return replace(
                shell,
                checkpoints=rebuilt.checkpoints,
                segments=rebuilt.segments,
                summary=rebuilt.summary,
            )

        items = [(i, c.profile, c.via) for i, c in enumerate(planned.candidates)]
        with ThreadPoolExecutor(max_workers=max(1, len(items))) as pool:
            options = list(pool.map(build, items))

        remaining = [
            _Remaining(o.id, o.label, s)
            for o in options
            if (s := remaining_summary(o, meters)) is not None
        ]
        if not remaining:
            return tuple(options), ()
        ranking = recommend(remaining).ranking
        order = {rid: n for n, rid in enumerate(ranking)}
        options.sort(key=lambda o: order.get(o.id, len(order)))
        return tuple(options), ranking


def _changed(before: RouteOption, after: RouteOption, meters: float) -> tuple[str, ...]:
    """Checkpoints ahead of the truck whose level is not what the driver last saw (FR-025j)."""
    old = {c.index: (c.risk.level if c.risk else None) for c in before.checkpoints}
    return tuple(
        f"{after.id}:{c.index}"
        for c in ahead(after.checkpoints, meters)
        if c.index in old and old[c.index] != (c.risk.level if c.risk else None)
    )
