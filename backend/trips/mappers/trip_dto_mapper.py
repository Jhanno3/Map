"""Domain `Trip` → `TripResponseDTO` (contracts/api.md). Called by services only."""

from __future__ import annotations

from collections.abc import Sequence
from datetime import UTC, datetime

from trips.domain.models import (
    METERS_PER_MILE,
    Checkpoint,
    Location,
    Recommendation,
    RiskFactor,
    RouteOption,
    Trip,
)
from trips.domain.progress import meters_at_time, point_at_meters
from trips.dtos.responses import (
    CheckpointDTO,
    ForecastLimitDTO,
    GeocodeResultsDTO,
    LevelsDTO,
    LocationDTO,
    PauseDTO,
    PointDTO,
    ProfileDTO,
    RecommendationDTO,
    RouteOptionDTO,
    RouteSummaryDTO,
    ScheduleDTO,
    SegmentDTO,
    TripResponseDTO,
    WeatherDTO,
    WeatherUpdateDTO,
)

_FACTOR_ORDER = (RiskFactor.WIND, RiskFactor.RAIN, RiskFactor.SNOW, RiskFactor.LOAD)


def iso(at: datetime) -> str:
    """UTC with a `Z`, to the second (contracts/api.md)."""
    return at.astimezone(UTC).isoformat(timespec="seconds").replace("+00:00", "Z")


def to_location_dto(location: Location) -> LocationDTO:
    return LocationDTO(label=location.label, lat=location.point.lat, lon=location.point.lon)


def to_geocode_dto(places: Sequence[Location]) -> GeocodeResultsDTO:
    return GeocodeResultsDTO(results=tuple(to_location_dto(p) for p in places))


def to_trip_dto(trip: Trip, events: Sequence[str] = ()) -> TripResponseDTO:
    active = trip.active_route
    latest = trip.weather_updates[-1] if trip.weather_updates else None
    limit_meters = (
        meters_at_time(trip.schedule, latest.horizon_end) if trip.schedule and latest else 0.0
    )
    position = (
        point_at_meters(active.profile, trip.progress_meters) if active else trip.origin.point
    )
    return TripResponseDTO(
        id=trip.id,
        status=trip.status.value,
        clock_mode=trip.clock_mode.value,
        origin=to_location_dto(trip.origin),
        destination=to_location_dto(trip.destination),
        departure_at=iso(trip.departure_at),
        load_lb=trip.load_lb,
        interval_miles=trip.interval_miles,
        selected_route_id=trip.selected_route_id,
        progress_miles=round(trip.progress_meters / METERS_PER_MILE, 2),
        truck_position=PointDTO(lat=position.lat, lon=position.lon),
        routes=tuple(_route(r, trip.recommendation) for r in trip.routes),
        alternatives=tuple(
            _route(r, _alternatives_rec(trip.alternatives_ranking))
            for r in trip.alternatives_offered
        ),
        recommendation=_recommendation(trip.recommendation),
        schedule=ScheduleDTO(
            knots=tuple((iso(k.at), round(k.meters, 1)) for k in trip.schedule.knots)
            if trip.schedule
            else ()
        ),
        pauses=tuple(
            PauseDTO(
                started_at=iso(p.started_at),
                ended_at=iso(p.ended_at) if p.ended_at else None,
                lat=p.point.lat,
                lon=p.point.lon,
                trigger=p.trigger.value,
            )
            for p in trip.pauses
        ),
        weather_updates=tuple(
            WeatherUpdateDTO(
                id=u.id,
                issued_at=iso(u.issued_at),
                horizon_end=iso(u.horizon_end),
                reason=u.reason.value,
            )
            for u in trip.weather_updates
        ),
        forecast_limit=ForecastLimitDTO(
            at=iso(latest.horizon_end) if latest else iso(trip.departure_at),
            mile=round(limit_meters / METERS_PER_MILE, 1),
        ),
        changed_checkpoints=trip.changed_checkpoints,
        events=tuple(events),
        route_notice=trip.route_notice,
    )


def _alternatives_rec(ranking: tuple[str, ...]) -> Recommendation:
    """Only the ranking matters: it gives each offered alternative its rank."""
    return Recommendation(None, None, "", blocked=False, advice=None, ranking=ranking)


def _recommendation(rec: Recommendation) -> RecommendationDTO:
    return RecommendationDTO(
        route_id=rec.route_id,
        criterion=rec.criterion.value if rec.criterion else None,
        explanation=rec.explanation,
        blocked=rec.blocked,
        advice=rec.advice,
    )


def _route(route: RouteOption, rec: Recommendation | None) -> RouteOptionDTO:
    s = route.summary
    return RouteOptionDTO(
        id=route.id,
        label=route.label,
        generation=route.generation,
        geometry=route.geometry,
        profile=ProfileDTO(
            cum_seconds=tuple(round(v, 1) for v in route.profile.cum_seconds),
            cum_meters=tuple(round(v, 1) for v in route.profile.cum_meters),
        ),
        summary=RouteSummaryDTO(
            total_miles=round(s.total_miles, 1),
            travel_seconds=round(s.travel_seconds),
            severe_miles=round(s.severe_miles, 1),
            high_miles=round(s.high_miles, 1),
            no_travel_miles=round(s.no_travel_miles, 1),
            unknown_miles=round(s.unknown_miles, 1),
            average_risk=round(s.average_risk, 2) if s.average_risk is not None else None,
            eligible=s.eligible,
            rank=rec.rank_of(route.id) if rec else None,
        ),
        segments=tuple(
            SegmentDTO(
                from_mile=round(seg.from_mile, 1),
                to_mile=round(seg.to_mile, 1),
                level=int(seg.level) if seg.level else None,
            )
            for seg in route.segments
        ),
        checkpoints=tuple(_checkpoint(c) for c in route.checkpoints),
    )


def _checkpoint(cp: Checkpoint) -> CheckpointDTO:
    w, risk = cp.weather, cp.risk
    return CheckpointDTO(
        index=cp.index,
        mile=round(cp.mile, 1),
        lat=round(cp.point.lat, 5),
        lon=round(cp.point.lon, 5),
        eta=iso(cp.eta),
        weather=WeatherDTO(
            wind_mph=round(w.wind_mph, 1),
            gust_mph=round(w.gust_mph, 1),
            rain_in_hr=round(w.rain_in_hr, 3),
            snow_in_hr=round(w.snow_in_hr, 2),
        )
        if w
        else None,
        levels=LevelsDTO(
            wind=int(risk.per_factor[RiskFactor.WIND]),
            rain=int(risk.per_factor[RiskFactor.RAIN]),
            snow=int(risk.per_factor[RiskFactor.SNOW]),
        )
        if risk
        else None,
        level=int(risk.level) if risk else None,
        factors=tuple(f.value for f in _FACTOR_ORDER if risk and f in risk.factors),
        reason=risk.reason if risk else "",
    )
