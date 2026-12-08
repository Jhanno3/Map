"""Use cases of a trip on the road (US4): start, positions, pause, resume, check-again and
select-route (contracts/api.md, FR-026 to FR-036).

Every command carries the trip time it happened at (`observed_at`, R7). Live trips must be within
5 minutes of the server clock; simulated trips only have to move forward, so a demo can jump ahead.

Commands on one trip can overlap (a resume re-forecasts for seconds while positions keep coming).
The repository refuses a stale save (`TripChanged`), and `TripCommands.execute` then reloads the
trip and runs the command again, so no command ever overwrites a newer state.
"""

from __future__ import annotations

from collections.abc import Callable, Sequence
from dataclasses import dataclass, replace
from datetime import datetime, timedelta

from trips.domain.errors import (
    ClockOutOfSync,
    DomainError,
    RouteNotFound,
    TripChanged,
    TripNotFound,
)
from trips.domain.geo import haversine_miles
from trips.domain.heatmap import HeatmapGrid
from trips.domain.lifecycle import (
    Command,
    can_auto_resume,
    close_pause,
    ensure_forward,
    next_status,
    open_pause,
)
from trips.domain.models import (
    ClockMode,
    GeoPoint,
    PauseTrigger,
    RouteOption,
    StationaryAnchor,
    Trip,
    TripStatus,
    UpdateReason,
)
from trips.domain.progress import build_schedule, continue_schedule, meters_near, point_at_meters
from trips.domain.stationary import AutoPause, AutoResume, observe
from trips.dtos.requests import TripCommandRequest
from trips.dtos.responses import TripResponseDTO
from trips.mappers.trip_dto_mapper import to_trip_dto
from trips.services.ports import Clock, HeatmapRepository, TripRepository
from trips.services.reevaluation import Reevaluator

LIVE_CLOCK_TOLERANCE = timedelta(minutes=5)
MAX_ATTEMPTS = 3
# What the driver asks for happens "now" even if the trip moved on while it ran; a background
# report that turned stale is refused instead (it is outdated by the time it could apply).
DRIVER_COMMANDS = frozenset(
    {Command.START, Command.PAUSE, Command.RESUME, Command.CHECK_AGAIN, Command.SELECT_ROUTE}
)
ARRIVAL_RADIUS_MILES = 1.0


def check_observed_at(trip: Trip, observed_at: datetime, now: datetime) -> None:
    """R7: never backwards; and for live trips, close to the server's own clock (T081)."""
    ensure_forward(trip.last_observed_at, observed_at)
    if trip.clock_mode is ClockMode.LIVE and abs(observed_at - now) > LIVE_CLOCK_TOLERANCE:
        raise ClockOutOfSync(
            "observed_at is more than 5 minutes away from the server clock; "
            "check the device's date and time."
        )


def truck_point(trip: Trip) -> GeoPoint:
    active = trip.active_route
    return point_at_meters(active.profile, trip.progress_meters) if active else trip.origin.point


@dataclass(frozen=True)
class Change:
    """What a command did: the new trip state, and whether there is anything to store."""

    trip: Trip
    heatmap: HeatmapGrid | None = None
    events: Sequence[str] = ()
    store: bool = True


Apply = Callable[[Trip, TripCommandRequest], Change]


class TripCommands:
    """What every trip command needs: load, check the clock and the transition, apply, save."""

    def __init__(self, trips: TripRepository, heatmaps: HeatmapRepository, clock: Clock) -> None:
        self._trips = trips
        self._heatmaps = heatmaps
        self._clock = clock

    def execute(
        self, trip_id: str, command: TripCommandRequest, kind: Command, apply: Apply
    ) -> TripResponseDTO:
        for attempt in range(1, MAX_ATTEMPTS + 1):
            trip = self._open(trip_id)
            if attempt > 1 and kind in DRIVER_COMMANDS:
                command = _not_before(command, trip.last_observed_at)
            check_observed_at(trip, command.observed_at, self._clock.now())
            next_status(trip.status, kind)  # raises InvalidTransition before any work is done
            change = apply(trip, command)
            if not change.store:
                return to_trip_dto(change.trip)
            try:
                self._trips.save(change.trip)
            except TripChanged:
                if attempt == MAX_ATTEMPTS:
                    raise
                continue
            if change.heatmap is not None:
                self._heatmaps.save(change.heatmap)
            return to_trip_dto(change.trip, change.events)
        raise AssertionError("unreachable")  # pragma: no cover

    def _open(self, trip_id: str) -> Trip:
        trip = self._trips.get(trip_id)
        if trip is None:
            raise TripNotFound(f"No trip has the id {trip_id}.")
        return trip


def _not_before(command: TripCommandRequest, last: datetime | None) -> TripCommandRequest:
    if last is None or command.observed_at >= last:
        return command
    return replace(command, observed_at=last)


class TripLifecycle:
    def __init__(
        self,
        reevaluator: Reevaluator,
        trips: TripRepository,
        heatmaps: HeatmapRepository,
        clock: Clock,
    ) -> None:
        self._reevaluator = reevaluator
        self._commands = TripCommands(trips, heatmaps, clock)

    # --- commands -----------------------------------------------------------------------

    def start(self, trip_id: str, command: TripCommandRequest) -> TripResponseDTO:
        return self._commands.execute(trip_id, command, Command.START, self._start)

    def observe_position(self, trip_id: str, command: TripCommandRequest) -> TripResponseDTO:
        return self._commands.execute(trip_id, command, Command.POSITION, self._observe_position)

    def pause(self, trip_id: str, command: TripCommandRequest) -> TripResponseDTO:
        return self._commands.execute(trip_id, command, Command.PAUSE, self._pause)

    def resume(self, trip_id: str, command: TripCommandRequest) -> TripResponseDTO:
        return self._commands.execute(trip_id, command, Command.RESUME, self._manual_resume)

    def check_again(self, trip_id: str, command: TripCommandRequest) -> TripResponseDTO:
        return self._commands.execute(trip_id, command, Command.CHECK_AGAIN, self._check_again)

    def select_route(self, trip_id: str, command: TripCommandRequest) -> TripResponseDTO:
        return self._commands.execute(trip_id, command, Command.SELECT_ROUTE, self._select_route)

    # --- what each command does to a freshly read trip ------------------------------------

    def _start(self, trip: Trip, command: TripCommandRequest) -> Change:
        """PLANNED → DRIVING on the chosen route, re-timed from the real start (FR-027)."""
        at = command.observed_at
        route = self._own_route(trip, command.route_id)
        point = _position(command) or trip.origin.point
        trip = replace(
            trip,
            selected_route_id=route.id,
            schedule=build_schedule(route.profile, at, []),
            progress_meters=0.0,
        )
        result = self._reevaluator.run(
            trip,
            at=at,
            meters=0.0,
            stopped_at=at,
            point=point,
            reason=UpdateReason.START,
            offer_alternatives=False,
        )
        trip = replace(
            result.trip,
            status=next_status(trip.status, Command.START),
            anchor=StationaryAnchor(point, at),
            last_observed_at=at,
        )
        return Change(trip, result.heatmap)

    def _observe_position(self, trip: Trip, command: TripCommandRequest) -> Change:
        """Progress, arrival, and auto-pause / auto-resume (FR-029, FR-030, R8)."""
        at, point = command.observed_at, _require_position(command)
        if trip.status is TripStatus.DRIVING:
            trip = replace(trip, progress_meters=self._progress(trip, point))
            if haversine_miles(point, trip.destination.point) <= ARRIVAL_RADIUS_MILES:
                trip = replace(
                    trip,
                    status=next_status(trip.status, Command.COMPLETE),
                    last_observed_at=at,
                    alternatives_offered=(),
                    alternatives_ranking=(),
                )
                return Change(trip, events=["completed"])

        auto_paused = trip.status is TripStatus.PAUSED and can_auto_resume(trip.pauses)
        anchor, seen = observe(trip.anchor, point, at, auto_paused=auto_paused)
        trip = replace(trip, anchor=anchor, last_observed_at=at)
        if isinstance(seen, AutoPause) and trip.status is TripStatus.DRIVING:
            trip = replace(
                trip,
                status=next_status(trip.status, Command.AUTO_PAUSE),
                pauses=open_pause(trip.pauses, seen.started_at, seen.point, PauseTrigger.AUTO),
            )
            return Change(trip, events=["auto_paused"])
        if isinstance(seen, AutoResume):
            change = self._resume(trip, at, point, Command.AUTO_RESUME)
            return replace(change, events=["auto_resumed", *change.events])
        return Change(trip)

    def _pause(self, trip: Trip, command: TripCommandRequest) -> Change:
        """DRIVING → PAUSED by the driver (FR-028); only the driver resumes it (FR-030)."""
        at = command.observed_at
        position = _position(command)
        if position is not None:
            trip = replace(trip, progress_meters=self._progress(trip, position))
        point = position or truck_point(trip)
        trip = replace(
            trip,
            status=next_status(trip.status, Command.PAUSE),
            pauses=open_pause(trip.pauses, at, point, PauseTrigger.MANUAL),
            anchor=StationaryAnchor(point, at),
            last_observed_at=at,
        )
        return Change(trip)

    def _manual_resume(self, trip: Trip, command: TripCommandRequest) -> Change:
        """PAUSED → DRIVING or BLOCKED; the rest of the trip is re-evaluated (FR-031 to FR-033)."""
        point = _position(command) or truck_point(trip)
        return self._resume(trip, command.observed_at, point, Command.RESUME)

    def _check_again(self, trip: Trip, command: TripCommandRequest) -> Change:
        """BLOCKED → DRIVING or still BLOCKED: the same calculation as a resume (FR-033)."""
        at = command.observed_at
        point = _position(command) or truck_point(trip)
        meters = self._progress(trip, point)
        waiting_since = trip.weather_updates[-1].issued_at if trip.weather_updates else at
        result = self._reevaluator.run(
            trip,
            at=at,
            meters=meters,
            stopped_at=min(waiting_since, at),
            point=point,
            reason=UpdateReason.CHECK,
            offer_alternatives=True,
        )
        trip = replace(
            result.trip,
            status=next_status(trip.status, Command.CHECK_AGAIN, blocked=result.blocked),
            anchor=StationaryAnchor(point, at),
            last_observed_at=at,
        )
        return Change(trip, result.heatmap, _outcome(trip))

    def _select_route(self, trip: Trip, command: TripCommandRequest) -> Change:
        """Keep the current route or switch to an offered alternative (FR-032)."""
        at = command.observed_at
        active = trip.active_route
        assert active is not None
        if command.route_id == active.id:
            trip = replace(trip, alternatives_offered=(), alternatives_ranking=())
            return Change(replace(trip, last_observed_at=at))
        chosen = next((r for r in trip.alternatives_offered if r.id == command.route_id), None)
        if chosen is None:
            raise RouteNotFound(f"Route {command.route_id} is not one of the offered routes.")
        meters = max(meters_near(chosen.profile, truck_point(trip))[0], 0.0)
        schedule = trip.schedule or build_schedule(active.profile, trip.departure_at, [])
        trip = replace(
            trip,
            routes=(*trip.routes, chosen),
            selected_route_id=chosen.id,
            schedule=continue_schedule(schedule, chosen.profile, at, meters, at),
            progress_meters=meters,
            alternatives_offered=(),
            alternatives_ranking=(),
            changed_checkpoints=(),
            last_observed_at=at,
        )
        return Change(trip)

    # --- helpers --------------------------------------------------------------------------

    def _resume(self, trip: Trip, at: datetime, point: GeoPoint, kind: Command) -> Change:
        stopped_at = trip.pauses[-1].started_at
        trip = replace(trip, pauses=close_pause(trip.pauses, at))
        result = self._reevaluator.run(
            trip,
            at=at,
            meters=self._progress(trip, point),
            stopped_at=stopped_at,
            point=point,
            reason=UpdateReason.RESUME,
            offer_alternatives=True,
        )
        trip = replace(
            result.trip,
            status=next_status(TripStatus.PAUSED, kind, blocked=result.blocked),
            anchor=StationaryAnchor(point, at),
            last_observed_at=at,
        )
        return Change(trip, result.heatmap, _outcome(trip))

    @staticmethod
    def _progress(trip: Trip, point: GeoPoint) -> float:
        """Meters along the active route; the truck never goes back along it."""
        active = trip.active_route
        assert active is not None
        meters, _ = meters_near(active.profile, point)
        return max(trip.progress_meters, meters)

    @staticmethod
    def _own_route(trip: Trip, route_id: str | None) -> RouteOption:
        if route_id is None:
            route = trip.active_route
            if route is None:
                raise DomainError("The trip has no route to start on.")
            return route
        route = next((r for r in trip.routes if r.id == route_id), None)
        if route is None:
            raise RouteNotFound(f"Route {route_id} is not one of this trip's routes.")
        return route


def _position(command: TripCommandRequest) -> GeoPoint | None:
    p = command.position
    return GeoPoint(p.lat, p.lon) if p else None


def _require_position(command: TripCommandRequest) -> GeoPoint:
    point = _position(command)
    if point is None:
        raise DomainError("A position is required.")
    return point


def _outcome(trip: Trip) -> list[str]:
    events = []
    if trip.status is TripStatus.BLOCKED:
        events.append("blocked")
    if trip.alternatives_offered:
        events.append("alternatives_offered")
    return events
