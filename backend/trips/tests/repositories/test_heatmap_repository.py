"""DjangoHeatmapRepository (T060): a heatmap per weather update, the latest one by default."""

import uuid
from dataclasses import replace
from datetime import timedelta

import pytest

from trips.domain.heatmap import HeatmapGrid, build_heatmap, frames_start_for
from trips.domain.models import ForecastSeries, Trip, UpdateReason, WeatherSample, WeatherUpdate
from trips.domain.region import build_region
from trips.repositories.heatmap_repository import DjangoHeatmapRepository
from trips.repositories.trip_repository import DjangoTripRepository
from trips.tests.factories import make_trip

pytestmark = pytest.mark.django_db


def heatmap_for(trip: Trip, update: WeatherUpdate, wind_mph: float) -> HeatmapGrid:
    grid = build_region([r.profile.line for r in trip.routes])
    start = frames_start_for(update.issued_at)
    series = [
        ForecastSeries(
            point=grid.center(k),
            samples=tuple(
                WeatherSample(wind_mph, wind_mph + 5, 0.12, 0.0, start + timedelta(hours=h))
                for h in range(49)
                if h != 7  # one hour without data
            ),
        )
        for k in grid.cells
    ]
    return build_heatmap(update.id, grid, series, start, trip.load_lb)


def saved_trip_with_two_updates() -> tuple[Trip, WeatherUpdate, WeatherUpdate]:
    trip = make_trip()
    first = trip.weather_updates[0]
    later = WeatherUpdate(
        id=str(uuid.uuid4()),
        issued_at=first.issued_at + timedelta(hours=1),
        horizon_end=first.horizon_end + timedelta(hours=1),
        reason=UpdateReason.HOURLY,
    )
    trip = replace(trip, weather_updates=(first, later))
    DjangoTripRepository().save(trip)
    return trip, first, later


def test_a_heatmap_round_trips_unchanged() -> None:
    trip, first, _ = saved_trip_with_two_updates()
    heatmap = heatmap_for(trip, first, 12.0)
    repository = DjangoHeatmapRepository()

    repository.save(heatmap)

    assert repository.get(trip.id, first.id) == heatmap


def test_without_an_update_id_the_latest_update_is_returned() -> None:
    trip, first, later = saved_trip_with_two_updates()
    repository = DjangoHeatmapRepository()
    repository.save(heatmap_for(trip, later, 30.0))
    repository.save(heatmap_for(trip, first, 12.0))

    latest = repository.get(trip.id)
    assert latest is not None
    assert latest.weather_update_id == later.id
    assert repository.get(trip.id, first.id) is not None


def test_saving_again_replaces_the_heatmap_of_that_update() -> None:
    trip, first, _ = saved_trip_with_two_updates()
    repository = DjangoHeatmapRepository()
    repository.save(heatmap_for(trip, first, 12.0))
    replacement = heatmap_for(trip, first, 40.0)

    repository.save(replacement)

    assert repository.get(trip.id, first.id) == replacement


def test_missing_or_malformed_ids_find_nothing() -> None:
    trip, first, later = saved_trip_with_two_updates()
    repository = DjangoHeatmapRepository()
    repository.save(heatmap_for(trip, first, 12.0))

    assert repository.get(trip.id, later.id) is None  # that update has no heatmap
    assert repository.get(str(uuid.uuid4())) is None
    assert repository.get("not-a-uuid") is None
    assert repository.get(trip.id, "not-a-uuid") is None
    other = make_trip()
    DjangoTripRepository().save(other)
    assert repository.get(other.id, first.id) is None  # an update of another trip
