"""Realistic domain objects for tests, built with the real domain functions."""

from __future__ import annotations

import uuid
from dataclasses import replace
from datetime import UTC, datetime, timedelta

from trips.domain.models import (
    METERS_PER_MILE,
    Checkpoint,
    ClockMode,
    GeoPoint,
    Location,
    ProgressProfile,
    RouteOption,
    Trip,
    TripStatus,
    WeatherSample,
    WeatherUpdate,
)
from trips.domain.progress import build_schedule
from trips.domain.ranking import recommend
from trips.domain.risk.classifier import classify
from trips.domain.sampling import build_checkpoints
from trips.domain.scoring import build_segments, summarize

DEPARTURE = datetime(2026, 12, 8, 13, tzinfo=UTC)
DALLAS = Location("Dallas, Texas, United States", GeoPoint(32.7767, -96.797))
DENVER = Location("Denver, Colorado, United States", GeoPoint(39.7392, -104.9903))


def straight_profile(miles: float, mph: float = 60.0, bend: float = 0.0) -> ProgressProfile:
    """A three-point route from Dallas towards Denver; `bend` moves the middle point north."""
    start, end = DALLAS.point, DENVER.point
    middle = GeoPoint((start.lat + end.lat) / 2 + bend, (start.lon + end.lon) / 2)
    meters = miles * METERS_PER_MILE
    seconds = miles / mph * 3600
    return ProgressProfile(
        cum_seconds=(0.0, seconds / 2, seconds),
        cum_meters=(0.0, meters / 2, meters),
        line=(start, middle, end),
    )


def make_route(
    label: str,
    miles: float = 300.0,
    wind_mph: float = 10.0,
    load_lb: int = 42_000,
    update: WeatherUpdate | None = None,
    forecast_hours: float | None = None,
) -> RouteOption:
    """A route whose checkpoints all get the same wind (None past `forecast_hours`)."""
    profile = straight_profile(miles)
    schedule = build_schedule(profile, DEPARTURE, [])
    checkpoints: list[Checkpoint] = []
    for cp in build_checkpoints(profile, 25, schedule):
        if forecast_hours is not None and cp.eta > DEPARTURE + timedelta(hours=forecast_hours):
            checkpoints.append(cp)
            continue
        weather = WeatherSample(
            wind_mph=wind_mph,
            gust_mph=wind_mph * 1.4,
            rain_in_hr=0.02,
            snow_in_hr=0.0,
            valid_hour=cp.eta.replace(minute=0, second=0, microsecond=0),
        )
        checkpoints.append(
            replace(
                cp,
                weather=weather,
                risk=classify(weather, load_lb),
                weather_update_id=update.id if update else None,
            )
        )
    return RouteOption(
        id=str(uuid.uuid4()),
        label=label,
        geometry="_izlhA~rlgdF_{geC~ywl@",
        profile=profile,
        interval_miles=25,
        checkpoints=tuple(checkpoints),
        segments=build_segments(checkpoints),
        summary=summarize(checkpoints, travel_seconds=profile.total_seconds),
    )


def make_trip(winds: tuple[float, ...] = (10.0, 38.0, 60.0)) -> Trip:
    """A planned trip with one route per wind value (A, B, C...)."""
    update = WeatherUpdate(
        id=str(uuid.uuid4()),
        issued_at=DEPARTURE - timedelta(minutes=20),
        horizon_end=DEPARTURE + timedelta(hours=47, minutes=40),
    )
    routes = tuple(
        make_route(f"Route {chr(65 + i)} · via I-{25 + i * 10}", wind_mph=w, update=update)
        for i, w in enumerate(winds)
    )
    recommendation = recommend(routes)
    trip = Trip(
        id=str(uuid.uuid4()),
        origin=DALLAS,
        destination=DENVER,
        departure_at=DEPARTURE,
        load_lb=42_000,
        clock_mode=ClockMode.LIVE,
        status=TripStatus.PLANNED,
        routes=routes,
        recommendation=recommendation,
        weather_updates=(update,),
    )
    active = trip.active_route
    assert active is not None
    return replace(trip, schedule=build_schedule(active.profile, DEPARTURE, []))
