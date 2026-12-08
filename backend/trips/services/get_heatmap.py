"""Use case: `GET /trips/{id}/heatmap?update=` (US3, FR-022 to FR-024)."""

from __future__ import annotations

from trips.domain.errors import HeatmapNotFound
from trips.dtos.responses import HeatmapResponseDTO
from trips.mappers.heatmap_dto_mapper import to_heatmap_dto
from trips.services.ports import HeatmapRepository


class GetHeatmap:
    def __init__(self, heatmaps: HeatmapRepository) -> None:
        self._heatmaps = heatmaps

    def execute(self, trip_id: str, update_id: str | None = None) -> HeatmapResponseDTO:
        heatmap = self._heatmaps.get(trip_id, update_id)
        if heatmap is None:
            which = f"update {update_id}" if update_id else "its latest update"
            raise HeatmapNotFound(f"Trip {trip_id} has no heatmap for {which}.")
        return to_heatmap_dto(heatmap)
