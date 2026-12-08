"""The lifecycle commands through the real wiring (T082), only outside HTTP faked: plan → start →
positions → auto-pause → auto-resume → pause → resume → refresh → arrival, plus the errors."""

from datetime import datetime, timedelta
from typing import Any

import pytest
import respx
from django.utils import timezone
from rest_framework.test import APIClient

from trips.adapters.mapbox_routing import decode_polyline6
from trips.tests.controllers.test_trips_api import (
    TRIP_KEYS,
    mapbox_directions,
    open_meteo_server,
    plan_body,
    post_trip,
)

pytestmark = pytest.mark.django_db


def iso(at: datetime) -> str:
    return at.isoformat().replace("+00:00", "Z")


def command(trip_id: str, name: str, at: datetime, **body: Any) -> Any:
    payload: dict[str, Any] = {"observed_at": iso(at), **body}
    return APIClient().post(f"/api/v1/trips/{trip_id}/{name}", payload, format="json")


def position(point: tuple[float, float]) -> dict[str, float]:
    return {"lat": point[0], "lon": point[1]}


def planned(clock_mode: str = "simulated") -> tuple[dict[str, Any], list[tuple[float, float]]]:
    trip = post_trip(plan_body(clock_mode=clock_mode)).json()
    route = next(r for r in trip["routes"] if r["id"] == trip["recommendation"]["route_id"])
    return trip, decode_polyline6(route["geometry"])


@respx.mock
def test_the_whole_simulated_flow() -> None:
    mapbox_directions()
    open_meteo_server()
    trip, line = planned()
    tid, t0 = trip["id"], timezone.now() + timedelta(hours=2)
    stop, further = line[len(line) // 10], line[len(line) // 5]

    started = command(tid, "start", t0, route_id=trip["recommendation"]["route_id"])
    assert started.status_code == 200, started.json()
    body = started.json()
    assert set(body) == TRIP_KEYS
    assert body["status"] == "driving"
    assert body["selected_route_id"] == trip["recommendation"]["route_id"]
    assert body["weather_updates"][-1]["reason"] == "start"
    assert body["schedule"]["knots"][0][0] == iso(t0.replace(microsecond=0))

    moving = command(tid, "positions", t0 + timedelta(minutes=30), position=position(stop)).json()
    assert moving["status"] == "driving"
    assert moving["progress_miles"] > 0
    assert moving["events"] == []

    command(tid, "positions", t0 + timedelta(minutes=60), position=position(stop))
    paused = command(tid, "positions", t0 + timedelta(minutes=91), position=position(stop)).json()
    assert paused["events"] == ["auto_paused"]
    assert paused["status"] == "paused"
    assert paused["pauses"][0]["trigger"] == "auto"
    assert paused["pauses"][0]["started_at"] == iso(
        (t0 + timedelta(minutes=30)).replace(microsecond=0)
    )

    resumed = command(
        tid, "positions", t0 + timedelta(minutes=120), position=position(further)
    ).json()
    assert resumed["events"][0] == "auto_resumed"
    assert resumed["status"] == "driving"
    assert resumed["weather_updates"][-1]["reason"] == "resume"

    manual = command(tid, "pause", t0 + timedelta(minutes=130), position=position(further))
    assert manual.json()["status"] == "paused"
    again = command(tid, "pause", t0 + timedelta(minutes=131))
    assert again.status_code == 409
    assert again.json()["error"]["code"] == "invalid_transition"

    back = command(tid, "resume", t0 + timedelta(minutes=190), position=position(further)).json()
    assert back["status"] == "driving"
    assert [p["trigger"] for p in back["pauses"]] == ["auto", "manual"]
    assert all(p["ended_at"] for p in back["pauses"])

    updates = len(back["weather_updates"])
    soon = command(tid, "refresh", t0 + timedelta(minutes=200)).json()
    assert len(soon["weather_updates"]) == updates  # under 55 min: nothing
    later = command(tid, "refresh", t0 + timedelta(minutes=250)).json()
    assert later["weather_updates"][-1]["reason"] == "hourly"

    end = line[-1]
    done = command(tid, "positions", t0 + timedelta(hours=12), position=position(end)).json()
    assert done["events"] == ["completed"]
    assert done["status"] == "completed"
    assert APIClient().get(f"/api/v1/trips/{tid}").json()["status"] == "completed"


@respx.mock
def test_time_going_backwards_is_a_409() -> None:
    mapbox_directions()
    open_meteo_server()
    trip, _ = planned()
    t0 = timezone.now() + timedelta(hours=2)
    command(trip["id"], "start", t0)

    response = command(trip["id"], "pause", t0 - timedelta(minutes=1))

    assert response.status_code == 409
    assert response.json()["error"]["code"] == "clock_regression"


@respx.mock
def test_a_live_trip_with_a_far_off_clock_is_a_409() -> None:
    mapbox_directions()
    open_meteo_server()
    trip, _ = planned(clock_mode="live")

    response = command(trip["id"], "start", timezone.now() + timedelta(hours=1))

    assert response.status_code == 409
    assert response.json()["error"]["code"] == "clock_out_of_sync"
    ok = command(trip["id"], "start", timezone.now())
    assert ok.status_code == 200, ok.json()


@respx.mock
def test_command_validation_and_not_found() -> None:
    mapbox_directions()
    open_meteo_server()
    trip, _ = planned()
    t0 = timezone.now() + timedelta(hours=2)
    tid = trip["id"]

    missing_time = APIClient().post(f"/api/v1/trips/{tid}/start", {}, format="json")
    assert missing_time.status_code == 400
    assert "observed_at" in missing_time.json()["error"]["details"]

    command(tid, "start", t0)
    no_position = command(tid, "positions", t0 + timedelta(minutes=1))
    assert no_position.status_code == 400
    assert "position" in no_position.json()["error"]["details"]

    no_route = command(tid, "select-route", t0 + timedelta(minutes=1))
    assert no_route.status_code == 400
    assert "route_id" in no_route.json()["error"]["details"]

    unknown_route = command(tid, "select-route", t0 + timedelta(minutes=1), route_id="nope")
    assert unknown_route.status_code == 404
    assert unknown_route.json()["error"]["code"] == "not_found"

    unknown_trip = command("00000000-0000-0000-0000-000000000000", "pause", t0)
    assert unknown_trip.status_code == 404

    blocked_only = command(tid, "check-again", t0 + timedelta(minutes=2))
    assert blocked_only.status_code == 409


@respx.mock
def test_a_started_trip_survives_a_reload_with_its_pauses() -> None:
    mapbox_directions()
    open_meteo_server()
    trip, line = planned()
    t0 = timezone.now() + timedelta(hours=2)
    command(trip["id"], "start", t0)
    command(trip["id"], "pause", t0 + timedelta(minutes=20), position=position(line[3]))

    reloaded = APIClient().get(f"/api/v1/trips/{trip['id']}").json()

    assert reloaded["status"] == "paused"
    assert reloaded["pauses"][0]["trigger"] == "manual"
    assert reloaded["pauses"][0]["ended_at"] is None
    assert reloaded["selected_route_id"] == trip["recommendation"]["route_id"]
