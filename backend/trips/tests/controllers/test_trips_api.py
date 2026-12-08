"""The trips and geocode API (T042), through the real wiring with only the outside HTTP faked."""

import base64
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pytest
import respx
from django.utils import timezone
from rest_framework.test import APIClient

from trips.adapters.mapbox_geocoding import GEOCODING_URL
from trips.adapters.mapbox_routing import DIRECTIONS_URL
from trips.adapters.open_meteo_weather import OPEN_METEO_URL
from trips.domain.region import MAX_CELLS
from trips.tests.conftest import load_fixture

pytestmark = pytest.mark.django_db

TRIP_KEYS = {
    "id", "status", "clock_mode", "origin", "destination", "departure_at", "load_lb",
    "interval_miles", "selected_route_id", "progress_miles", "truck_position", "routes",
    "alternatives", "recommendation", "schedule", "pauses", "weather_updates", "forecast_limit",
    "changed_checkpoints", "events", "route_notice",
}  # fmt: skip
ROUTE_KEYS = {
    "id",
    "label",
    "generation",
    "geometry",
    "profile",
    "summary",
    "segments",
    "checkpoints",
}
CHECKPOINT_KEYS = {
    "index", "mile", "lat", "lon", "eta", "weather", "levels", "level", "factors", "reason",
}  # fmt: skip


def open_meteo_server(wind_mph: float = 14.0) -> respx.Route:
    """Answers any Open-Meteo request in its recorded format, for the asked points and hours."""

    def answer(request: httpx.Request) -> httpx.Response:
        params = request.url.params
        lats = params["latitude"].split(",")
        lons = params["longitude"].split(",")
        start = datetime.fromisoformat(params["start_hour"])
        end = datetime.fromisoformat(params["end_hour"])
        hours = [
            (start + timedelta(hours=h)).strftime("%Y-%m-%dT%H:00")
            for h in range(int((end - start).total_seconds() // 3600) + 1)
        ]
        units = {
            "time": "iso8601",
            "wind_speed_10m": "mp/h",
            "wind_gusts_10m": "mp/h",
            "rain": "inch",
            "snowfall": "inch",
        }
        body = [
            {
                "latitude": float(lat),
                "longitude": float(lon),
                "timezone": "GMT",
                "hourly_units": units,
                "hourly": {
                    "time": hours,
                    "wind_speed_10m": [wind_mph] * len(hours),
                    "wind_gusts_10m": [wind_mph + 9] * len(hours),
                    "rain": [0.0] * len(hours),
                    "snowfall": [0.0] * len(hours),
                },
            }
            for lat, lon in zip(lats, lons, strict=True)
        ]
        return httpx.Response(200, json=body if len(body) > 1 else body[0])

    return respx.get(OPEN_METEO_URL).mock(side_effect=answer)


def mapbox_directions() -> respx.Route:
    """Plain requests get the 2-route fixture; requests with a via point get the via fixture."""

    def answer(request: httpx.Request) -> httpx.Response:
        stops = request.url.path.rsplit("/", 1)[-1].count(";") + 1
        name = (
            "mapbox_directions_via.json" if stops == 3 else "mapbox_directions_dallas_denver.json"
        )
        return httpx.Response(200, json=load_fixture(name))

    return respx.get(url__startswith=DIRECTIONS_URL).mock(side_effect=answer)


def plan_body(**changes: Any) -> dict[str, Any]:
    departure = (timezone.now() + timedelta(hours=1)).replace(minute=0, second=0, microsecond=0)
    body = {
        "origin": {"label": "Dallas, Texas, United States", "lat": 32.7767, "lon": -96.797},
        "destination": {
            "label": "Denver, Colorado, United States",
            "lat": 39.7392,
            "lon": -104.9903,
        },
        "departure_at": departure.isoformat().replace("+00:00", "Z"),
        "load_lb": 42000,
        "clock_mode": "live",
    }
    body.update(changes)
    return body


def post_trip(body: dict[str, Any]) -> Any:
    return APIClient().post("/api/v1/trips", body, format="json")


@respx.mock
def test_plan_trip_returns_201_with_the_contract_shape() -> None:
    mapbox_directions()
    weather = open_meteo_server()

    response = post_trip(plan_body())

    assert response.status_code == 201, response.json()
    trip = response.json()
    assert set(trip) == TRIP_KEYS
    assert trip["status"] == "planned"
    assert trip["load_lb"] == 42000
    assert trip["interval_miles"] == 25
    assert trip["selected_route_id"] is None
    assert len(trip["routes"]) == 3  # 2 alternatives from Mapbox + 1 via-point route
    assert trip["route_notice"] is None

    # One batched request per route, plus the heatmap's cells in chunks of 100 locations.
    def hours_asked(call: Any) -> float:
        params = call.request.url.params
        span = datetime.fromisoformat(params["end_hour"]) - datetime.fromisoformat(
            params["start_hour"]
        )
        return span.total_seconds() / 3600

    heatmap_calls = [c for c in weather.calls if hours_asked(c) == 48]
    assert weather.call_count - len(heatmap_calls) == 3  # the routes' requests (~13 h each)
    heatmap = APIClient().get(f"/api/v1/trips/{trip['id']}/heatmap").json()
    mask = base64.b64decode(heatmap["mask"])
    cells = bits(mask, heatmap["grid"]["rows"] * heatmap["grid"]["cols"])
    assert weather.call_count == 3 + -(-cells // 100)

    for route in trip["routes"]:
        assert set(route) == ROUTE_KEYS
        assert route["label"].startswith("Route ")
        assert route["generation"] == 0
        assert route["summary"]["eligible"] is True
        assert route["summary"]["rank"] in (1, 2, 3)
        for checkpoint in route["checkpoints"]:
            assert set(checkpoint) == CHECKPOINT_KEYS
            assert checkpoint["weather"]["wind_mph"] == 14.0
            assert checkpoint["level"] == 1
            assert checkpoint["eta"].endswith("Z")

    rec = trip["recommendation"]
    assert rec["route_id"] in {r["id"] for r in trip["routes"]}
    assert rec["criterion"] == "travel_time"  # same calm weather everywhere → fastest wins
    assert rec["blocked"] is False
    assert trip["weather_updates"][0]["reason"] == "plan"
    assert trip["schedule"]["knots"][0] == [trip["departure_at"], 0.0]


@respx.mock
def test_a_windy_heavy_trip_is_blocked_with_advice() -> None:
    mapbox_directions()
    open_meteo_server(wind_mph=48.0)

    trip = post_trip(plan_body(load_lb=35000)).json()

    assert trip["recommendation"]["blocked"] is True
    assert trip["recommendation"]["route_id"] is None
    assert "safe place" in trip["recommendation"]["advice"]
    checkpoint = trip["routes"][0]["checkpoints"][0]
    assert checkpoint["level"] == 5
    assert checkpoint["factors"] == ["load"]
    assert checkpoint["reason"] == "Wind 48 mph with load 35,000 lb > 30,000 lb → No Travel"


@respx.mock
def test_get_trip_returns_what_was_planned() -> None:
    mapbox_directions()
    open_meteo_server()
    planned = post_trip(plan_body()).json()

    response = APIClient().get(f"/api/v1/trips/{planned['id']}")

    assert response.status_code == 200
    assert response.json() == planned


@pytest.mark.parametrize("trip_id", ["0b9f3c9e-2f53-4c43-9c60-9d1c1c2f8b11", "nope"])
def test_an_unknown_trip_is_404(trip_id: str) -> None:
    response = APIClient().get(f"/api/v1/trips/{trip_id}")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "not_found"


@pytest.mark.parametrize(
    ("changes", "field"),
    [
        ({"load_lb": 0}, "load_lb"),
        ({"load_lb": 80001}, "load_lb"),
        ({"load_lb": "heavy"}, "load_lb"),
        ({"departure_at": "2020-01-01T10:00:00Z"}, "departure_at"),
        ({"origin": {"label": "X", "lat": 95, "lon": 0}}, "origin"),
        ({"clock_mode": "warp"}, "clock_mode"),
        ({"destination": {"label": "Dallas", "lat": 32.7767, "lon": -96.797}}, "destination"),
    ],
)
def test_bad_input_is_400_with_field_details(changes: dict[str, Any], field: str) -> None:
    response = post_trip(plan_body(**changes))

    assert response.status_code == 400
    error = response.json()["error"]
    assert error["code"] == "validation_error"
    assert field in error["details"]


def test_a_body_that_is_not_json_is_400() -> None:
    response = APIClient().post("/api/v1/trips", "{oops", content_type="application/json")
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "parse_error"


@respx.mock
def test_no_route_is_422() -> None:
    respx.get(url__startswith=DIRECTIONS_URL).mock(
        return_value=httpx.Response(200, json=load_fixture("mapbox_directions_noroute.json"))
    )
    response = post_trip(plan_body())

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "no_route"


@respx.mock
def test_routing_down_is_502_and_names_the_provider() -> None:
    respx.get(url__startswith=DIRECTIONS_URL).mock(
        return_value=httpx.Response(401, json={"message": "Not Authorized"})
    )
    response = post_trip(plan_body())

    assert response.status_code == 502
    error = response.json()["error"]
    assert error["code"] == "provider_unavailable"
    assert error["details"] == {"provider": "routing"}
    assert "test-token" not in str(error)


@respx.mock
def test_weather_down_is_502_and_nothing_is_invented() -> None:
    mapbox_directions()
    respx.get(OPEN_METEO_URL).mock(return_value=httpx.Response(500))

    response = post_trip(plan_body())

    assert response.status_code == 502
    assert response.json()["error"]["details"] == {"provider": "weather"}


@respx.mock
def test_geocode_returns_us_places() -> None:
    respx.get(GEOCODING_URL).mock(
        return_value=httpx.Response(200, json=load_fixture("mapbox_geocoding_denver.json"))
    )
    response = APIClient().get("/api/v1/geocode", {"q": "Denver"})

    assert response.status_code == 200
    results = response.json()["results"]
    assert results[0] == {
        "label": "Denver, Colorado, United States",
        "lat": 39.739236,
        "lon": -104.984862,
    }


def test_geocode_without_text_is_400() -> None:
    response = APIClient().get("/api/v1/geocode")
    assert response.status_code == 400
    assert "q" in response.json()["error"]["details"]


def test_geocode_with_too_little_text_returns_nothing_without_a_request() -> None:
    with respx.mock(assert_all_called=False) as mock:
        geocoding = mock.get(GEOCODING_URL)
        response = APIClient().get("/api/v1/geocode", {"q": "De"})
    assert response.json() == {"results": []}
    assert geocoding.call_count == 0


@respx.mock
def test_geocoding_down_is_502() -> None:
    respx.get(GEOCODING_URL).mock(return_value=httpx.Response(503))
    response = APIClient().get("/api/v1/geocode", {"q": "Denver"})
    assert response.status_code == 502
    assert response.json()["error"]["details"] == {"provider": "geocoding"}


def test_departure_now_is_accepted_within_the_grace_period() -> None:
    from trips.controllers.serializers import PlanTripSerializer

    just_now = datetime.now(UTC) - timedelta(minutes=2)
    serializer = PlanTripSerializer(data=plan_body(departure_at=just_now.isoformat()))
    assert serializer.is_valid(), serializer.errors


def test_a_controller_routed_without_its_services_fails_loudly() -> None:
    from django.core.exceptions import ImproperlyConfigured

    from trips.controllers.trip_controller import TripDetailController

    with pytest.raises(ImproperlyConfigured):
        _ = TripDetailController().app


HEATMAP_KEYS = {"weather_update_id", "frames_start", "hours", "grid", "mask", "layers"}


def bits(mask: bytes, count: int) -> int:
    return sum(mask[k >> 3] >> (k & 7) & 1 for k in range(count))


@respx.mock
def test_the_heatmap_of_a_planned_trip_has_the_contract_shape() -> None:
    mapbox_directions()
    open_meteo_server(wind_mph=14.0)
    trip = post_trip(plan_body()).json()
    update_id = trip["weather_updates"][0]["id"]

    response = APIClient().get(f"/api/v1/trips/{trip['id']}/heatmap")

    assert response.status_code == 200
    body = response.json()
    assert set(body) == HEATMAP_KEYS
    assert body["weather_update_id"] == update_id
    assert body["hours"] == 49
    issued = datetime.fromisoformat(trip["weather_updates"][0]["issued_at"])
    assert datetime.fromisoformat(body["frames_start"]) == issued.replace(
        minute=0, second=0, microsecond=0
    )
    grid = body["grid"]
    assert set(grid) == {"west", "south", "east", "north", "rows", "cols", "cell_deg"}
    assert grid["east"] == pytest.approx(grid["west"] + grid["cols"] * grid["cell_deg"])
    cells = bits(base64.b64decode(body["mask"]), grid["rows"] * grid["cols"])
    assert 0 < cells <= MAX_CELLS
    assert set(body["layers"]) == {"risk", "wind", "rain", "snow"}
    for layer in body["layers"].values():
        assert len(base64.b64decode(layer["data"])) == 49 * cells
        assert layer["offset"] == 0
    risk = base64.b64decode(body["layers"]["risk"]["data"])
    assert set(risk) == {1}  # 14 mph, no rain or snow → Low everywhere
    wind = body["layers"]["wind"]
    assert base64.b64decode(wind["data"])[0] * wind["scale"] == 14.0

    same = APIClient().get(f"/api/v1/trips/{trip['id']}/heatmap", {"update": update_id})
    assert same.json() == body


@respx.mock
def test_a_missing_heatmap_is_404() -> None:
    mapbox_directions()
    open_meteo_server()
    trip_id = post_trip(plan_body()).json()["id"]
    client = APIClient()

    for url, params in (
        (f"/api/v1/trips/{trip_id}/heatmap", {"update": "00000000-0000-0000-0000-000000000000"}),
        (f"/api/v1/trips/{trip_id}/heatmap", {"update": "not-a-uuid"}),
        ("/api/v1/trips/00000000-0000-0000-0000-000000000000/heatmap", {}),
    ):
        response = client.get(url, params)
        assert response.status_code == 404
        assert response.json()["error"]["code"] == "not_found"
