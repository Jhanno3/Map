"""Use cases: plan a trip (`POST /trips`, US1) and read it back (`GET /trips/{id}`)."""

from __future__ import annotations

import uuid
from dataclasses import replace
from datetime import timedelta

from trips.domain.errors import TripNotFound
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
from trips.services.ports import Clock, TripRepository
from trips.services.route_planner import RoutePlanner
from trips.services.trip_evaluator import TripEvaluator

FORECAST_HORIZON = timedelta(hours=48)


def _location(place: PlaceRequest) -> Location:
    return Location(label=place.label, point=GeoPoint(lat=place.lat, lon=place.lon))


class PlanTrip:
    """Plan 3 routes, evaluate them at their ETAs, recommend one, save the trip (plan.md)."""

    def __init__(
        self,
        planner: RoutePlanner,
        evaluator: TripEvaluator,
        trips: TripRepository,
        clock: Clock,
    ) -> None:
        self._planner = planner
        self._evaluator = evaluator
        self._trips = trips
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
        evaluated = self._evaluator.evaluate(
            planned.candidates, request.departure_at, request.load_lb, update
        )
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
        return to_trip_dto(trip)


class GetTrip:
    def __init__(self, trips: TripRepository) -> None:
        self._trips = trips

    def execute(self, trip_id: str) -> TripResponseDTO:
        trip = self._trips.get(trip_id)
        if trip is None:
            raise TripNotFound(f"No trip has the id {trip_id}.")
        return to_trip_dto(trip)
