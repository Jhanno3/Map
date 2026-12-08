"""PlanTrip, GetTrip and GeocodePlaces (T038) with in-memory fakes for every port."""

from datetime import UTC, datetime, timedelta

import pytest

from trips.domain.errors import ProviderError, TripNotFound
from trips.domain.models import GeoPoint, Location, TripStatus, UpdateReason
from trips.domain.region import MAX_CELLS
from trips.dtos.requests import PlaceRequest, PlanTripRequest
from trips.services.geocode import GeocodePlaces
from trips.services.heatmap_service import HeatmapService
from trips.services.plan_trip import GetTrip, PlanTrip
from trips.services.route_planner import RoutePlanner
from trips.services.trip_evaluator import TripEvaluator
from trips.tests.factories import DALLAS, DENVER
from trips.tests.services.fakes import (
    FakeGeocoding,
    FakeRouting,
    FakeWeather,
    FixedClock,
    InMemoryHeatmaps,
    InMemoryTrips,
    calm,
    candidate,
)

NOW = datetime(2026, 12, 8, 12, 10, tzinfo=UTC)
DEPARTURE = datetime(2026, 12, 8, 13, 0, tzinfo=UTC)


def request() -> PlanTripRequest:
    return PlanTripRequest(
        origin=PlaceRequest(DALLAS.label, DALLAS.point.lat, DALLAS.point.lon),
        destination=PlaceRequest(DENVER.label, DENVER.point.lat, DENVER.point.lon),
        departure_at=DEPARTURE,
        load_lb=42_000,
        clock_mode="live",
    )


def use_case(
    routing: FakeRouting,
    weather: FakeWeather,
    trips: InMemoryTrips,
    heatmaps: InMemoryHeatmaps | None = None,
    heatmap_weather: FakeWeather | None = None,
) -> PlanTrip:
    return PlanTrip(
        RoutePlanner(routing),
        TripEvaluator(weather),
        HeatmapService(heatmap_weather or FakeWeather(calm())),  # its own calls, apart
        trips,
        heatmaps or InMemoryHeatmaps(trips),
        FixedClock(NOW),
    )


def test_a_planned_trip_is_saved_with_status_planned_and_weather_update_zero() -> None:
    trips = InMemoryTrips()
    routing = FakeRouting(main=[candidate(0.0), candidate(1.5), candidate(-1.5)])

    response = use_case(routing, FakeWeather(calm()), trips).execute(request())

    saved = trips.get(response.id)
    assert saved is not None
    assert saved.status is TripStatus.PLANNED
    assert saved.selected_route_id is None
    assert saved.load_lb == 42_000
    assert len(saved.routes) == 3
    [update] = saved.weather_updates
    assert update.reason is UpdateReason.PLAN
    assert update.issued_at == NOW
    assert update.horizon_end == NOW + timedelta(hours=48)
    assert all(c.weather_update_id == update.id for r in saved.routes for c in r.checkpoints)

    # the schedule follows the recommended route from the departure
    assert saved.schedule is not None
    assert saved.schedule.knots[0].at == DEPARTURE
    recommended = next(r for r in saved.routes if r.id == saved.recommendation.route_id)
    assert saved.schedule.knots[-1].meters == recommended.profile.total_meters

    assert response.status == "planned"
    assert response.recommendation.route_id == saved.recommendation.route_id
    assert response.route_notice is None


def test_fewer_routes_keep_the_planner_notice() -> None:
    trips = InMemoryTrips()
    routing = FakeRouting(main=[candidate(0.0)], via_routes=lambda via: [])

    response = use_case(routing, FakeWeather(calm()), trips).execute(request())

    assert len(response.routes) == 1
    assert response.route_notice == "Only 1 distinct route was found between these places."


def test_an_all_blocked_trip_still_has_a_schedule_on_the_first_route() -> None:
    trips = InMemoryTrips()
    routing = FakeRouting(main=[candidate(0.0), candidate(1.5)])

    response = use_case(routing, FakeWeather(calm(60.0)), trips).execute(request())

    assert response.recommendation.blocked is True
    saved = trips.get(response.id)
    assert saved is not None
    assert saved.schedule is not None
    assert saved.schedule.knots[-1].meters == saved.routes[0].profile.total_meters


def test_a_provider_failure_saves_nothing() -> None:
    trips = InMemoryTrips()
    routing = FakeRouting(main=[candidate(0.0)])

    with pytest.raises(ProviderError):
        use_case(routing, FakeWeather(calm(), fail=True), trips).execute(request())
    assert trips.trips == {}


def test_get_trip_returns_the_saved_trip_or_raises_not_found() -> None:
    trips = InMemoryTrips()
    planned = use_case(FakeRouting(main=[candidate(0.0)]), FakeWeather(calm()), trips).execute(
        request()
    )

    assert GetTrip(trips).execute(planned.id) == planned
    with pytest.raises(TripNotFound):
        GetTrip(trips).execute("missing")


def test_geocode_returns_places_and_skips_too_short_text() -> None:
    denver = Location("Denver, Colorado, United States", GeoPoint(39.74, -104.98))
    geocoding = FakeGeocoding(places=[denver])
    service = GeocodePlaces(geocoding)

    assert service.execute("  De  ").results == ()
    result = service.execute("  Denver   CO ")
    assert [(r.label, r.lat, r.lon) for r in result.results] == [(denver.label, 39.74, -104.98)]
    assert geocoding.queries == ["Denver CO"]


def test_the_plan_saves_the_region_heatmap_of_weather_update_zero() -> None:
    trips = InMemoryTrips()
    heatmaps = InMemoryHeatmaps(trips)
    routing = FakeRouting(main=[candidate(0.0), candidate(1.5), candidate(-1.5)])

    response = use_case(routing, FakeWeather(calm()), trips, heatmaps).execute(request())

    update_id = response.weather_updates[0].id
    heatmap = heatmaps.get(response.id)
    assert heatmap is not None
    assert heatmap.weather_update_id == update_id
    assert heatmap.hours == 49
    assert len(heatmap.grid.cells) <= MAX_CELLS
    for route in trips.trips[response.id].routes:  # the region covers every route
        cells = set(heatmap.grid.cells)
        assert all(heatmap.grid.index_of(p) in cells for p in route.profile.line)


def test_a_heatmap_failure_does_not_fail_the_plan() -> None:
    trips = InMemoryTrips()
    heatmaps = InMemoryHeatmaps(trips)
    routing = FakeRouting(main=[candidate(0.0), candidate(1.5)])
    down = FakeWeather(calm(), fail=True)

    response = use_case(
        routing, FakeWeather(calm()), trips, heatmaps, heatmap_weather=down
    ).execute(request())

    assert response.id in trips.trips
    assert heatmaps.get(response.id) is None
