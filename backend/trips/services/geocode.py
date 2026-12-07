"""Use case: autocomplete for origin and destination (`GET /geocode`, FR-001)."""

from __future__ import annotations

from trips.dtos.responses import GeocodeResultsDTO
from trips.mappers.trip_dto_mapper import to_geocode_dto
from trips.services.ports import GeocodingProvider

MIN_QUERY_LENGTH = 3
MAX_RESULTS = 5


class GeocodePlaces:
    def __init__(self, geocoding: GeocodingProvider) -> None:
        self._geocoding = geocoding

    def execute(self, query: str) -> GeocodeResultsDTO:
        text = " ".join(query.split())
        if len(text) < MIN_QUERY_LENGTH:
            return GeocodeResultsDTO(results=())
        return to_geocode_dto(self._geocoding.search(text, limit=MAX_RESULTS))
