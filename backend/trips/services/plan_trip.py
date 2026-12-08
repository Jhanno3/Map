"""Use cases: plan a trip (`POST /trips`, US1) and read it back (`GET /trips/{id}`)."""

from __future__ import annotations

import logging
import uuid
from concurrent.futures import Future, ThreadPoolExecutor
from dataclasses import replace
from datetime import timedelta

from trips.domain.errors import ProviderError, TripNotFound
from trips.domain.heatmap import HeatmapGrid
from trips.domain.models import (
    ClockMode,
    GeoPoint,
    Location,
    Trip,
    TripStatus,
    UpdateReason,
    WeatherUpdate,
)
from trips.domain.progress import build_schedule
from trips.dtos.requests import PlaceRequest, PlanTripRequest
from trips.dtos.responses import TripResponseDTO
from trips.mappers.trip_dto_mapper import to_trip_dto
from trips.services.heatmap_service import HeatmapService
from trips.services.ports import Clock, HeatmapRepository, TripRepository
from trips.services.route_planner import RoutePlanner
from trips.services.trip_evaluator import TripEvaluator

FORECAST_HORIZON = timedelta(hours=48)

logger = logging.getLogger(__name__)


def _location(place: PlaceRequest) -> Location:
    return Location(label=place.label, point=GeoPoint(lat=place.lat, lon=place.lon))


class PlanTrip:
    """Plan 3 routes, evaluate them at their ETAs, recommend one, save the trip (plan.md).

    The region heatmap is built at the same time as the routes are evaluated. A heatmap that
    fails (weather provider down) never fails the plan: the trip is saved without one.
    """

    def __init__(
        self,
        planner: RoutePlanner,
        evaluator: TripEvaluator,
        heatmap: HeatmapService,
        trips: TripRepository,
        heatmaps: HeatmapRepository,
        clock: Clock,
    ) -> None:
        self._planner = planner
        self._evaluator = evaluator
        self._heatmap = heatmap
        self._trips = trips
        self._heatmaps = heatmaps
        self._clock = clock

    def execute(self, request: PlanTripRequest) -> TripResponseDTO:
        origin, destination = _location(request.origin), _location(request.destination)
        planned = self._planner.plan(origin.point, destination.point)

        now = self._clock.now()
        update = WeatherUpdate(
            id=str(uuid.uuid4()),
            issued_at=now,
            horizon_end=now + FORECAST_HORIZON,
            reason=UpdateReason.PLAN,
        )
        lines = [c.profile.line for c in planned.candidates]
        with ThreadPoolExecutor(max_workers=1) as pool:
            heatmap_job = pool.submit(self._heatmap.build, lines, request.load_lb, update)
            evaluated = self._evaluator.evaluate(
                planned.candidates, request.departure_at, request.load_lb, update
            )
            heatmap = _heatmap_or_none(heatmap_job)
        trip = Trip(
            id=str(uuid.uuid4()),
            origin=origin,
            destination=destination,
            departure_at=request.departure_at,
            load_lb=request.load_lb,
            clock_mode=ClockMode(request.clock_mode),
            status=TripStatus.PLANNED,
            routes=evaluated.routes,
            recommendation=evaluated.recommendation,
            weather_updates=(update,),
            route_notice=planned.notice,
        )
        active = trip.active_route
        assert active is not None  # the planner always returns at least one route
        trip = replace(trip, schedule=build_schedule(active.profile, request.departure_at, []))
        self._trips.save(trip)
        if heatmap is not None:
            self._heatmaps.save(heatmap)
        return to_trip_dto(trip)


def _heatmap_or_none(job: Future[HeatmapGrid]) -> HeatmapGrid | None:
    try:
        return job.result()
    except ProviderError as error:
        logger.warning("Trip planned without a heatmap: %s", error)
        return None


class GetTrip:
    def __init__(self, trips: TripRepository) -> None:
        self._trips = trips

    def execute(self, trip_id: str) -> TripResponseDTO:
        trip = self._trips.get(trip_id)
        if trip is None:
            raise TripNotFound(f"No trip has the id {trip_id}.")
        return to_trip_dto(trip)
