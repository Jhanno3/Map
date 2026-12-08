"""TripEntity (+ related rows) ↔ domain `Trip` (data-model.md §3). Called by repositories only."""

from __future__ import annotations

from collections.abc import Iterable, Sequence
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

from trips.domain.models import (
    Checkpoint,
    ClockMode,
    DecidingCriterion,
    GeoPoint,
    Knot,
    Location,
    PauseEvent,
    PauseTrigger,
    ProgressProfile,
    Recommendation,
    RiskAssessment,
    RiskFactor,
    RiskLevel,
    RouteOption,
    RouteSummary,
    Schedule,
    StationaryAnchor,
    Trip,
    TripStatus,
    UpdateReason,
    WeatherSample,
    WeatherUpdate,
)
from trips.domain.scoring import build_segments
from trips.entities import (
    CheckpointEntity,
    PauseEventEntity,
    RouteOptionEntity,
    TripEntity,
    WeatherUpdateEntity,
)

_FACTOR_ORDER = (RiskFactor.WIND, RiskFactor.RAIN, RiskFactor.SNOW, RiskFactor.LOAD)


@dataclass
class TripRows:
    """Unsaved rows for one trip. The trip's own columns are a dict, for `update_or_create`."""

    trip_fields: dict[str, Any]
    selected_route_id: str | None
    recommended_route_id: str | None
    updates: list[WeatherUpdateEntity] = field(default_factory=list)
    routes: list[RouteOptionEntity] = field(default_factory=list)
    checkpoints: list[CheckpointEntity] = field(default_factory=list)
    pauses: list[PauseEventEntity] = field(default_factory=list)


# ------------------------------------------------------------------------- domain → rows


def to_rows(trip: Trip) -> TripRows:
    anchor = trip.anchor
    rec = trip.recommendation
    rows = TripRows(
        trip_fields={
            "origin_label": trip.origin.label,
            "origin_lat": trip.origin.point.lat,
            "origin_lon": trip.origin.point.lon,
            "destination_label": trip.destination.label,
            "destination_lat": trip.destination.point.lat,
            "destination_lon": trip.destination.point.lon,
            "departure_at": trip.departure_at,
            "load_lb": trip.load_lb,
            "clock_mode": trip.clock_mode.value,
            "status": trip.status.value,
            "recommendation_criterion": rec.criterion.value if rec.criterion else "",
            "recommendation_blocked": rec.blocked,
            "recommendation_explanation": rec.explanation,
            "recommendation_advice": rec.advice or "",
            "route_notice": trip.route_notice or "",
            "schedule_knots": [[k.at.isoformat(), k.meters] for k in trip.schedule.knots]
            if trip.schedule
            else [],
            "progress_meters": trip.progress_meters,
            "anchor_lat": anchor.point.lat if anchor else None,
            "anchor_lon": anchor.point.lon if anchor else None,
            "anchor_since": anchor.since if anchor else None,
            "last_observed_at": trip.last_observed_at,
            "changed_checkpoints": list(trip.changed_checkpoints),
        },
        selected_route_id=trip.selected_route_id,
        recommended_route_id=rec.route_id,
    )
    rows.updates = [
        WeatherUpdateEntity(
            id=u.id,
            trip_id=trip.id,
            issued_at=u.issued_at,
            horizon_end=u.horizon_end,
            reason=u.reason.value,
        )
        for u in trip.weather_updates
    ]
    for position, route in enumerate(trip.routes):
        _add_route(rows, trip.id, route, position, rec.rank_of(route.id))
    alternative_ranks = {rid: n for n, rid in enumerate(trip.alternatives_ranking, start=1)}
    for position, route in enumerate(trip.alternatives_offered):
        _add_route(rows, trip.id, route, position, alternative_ranks.get(route.id), offered=True)
    rows.pauses = [
        PauseEventEntity(
            trip_id=trip.id,
            started_at=p.started_at,
            ended_at=p.ended_at,
            lat=p.point.lat,
            lon=p.point.lon,
            trigger=p.trigger.value,
        )
        for p in trip.pauses
    ]
    return rows


def _add_route(
    rows: TripRows,
    trip_id: str,
    route: RouteOption,
    position: int,
    rank: int | None,
    *,
    offered: bool = False,
) -> None:
    s = route.summary
    rows.routes.append(
        RouteOptionEntity(
            id=route.id,
            trip_id=trip_id,
            generation=route.generation,
            position=position,
            offered=offered,
            label=route.label,
            geometry=route.geometry,
            profile={
                "cum_seconds": list(route.profile.cum_seconds),
                "cum_meters": list(route.profile.cum_meters),
                "line": [[p.lat, p.lon] for p in route.profile.line],
            },
            interval_miles=route.interval_miles,
            total_miles=s.total_miles,
            travel_seconds=s.travel_seconds,
            severe_miles=s.severe_miles,
            high_miles=s.high_miles,
            no_travel_miles=s.no_travel_miles,
            unknown_miles=s.unknown_miles,
            average_risk=s.average_risk,
            eligible=s.eligible,
            rank=rank,
        )
    )
    rows.checkpoints += [_checkpoint_row(route.id, cp) for cp in route.checkpoints]


def _checkpoint_row(route_id: str, cp: Checkpoint) -> CheckpointEntity:
    w, risk = cp.weather, cp.risk
    levels = risk.per_factor if risk else {}
    return CheckpointEntity(
        route_id=route_id,
        index=cp.index,
        mile=cp.mile,
        lat=cp.point.lat,
        lon=cp.point.lon,
        eta=cp.eta,
        weather_update_id=cp.weather_update_id,
        wind_mph=w.wind_mph if w else None,
        gust_mph=w.gust_mph if w else None,
        rain_in_hr=w.rain_in_hr if w else None,
        snow_in_hr=w.snow_in_hr if w else None,
        valid_hour=w.valid_hour if w else None,
        wind_level=levels.get(RiskFactor.WIND),
        rain_level=levels.get(RiskFactor.RAIN),
        snow_level=levels.get(RiskFactor.SNOW),
        load_level=levels.get(RiskFactor.LOAD),
        level=risk.level if risk else None,
        factors=",".join(f.value for f in _FACTOR_ORDER if risk and f in risk.factors),
        reason=risk.reason if risk else "",
    )


# ------------------------------------------------------------------------- rows → domain


def from_rows(
    entity: TripEntity,
    updates: Iterable[WeatherUpdateEntity],
    routes: Sequence[RouteOptionEntity],
    checkpoints_by_route: dict[str, list[CheckpointEntity]],
    pauses: Iterable[PauseEventEntity],
) -> Trip:
    options = [(r, _route(r, checkpoints_by_route.get(str(r.id), []))) for r in routes]
    own = [option for row, option in options if not row.offered]
    alternatives = [option for row, option in options if row.offered]

    def ranked(rows: Iterable[RouteOptionEntity]) -> tuple[str, ...]:
        with_rank = sorted((r for r in rows if r.rank), key=lambda r: r.rank or 0)
        return tuple(str(r.id) for r in with_rank)

    ranking = ranked(r for r in routes if r.generation == 0 and not r.offered)
    anchor = (
        StationaryAnchor(GeoPoint(entity.anchor_lat, entity.anchor_lon), entity.anchor_since)
        if entity.anchor_lat is not None and entity.anchor_lon is not None and entity.anchor_since
        else None
    )
    return Trip(
        id=str(entity.id),
        origin=Location(entity.origin_label, GeoPoint(entity.origin_lat, entity.origin_lon)),
        destination=Location(
            entity.destination_label, GeoPoint(entity.destination_lat, entity.destination_lon)
        ),
        departure_at=entity.departure_at,
        load_lb=entity.load_lb,
        clock_mode=ClockMode(entity.clock_mode),
        status=TripStatus(entity.status),
        routes=tuple(own),
        recommendation=Recommendation(
            route_id=_str_or_none(entity.recommended_route_id),
            criterion=DecidingCriterion(entity.recommendation_criterion)
            if entity.recommendation_criterion
            else None,
            explanation=entity.recommendation_explanation,
            blocked=entity.recommendation_blocked,
            advice=entity.recommendation_advice or None,
            ranking=ranking,
        ),
        selected_route_id=_str_or_none(entity.selected_route_id),
        schedule=Schedule(
            tuple(Knot(datetime.fromisoformat(at), meters) for at, meters in entity.schedule_knots)
        )
        if entity.schedule_knots
        else None,
        pauses=tuple(
            PauseEvent(
                started_at=p.started_at,
                ended_at=p.ended_at,
                point=GeoPoint(p.lat, p.lon),
                trigger=PauseTrigger(p.trigger),
            )
            for p in pauses
        ),
        anchor=anchor,
        weather_updates=tuple(
            WeatherUpdate(
                id=str(u.id),
                issued_at=u.issued_at,
                horizon_end=u.horizon_end,
                reason=UpdateReason(u.reason),
            )
            for u in updates
        ),
        alternatives_offered=tuple(alternatives),
        alternatives_ranking=ranked(r for r in routes if r.offered),
        progress_meters=entity.progress_meters,
        route_notice=entity.route_notice or None,
        last_observed_at=entity.last_observed_at,
        changed_checkpoints=tuple(entity.changed_checkpoints),
        revision=entity.revision,
    )


def _str_or_none(value: object) -> str | None:
    return None if value is None else str(value)


def _route(row: RouteOptionEntity, checkpoint_rows: Sequence[CheckpointEntity]) -> RouteOption:
    checkpoints = tuple(_checkpoint(c) for c in sorted(checkpoint_rows, key=lambda c: c.index))
    profile = row.profile
    return RouteOption(
        id=str(row.id),
        label=row.label,
        geometry=row.geometry,
        profile=ProgressProfile(
            cum_seconds=tuple(profile["cum_seconds"]),
            cum_meters=tuple(profile["cum_meters"]),
            line=tuple(GeoPoint(lat, lon) for lat, lon in profile["line"]),
        ),
        interval_miles=row.interval_miles,
        checkpoints=checkpoints,
        segments=build_segments(checkpoints),
        summary=RouteSummary(
            total_miles=row.total_miles,
            travel_seconds=row.travel_seconds,
            severe_miles=row.severe_miles,
            high_miles=row.high_miles,
            no_travel_miles=row.no_travel_miles,
            unknown_miles=row.unknown_miles,
            average_risk=row.average_risk,
            eligible=row.eligible,
        ),
        generation=row.generation,
    )


def _checkpoint(row: CheckpointEntity) -> Checkpoint:
    weather = None
    risk = None
    if row.wind_mph is not None and row.valid_hour is not None and row.level is not None:
        weather = WeatherSample(
            wind_mph=row.wind_mph,
            gust_mph=row.gust_mph or 0.0,
            rain_in_hr=row.rain_in_hr or 0.0,
            snow_in_hr=row.snow_in_hr or 0.0,
            valid_hour=row.valid_hour,
        )
        per_factor = {
            factor: RiskLevel(level)
            for factor, level in (
                (RiskFactor.WIND, row.wind_level),
                (RiskFactor.RAIN, row.rain_level),
                (RiskFactor.SNOW, row.snow_level),
                (RiskFactor.LOAD, row.load_level),
            )
            if level is not None
        }
        risk = RiskAssessment(
            level=RiskLevel(row.level),
            factors=frozenset(RiskFactor(f) for f in row.factors.split(",") if f),
            per_factor=per_factor,
            reason=row.reason,
        )
    return Checkpoint(
        index=row.index,
        mile=row.mile,
        point=GeoPoint(row.lat, row.lon),
        eta=row.eta,
        weather=weather,
        risk=risk,
        weather_update_id=_str_or_none(row.weather_update_id),
    )
