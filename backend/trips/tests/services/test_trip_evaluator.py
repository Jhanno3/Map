"""TripEvaluator (T036): weather at each ETA (FR-010), the horizon, and the risk → ranking chain."""

from datetime import UTC, datetime, timedelta

import pytest

from trips.domain.errors import ProviderError
from trips.domain.models import DecidingCriterion, GeoPoint, RiskLevel, WeatherSample, WeatherUpdate
from trips.domain.ranking import BLOCKED_ADVICE
from trips.services.trip_evaluator import EvaluatedRoutes, TripEvaluator
from trips.tests.services.fakes import FakeWeather, calm, candidate

ISSUED = datetime(2026, 12, 8, 9, 40, tzinfo=UTC)
UPDATE = WeatherUpdate(id="update-0", issued_at=ISSUED, horizon_end=ISSUED + timedelta(hours=48))
DEPARTURE = datetime(2026, 12, 8, 13, 0, tzinfo=UTC)


def evaluate(
    weather: FakeWeather, *candidates_bends: float, miles: float = 640.0, load: int = 42_000
) -> EvaluatedRoutes:
    routes = [candidate(bend, miles=miles, via=f"I-{i}") for i, bend in enumerate(candidates_bends)]
    return TripEvaluator(weather).evaluate(routes, DEPARTURE, load, UPDATE)


def test_weather_is_asked_for_the_eta_hours_never_for_now() -> None:
    weather = FakeWeather(calm())
    evaluate(weather, 0.0, 1.5, -1.5)

    assert len(weather.calls) == 3  # one batched request per route
    for points, start, end in weather.calls:
        assert start == DEPARTURE  # the departure hour, not the issue time (09:40)
        assert end == DEPARTURE + timedelta(
            hours=11
        )  # 640 mi at 60 mph = 10 h 40 min → 11:00 after
        assert points == 27  # 0, 25, ..., 625 and the destination


def test_each_checkpoint_gets_the_forecast_of_its_eta_hour() -> None:
    def by_hour(point: GeoPoint, hour: datetime) -> WeatherSample:
        offset = (hour - DEPARTURE).total_seconds() / 3600
        return WeatherSample(offset, offset, 0.0, 0.0, hour)

    evaluated = evaluate(FakeWeather(by_hour), 0.0)
    for checkpoint in evaluated.routes[0].checkpoints:
        assert checkpoint.weather is not None
        expected_hour = (checkpoint.eta + timedelta(minutes=30)).replace(
            minute=0, second=0, microsecond=0
        )
        assert checkpoint.weather.valid_hour == expected_hour
        assert checkpoint.weather_update_id == "update-0"


def test_etas_past_the_forecast_horizon_have_no_forecast() -> None:
    weather = FakeWeather(calm())
    evaluated = evaluate(weather, 0.0, miles=3300.0)  # 55 h of driving

    route = evaluated.routes[0]
    late = [c for c in route.checkpoints if c.eta > UPDATE.horizon_end]
    assert late
    assert all(c.weather is None and c.risk is None for c in late)
    assert route.summary.unknown_miles > 0
    assert weather.calls[0][2] <= UPDATE.horizon_end + timedelta(minutes=30)


def test_a_departure_past_the_horizon_needs_no_weather_request() -> None:
    weather = FakeWeather(calm())
    routes = [candidate(0.0, miles=100.0)]
    evaluated = TripEvaluator(weather).evaluate(
        routes, ISSUED + timedelta(hours=60), 42_000, UPDATE
    )

    assert weather.calls == []
    assert evaluated.routes[0].summary.unknown_miles == evaluated.routes[0].summary.total_miles


def test_the_chain_classifies_summarizes_and_recommends() -> None:
    def storm_in_the_north(point: GeoPoint, hour: datetime) -> WeatherSample:
        # A storm 1° around the middle of route A's northern bend; route B passes 2° south of it.
        center = GeoPoint(38.26, -100.89)
        inside = abs(point.lat - center.lat) < 1.0 and abs(point.lon - center.lon) < 1.0
        wind = 60.0 if inside else 12.0
        return WeatherSample(wind, wind + 10, 0.0, 0.0, hour)

    evaluated = evaluate(FakeWeather(storm_in_the_north), 2.0, 0.0)  # A bends north into the storm

    a, b = evaluated.routes
    assert a.summary.no_travel_miles > 0
    assert a.summary.eligible is False
    assert any(c.risk and c.risk.level is RiskLevel.NO_TRAVEL for c in a.checkpoints)
    assert b.summary.eligible is True
    assert evaluated.recommendation.route_id == b.id
    assert evaluated.recommendation.criterion is DecidingCriterion.ONLY_ELIGIBLE


def test_when_every_route_is_no_travel_none_is_recommended() -> None:
    evaluated = evaluate(FakeWeather(calm(wind_mph=60.0)), 0.0, 1.5, -1.5)

    assert evaluated.recommendation.route_id is None
    assert evaluated.recommendation.blocked is True
    assert evaluated.recommendation.advice == BLOCKED_ADVICE


def test_the_load_changes_the_result() -> None:
    light = evaluate(FakeWeather(calm(wind_mph=47.0)), 0.0, load=30_000)
    heavy = evaluate(FakeWeather(calm(wind_mph=47.0)), 0.0, load=30_001)
    assert light.routes[0].summary.severe_miles > 0
    assert light.recommendation.route_id is not None
    assert heavy.routes[0].summary.no_travel_miles > 0
    assert heavy.recommendation.blocked is True


def test_routes_are_labeled_in_order_with_their_roads() -> None:
    evaluated = evaluate(FakeWeather(calm()), 0.0, 1.5)
    assert [r.label for r in evaluated.routes] == ["Route A · via I-0", "Route B · via I-1"]
    assert len({r.id for r in evaluated.routes}) == 2


def test_the_interval_comes_from_the_shortest_route() -> None:
    weather = FakeWeather(calm())
    routes = [candidate(0.0, miles=250.0), candidate(1.5, miles=400.0)]
    evaluated = TripEvaluator(weather).evaluate(routes, DEPARTURE, 42_000, UPDATE)

    assert evaluated.interval_miles == 10
    assert all(r.interval_miles == 10 for r in evaluated.routes)
    assert [c.mile for c in evaluated.routes[1].checkpoints][:3] == pytest.approx([0, 10, 20])


def test_a_weather_failure_is_raised_not_hidden() -> None:
    with pytest.raises(ProviderError):
        evaluate(FakeWeather(calm(), fail=True), 0.0)
