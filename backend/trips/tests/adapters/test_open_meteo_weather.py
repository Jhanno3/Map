"""Open-Meteo adapter (T028/T031): batching, units, horizon hours, caching, errors."""

from datetime import UTC, datetime, timedelta

import httpx
import pytest
import respx

from trips.adapters.cache import ProviderCache
from trips.adapters.http import HttpClient
from trips.adapters.open_meteo_weather import OPEN_METEO_URL, OpenMeteoWeather
from trips.domain.errors import ProviderError
from trips.domain.models import GeoPoint
from trips.tests.conftest import load_fixture

DENVER = GeoPoint(39.7392, -104.9903)
CHICAGO = GeoPoint(41.8781, -87.6298)
START = datetime(2026, 12, 8, 12, tzinfo=UTC)
END = START + timedelta(hours=2)


def weather() -> OpenMeteoWeather:
    return OpenMeteoWeather(
        HttpClient("weather", httpx.Client()), ProviderCache("wx", ttl_seconds=1800)
    )


@respx.mock
def test_one_batched_request_returns_one_series_per_point_in_order() -> None:
    route = respx.get(OPEN_METEO_URL).mock(
        return_value=httpx.Response(200, json=load_fixture("open_meteo_multi_imperial.json"))
    )
    series = weather().hourly([DENVER, CHICAGO], START, END)

    assert route.call_count == 1
    params = route.calls.last.request.url.params
    assert params["latitude"] == "39.7,41.9"
    assert params["longitude"] == "-105.0,-87.6"
    assert params["hourly"] == "wind_speed_10m,wind_gusts_10m,rain,snowfall"
    assert params["wind_speed_unit"] == "mph"
    assert params["precipitation_unit"] == "inch"
    assert params["timezone"] == "GMT"
    assert params["start_hour"] == "2026-12-08T12:00"
    assert params["end_hour"] == "2026-12-08T14:00"

    assert [s.point for s in series] == [DENVER, CHICAGO]
    first = series[0].samples
    assert [s.valid_hour for s in first] == [START + timedelta(hours=h) for h in range(3)]
    assert (first[1].wind_mph, first[1].gust_mph, first[1].rain_in_hr, first[1].snow_in_hr) == (
        38.4,
        52.3,
        0.12,
        0.6,
    )


@respx.mock
def test_metric_units_are_converted_to_mph_and_inches_per_hour() -> None:
    respx.get(OPEN_METEO_URL).mock(
        return_value=httpx.Response(200, json=load_fixture("open_meteo_single_metric.json"))
    )
    samples = weather().hourly([DENVER], START, END)[0].samples

    assert samples[0].wind_mph == pytest.approx(40.2 / 1.609344)
    assert samples[0].gust_mph == pytest.approx(60.0 / 1.609344)
    assert samples[0].rain_in_hr == pytest.approx(0.1)  # 2.54 mm
    assert samples[0].snow_in_hr == pytest.approx(1.0)  # 2.54 cm of snowfall
    assert samples[1].snow_in_hr == pytest.approx(3.0)  # 7.62 cm
    assert len(samples) == 2  # the hour with null values is dropped, never invented


@respx.mock
def test_points_in_the_same_tenth_of_a_degree_are_fetched_once_and_cached() -> None:
    route = respx.get(OPEN_METEO_URL).mock(
        return_value=httpx.Response(200, json=load_fixture("open_meteo_multi_imperial.json"))
    )
    provider = weather()
    near_denver = GeoPoint(39.7401, -104.9899)

    first = provider.hourly([DENVER, CHICAGO, near_denver], START, END)
    again = provider.hourly([CHICAGO, DENVER], START, END)

    assert route.call_count == 1
    assert first[2].samples == first[0].samples
    assert first[2].point == near_denver
    assert again[1].samples == first[0].samples


@respx.mock
def test_a_server_error_is_retried_once() -> None:
    route = respx.get(OPEN_METEO_URL).mock(
        side_effect=[
            httpx.Response(503),
            httpx.Response(200, json=load_fixture("open_meteo_multi_imperial.json")),
        ]
    )
    assert len(weather().hourly([DENVER, CHICAGO], START, END)) == 2
    assert route.call_count == 2


@pytest.mark.parametrize(
    "responses",
    [
        [httpx.Response(500), httpx.Response(502)],
        [httpx.ConnectTimeout("slow"), httpx.ConnectTimeout("slow")],
        [httpx.Response(400, json={"error": True, "reason": "Cannot initialize WeatherVariable"})],
        [httpx.Response(200, text="not json")],
        [httpx.Response(200, json={"hourly_units": {}, "hourly": {}})],
    ],
    ids=["5xx twice", "timeouts", "bad request", "not json", "missing data"],
)
@respx.mock
def test_failures_become_a_provider_error(responses: list[httpx.Response | Exception]) -> None:
    respx.get(OPEN_METEO_URL).mock(side_effect=responses)
    with pytest.raises(ProviderError) as error:
        weather().hourly([DENVER], START, END)
    assert error.value.provider == "weather"


@respx.mock
def test_the_free_usage_limit_says_to_try_again_later() -> None:
    respx.get(OPEN_METEO_URL).mock(
        return_value=httpx.Response(429, json={"error": True, "reason": "Minutely API limit"})
    )
    with pytest.raises(ProviderError, match="free usage limit; try again in a minute"):
        weather().hourly([DENVER], START, END)


@respx.mock
def test_an_unknown_unit_is_an_error_not_a_guess() -> None:
    body = load_fixture("open_meteo_single_metric.json")
    body["hourly_units"]["snowfall"] = "furlongs"
    respx.get(OPEN_METEO_URL).mock(return_value=httpx.Response(200, json=body))
    with pytest.raises(ProviderError):
        weather().hourly([DENVER], START, END)


@respx.mock
def test_fewer_series_than_points_is_an_error() -> None:
    respx.get(OPEN_METEO_URL).mock(
        return_value=httpx.Response(200, json=load_fixture("open_meteo_single_metric.json"))
    )
    with pytest.raises(ProviderError):
        weather().hourly([DENVER, CHICAGO], START, END)


def test_no_points_needs_no_request() -> None:
    assert weather().hourly([], START, END) == []
