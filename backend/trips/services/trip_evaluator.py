"""Checkpoints → weather → risk → summary → recommendation (FR-006 to FR-020).

Each route asks for its forecast in one batched request, all routes in parallel. Weather is
always the forecast for the checkpoint's ETA hour (FR-010), never "now". ETAs past the latest
update's horizon get no forecast and count as unknown miles (FR-019).
"""

from __future__ import annotations

import uuid
from collections.abc import Sequence
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, replace
from datetime import datetime

from trips.domain.forecast import forecast_window, sample_at
from trips.domain.models import (
    METERS_PER_MILE,
    Checkpoint,
    ProgressProfile,
    Recommendation,
    RouteCandidate,
    RouteOption,
    Schedule,
    WeatherUpdate,
)
from trips.domain.progress import build_schedule
from trips.domain.ranking import recommend
from trips.domain.risk.classifier import classify
from trips.domain.sampling import build_checkpoints, choose_interval
from trips.domain.scoring import build_segments, summarize
from trips.services.ports import WeatherProvider


@dataclass(frozen=True, slots=True)
class EvaluatedRoutes:
    routes: tuple[RouteOption, ...]
    recommendation: Recommendation
    interval_miles: int


def route_label(index: int, via: str) -> str:
    name = f"Route {chr(ord('A') + index)}"
    return f"{name} · via {via}" if via else name


class TripEvaluator:
    def __init__(self, weather: WeatherProvider) -> None:
        self._weather = weather

    def evaluate(
        self,
        candidates: Sequence[RouteCandidate],
        departure_at: datetime,
        load_lb: int,
        update: WeatherUpdate,
    ) -> EvaluatedRoutes:
        interval = choose_interval(min(c.profile.total_miles for c in candidates))

        def evaluate_one(item: tuple[int, RouteCandidate]) -> RouteOption:
            index, candidate = item
            schedule = build_schedule(candidate.profile, departure_at, [])
            checkpoints = self.weather_for(
                build_checkpoints(candidate.profile, interval, schedule), load_lb, update
            )
            return RouteOption(
                id=str(uuid.uuid4()),
                label=route_label(index, candidate.via),
                geometry=candidate.geometry,
                profile=candidate.profile,
                interval_miles=interval,
                checkpoints=checkpoints,
                segments=build_segments(checkpoints),
                summary=summarize(checkpoints, travel_seconds=candidate.profile.total_seconds),
            )

        with ThreadPoolExecutor(max_workers=len(candidates)) as pool:
            routes = tuple(pool.map(evaluate_one, enumerate(candidates)))
        return EvaluatedRoutes(
            routes=routes, recommendation=recommend(routes), interval_miles=interval
        )

    def reevaluate(
        self,
        previous: RouteOption,
        profile: ProgressProfile,
        schedule: Schedule,
        from_meters: float,
        load_lb: int,
        update: WeatherUpdate,
    ) -> tuple[Checkpoint, ...]:
        """Checkpoints of `profile` on `schedule`: those already passed stay as they were (the
        driver went through them), the rest get new ETAs and the forecast of `update` (FR-031).

        `profile` is `previous.profile`, or an alternative that shares its road up to
        `from_meters`, so checkpoints before that point have the same index and place.
        """
        passed = {
            c.index: c for c in previous.checkpoints if c.mile * METERS_PER_MILE < from_meters
        }
        fresh = build_checkpoints(profile, previous.interval_miles, schedule)
        ahead = tuple(c for c in fresh if c.index not in passed)
        weathered = self.weather_for(ahead, load_lb, update)
        return tuple(sorted((*passed.values(), *weathered), key=lambda c: c.index))

    def weather_for(
        self, checkpoints: tuple[Checkpoint, ...], load_lb: int, update: WeatherUpdate
    ) -> tuple[Checkpoint, ...]:
        """The checkpoints with the forecast for their ETA hour, where `update` covers it."""
        covered = [c for c in checkpoints if c.eta <= update.horizon_end]
        window = forecast_window([c.eta for c in covered], update.horizon_end)
        if window is None:
            return checkpoints
        series = self._weather.hourly([c.point for c in covered], *window)
        forecasts = {c.index: s for c, s in zip(covered, series, strict=True)}

        result = []
        for checkpoint in checkpoints:
            forecast = forecasts.get(checkpoint.index)
            sample = sample_at(forecast, checkpoint.eta, update.horizon_end) if forecast else None
            if sample is None:
                result.append(checkpoint)
                continue
            result.append(
                replace(
                    checkpoint,
                    weather=sample,
                    risk=classify(sample, load_lb),
                    weather_update_id=update.id,
                )
            )
        return tuple(result)
