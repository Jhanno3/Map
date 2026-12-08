"""Open-Meteo hourly forecast (research.md R3): many points per request, cached per 0.1° cell.

Implements `services.ports.WeatherProvider` (structurally). Units are read from the response's
`hourly_units` and converted to mph and in/hr, so a change of defaults can never go unnoticed.
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any

from trips.adapters.cache import ProviderCache
from trips.adapters.http import HttpClient
from trips.domain.models import ForecastSeries, GeoPoint, WeatherSample

OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast"
VARIABLES = ("wind_speed_10m", "wind_gusts_10m", "rain", "snowfall")
MAX_POINTS_PER_REQUEST = 100

TO_MPH = {
    "mp/h": 1.0,
    "mph": 1.0,
    "km/h": 1 / 1.609344,
    "m/s": 3600 / 1609.344,
    "kn": 1.852 / 1.609344,
}
TO_INCHES = {"inch": 1.0, "mm": 1 / 25.4, "cm": 1 / 2.54}

type _Cell = tuple[float, float]


def _cell(point: GeoPoint) -> _Cell:
    return round(point.lat, 1), round(point.lon, 1)


def _hour(at: datetime) -> str:
    return at.astimezone(UTC).strftime("%Y-%m-%dT%H:00")


class OpenMeteoWeather:
    def __init__(self, http: HttpClient, cache: ProviderCache, url: str = OPEN_METEO_URL) -> None:
        self._http = http
        self._cache = cache
        self._url = url

    def hourly(
        self, points: Sequence[GeoPoint], start: datetime, end: datetime
    ) -> list[ForecastSeries]:
        cells = list(dict.fromkeys(_cell(p) for p in points))
        window = f"{_hour(start)}/{_hour(end)}"

        def key(cell: _Cell) -> str:
            return f"{cell[0]:.1f},{cell[1]:.1f}:{window}"

        cached = self._cache.get_many(key(c) for c in cells)
        found: dict[_Cell, tuple[WeatherSample, ...]] = {
            c: cached[key(c)] for c in cells if key(c) in cached
        }
        missing = [c for c in cells if c not in found]
        for i in range(0, len(missing), MAX_POINTS_PER_REQUEST):
            chunk = missing[i : i + MAX_POINTS_PER_REQUEST]
            fetched = self._fetch(chunk, start, end)
            found.update(fetched)
            self._cache.set_many({key(c): samples for c, samples in fetched.items()})
        return [ForecastSeries(point=p, samples=found[_cell(p)]) for p in points]

    def _fetch(
        self, cells: list[_Cell], start: datetime, end: datetime
    ) -> dict[_Cell, tuple[WeatherSample, ...]]:
        response = self._http.get(
            self._url,
            {
                "latitude": ",".join(f"{lat:.1f}" for lat, _ in cells),
                "longitude": ",".join(f"{lon:.1f}" for _, lon in cells),
                "hourly": ",".join(VARIABLES),
                "wind_speed_unit": "mph",
                "precipitation_unit": "inch",
                "timezone": "GMT",
                "start_hour": _hour(start),
                "end_hour": _hour(end),
            },
        )
        if response.status_code == 429:  # the free tier counts each location as one call
            raise self._http.error("reached its free usage limit; try again in a minute")
        if response.status_code != 200:
            raise self._http.error(f"answered HTTP {response.status_code}")
        body = self._http.json(response)
        locations = body if isinstance(body, list) else [body]
        if len(locations) != len(cells):
            raise self._http.error("returned a different number of locations than requested")
        return {cell: self._samples(loc) for cell, loc in zip(cells, locations, strict=True)}

    def _samples(self, location: Any) -> tuple[WeatherSample, ...]:
        try:
            units, hourly = location["hourly_units"], location["hourly"]
            wind = TO_MPH[units["wind_speed_10m"]]
            gust = TO_MPH[units["wind_gusts_10m"]]
            rain = TO_INCHES[units["rain"]]
            snow = TO_INCHES[units["snowfall"]]
            rows = zip(hourly["time"], *(hourly[v] for v in VARIABLES), strict=True)
        except (KeyError, TypeError, ValueError):
            raise self._http.error("returned incomplete data or unknown units") from None
        samples = []
        for time, wind_v, gust_v, rain_v, snow_v in rows:
            if None in (wind_v, gust_v, rain_v, snow_v):
                continue  # no value for this hour: leave it out, never invent one
            samples.append(
                WeatherSample(
                    wind_mph=wind_v * wind,
                    gust_mph=gust_v * gust,
                    rain_in_hr=rain_v * rain,
                    snow_in_hr=snow_v * snow,
                    valid_hour=datetime.fromisoformat(time).replace(tzinfo=UTC),
                )
            )
        return tuple(samples)
