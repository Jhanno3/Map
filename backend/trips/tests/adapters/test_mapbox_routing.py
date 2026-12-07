"""Mapbox Directions adapter (T028/T029): polyline6, annotations → ProgressProfile, errors."""

import httpx
import pytest
import respx

from trips.adapters.http import HttpClient
from trips.adapters.mapbox_routing import DIRECTIONS_URL, MapboxRouting, decode_polyline6
from trips.domain.errors import NoRoute, ProviderError
from trips.domain.models import GeoPoint
from trips.tests.conftest import load_fixture

DALLAS = GeoPoint(32.7767, -96.7970)
DENVER = GeoPoint(39.7392, -104.9903)
CLOVIS = GeoPoint(34.4048, -103.2052)


def routing(token: str = "secret-token") -> MapboxRouting:
    return MapboxRouting(HttpClient("routing", httpx.Client()), token)


def test_decode_polyline6() -> None:
    # Two points encoded at 6 decimals (Mapbox `geometries=polyline6`)
    assert decode_polyline6("_izlhA~rlgdF_{geC~ywl@") == [(38.5, -120.2), (40.7, -120.95)]


@respx.mock
def test_alternatives_become_candidates_with_a_progress_profile() -> None:
    route = respx.get(url__startswith=DIRECTIONS_URL).mock(
        return_value=httpx.Response(200, json=load_fixture("mapbox_directions_dallas_denver.json"))
    )
    candidates = routing().routes(DALLAS, DENVER)

    request = route.calls.last.request
    assert request.url.path.endswith("/-96.797,32.7767;-104.9903,39.7392")
    params = request.url.params
    assert params["alternatives"] == "true"
    assert params["geometries"] == "polyline6"
    assert params["overview"] == "full"
    assert params["annotations"] == "distance,duration"
    assert params["access_token"] == "secret-token"

    raw = load_fixture("mapbox_directions_dallas_denver.json")["routes"]
    assert len(candidates) == 2
    for candidate, source in zip(candidates, raw, strict=True):
        profile = candidate.profile
        assert candidate.geometry == source["geometry"]
        assert len(profile.line) == len(decode_polyline6(source["geometry"]))
        assert profile.total_meters == pytest.approx(source["distance"], abs=1)
        assert profile.total_seconds == pytest.approx(source["duration"], abs=1)
        assert (profile.line[0].lat, profile.line[0].lon) == pytest.approx(
            (DALLAS.lat, DALLAS.lon), abs=1e-4
        )
    assert candidates[0].via == "US-287, US-87"
    assert candidates[1].via == "I-35, I-70"


@respx.mock
def test_a_via_point_asks_for_one_route_and_joins_its_legs() -> None:
    route = respx.get(url__startswith=DIRECTIONS_URL).mock(
        return_value=httpx.Response(200, json=load_fixture("mapbox_directions_via.json"))
    )
    [candidate] = routing().routes(DALLAS, DENVER, via=CLOVIS)

    request = route.calls.last.request
    assert request.url.path.endswith("/-96.797,32.7767;-103.2052,34.4048;-104.9903,39.7392")
    assert request.url.params["alternatives"] == "false"
    raw = load_fixture("mapbox_directions_via.json")["routes"][0]
    assert candidate.profile.total_meters == pytest.approx(raw["distance"], abs=1)
    assert candidate.via == "US-84, I-27, I-25"


@respx.mock
def test_missing_annotations_fall_back_to_the_route_totals() -> None:
    body = load_fixture("mapbox_directions_via.json")
    for leg in body["routes"][0]["legs"]:
        del leg["annotation"]
    respx.get(url__startswith=DIRECTIONS_URL).mock(return_value=httpx.Response(200, json=body))

    [candidate] = routing().routes(DALLAS, DENVER, via=CLOVIS)
    raw = body["routes"][0]
    assert candidate.profile.total_meters == pytest.approx(raw["distance"])
    assert candidate.profile.total_seconds == pytest.approx(raw["duration"])


@pytest.mark.parametrize("status", [200, 422])
@respx.mock
def test_no_route_is_reported_as_such(status: int) -> None:
    respx.get(url__startswith=DIRECTIONS_URL).mock(
        return_value=httpx.Response(status, json=load_fixture("mapbox_directions_noroute.json"))
    )
    with pytest.raises(NoRoute):
        routing().routes(DALLAS, DENVER)


@pytest.mark.parametrize(
    "response",
    [
        httpx.Response(401, json={"message": "Not Authorized - Invalid Token"}),
        httpx.Response(429, json={"message": "Too Many Requests"}),
        httpx.Response(200, json={"code": "InvalidInput", "message": "bad"}),
    ],
    ids=["unauthorized", "rate limited", "invalid input"],
)
@respx.mock
def test_provider_failures_never_leak_the_token(response: httpx.Response) -> None:
    respx.get(url__startswith=DIRECTIONS_URL).mock(return_value=response)
    with pytest.raises(ProviderError) as error:
        routing().routes(DALLAS, DENVER)
    assert error.value.provider == "routing"
    assert "secret-token" not in str(error.value)


def test_a_missing_token_is_a_provider_error_without_any_request() -> None:
    with respx.mock(assert_all_called=False) as mock:
        directions = mock.get(url__startswith=DIRECTIONS_URL)
        with pytest.raises(ProviderError):
            routing(token="").routes(DALLAS, DENVER)
        assert directions.call_count == 0
