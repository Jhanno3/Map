"""Mapbox Geocoding adapter (T028/T030): US-only autocomplete, cached by normalized text."""

import httpx
import pytest
import respx

from trips.adapters.cache import ProviderCache
from trips.adapters.http import HttpClient
from trips.adapters.mapbox_geocoding import GEOCODING_URL, MapboxGeocoding
from trips.domain.errors import ProviderError
from trips.domain.models import GeoPoint, Location
from trips.tests.conftest import load_fixture


def geocoding(token: str = "secret-token") -> MapboxGeocoding:
    return MapboxGeocoding(
        HttpClient("geocoding", httpx.Client()), token, ProviderCache("geo", ttl_seconds=86400)
    )


@respx.mock
def test_results_are_us_places_with_a_readable_label() -> None:
    route = respx.get(GEOCODING_URL).mock(
        return_value=httpx.Response(200, json=load_fixture("mapbox_geocoding_denver.json"))
    )
    results = geocoding().search("Denver", limit=5)

    params = route.calls.last.request.url.params
    assert params["q"] == "Denver"
    assert params["country"] == "us"
    assert params["autocomplete"] == "true"
    assert params["limit"] == "5"
    assert results == [
        Location("Denver, Colorado, United States", GeoPoint(39.739236, -104.984862)),
        Location("Denver, Arkansas, United States", GeoPoint(35.825, -90.879)),
    ]


@respx.mock
def test_the_same_text_is_fetched_once() -> None:
    route = respx.get(GEOCODING_URL).mock(
        return_value=httpx.Response(200, json=load_fixture("mapbox_geocoding_denver.json"))
    )
    provider = geocoding()
    first = provider.search("Denver")
    again = provider.search("  denver ")

    assert route.call_count == 1
    assert again == first


@respx.mock
def test_no_features_is_an_empty_list() -> None:
    respx.get(GEOCODING_URL).mock(
        return_value=httpx.Response(200, json={"type": "FeatureCollection", "features": []})
    )
    assert geocoding().search("zzzz") == []


@respx.mock
def test_a_failure_is_a_provider_error_without_the_token() -> None:
    respx.get(GEOCODING_URL).mock(
        return_value=httpx.Response(401, json={"message": "Not Authorized"})
    )
    with pytest.raises(ProviderError) as error:
        geocoding().search("Denver")
    assert error.value.provider == "geocoding"
    assert "secret-token" not in str(error.value)


def test_a_missing_token_is_a_provider_error() -> None:
    with pytest.raises(ProviderError):
        geocoding(token="").search("Denver")
