"""Progress math (research.md R5), driven by the fixture shared with the frontend."""

import json
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

import pytest

from trips.domain.models import GeoPoint, Knot, PauseWindow, ProgressProfile, Schedule
from trips.domain.progress import (
    build_schedule,
    meters_at_time,
    point_at_meters,
    seconds_at_meters,
    time_at_meters,
)

CASES: dict[str, Any] = json.loads(
    (Path(__file__).parent.parent / "fixtures" / "progress_cases.json").read_text(encoding="utf-8")
)
BASE = datetime.fromisoformat(CASES["base"])


def at(seconds: float) -> datetime:
    return BASE + timedelta(seconds=seconds)


def schedule_of(pairs: list[list[float]]) -> Schedule:
    return Schedule(tuple(Knot(at(s), m) for s, m in pairs))


PROFILE = ProgressProfile(
    cum_seconds=tuple(CASES["profile"]["cum_seconds"]),
    cum_meters=tuple(CASES["profile"]["cum_meters"]),
    line=tuple(GeoPoint(lat, lon) for lat, lon in CASES["profile"]["line"]),
)
KNOTS = schedule_of(CASES["knots"])


@pytest.mark.parametrize("case", CASES["build_schedule"], ids=lambda c: c["name"])
def test_build_schedule(case: dict[str, Any]) -> None:
    pauses = [PauseWindow(at(a), at(b)) for a, b in case["pauses"]]
    schedule = build_schedule(PROFILE, BASE, pauses, from_meters=case["from_meters"])
    assert [(k.at, k.meters) for k in schedule.knots] == [(at(s), m) for s, m in case["knots"]]


@pytest.mark.parametrize(("seconds", "meters"), CASES["meters_at_time"])
def test_meters_at_time(seconds: float, meters: float) -> None:
    assert meters_at_time(KNOTS, at(seconds)) == pytest.approx(meters)


@pytest.mark.parametrize(("meters", "seconds"), CASES["time_at_meters"])
def test_time_at_meters_returns_the_first_time_the_truck_reaches_them(
    meters: float, seconds: float
) -> None:
    assert time_at_meters(KNOTS, meters) == at(seconds)


@pytest.mark.parametrize(("meters", "point"), CASES["point_at_meters"])
def test_point_at_meters(meters: float, point: list[float]) -> None:
    found = point_at_meters(PROFILE, meters)
    assert (found.lat, found.lon) == pytest.approx(tuple(point))


def test_seconds_at_meters_interpolates_the_provider_profile() -> None:
    assert seconds_at_meters(PROFILE, 130_000) == pytest.approx(5400)
    assert seconds_at_meters(PROFILE, -1) == 0
    assert seconds_at_meters(PROFILE, 1e9) == 7200


def test_a_single_knot_schedule_is_constant() -> None:
    only = schedule_of([[0, 500]])
    assert meters_at_time(only, at(-10)) == 500
    assert meters_at_time(only, at(10)) == 500
    assert time_at_meters(only, 0) == at(0)


def test_starting_at_the_destination_gives_a_single_knot() -> None:
    schedule = build_schedule(PROFILE, BASE, [], from_meters=160_000)
    assert schedule.knots == (Knot(BASE, 160_000),)
