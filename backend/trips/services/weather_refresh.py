"""The hourly weather update while Driving (FR-025j, research.md R9).

There is no background worker: the open page asks every 60 minutes, and also when it opens if the
last update is older than that. The server makes the call idempotent, so two tabs or a quick reload
never stack up updates: it does nothing while the latest update is less than 55 minutes old.
"""

from __future__ import annotations

from dataclasses import replace
from datetime import timedelta

from trips.domain.lifecycle import Command
from trips.domain.models import Trip, UpdateReason
from trips.dtos.requests import TripCommandRequest
from trips.dtos.responses import TripResponseDTO
from trips.services.ports import Clock, HeatmapRepository, TripRepository
from trips.services.reevaluation import Reevaluator
from trips.services.trip_lifecycle import Change, TripCommands, truck_point

MIN_GAP = timedelta(minutes=55)


class WeatherRefresh:
    def __init__(
        self,
        reevaluator: Reevaluator,
        trips: TripRepository,
        heatmaps: HeatmapRepository,
        clock: Clock,
    ) -> None:
        self._reevaluator = reevaluator
        self._commands = TripCommands(trips, heatmaps, clock)

    def execute(self, trip_id: str, command: TripCommandRequest) -> TripResponseDTO:
        return self._commands.execute(trip_id, command, Command.REFRESH, self._refresh)

    def _refresh(self, trip: Trip, command: TripCommandRequest) -> Change:
        at = command.observed_at
        latest = trip.weather_updates[-1] if trip.weather_updates else None
        if latest is not None and at - latest.issued_at < MIN_GAP:
            return Change(trip, store=False)
        result = self._reevaluator.run(
            trip,
            at=at,
            meters=trip.progress_meters,
            stopped_at=at,
            point=truck_point(trip),
            reason=UpdateReason.HOURLY,
            offer_alternatives=False,
        )
        return Change(replace(result.trip, last_observed_at=at), result.heatmap)
