"""Mapbox Geocoding v6 forward search (research.md R2): US-only autocomplete, cached by text.

Implements `services.ports.GeocodingProvider` (structurally).
"""

from __future__ import annotations

from typing import Any

from trips.adapters.cache import ProviderCache
from trips.adapters.http import HttpClient
from trips.domain.models import GeoPoint, Location

GEOCODING_URL = "https://api.mapbox.com/search/geocode/v6/forward"


class MapboxGeocoding:
    def __init__(
        self, http: HttpClient, token: str, cache: ProviderCache, url: str = GEOCODING_URL
    ) -> None:
        self._http = http
        self._token = token
        self._cache = cache
        self._url = url

    def search(self, query: str, limit: int = 5) -> list[Location]:
        if not self._token:
            raise self._http.error("is not configured (MAPBOX_TOKEN is empty)")
        text = " ".join(query.split())
        key = f"{text.casefold()}:{limit}"
        cached: list[Location] | None = self._cache.get(key)
        if cached is not None:
            return cached

        response = self._http.get(
            self._url,
            {
                "q": text,
                "country": "us",
                "autocomplete": "true",
                "limit": str(limit),
                "access_token": self._token,
            },
        )
        if response.status_code != 200:
            raise self._http.error(f"answered HTTP {response.status_code}")
        body = self._http.json(response)
        try:
            results = [self._location(feature) for feature in body["features"]]
        except (KeyError, TypeError, ValueError, IndexError):
            raise self._http.error("returned places without coordinates") from None
        self._cache.set(key, results)
        return results

    @staticmethod
    def _location(feature: Any) -> Location:
        lon, lat = feature["geometry"]["coordinates"][:2]
        props = feature.get("properties", {})
        label = props.get("full_address") or ", ".join(
            part for part in (props.get("name"), props.get("place_formatted")) if part
        )
        return Location(label=label, point=GeoPoint(lat=float(lat), lon=float(lon)))
