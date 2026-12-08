"""DjangoTripRepository (T033): domain → database → domain gives back the same trip."""

import uuid
from dataclasses import replace
from datetime import timedelta

import pytest

from trips.domain.errors import TripChanged
from trips.domain.models import (
    GeoPoint,
    PauseEvent,
    PauseTrigger,
    StationaryAnchor,
    TripStatus,
    UpdateReason,
    WeatherUpdate,
)
from trips.repositories.trip_repository import DjangoTripRepository
from trips.tests.factories import DEPARTURE, make_route, make_trip

pytestmark = pytest.mark.django_db


def test_a_planned_trip_round_trips_unchanged() -> None:
    trip = make_trip()
    repository = DjangoTripRepository()

    repository.save(trip)
    loaded = repository.get(trip.id)

    assert loaded == replace(trip, revision=1)  # every save bumps the revision


def test_a_trip_with_unknown_miles_blocked_routes_pauses_and_alternatives_round_trips() -> None:
    trip = make_trip(winds=(60.0, 70.0))  # every route is No Travel → blocked
    later = WeatherUpdate(
        id=str(uuid.uuid4()),
        issued_at=DEPARTURE + timedelta(hours=2),
        horizon_end=DEPARTURE + timedelta(hours=50),
        reason=UpdateReason.RESUME,
    )
    alternative = replace(
        make_route("Route D · via I-70", wind_mph=20.0, update=later, forecast_hours=2.0),
        generation=1,
    )
    trip = replace(
        trip,
        status=TripStatus.PAUSED,
        selected_route_id=trip.routes[0].id,
        pauses=(
            PauseEvent(
                started_at=DEPARTURE + timedelta(hours=1),
                ended_at=None,
                point=GeoPoint(34.0, -98.0),
                trigger=PauseTrigger.AUTO,
            ),
        ),
        anchor=StationaryAnchor(point=GeoPoint(34.0, -98.0), since=DEPARTURE + timedelta(hours=1)),
        weather_updates=(*trip.weather_updates, later),
        alternatives_offered=(alternative,),
        progress_meters=12_345.6,
        route_notice="Only 2 distinct routes were found between these places.",
    )
    assert trip.recommendation.blocked
    assert alternative.summary.unknown_miles > 0
    repository = DjangoTripRepository()

    repository.save(trip)
    assert repository.get(trip.id) == replace(trip, revision=1)


def test_saving_again_replaces_the_previous_state() -> None:
    trip = make_trip()
    repository = DjangoTripRepository()
    repository.save(trip)
    loaded = repository.get(trip.id)
    assert loaded is not None

    changed = replace(loaded, status=TripStatus.DRIVING, selected_route_id=trip.routes[1].id)
    repository.save(changed)

    assert repository.get(trip.id) == replace(changed, revision=2)


def test_a_stale_copy_is_refused_and_nothing_is_written() -> None:
    """Optimistic concurrency: two requests read revision 1; the second save must not land."""
    trip = make_trip()
    repository = DjangoTripRepository()
    repository.save(trip)
    first = repository.get(trip.id)
    assert first is not None
    repository.save(replace(first, status=TripStatus.DRIVING))

    with pytest.raises(TripChanged):
        repository.save(replace(first, status=TripStatus.COMPLETED))

    saved = repository.get(first.id)
    assert saved is not None
    assert saved.status is TripStatus.DRIVING
    assert saved.revision == 2


@pytest.mark.parametrize("trip_id", [str(uuid.uuid4()), "not-a-uuid"])
def test_an_unknown_trip_is_none(trip_id: str) -> None:
    assert DjangoTripRepository().get(trip_id) is None
