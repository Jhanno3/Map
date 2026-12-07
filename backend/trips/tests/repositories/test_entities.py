"""Entities are schema only; their text form is all the behavior they have."""

import pytest

from trips.repositories.trip_repository import DjangoTripRepository
from trips.tests.factories import make_trip

pytestmark = pytest.mark.django_db


def test_every_entity_has_a_readable_text_form() -> None:
    from trips.entities import (
        CheckpointEntity,
        HeatmapGridEntity,
        PauseEventEntity,
        RouteOptionEntity,
        TripEntity,
        WeatherUpdateEntity,
    )

    trip = make_trip()
    DjangoTripRepository().save(trip)
    update = WeatherUpdateEntity.objects.get()
    grid = HeatmapGridEntity(
        weather_update=update, meta={}, mask=b"", risk=b"", wind=b"", rain=b"", snow=b""
    )

    assert (
        str(TripEntity.objects.get()) == f"{trip.origin.label} → {trip.destination.label} (planned)"
    )
    assert str(RouteOptionEntity.objects.first()) == trip.routes[0].label
    assert str(CheckpointEntity.objects.first()) == "checkpoint 0 at mile 0.0"
    assert str(update).startswith("plan update at ")
    assert str(grid) == f"heatmap of update {update.id}"
    pause = PauseEventEntity(trigger="manual", started_at=update.issued_at, lat=0, lon=0)
    assert str(pause).startswith("manual pause from ")
