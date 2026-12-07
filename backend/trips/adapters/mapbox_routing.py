"""Mapbox Directions (research.md R1): driving routes with alternatives and per-segment annotations.

Implements `services.ports.RoutingProvider` (structurally). The annotations give distance and
duration for every segment of the geometry, which become the route's `ProgressProfile` (FR-008).
"""

from __future__ import annotations

import itertools
import re
from typing import Any

from trips.adapters.http import HttpClient
from trips.domain.errors import NoRoute
from trips.domain.geo import haversine_miles
from trips.domain.models import METERS_PER_MILE, GeoPoint, ProgressProfile, RouteCandidate
from trips.domain.progress import thin_profile

DIRECTIONS_URL = "https://api.mapbox.com/directions/v5/mapbox/driving"
_NO_ROUTE_CODES = {"NoRoute", "NoSegment"}
_ROAD_REF = re.compile(r"\b(I|US|SR|CO|TX|KS|NM|OK|NE|WY)\s+(\d+[A-Z]?)\b")


def decode_polyline6(encoded: str) -> list[tuple[float, float]]:
    """Decode a Google-style polyline with 6 decimals into (lat, lon) pairs."""
    points: list[tuple[float, float]] = []
    index = lat = lon = 0
    while index < len(encoded):
        deltas = []
        for _ in range(2):
            shift = result = 0
            while True:
                byte = ord(encoded[index]) - 63
                index += 1
                result |= (byte & 0x1F) << shift
                shift += 5
                if byte < 0x20:
                    break
            deltas.append(~(result >> 1) if result & 1 else result >> 1)
        lat += deltas[0]
        lon += deltas[1]
        points.append((lat / 1e6, lon / 1e6))
    return points


def _roads(legs: list[Any]) -> str:
    """Main roads from the legs' summaries, for example "I 35, I 70" → "I-35, I-70"."""
    names = (part.strip() for leg in legs for part in str(leg.get("summary", "")).split(","))
    return ", ".join(dict.fromkeys(_ROAD_REF.sub(r"\1-\2", n) for n in names if n))


class MapboxRouting:
    def __init__(self, http: HttpClient, token: str, url: str = DIRECTIONS_URL) -> None:
        self._http = http
        self._token = token
        self._url = url

    def routes(
        self, origin: GeoPoint, destination: GeoPoint, via: GeoPoint | None = None
    ) -> list[RouteCandidate]:
        if not self._token:
            raise self._http.error("is not configured (MAPBOX_TOKEN is empty)")
        stops = [origin, via, destination] if via else [origin, destination]
        coordinates = ";".join(f"{p.lon},{p.lat}" for p in stops)
        response = self._http.get(
            f"{self._url}/{coordinates}",
            {
                "alternatives": "false" if via else "true",
                "geometries": "polyline6",
                "overview": "full",
                "annotations": "distance,duration",
                "steps": "false",
                "access_token": self._token,
            },
        )
        if response.status_code not in (200, 422):
            raise self._http.error(f"answered HTTP {response.status_code}")
        body = self._http.json(response)
        code = body.get("code") if isinstance(body, dict) else None
        if code in _NO_ROUTE_CODES:
            raise NoRoute("No drivable route connects these places.")
        if code != "Ok" or not body.get("routes"):
            raise self._http.error(f"could not plan the route ({code or 'unknown error'})")
        return [self._candidate(route) for route in body["routes"]]

    def _candidate(self, route: Any) -> RouteCandidate:
        try:
            points = decode_polyline6(route["geometry"])
            legs = route["legs"]
            total_m, total_s = float(route["distance"]), float(route["duration"])
        except (KeyError, TypeError, ValueError, IndexError):
            raise self._http.error("returned a route without geometry or totals") from None
        if len(points) < 2:
            raise self._http.error("returned a route with fewer than 2 points")
        line = tuple(GeoPoint(lat, lon) for lat, lon in points)

        distances: list[float] = []
        durations: list[float] = []
        for leg in legs:
            annotation = leg.get("annotation") or {}
            distances += annotation.get("distance", [])
            durations += annotation.get("duration", [])
        if len(distances) != len(line) - 1 or len(durations) != len(line) - 1:
            # No usable annotations: spread the route totals along the line by distance.
            distances = [
                haversine_miles(a, b) * METERS_PER_MILE for a, b in itertools.pairwise(line)
            ]
            scale = total_m / (sum(distances) or 1.0)
            distances = [d * scale for d in distances]
            durations = [d / (total_m or 1.0) * total_s for d in distances]

        profile = ProgressProfile(
            cum_seconds=(0.0, *itertools.accumulate(durations)),
            cum_meters=(0.0, *itertools.accumulate(distances)),
            line=line,
        )
        return RouteCandidate(
            geometry=route["geometry"], profile=thin_profile(profile), via=_roads(legs)
        )
